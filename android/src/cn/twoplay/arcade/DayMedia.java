package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.graphics.Paint;
import android.graphics.Rect;
import android.media.ExifInterface;
import android.media.MediaMetadataRetriever;
import android.media.MediaRecorder;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.MediaStore;
import android.util.Base64;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONException;
import org.json.JSONObject;

/** One journal attachment at a time. UI thread owns request lifetime. Codecs and
 * provider reads stay off that thread. Only encoded bytes cross the WebView bridge. */
final class DayMedia {
    private static final int MIC_REQUEST=2910;
    private static final String MIC=Manifest.permission.RECORD_AUDIO;
    static final int PHOTO_LIMIT=1500000, AUDIO_LIMIT=1000000, CHUNK=48*1024;
    private final MainActivity activity;
    private final Handler main=new Handler(Looper.getMainLooper());
    // Keep provider I/O separate: a slow cloud photo must never queue a mic release.
    private final ExecutorService pictures=Executors.newSingleThreadExecutor();
    private final ExecutorService audio=Executors.newSingleThreadExecutor();
    private final DayVoice hold=new DayVoice();
    private volatile Job active;
    private volatile int picker;
    private volatile boolean asking;
    private int nextPicker;
    private boolean destroyed;

    private static final class Job {
        final String id;
        final boolean photo;
        boolean recording,stopping;
        // Only the audio worker accesses these resources.
        MediaRecorder recorder;
        RandomAccessFile file;
        Job(String id,boolean photo){this.id=id;this.photo=photo;}
    }

    DayMedia(MainActivity activity){this.activity=activity;}
    boolean prompting(){return asking||picker!=0;}

    void press(int source){hold.down(source);}
    void releasePress(int source){
        if(!hold.up(source))return;
        Job j=active;
        // Give pointerup a chance to choose stop vs. slide-to-cancel. If a
        // WebView stalls, discard the clip rather than leaving the mic open.
        if(j!=null&&!j.photo&&!j.stopping&&!asking)main.postDelayed(()->{
            if(active==j&&!j.stopping)finish(j,"cancel","");
        },350);
    }
    void cancelHold(){
        hold.clear();
        Job j=active;
        if(j!=null&&!j.photo&&!j.stopping&&!asking)finish(j,"cancel","");
    }

    void touchRejected(String id,boolean photo){
        send(id,"error",photo?"请移开遮住照片按钮的悬浮窗，再点击照片":"请移开遮挡，按住说话至录音开始",null,0,null);
    }
    void action(String op,String id){
        if(destroyed)return;
        Job j=active;
        if("cancel".equals(op)){
            if(j!=null&&(j.id.equals(id)||"".equals(id)))finish(j,"cancel","");
            return;
        }
        if("stop".equals(op)){
            if(j!=null&&!j.photo&&j.id.equals(id)&&!j.stopping){
                if(j.recording)stop(j);
                else finish(j,"cancel","");
            }
            return;
        }
        if(!"record".equals(op)&&!"photo".equals(op))return;
        if(id==null||!id.matches("[a-zA-Z0-9_-]{1,64}"))return;
        if(j!=null||prompting()||!activity.dayMediaAvailable("photo".equals(op))){
            send(id,"error","photo".equals(op)?"请回到日常编辑页再选择照片":"请先结束通话或当前操作，再按住说话",null,0,null);
            return;
        }
        if("record".equals(op)&&!hold.held()){
            send(id,"cancel",null,null,0,null);return;
        }
        Job start=new Job(id,"photo".equals(op));
        active=start;
        if(start.photo){pick(start);return;}
        if(activity.checkSelfPermission(MIC)==PackageManager.PERMISSION_GRANTED){
            record(start);return;
        }
        asking=true;
        try{activity.requestPermissions(new String[]{MIC},MIC_REQUEST);}
        catch(RuntimeException denied){
            asking=false;finish(start,"error","请在系统设置中允许麦克风权限");
        }
    }

    void permission(int code,int[] results){
        if(code!=MIC_REQUEST||!asking)return;
        asking=false;
        Job j=active;
        if(j==null)return;
        if(results==null||results.length!=1||results[0]!=PackageManager.PERMISSION_GRANTED){
            finish(j,"error","未获麦克风权限，可在系统设置中开启");
        }else{
            // The first press ended at the system permission sheet.
            hold.clear();finish(j,"error","已允许麦克风，请再次按住说话");
        }
    }

    // Android may deliver either callback before onResume and window focus.
    private void whenVisible(Job j,Runnable work,int retries){
        if(active!=j)return;
        if(activity.dayMediaAvailable(j.photo))work.run();
        else if(retries>0)main.postDelayed(()->whenVisible(j,work,retries-1),80);
        else finish(j,"cancel","");
    }

    private void pick(Job j){
        picker=2911+(nextPicker++%9);
        if(Build.VERSION.SDK_INT>=33){
            try{
                activity.startActivityForResult(new Intent(MediaStore.ACTION_PICK_IMAGES)
                        .setType("image/*"),picker);
                return;
            }catch(RuntimeException ignored){/* use SAF below */}
        }
        try{
            activity.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),picker);
        }catch(RuntimeException unavailable){
            picker=0;finish(j,"error","此设备无法打开相册");
        }
    }

    boolean result(int code,int result,Intent data){
        if(picker==0||code!=picker)return false;
        picker=0;
        Job j=active;
        if(j==null)return true;
        if(result!=Activity.RESULT_OK||data==null){finish(j,"cancel","");return true;}
        try{
            Uri uri=data.getData();
            if(uri==null&&data.getClipData()!=null&&data.getClipData().getItemCount()==1)
                uri=data.getClipData().getItemAt(0).getUri();
            final Uri selected=uri;
            whenVisible(j,()->photo(j,selected),20);
        }catch(RuntimeException invalid){finish(j,"error","无法读取这张照片");}
        return true;
    }

    private void photo(Job j,Uri uri){
        send(j.id,"processing",null,null,0,null);
        main.postDelayed(()->finish(j,"error","照片读取超时，请更换照片或重试"),45000);
        Context app=activity.getApplicationContext();
        pictures.execute(()->{
            if(active!=j)return;
            try{
                if(uri==null||!"content".equals(uri.getScheme())||uri.getAuthority()==null||
                        app.checkUriPermission(uri,Process.myPid(),Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)
                                !=PackageManager.PERMISSION_GRANTED)throw new IOException();
                ProviderInfo source=app.getPackageManager().resolveContentProvider(uri.getAuthority(),0);
                if(source!=null&&source.applicationInfo.uid==Process.myUid())throw new IOException();
                String mime=app.getContentResolver().getType(uri);
                if(mime==null||!mime.toLowerCase(Locale.ROOT).startsWith("image/"))throw new IOException();
                if(active!=j)return;
                Bitmap image=Build.VERSION.SDK_INT>=28?Modern.decode(app,uri):decodeLegacy(app,uri);
                try{if(active==j)deliver(j,jpeg(image),0);}
                finally{image.recycle();}
            }catch(IOException|RuntimeException|OutOfMemoryError invalid){
                main.post(()->finish(j,"error","无法处理照片，请换一张较小的图片"));
            }
        });
    }

    static int scaled(int axis,int longest,int limit){
        if(axis<=0||axis>longest||longest>65535)throw new IllegalArgumentException();
        return longest<=limit?axis:Math.max(1,(int)Math.round((double)axis*limit/longest));
    }

    private static final class Modern {
        static Bitmap decode(Context app,Uri uri)throws IOException{
            // ImageDecoder applies all EXIF transforms, including mirrored selfies.
            return ImageDecoder.decodeBitmap(ImageDecoder.createSource(app.getContentResolver(),uri),
                    (decoder,info,source)->{
                        int w=info.getSize().getWidth(),h=info.getSize().getHeight(),edge=Math.max(w,h);
                        decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
                        decoder.setTargetSize(scaled(w,edge,1920),scaled(h,edge,1920));
                    });
        }
    }

    private static InputStream open(Context c,Uri uri)throws IOException{
        InputStream stream=c.getContentResolver().openInputStream(uri);
        if(stream==null)throw new IOException();
        return stream;
    }
    private static Bitmap decodeLegacy(Context c,Uri uri)throws IOException{
        int orientation=1;
        try(InputStream in=open(c,uri)){
            orientation=new ExifInterface(in).getAttributeInt(ExifInterface.TAG_ORIENTATION,1);
        }catch(IOException ignored){/* optional metadata */}
        BitmapFactory.Options opts=new BitmapFactory.Options();
        opts.inJustDecodeBounds=true;
        try(InputStream in=open(c,uri)){BitmapFactory.decodeStream(in,null,opts);}
        int edge=Math.max(opts.outWidth,opts.outHeight);
        if(edge<=0||edge>65535)throw new IOException();
        opts.inJustDecodeBounds=false;
        opts.inSampleSize=1;
        while(edge/opts.inSampleSize>2880)opts.inSampleSize*=2;
        Bitmap bitmap;
        try(InputStream in=open(c,uri)){bitmap=BitmapFactory.decodeStream(in,null,opts);}
        if(bitmap==null)throw new IOException();
        if(orientation<2||orientation>8)return bitmap;
        Matrix m=new Matrix();
        if(orientation==3||orientation==4)m.setRotate(180);
        if(orientation==5||orientation==6)m.setRotate(90);
        if(orientation==7||orientation==8)m.setRotate(270);
        if(orientation==2||orientation==4||orientation==5||orientation==7)m.postScale(-1,1);
        Bitmap rotated=Bitmap.createBitmap(bitmap,0,0,bitmap.getWidth(),bitmap.getHeight(),m,true);
        if(rotated!=bitmap)bitmap.recycle();
        return rotated;
    }

    private static byte[] jpeg(Bitmap source)throws IOException{
        // Fresh opaque raster removes metadata (including GPS), flattens alpha
        // on white and converts wide-gamut photos to sRGB before encoding.
        int w=source.getWidth(),h=source.getHeight(),edge=Math.max(w,h);
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        for(int limit:new int[]{1920,1440,1080}){
            Bitmap dst=Bitmap.createBitmap(scaled(w,edge,limit),scaled(h,edge,limit),Bitmap.Config.ARGB_8888);
            try{
                Canvas canvas=new Canvas(dst);
                canvas.drawColor(Color.WHITE);
                canvas.drawBitmap(source,null,new Rect(0,0,dst.getWidth(),dst.getHeight()),
                        new Paint(Paint.FILTER_BITMAP_FLAG));
                for(int quality:new int[]{90,80,68}){
                    out.reset();
                    if(!dst.compress(Bitmap.CompressFormat.JPEG,quality,out))throw new IOException();
                    if(out.size()>0&&out.size()<=PHOTO_LIMIT)return out.toByteArray();
                }
            }finally{dst.recycle();}
        }
        throw new IOException();
    }

    /** Delete the directory entry immediately. Even a process kill closes the
     * last descriptor and reclaims the recording; there is no orphaned clip. */
    static RandomAccessFile scratch(File cache)throws IOException{
        File path=File.createTempFile("day-voice-",".m4a",cache);
        RandomAccessFile temp=null;
        try{
            temp=new RandomAccessFile(path,"rw");
            if(!path.delete())throw new IOException();
            return temp;
        }catch(IOException|RuntimeException failed){
            if(temp!=null)temp.close();
            path.delete();
            throw failed;
        }
    }

    @SuppressWarnings("deprecation")
    private void record(Job j){
        Context app=activity.getApplicationContext();
        main.postDelayed(()->finish(j,"error","麦克风启动超时，请重试"),8000);
        audio.execute(()->{
            if(active!=j)return;
            try{
                j.file=scratch(app.getCacheDir());
                MediaRecorder m=j.recorder=Build.VERSION.SDK_INT>=31?new MediaRecorder(app):new MediaRecorder();
                m.setAudioSource(MediaRecorder.AudioSource.MIC);
                m.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
                m.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
                m.setAudioSamplingRate(44100);
                m.setAudioChannels(1);
                m.setAudioEncodingBitRate(96000);
                m.setMaxDuration(DayVoice.LIMIT_MS);
                m.setMaxFileSize(AUDIO_LIMIT);
                m.setOutputFile(j.file.getFD());
                m.setOnErrorListener((r,what,extra)->main.post(()->finish(j,"error","录音被中断，请重试")));
                m.setOnInfoListener((r,what,extra)->{
                    if(what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_DURATION_REACHED||
                       what==MediaRecorder.MEDIA_RECORDER_INFO_MAX_FILESIZE_REACHED)main.post(()->stop(j));
                });
                m.prepare();
                if(active!=j){release(j);return;}
                m.start();
                main.post(()->{
                    if(active!=j)return;
                    main.removeCallbacksAndMessages(null);
                    if(!hold.held()){finish(j,"cancel","");return;}
                    j.recording=true;
                    // Finalize before Android's hard ceiling, keeping time for the AAC tail.
                    main.postDelayed(()->stop(j),DayVoice.LIMIT_MS-400);
                    send(j.id,"recording",null,null,0,null);
                    if(Build.VERSION.SDK_INT>=29)main.postDelayed(()->checkInput(j),500);
                });
            }catch(IOException|RuntimeException unavailable){
                release(j);
                main.post(()->finish(j,"error","麦克风暂不可用。如有其他通话，请结束后再录音"));
            }
        });
    }

    // Android 10+ may start a recorder but silence *this* recording while
    // a call has priority. Check our recorder only, never inspect other apps.
    private static boolean silenced(Job j){
        if(Build.VERSION.SDK_INT<29||j.recorder==null)return false;
        try{
            android.media.AudioRecordingConfiguration own=j.recorder.getActiveRecordingConfiguration();
            return own!=null&&own.isClientSilenced();
        }catch(RuntimeException notReady){return false;}
    }
    private static final String MIC_BUSY="系统已将本次录音静音，请结束其他通话或检查麦克风权限";
    private void checkInput(Job j){
        if(active!=j||j.stopping||!j.recording)return;
        audio.execute(()->{
            if(active!=j)return;
            boolean muted=silenced(j);
            main.post(()->{
                if(active!=j||j.stopping)return;
                if(muted)finish(j,"error",MIC_BUSY);
                else main.postDelayed(()->checkInput(j),1000);
            });
        });
    }
    private void stop(Job j){
        if(active!=j||j.stopping||!j.recording)return;
        j.stopping=true;
        main.removeCallbacksAndMessages(null);
        send(j.id,"processing",null,null,0,null);
        main.postDelayed(()->finish(j,"error","录音处理超时，请重试"),10000);
        audio.execute(()->{
            try{
                if(active!=j)return;
                if(silenced(j)){
                    release(j);
                    main.post(()->finish(j,"error",MIC_BUSY));
                    return;
                }
                try{j.recorder.stop();}
                catch(RuntimeException ignored){/* The system may already have stopped at the cap. */}
                releaseMic(j);
                long length=j.file.length();
                if(length<=0||length>AUDIO_LIMIT)throw new IOException();
                // API 26 has release() but not AutoCloseable.close().
                @SuppressWarnings("resource") MediaMetadataRetriever meta=new MediaMetadataRetriever();
                int duration;
                try{
                    meta.setDataSource(j.file.getFD(),0,length);
                    duration=DayVoice.recordedSeconds(Long.parseLong(meta.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)));
                }finally{meta.release();}
                byte[] bytes=new byte[(int)length];
                j.file.seek(0);j.file.readFully(bytes);
                deliver(j,bytes,duration);
            }catch(IOException|RuntimeException bad){
                main.post(()->finish(j,"error","录音太短或未录制成功，请重试"));
            }finally{release(j);}
        });
    }

    private static void releaseMic(Job j){
        if(j.recorder==null)return;
        try{j.recorder.release();}catch(RuntimeException ignored){}
        j.recorder=null;
    }
    private static void release(Job j){
        releaseMic(j);
        if(j.file!=null){
            try{j.file.close();}catch(IOException ignored){}
            j.file=null;
        }
    }

    private void deliver(Job j,byte[] bytes,int duration){
        if(active!=j)return;
        String data=Base64.encodeToString(bytes,Base64.NO_WRAP);
        main.post(()->{
            if(active!=j)return;
            main.removeCallbacksAndMessages(null);
            chunk(j,data,0,duration);
        });
    }
    private void chunk(Job j,String data,int at,int duration){
        if(active!=j)return;
        if(at<data.length()){
            int end=Math.min(data.length(),at+CHUNK);
            send(j.id,"chunk",null,null,0,data.substring(at,end));
            main.postDelayed(()->chunk(j,data,end,duration),3);
        }else{
            active=null;
            send(j.id,"result",null,j.photo?"image/jpeg":"audio/mp4",duration,null);
        }
    }
    private void finish(Job j,String state,String message){
        if(active!=j)return;
        active=null;
        main.removeCallbacksAndMessages(null);
        if(!j.photo)audio.execute(()->release(j));
        send(j.id,state,message,null,0,null);
    }
    private void send(String id,String state,String text,String mime,int seconds,String data){
        if(destroyed)return;
        try{
            JSONObject event=new JSONObject().put("type","dayMedia").put("id",id).put("state",state);
            if(text!=null&&!text.isEmpty())event.put("text",text);
            if(mime!=null)event.put("mime",mime);
            if(seconds>0)event.put("duration",seconds);
            if(data!=null)event.put("data",data);
            activity.dayEvent(event.toString());
        }catch(JSONException ignored){}
    }
    void pause(){
        hold.clear();
        Job j=active;
        if(j!=null&&!prompting())finish(j,"cancel","");
    }
    void destroy(){
        destroyed=true;
        if(active!=null)finish(active,"cancel","");
        main.removeCallbacksAndMessages(null);
        pictures.shutdownNow();
        audio.shutdown();
    }
}
