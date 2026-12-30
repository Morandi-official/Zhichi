package cn.twoplay.arcade;

import android.content.ComponentName;
import android.content.Context;
import android.graphics.Bitmap;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaController;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.SystemClock;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/**
 * This handset's private car player only. No shared-room lease, external media
 * sessions, URI loads, queue reads or catalogue playback. The view polls a
 * cached snapshot. Binder operations and small cover conversion run off both
 * the WebView bridge and main threads. Detaching never changes playback.
 */
final class CarMini {
    private static final AtomicLong revision=new AtomicLong();
    private static final long IDLE_MS=6000;
    private volatile Watch current;
    private long retryAt;

    synchronized String status(Context host,ComponentName component,IBinder life,BooleanSupplier allowed){
        long now=SystemClock.elapsedRealtime();
        if(current==null){
            if(now<retryAt)return "null";
            Watch w=new Watch(host.getApplicationContext(),component,life);
            current=w;
            w.io.post(()->w.open(allowed));
        }
        current.last=now;
        Frame frame=current.frame;
        return frame==null?"null":frame.json(now);
    }
    synchronized boolean control(String op,String track,long pos,Runnable rejected){
        Watch w=current;
        Frame f=w==null?null:w.frame;
        if(f==null||!f.item.key.equals(track)||!f.accepts(op,pos))return false;
        return w.io.post(()->{
            if(current==w&&!w.send(f.item,op,pos))rejected.run();
        });
    }
    synchronized void close(){
        retryAt=0;
        if(current!=null)drop(current,0);
    }
    private synchronized void drop(Watch w,long backoff){
        if(current!=w)return;
        current=null;
        retryAt=SystemClock.elapsedRealtime()+backoff;
        w.io.postAtFrontOfQueue(w::release);
    }

    private final class Watch extends MediaBrowser.ConnectionCallback {
        final Context app;
        final ComponentName component;
        final IBinder life;
        final HandlerThread thread=new HandlerThread("CarMini");
        final Handler io;
        volatile long last;
        volatile Frame frame;
        MediaBrowser browser;
        MediaController player;
        Item item;
        PlaybackState state;
        int request;
        final MediaController.Callback events=new MediaController.Callback(){
            @Override public void onSessionDestroyed(){drop(Watch.this,2500);}
            @Override public void onPlaybackStateChanged(PlaybackState value){
                if(current!=Watch.this)return;
                state=value;
                update();
            }
            @Override public void onMetadataChanged(MediaMetadata value){
                if(current!=Watch.this)return;
                item=Item.read(value,item);
                update();
            }
        };
        Watch(Context app,ComponentName component,IBinder life){
            this.app=app;this.component=component;this.life=life;
            thread.start();io=new Handler(thread.getLooper());
        }
        void open(BooleanSupplier allowed){
            if(current!=this)return;
            try{
                if(!allowed.getAsBoolean()||!life.pingBinder()){drop(this,10000);return;}
                browser=new MediaBrowser(app,component,this,null);
                browser.connect();
                io.postDelayed(this::check,IDLE_MS);
            }catch(RuntimeException unavailable){drop(this,5000);}
        }
        private void check(){
            if(current!=this)return;
            long wait=last+IDLE_MS-SystemClock.elapsedRealtime();
            if(wait<=0)drop(this,0);
            else if(player==null)drop(this,10000);
            else io.postDelayed(this::check,wait);
        }
        @Override public void onConnected(){
            if(current!=this)return;
            try{
                if(!browser.isConnected()||!"nm_root".equals(browser.getRoot())){drop(this,30000);return;}
                MediaController p=new MediaController(app,browser.getSessionToken());
                if(!app.getPackageName().equals(p.getPackageName())){drop(this,30000);return;}
                player=p;
                player.registerCallback(events,io);
                item=Item.read(player.getMetadata(),null);
                state=player.getPlaybackState();
                update();
            }catch(RuntimeException unavailable){drop(this,5000);}
        }
        @Override public void onConnectionSuspended(){drop(this,2500);}
        @Override public void onConnectionFailed(){drop(this,5000);}
        void update(){
            frame=item!=null&&Frame.active(state)?new Frame(item,state):null;
        }
        void readSession(){
            item=Item.read(player.getMetadata(),item);
            state=player.getPlaybackState();
            update();
        }
        void confirm(int id,String expected){
            // A remote service can miss a state callback during an Activity
            // handoff. Read its snapshot on this Binder worker only. Do not
            // send a second command, especially next/prev, to repair the UI.
            if(current!=this||player==null||request!=id||item==null||!item.key.equals(expected))return;
            try{readSession();}
            catch(RuntimeException unavailable){drop(this,2500);}
        }
        boolean send(Item expected,String op,long pos){
            if(current!=this||player==null||item==null||!item.key.equals(expected.key))return false;
            try{
                // Recheck before acting even if the UI has not seen the new
                // song yet. Do not turn a delayed pause into a toggle.
                readSession();
                if(current!=this||frame==null||!item.key.equals(expected.key)||!frame.accepts(op,pos))return false;
                MediaController.TransportControls c=player.getTransportControls();
                switch(op){
                    case "play":c.play();break;
                    case "pause":c.pause();break;
                    case "prev":c.skipToPrevious();break;
                    case "next":c.skipToNext();break;
                    case "seek":c.seekTo(pos);break;
                    default:return false;
                }
                int id=++request;
                String sent=item.key;
                io.postDelayed(()->confirm(id,sent),420);
                return true;
            }catch(RuntimeException unavailable){drop(this,2500);return false;}
        }
        void release(){
            try{if(player!=null)player.unregisterCallback(events);}catch(RuntimeException ignored){}
            try{if(browser!=null)browser.disconnect();}catch(RuntimeException ignored){}
            player=null;browser=null;item=null;state=null;frame=null;
            thread.quit();
        }
    }

    private static final class Item {
        final String id,key,title,artist;
        final Cover cover;
        final long duration;
        private Item(MediaMetadata m,Item old){
            id=m.getString(MediaMetadata.METADATA_KEY_MEDIA_ID);
            title=label(m,MediaMetadata.METADATA_KEY_TITLE,MediaMetadata.METADATA_KEY_DISPLAY_TITLE);
            artist=label(m,MediaMetadata.METADATA_KEY_ARTIST,MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE);
            long length=m.getLong(MediaMetadata.METADATA_KEY_DURATION);
            duration=length>0&&length<=86400000?length:0;
            // The car player publishes a partial track, then fills in the
            // artist, title or length. Keep a finger-down lease through that
            // update only for the same positive catalogue ID. A contradictory
            // value, URI or absent ID still requires a strict comparison.
            boolean identified=id!=null&&id.matches("[1-9][0-9]{0,18}")&&
                    (id.length()<19||id.compareTo("9223372036854775807")<=0);
            boolean same=old!=null&&java.util.Objects.equals(id,old.id)&&
                    (title.equals(old.title)||identified&&old.title.isEmpty())&&
                    (artist.equals(old.artist)||identified&&old.artist.isEmpty())&&
                    (duration==old.duration||identified&&old.duration==0);
            key=same?old.key:Long.toString(revision.incrementAndGet());
            cover=Cover.read(m,old==null?null:old.cover);
        }
        static Item read(MediaMetadata m,Item old){
            try{return m==null?null:new Item(m,old);}
            catch(RuntimeException unavailable){return null;}
        }
        private static String label(MediaMetadata m,String field,String fallback){
            String text=m.getString(field);
            if(text==null||text.trim().isEmpty())text=m.getString(fallback);
            if(text==null)return "";
            text=text.trim();
            return text.codePointCount(0,text.length())>160?text.substring(0,text.offsetByCodePoints(0,160)):text;
        }
    }

    // 6.2.81 can copy the last track's artwork into the new metadata, then
    // publish fresh artwork late and update unrelated fields repeatedly.
    // Compare bounded thumbnails rather than freezing art by catalogue ID.
    private static final class Cover {
        final Bitmap sample;
        final String data;
        Cover(Bitmap sample,String data){this.sample=sample;this.data=data;}
        static Cover read(MediaMetadata m,Cover old){
            try{
                Bitmap b=m.getBitmap(MediaMetadata.METADATA_KEY_ART);
                if(b==null)b=m.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART);
                if(b==null)b=m.getBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON);
                if(b==null||b.isRecycled())return null;
                int w=b.getWidth(),h=b.getHeight(),span=Math.max(w,h);
                if(span<1||span>8192)return null;
                Bitmap small=span<=144?b:Bitmap.createScaledBitmap(b,Math.max(1,144*w/span),Math.max(1,144*h/span),true);
                if(old!=null&&small.sameAs(old.sample)){
                    if(small!=b&&small!=old.sample)small.recycle();
                    return old;
                }
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                if(small.compress(Bitmap.CompressFormat.JPEG,81,bytes)&&bytes.size()<=24576)
                    return new Cover(small,"data:image/jpeg;base64,"+Base64.encodeToString(bytes.toByteArray(),Base64.NO_WRAP));
            }catch(RuntimeException unavailable){/* No URI fallback. */}
            return null;
        }
    }

    private static final class Frame {
        final Item item;
        final PlaybackState state;
        final boolean playing,paused;
        Frame(Item item,PlaybackState state){
            this.item=item;this.state=state;
            playing=state.getState()==PlaybackState.STATE_PLAYING;
            paused=state.getState()==PlaybackState.STATE_PAUSED;
        }
        static boolean active(PlaybackState s){
            if(s==null)return false;
            int mode=s.getState();
            return mode==PlaybackState.STATE_PLAYING||mode==PlaybackState.STATE_PAUSED||
                    mode==PlaybackState.STATE_BUFFERING||mode==PlaybackState.STATE_CONNECTING;
        }
        // 6.2.81 implements these five callbacks, but commonly leaves the
        // whole actions mask unset. Respect a non-empty mask when present.
        boolean accepts(String op,long pos){
            if(op==null||!"seek".equals(op)&&pos!=0)return false;
            long mask=state.getActions(),bit;
            switch(op){
                case "play":if(!paused)return false;bit=PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PLAY_PAUSE;break;
                case "pause":if(!playing)return false;bit=PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE;break;
                case "prev":bit=PlaybackState.ACTION_SKIP_TO_PREVIOUS;break;
                case "next":bit=PlaybackState.ACTION_SKIP_TO_NEXT;break;
                case "seek":if(!playing&&!paused||pos<0||pos>=item.duration||state.getPosition()<0)return false;bit=PlaybackState.ACTION_SEEK_TO;break;
                default:return false;
            }
            return mask==0||(mask&bit)!=0;
        }
        String json(long now){
            long pos=Math.max(0,state.getPosition()),updated=state.getLastPositionUpdateTime();
            float speed=state.getPlaybackSpeed();
            if(playing&&state.getPosition()>=0&&updated>0&&now>updated&&speed>0&&speed<=10)
                pos+=Math.round((now-updated)*speed);
            pos=item.duration>0?Math.min(item.duration,pos):0;
            try{
                return new JSONObject().put("track",item.key).put("title",item.title).put("artist",item.artist)
                        .put("cover",item.cover==null?"":item.cover.data).put("duration",item.duration).put("pos",pos)
                        .put("playing",playing).put("buffering",!playing&&!paused)
                        .put("canPlay",accepts("play",0)).put("canPause",accepts("pause",0))
                        .put("canPrev",accepts("prev",0)).put("canNext",accepts("next",0))
                        .put("canSeek",accepts("seek",0)).toString();
            }catch(Exception ignored){return "null";}
        }
    }
}
