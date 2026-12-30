package cn.elder.news;

import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.os.*;
import android.util.*;
import android.widget.TextView;
import java.io.*;
import java.lang.ref.WeakReference;
import java.net.URL;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.HttpsURLConnection;

/** Small, non-clickable editorial previews. All decoding and network I/O run off the UI thread. */
final class Thumbnails {
    private static final int LIMIT=1024*1024;
    private static final int LARGE=4*LIMIT;
    private static final ExecutorService pages=Executors.newFixedThreadPool(2);
    private static boolean trusted(Story s,String url){
        return Clips.video(s)?Clips.imageUrl(url):Headlines.full(s)?LongRead.imageUrl(url):(Paper.hot(s)||Community.post(s))?Toutiao.imageUrl(url):Feeds.imageUrl(url);
    }
    private static final LruCache<String,Bitmap> memory=new LruCache<String,Bitmap>(4*1024*1024){
        protected int sizeOf(String key,Bitmap value){return value.getByteCount();}
    };
    private static final LruCache<String,Long> failed=new LruCache<>(72);
    private static final Map<String,List<Consumer>> waiting=new HashMap<>();
    private static final int PARALLEL=2, MAX_WAITING=16;
    private static final ExecutorService workers=Executors.newFixedThreadPool(PARALLEL);
    // UI thread only. Keep unfinished requests bounded even through a long fling.
    private static final Deque<Story> queued=new ArrayDeque<>();
    private static int running;
    private static final Handler ui=new Handler(Looper.getMainLooper());
    private interface Consumer{void done(Bitmap value);}

    static void preload(List<Story> stories){
        int left=5;
        for(Story s:stories){
            if(s.image.isEmpty())continue;
            request(s,null);
            if(--left==0)break;
        }
    }
    static boolean ready(Story s){return !s.image.isEmpty()&&memory.get(s.image)!=null;}
    static void bind(TextView title,Story item,int side,int gap){
        title.setTag(item);
        title.setCompoundDrawables(null,null,null,null);
        if(item.image.isEmpty())return;
        title.setCompoundDrawablePadding(gap);
        WeakReference<TextView> ref=new WeakReference<>(title);
        request(item,bitmap->{
            TextView v=ref.get();
            if(v==null||v.getTag()!=item)return;
            if(bitmap==null){v.setCompoundDrawables(null,null,null,null);return;}
            Picture picture=new Picture(bitmap);
            picture.setBounds(0,0,side,Math.round(side*0.91f));
            v.setCompoundDrawables(null,null,picture,null);
        });
    }
    // UI thread only. A recycled view cannot accidentally paint an earlier story.
    private static void request(Story s,Consumer callback){
        String url=s.image;
        if(!trusted(s,url))return;
        Bitmap existing=memory.get(url);
        if(existing!=null){if(callback!=null)callback.done(existing);return;}
        Long last=failed.get(url);
        if(last!=null&&SystemClock.elapsedRealtime()-last<60000)return;
        List<Consumer> callbacks=waiting.get(url);
        if(callbacks!=null){
            if(callback==null)return;
            callbacks.add(callback);
            // A preloaded row that just became visible takes priority.
            if(queued.removeIf(item->url.equals(item.image)))queued.addFirst(s);
            return;
        }
        callbacks=new ArrayList<>();
        if(callback!=null)callbacks.add(callback);
        if(queued.size()>=MAX_WAITING){
            if(callback==null)return;
            waiting.remove(queued.removeLast().image);
        }
        waiting.put(url,callbacks);
        if(callback==null)queued.addLast(s);else queued.addFirst(s);
        pump();
    }
    private static void pump(){
        while(running<PARALLEL&&!queued.isEmpty()){
            Story s=queued.removeFirst();
            String url=s.image;
            running++;
            workers.execute(()->{
                Bitmap decoded=null;
                try{decoded=load(s);}catch(IOException|RuntimeException ignored){}
                Bitmap photo=decoded;
                ui.post(()->{
                    running--;
                    List<Consumer> listeners=waiting.remove(url);
                    if(photo!=null)memory.put(url,photo);else failed.put(url,SystemClock.elapsedRealtime());
                    for(Consumer listener:listeners)listener.done(photo);
                    pump();
                });
            });
        }
    }
    static Bitmap load(Story s)throws IOException{
        if(s.image.isEmpty()||!trusted(s,s.image))return null;
        byte[] data=download(s.image,Headlines.full(s)?LARGE:LIMIT);
        return data==null?null:decode(data,520,Headlines.full(s)?LARGE:LIMIT);
    }
    private static byte[] download(String url,int max)throws IOException{
        HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(4500);c.setReadTimeout(5500);
        c.setRequestProperty("Accept","image/jpeg, image/png, image/webp");
        try{
            if(c.getResponseCode()!=200||c.getContentLengthLong()>max)return null;
            String type=c.getContentType();
            if(type==null||!type.toLowerCase(Locale.ROOT).matches("image/(jpe?g|png|webp)(;.*)?"))return null;
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(out.size()+n>max)return null;
                    out.write(buf,0,n);
                }
                return out.toByteArray();
            }
        }finally{c.disconnect();}
    }
    static Bitmap decode(byte[] bytes){return decode(bytes,520,LIMIT);}
    private static Bitmap decode(byte[] bytes,int edge,int max){
        if(bytes.length==0||bytes.length>max)return null;
        BitmapFactory.Options o=new BitmapFactory.Options();o.inJustDecodeBounds=true;
        BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
        int w=o.outWidth,h=o.outHeight;
        if(w<100||h<80||w>6144||h>6144||(long)w*h>22000000||w>h*3||h>w*3)return null;
        if(!("image/jpeg".equals(o.outMimeType)||"image/png".equals(o.outMimeType)||"image/webp".equals(o.outMimeType)))return null;
        o.inJustDecodeBounds=false;o.inSampleSize=1;o.inPreferredConfig=Bitmap.Config.RGB_565;
        while(Math.max(w,h)/o.inSampleSize>edge)o.inSampleSize*=2;
        return BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
    }
    // Load original aspect-ratio pictures only near the visible part of an article.
    static void page(File dir,Story story,Article.Photo photo,java.util.function.Consumer<Bitmap> complete){
        pages.execute(()->{
            Bitmap result=null;
            try{
                if(trusted(story,photo.url)){
                    String path=photo.url.split("[?]",2)[0];
                    File cache=new File(dir,java.util.UUID.nameUUIDFromBytes(path.getBytes("UTF-8")).toString()+".pic");
                    if(cache.isFile()&&cache.length()<=LARGE){
                        result=decode(java.nio.file.Files.readAllBytes(cache.toPath()),1536,LARGE);
                        if(result!=null)cache.setLastModified(System.currentTimeMillis());
                    }
                    if(result==null){
                        byte[] bytes=download(photo.url,LARGE);
                        if(bytes!=null)result=decode(bytes,1536,LARGE);
                        if(result!=null)store(dir,cache,bytes);
                    }
                }
            }catch(IOException|RuntimeException ignored){}
            Bitmap delivered=result;
            ui.post(()->complete.accept(delivered));
        });
    }
    private static synchronized void store(File dir,File target,byte[] bytes){
        dir.mkdirs();
        AtomicFile file=new AtomicFile(target);
        FileOutputStream out=null;
        try{out=file.startWrite();out.write(bytes);file.finishWrite(out);}
        catch(IOException e){if(out!=null)file.failWrite(out);}
        File[] all=dir.listFiles((d,n)->n.endsWith(".pic"));if(all==null)return;
        Arrays.sort(all,(a,b)->Long.compare(b.lastModified(),a.lastModified()));
        long total=0;
        for(File f:all)if((total+=f.length())>48L*LIMIT)f.delete();
    }
    private static final class Picture extends Drawable {
        private final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        private final Bitmap bitmap;
        private final BitmapShader shader;
        private final RectF area=new RectF();
        Picture(Bitmap b){
            bitmap=b;
            shader=new BitmapShader(b,Shader.TileMode.CLAMP,Shader.TileMode.CLAMP);
            paint.setShader(shader);
        }
        @Override protected void onBoundsChange(Rect r){
            area.set(r);
            float scale=Math.max(r.width()/(float)bitmap.getWidth(),r.height()/(float)bitmap.getHeight());
            Matrix m=new Matrix();m.setScale(scale,scale);
            m.postTranslate(r.left+(r.width()-bitmap.getWidth()*scale)*.5f,r.top+(r.height()-bitmap.getHeight()*scale)*.4f);
            shader.setLocalMatrix(m);
        }
        @Override public void draw(Canvas c){
            float radius=area.width()*.105f;
            c.drawRoundRect(area,radius,radius,paint);
        }
        @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
        @Override public void setAlpha(int alpha){paint.setAlpha(alpha);invalidateSelf();}
        @Override public void setColorFilter(ColorFilter f){paint.setColorFilter(f);invalidateSelf();}
    }
}
