"""Deterministic local-player bridge tests. No car APK, media, network, or account."""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import os

root = Path('android/src/cn/twoplay/arcade')
mini = (root / 'CarMini.java').read_text()
session = (root / 'CarSession.java').read_text()
methods = session[session.index('    private static volatile IBinder openedProcess;'):session.index('    private static final String EXTRA=')]
code = r'''
import java.util.*;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.BooleanSupplier;
class SystemClock {
    static long now=120000;
    static long elapsedRealtime(){return now;}
}
class IBinder {
    boolean live=true;
    boolean isBinderAlive(){return live;}
    boolean pingBinder(){assert Handler.working;return live;}
}
class Context {
    String getPackageName(){return "test.arcade";}
    Context getApplicationContext(){return this;}
}
class ComponentName {
    ComponentName(String pkg,String name){assert pkg.equals("test.arcade")&&name.equals("ownService");}
}
class HandlerThread {
    HandlerThread(String name){}
    void start(){}
    HandlerThread getLooper(){return this;}
    void quit(){assert Handler.working;}
}
class Handler {
    static boolean working;
    static final ArrayDeque<Runnable> queue=new ArrayDeque<>();
    static Runnable delayed,readBack;
    Handler(HandlerThread thread){}
    void postDelayed(Runnable r,long delay){assert delay>0;if(delay==420)readBack=r;else delayed=r;}
    boolean post(Runnable r){queue.addLast(r);return true;}
    void postAtFrontOfQueue(Runnable r){queue.addFirst(r);}
    static void flush(){
        working=true;
        try{while(!queue.isEmpty())queue.removeFirst().run();}finally{working=false;}
    }
    static void fire(){queue.addLast(delayed);flush();}
    static void confirm(){queue.addLast(readBack);readBack=null;flush();}
}
class MediaBrowser {
    static MediaBrowser last;
    static int instances;
    static class ConnectionCallback {
        void onConnected(){}
        void onConnectionSuspended(){}
        void onConnectionFailed(){}
    }
    ConnectionCallback cb;
    MediaController player=new MediaController();
    String root="nm_root";
    boolean closed;
    MediaBrowser(Context app,ComponentName component,ConnectionCallback cb,Object unused){
        assert Handler.working;instances++;last=this;this.cb=cb;
    }
    void connect(){}
    void connected(){Handler.queue.addLast(cb::onConnected);Handler.flush();}
    void disconnect(){assert Handler.working;closed=true;}
    boolean isConnected(){return !closed;}
    String getRoot(){return root;}
    MediaBrowser getSessionToken(){return this;}
}
class MediaController {
    static class Callback {
        void onSessionDestroyed(){}
        void onPlaybackStateChanged(PlaybackState s){}
        void onMetadataChanged(MediaMetadata m){}
    }
    static class TransportControls {
        final List<String> requests=new ArrayList<>();
        void play(){requests.add("play");}
        void pause(){requests.add("pause");}
        void skipToPrevious(){requests.add("prev");}
        void skipToNext(){requests.add("next");}
        void seekTo(long pos){requests.add("seek:"+pos);}
    }
    String pkg="test.arcade";
    final TransportControls controls=new TransportControls();
    Callback listener;
    int reads;
    boolean unregistered;
    MediaMetadata m;
    PlaybackState s;
    MediaController(){}
    MediaController(Context c,MediaBrowser token){pkg=token.player.pkg;token.player=this;}
    String getPackageName(){return pkg;}
    void registerCallback(Callback c,Handler io){listener=c;}
    void unregisterCallback(Callback c){assert listener==c;unregistered=true;}
    PlaybackState getPlaybackState(){assert Handler.working;return s;}
    MediaMetadata getMetadata(){assert Handler.working;reads++;return m;}
    TransportControls getTransportControls(){assert Handler.working;return controls;}
    void publish(MediaMetadata data,PlaybackState state){
        m=data;s=state;
        Handler.queue.addLast(()->{listener.onMetadataChanged(data);listener.onPlaybackStateChanged(state);});
        Handler.flush();
    }
}
class MediaMetadata {
    static final String METADATA_KEY_MEDIA_ID="id",METADATA_KEY_TITLE="title",METADATA_KEY_ARTIST="artist",
            METADATA_KEY_DISPLAY_SUBTITLE="subtitle",METADATA_KEY_DISPLAY_TITLE="name",METADATA_KEY_DURATION="duration",
            METADATA_KEY_ART="art",METADATA_KEY_ALBUM_ART="album",METADATA_KEY_DISPLAY_ICON="icon";
    final Map<String,String> text=new HashMap<>();
    long length=90000;
    Bitmap art;
    MediaMetadata(String label){
        text.put("id","private://identifier");
        text.put("title",label);text.put("subtitle","作者");
        text.put("uri","https://invalid.invalid/");
    }
    String getString(String key){return text.get(key);}
    long getLong(String key){assert key.equals("duration");return length;}
    Bitmap getBitmap(String key){return key.equals("album")?art:null;}
}
class PlaybackState {
    static final int STATE_PLAYING=3,STATE_PAUSED=2,STATE_BUFFERING=6,STATE_CONNECTING=8;
    static final long ACTION_PLAY=4,ACTION_PAUSE=2,ACTION_SKIP_TO_PREVIOUS=16,ACTION_SKIP_TO_NEXT=32,ACTION_SEEK_TO=256;
    static final long ACTION_PLAY_PAUSE=512;
    final int state;
    long actions,updated=SystemClock.now;
    PlaybackState(int state){this.state=state;}
    int getState(){return state;}
    long getActions(){return actions;}
    long getPosition(){return 5000;}
    long getLastPositionUpdateTime(){return updated;}
    float getPlaybackSpeed(){return 1.5f;}
}
class Bitmap {
    enum CompressFormat {JPEG}
    static int encoded;
    boolean recycled;
    int w,h,color;
    Bitmap(int w,int h){this.w=w;this.h=h;}
    int getWidth(){return w;}
    int getHeight(){return h;}
    static Bitmap createScaledBitmap(Bitmap input,int w,int h,boolean filter){
        Bitmap b=new Bitmap(w,h);b.color=input.color;return b;
    }
    boolean sameAs(Bitmap b){return !b.recycled&&color==b.color&&w==b.w&&h==b.h;}
    boolean compress(CompressFormat f,int quality,ByteArrayOutputStream out){
        assert Handler.working&&w==144&&h==72;encoded++;out.write(1);return true;
    }
    boolean isRecycled(){return recycled;}
    void recycle(){recycled=true;}
}
class Base64 {
    static final int NO_WRAP=0;
    static String encodeToString(byte[] bytes,int flags){return "AQ==";}
}
class JSONObject {
    final StringJoiner fields=new StringJoiner(",","{","}");
    static String quote(Object v){return "\""+v+"\"";}
    JSONObject put(String key,Object v){
        fields.add(quote(key)+":"+(v instanceof String?quote(v):v));return this;
    }
    public String toString(){return fields.toString();}
}
''' + mini[mini.index('final class CarMini {'):] + r'''
class Test {
    final Context host=new Context();
    final String pkg=host.getPackageName(),BROWSER="ownService";
    boolean present,permission;
    boolean allowed(){assert Handler.working;return permission;}
''' + methods + r'''
    int failures;
    boolean miniControl(String op,String track,long pos){
        return miniControl(op,track,pos,()->failures++);
    }
    MediaBrowser open(){
        miniClose();Handler.flush();
        assert miniStatus().equals("null");Handler.flush();
        return MediaBrowser.last;
    }
    void check(){
        assert miniStatus().equals("null");
        openedProcess=new IBinder();open();assert MediaBrowser.instances==0;
        permission=true;present=true;open();assert MediaBrowser.instances==0;
        present=false;
        MediaBrowser b=open();b.root="noPermissions";b.connected();assert b.closed;
        b=open();b.player.pkg="wrong";b.connected();assert b.closed;
        b=open();b.connected();
        MediaController p=b.player;
        assert miniStatus().equals("null");
        MediaMetadata a=new MediaMetadata("风");
        PlaybackState playing=new PlaybackState(3);
        p.publish(a,playing);
        SystemClock.now+=1000;
        String first=miniStatus();
        assert first.contains("\"pos\":6500")&&first.contains("\"artist\":\"作者\"")&&first.contains("\"title\":\"风\"");
        assert !first.contains("private")&&!first.contains("invalid")&&!first.contains("data:image");
        assert first.contains("\"track\":\"1\"")&&first.contains("\"canSeek\":true");
        a.art=new Bitmap(960,480);p.publish(a,playing);p.publish(a,playing);
        for(int i=0;i<25;i++)assert miniStatus().contains("data:image/jpeg;base64,AQ==");
        assert Bitmap.encoded==1&&!a.art.recycled&&p.reads==1;
        assert !miniControl("play","1",0)&&!miniControl("load","1",0)&&!miniControl("next","1",4);
        assert !miniControl("seek","1",-1)&&!miniControl("seek","1",90000)&&!miniControl("next","other",0);
        assert miniControl("seek","1",22500)&&miniControl("pause","1",0);
        assert p.controls.requests.isEmpty();
        Handler.flush();
        p.publish(a,new PlaybackState(2));SystemClock.now+=1000;
        assert miniStatus().contains("\"pos\":5000")&&miniControl("play","1",0);
        assert miniControl("prev","1",0)&&miniControl("next","1",0);Handler.flush();
        assert p.controls.requests.equals(Arrays.asList("seek:22500","pause","play","prev","next"));
        assert Bitmap.encoded==1;
        a.art.color=42;p.publish(a,playing);
        assert Bitmap.encoded==2&&miniStatus().contains("\"track\":\"1\"");
        playing.actions=PlaybackState.ACTION_PAUSE;
        p.publish(a,playing);
        assert !miniControl("seek","1",100)&&!miniControl("next","1",0)&&miniStatus().contains("\"canPause\":true");
        // A track change already reached the service but its callback is still queued.
        assert miniControl("pause","1",0);
        p.m=new MediaMetadata("海");Handler.flush();
        assert failures==1&&p.controls.requests.size()==5&&!miniControl("pause","1",0);
        assert miniStatus().contains("\"track\":\"2\"")&&!miniStatus().contains("data:image");
        p.m.length=0;p.publish(p.m,new PlaybackState(6));
        assert miniStatus().contains("\"buffering\":true")&&miniStatus().contains("\"canSeek\":false");
        assert miniStatus().contains("\"canNext\":true")&&miniStatus().contains("\"canPlay\":false");
        p.publish(p.m,new PlaybackState(1));assert miniStatus().equals("null");
        p.publish(a,new PlaybackState(3));
        assert miniControl("next","4",0);
        miniClose();Handler.flush();
        assert b.closed&&p.unregistered&&p.controls.requests.size()==5;
        MediaBrowser fresh=open();fresh.connected();fresh.player.publish(a,new PlaybackState(3));
        p.listener.onSessionDestroyed();p.publish(new MediaMetadata("obsolete"),playing);b.cb.onConnectionFailed();
        assert !fresh.closed&&!miniStatus().contains("obsolete");
        SystemClock.now+=6001;Handler.fire();assert fresh.closed;
        b=open();b.connected();b.player.publish(a,playing);
        openedProcess.live=false;
        assert miniStatus().equals("null");Handler.flush();assert b.closed&&b.player.controls.requests.isEmpty();
        openedProcess=new IBinder();
        b=open();b.connected();p=b.player;
        // A title/artist may only become available between DOWN and UP.
        MediaMetadata partial=new MediaMetadata("");
        partial.text.put("id","100101");partial.text.remove("subtitle");partial.length=0;
        playing.actions=0;p.publish(partial,playing);
        String initial=miniStatus().split("\"track\":\"")[1].split("\"")[0];
        MediaMetadata complete=new MediaMetadata("新歌");complete.text.put("id","100101");
        p.publish(complete,playing);
        assert miniControl("pause",initial,0);Handler.flush();
        // No callback from the service. The delayed read recovers the real
        // state and must not send a second command. An unrelated artwork
        // update should not cancel a read of the same track.
        complete.art=new Bitmap(480,240);
        Handler.queue.addLast(()->MediaBrowser.last.player.listener.onMetadataChanged(complete));Handler.flush();
        p.s=new PlaybackState(2);p.s.actions=PlaybackState.ACTION_PLAY_PAUSE;
        Handler.confirm();
        assert miniStatus().contains("\"canPlay\":true")&&miniStatus().contains("\"playing\":false");
        assert !miniControl("next",initial,0)&&miniControl("play",initial,0);
        Handler.flush();
        assert p.controls.requests.equals(Arrays.asList("pause","play"));
        complete.text.put("id","100102");p.publish(complete,playing);
        assert !miniControl("pause",initial,0);
        miniClose();Handler.flush();Handler.confirm();
        assert failures==1&&b.closed&&p.controls.requests.size()==2;
    }
    public static void main(String[] args){
        new Test().check();
        System.out.println("PASS local-only controls, artwork, elapsed time, command masks, seek bounds, stale requests, process exit, idle teardown");
    }
}
'''
ecj = Path(os.environ.get('ECJ', 'tools/ecj.jar')).resolve(strict=True)
with TemporaryDirectory() as tmp:
    java = Path(tmp) / 'Test.java'
    java.write_text(code)
    run(['java','-Xmx160m','-jar',ecj,'-source','8','-target','8','-encoding','UTF-8','-proc:none','-d',tmp,java],check=True)
    run(['java','-ea','-cp',tmp,'Test'],check=True)
