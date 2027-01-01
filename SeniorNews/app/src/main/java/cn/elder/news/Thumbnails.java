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
    // Decoded previews have priority. Lend the unused part of the original
    // 4 MiB budget to compressed covers until the user opens an article.
    private static final CoverCache covers=new CoverCache(3*LIMIT);
    // A Story is immutable. Memoize only its own cover validation, never the
    // validity of a URL across different stories, authors or source types.
    private static final LruCache<Story,Boolean> permitted=new LruCache<Story,Boolean>(32){
        @Override protected Boolean create(Story story){return trusted(story,story.image);}
    };
    private static volatile File pictures;
    static void init(File dir){pictures=new File(dir,"pictures");}
    private static final LruCache<String,Bitmap> memory=new LruCache<String,Bitmap>(3*LIMIT){
        protected int sizeOf(String key,Bitmap value){return value.getByteCount();}
    };
    private static final LruCache<String,Long> failed=new LruCache<>(72);
    private static final Map<String,List<Target>> waiting=new HashMap<>();
    private static final int PARALLEL=2, MAX_WAITING=16;
    private static final ExecutorService workers=Executors.newFixedThreadPool(PARALLEL);
    // UI thread only. Keep unfinished requests bounded even through a long fling.
    private static final Deque<Story> queued=new ArrayDeque<>();
    private static int running;
    private static final Handler ui=new Handler(Looper.getMainLooper());
    private static final class Target extends WeakReference<TextView>{
        final Story story;
        final int side;
        Target(TextView view,Story story,int side){super(view);this.story=story;this.side=side;}
        void done(Bitmap bitmap){
            TextView v=get();
            if(v==null||v.getTag()!=story||bitmap==null)return;
            Picture picture=new Picture(bitmap);
            picture.setBounds(0,0,side,Math.round(side*0.91f));
            v.setCompoundDrawables(null,null,picture,null);
        }
    }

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
        Drawable old=title.getCompoundDrawables()[2];
        if(title.getTag()==item&&old instanceof Picture&&old.getBounds().width()==side
                &&title.getCompoundDrawablePadding()==gap)return;
        title.setTag(item);
        if(!item.image.isEmpty()){
            if(title.getCompoundDrawablePadding()!=gap)title.setCompoundDrawablePadding(gap);
            if(request(item,new Target(title,item,side)))return;
        }
        if(old!=null)title.setCompoundDrawables(null,null,null,null);
    }
    // True only if the picture was installed synchronously. Avoid clearing it
    // first and triggering a second layout of an already cached story.
    private static boolean request(Story s,Target callback){
        String url=s.image;
        if(!permitted.get(s))return false;
        Bitmap existing=memory.get(url);
        if(existing!=null){if(callback!=null)callback.done(existing);return true;}
        Long last=failed.get(url);
        if(last!=null&&SystemClock.elapsedRealtime()-last<60000)return false;
        List<Target> callbacks=waiting.get(url);
        if(callbacks!=null){
            if(callback==null)return false;
            // A list may bind the same row repeatedly while its preview loads.
            TextView row=callback.get();
            callbacks.removeIf(t->{
                TextView v=t.get();
                return v==null||v==row||v.getTag()!=t.story;
            });
            callbacks.add(callback);
            if(queued.removeIf(item->url.equals(item.image)))queued.addFirst(s);
            return false;
        }
        callbacks=new ArrayList<>();
        if(callback!=null)callbacks.add(callback);
        if(queued.size()>=MAX_WAITING){
            if(callback==null)return false;
            waiting.remove(queued.removeLast().image);
        }
        waiting.put(url,callbacks);
        if(callback==null)queued.addLast(s);else queued.addFirst(s);
        pump();
        return false;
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
                    List<Target> listeners=waiting.remove(url);
                    if(photo!=null){
                        memory.put(url,photo);
                        covers.resize(Math.min(3*LIMIT,LARGE-memory.size()));
                    }else failed.put(url,SystemClock.elapsedRealtime());
                    for(Target listener:listeners)listener.done(photo);
                    pump();
                });
            });
        }
    }
    static Bitmap load(Story s)throws IOException{
        if(s.image.isEmpty()||!trusted(s,s.image))return null;
        int max=Headlines.full(s)?LARGE:LIMIT;
        // Never read or persist video covers on disk.
        return image(Clips.video(s)?null:pictures,s,s.image,520,max,false);
    }
    private static byte[] download(String url,int max)throws IOException{
        HttpsURLConnection c=(HttpsURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(4500);c.setReadTimeout(5500);
        c.setRequestProperty("Accept","image/jpeg, image/png, image/webp");
        try{
            if(c.getResponseCode()!=200)return null;
            long length=c.getContentLengthLong();
            if(length>max||length==0)return null;
            String type=c.getContentType();
            if(type==null||!type.toLowerCase(Locale.ROOT).matches("image/(jpe?g|png|webp)(;.*)?"))return null;
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                // Known sizes need no growing temporary buffer or final copy.
                if(length>0){
                    byte[] bytes=new byte[(int)length];
                    new DataInputStream(in).readFully(bytes);
                    return in.read()==-1?bytes:null;
                }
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
    static Future<?> page(File dir,Story story,Article.Photo photo,java.util.function.Consumer<Bitmap> complete){
        return pages.submit(()->{
            Bitmap result=null;
            try{
                if(trusted(story,photo.url))result=image(dir,story,photo.url,1536,LARGE,true);
            }catch(IOException|RuntimeException ignored){}
            Bitmap delivered=result;
            ui.post(()->complete.accept(delivered));
        });
    }
    // Both callers validate the source and URL before any disk or memory hit.
    private static Bitmap image(File dir,Story story,String url,int edge,int max,boolean article)throws IOException{
        File cache=null;
        if(dir!=null){
            String path=url.split("[?]",2)[0];
            cache=new File(dir,UUID.nameUUIDFromBytes(path.getBytes("UTF-8"))+".pic");
            if(cache.isFile()&&cache.length()<=max){
                try{
                    Bitmap hit=decode(java.nio.file.Files.readAllBytes(cache.toPath()),edge,max);
                    if(hit!=null){
                        if(article)cache.setLastModified(System.currentTimeMillis());
                        return hit;
                    }
                }catch(IOException ignored){/* A concurrent trim can remove the file. */}
            }
        }
        boolean cover=url.equals(story.image)&&(Headlines.full(story)||Community.post(story));
        byte[] bytes=cover?covers.get(url,max,()->download(url,max)):download(url,max);
        if(bytes==null)return null;
        Bitmap result=decode(bytes,edge,max);
        if(result==null){
            if(cover)covers.reject(url,bytes);
        }else if(article&&cache!=null)store(dir,cache,bytes);
        return result;
    }
    private static synchronized void store(File dir,File target,byte[] bytes){
        dir.mkdirs();
        AtomicFile file=new AtomicFile(target);
        FileOutputStream out=null;
        try{out=file.startWrite();out.write(bytes);file.finishWrite(out);}
        catch(IOException e){if(out!=null)file.failWrite(out);}
        File[] all=dir.listFiles((d,n)->n.endsWith(".pic"));if(all==null)return;
        long total=0;
        for(File f:all)total+=f.length();
        if(total<=48L*LIMIT)return;
        // Reclaim room for another large photo. Avoid a full sort on every save.
        Arrays.sort(all,Comparator.comparingLong(File::lastModified));
        for(File f:all){
            if(total<=44L*LIMIT)break;
            if(target.equals(f))continue;
            long length=f.length();
            if(f.delete())total-=length;
        }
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
