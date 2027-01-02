package cn.twoplay.arcade;

import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.webrtc.EglBase;
import java.util.ArrayDeque;

/** One foreground media grant per accepted local room. Only the existing
 * encrypted room channel transports SDP and short-lived ICE credentials. */
final class RtcRoom {
    private final MainActivity activity;
    private final CallMedia calls;
    private Session current;
    private final Handler main=new Handler(Looper.getMainLooper());
    private static final long HANDOFF_MS=1200;
    private static final class Signal {
        final String op, payload;
        Signal(String op,String body){this.op=op;payload=body;}
    }

    static boolean supported(){
        // Production ships the 64-bit ARM library. The independent test
        // harness exercises the same engine on an x86_64 emulator.
        return Build.SUPPORTED_ABIS.length>0&&"arm64-v8a".equals(Build.SUPPORTED_ABIS[0]);
    }
    RtcRoom(MainActivity activity,CallMedia calls){this.activity=activity;this.calls=calls;}
    MusicLane musicLane(){
        return current!=null&&!current.closing&&current.engine!=null?current.engine.music:null;
    }
    boolean musicVideo(){return current!=null&&!current.closing&&current.window!=null;}
    boolean musicMeasuring(){return musicVideo()&&current.collect&&current.remoteVideo;}
    void musicSample(android.view.Surface s,int fps,int p95,int max){
        if(musicMeasuring())current.window.musicSample(s,fps,p95,max);
    }
    void musicSurface(android.view.Surface s,int w,int h){
        if(musicVideo())current.window.musicSurface(s,w,h);
        else if(s!=null)s.release();
    }
    void end(){
        Session s=current;current=null;
        if(s!=null)s.close();
    }
    void command(WebView web,String id,String op,String payload){
        Session s=current;
        try{
            if(op.equals("permit")){
                if(s!=null||!activity.visibleApp(web))return;
                Session preparing=current=new Session(web,id);
                if(new JSONObject(payload).optBoolean("arrival"))calls.prepareArrival(web);
                else calls.arm(web,true,true);
                calls.nativeGrant(web,ok->{
                    if(current!=preparing)return;
                    preparing.allowed=ok;
                    preparing.emit(ok?"permitted":"denied",new JSONObject());
                });
                return;
            }
            if(s==null||web!=s.web||!s.id.equals(id))return;
            if(op.equals("end")){end();return;}
            if(!s.allowed||!activity.trusted(web))return;
            if(op.equals("transfer")){
                // Always release native capture first. Authorization for the
                // web fallback is checked separately after async shutdown.
                if(!s.transfer){s.transfer=true;s.close();}
                return;
            }
            if(s.closing)return;
            if(!activity.visibleApp(web)){s.defer(op,payload);return;}
            // Drain older messages before handling a new visible command.
            if(!s.pending.isEmpty())s.resumePending();
            if(current==s&&!s.closing)s.apply(op,payload);
        }catch(JSONException|RuntimeException|LinkageError e){
            if(s!=null&&s==current){s.emit("failure",new JSONObject());s.close();}
        }
    }

    private final class Session implements RtcEngine.Listener {
        final WebView web;
        final String id;
        boolean allowed,started,closing,transfer,video=true,collect;
        EglBase egl;
        RtcWindow window;
        RtcEngine engine;
        Session(WebView web,String id){this.web=web;this.id=id;}
        // During an internal Activity switch there can be no focused window
        // for a few frames. Buffer only this already granted session, never a
        // permit. A real background or hangup calls end() and retires it.
        final ArrayDeque<Signal> pending=new ArrayDeque<>();
        final Runnable retry=this::resumePending;
        int chars;
        long until;
        void discard(){
            main.removeCallbacks(retry);
            pending.clear();chars=0;until=0;
        }
        void defer(String op,String payload)throws JSONException{
            // Preserve an explicit camera-off even if a transfer supersedes
            // the queue. Only apply() can re-enable it after a visible check.
            if("configure".equals(op)&&!new JSONObject(payload).optBoolean("video",true))video=false;
            switch(op){
                case "start":
                    if(!started&&!new JSONObject(payload).getJSONObject("options").optBoolean("video",true))
                        video=false;
                    break;
                case "offer":case "answer":case "ice":break;
                case "position":case "configure":
                    // Retain only the latest layout and mix, not every frame.
                    for(java.util.Iterator<Signal> it=pending.iterator();it.hasNext();){
                        Signal prior=it.next();
                        if(prior.op.equals(op)){chars-=prior.payload.length();it.remove();break;}
                    }
                    break;
                default:return;
            }
            if(pending.size()>=64 || chars+payload.length()>262144){
                emit("failure",new JSONObject());close();return;
            }
            pending.addLast(new Signal(op,payload));chars+=payload.length();
            if(until==0)resumePending();
        }
        void resumePending(){
            if(current!=this||!allowed||!activity.trusted(web)){discard();return;}
            main.removeCallbacks(retry);
            long now=SystemClock.elapsedRealtime();
            if(until!=0 && now>=until){
                // No automatic capture restart after expiry. Discarding an
                // old layout or ICE update needn't hang up a working call.
                discard();
                if(transfer||!started){
                    emit("denied",new JSONObject());
                    if(current==this)end();
                }
                return;
            }
            if(!activity.visibleApp(web)){
                if(until==0)until=now+HANDOFF_MS;
                main.postDelayed(retry,40);
                return;
            }
            until=0;
            if(transfer){
                boolean ok=calls.transfer(web,video);
                emit(ok?"transferred":"denied",new JSONObject());
                if(current==this)current=null;
                return;
            }
            try{
                while(!pending.isEmpty() && current==this && !closing){
                    Signal item=pending.removeFirst();
                    chars-=item.payload.length();
                    apply(item.op,item.payload);
                }
            }catch(JSONException|RuntimeException|LinkageError e){
                emit("failure",new JSONObject());close();
            }
        }
        void apply(String op,String payload)throws JSONException{
            JSONObject data=new JSONObject(payload);
            if(op.equals("start")){
                if(!started)start(data);
            }else if(engine!=null){
                switch(op){
                    case "ice":case "offer":case "answer":engine.signal(op,data);break;
                    case "configure":
                        if(!video&&data.optBoolean("video")&&!calls.allowResumeCamera(web)){
                            emit("blocked",new JSONObject());return;
                        }
                        options(data);engine.update(data);break;
                    case "position":window.layout(data);break;
                }
            }
        }
        void emit(String type,JSONObject body){
            if(current!=this||!activity.trusted(web))return;
            String data=body==null?"{}":body.toString();
            if(data.length()>65536)return;
            web.evaluateJavascript("window.__duoRtc&&window.__duoRtc("+JSONObject.quote(id)+","+
                JSONObject.quote(type)+",JSON.parse("+JSONObject.quote(data)+"))",null);
        }
        private boolean remoteVideo;
        void options(JSONObject data){
            boolean before=collect&&remoteVideo;
            video=data.optBoolean("video",true);
            collect=data.optBoolean("stats",false);
            remoteVideo=data.optBoolean("remoteVideo",false);
            if(window!=null)window.meter(collect);
            if(before!=(collect&&remoteVideo)){
                if(window!=null)window.resetMusicSample();
                activity.musicVideo();
            }
        }
        void start(JSONObject d)throws JSONException{
            started=true;
            JSONArray ice=d.getJSONArray("ice");
            String ip=Uri.parse(LocalSite.SAND_EXIT).getHost();
            if(ice.length()>2)throw new JSONException("servers");
            for(int i=0;i<ice.length();i++){
                JSONObject server=ice.getJSONObject(i);
                String url=server.getString("urls");
                if(!url.equals("stun:"+ip+":3478")&&!url.equals("turn:"+ip+":3478?transport=udp"))
                    throw new JSONException("address");
            }
            RtcEngine.initialize(activity);
            egl=EglBase.create();
            window=new RtcWindow(web,egl.getEglBaseContext());
            engine=new RtcEngine(activity,egl.getEglBaseContext(),window.local(),window.remote(),this);
            JSONObject opts=d.getJSONObject("options");
            options(opts);
            engine.start(d.getBoolean("caller"),ice,opts);
            activity.musicVideo();
        }
        @Override public void event(String type,JSONObject body){
            if(current!=this||closing)return;
            if("fastRemote".equals(type)){
                if(window!=null)window.preferRemoteLayer();
                return;
            }
            if("stats".equals(type)){
                if(!collect||body==null)return;
                try{
                    body.remove("cViewFps");
                    int fps=window.visibleFps();
                    if(fps>=0&&fps<=240){
                        body.put("cViewFps",fps);
                        if(window.viewMax>=0)body.put("cViewMax",window.viewMax);
                        if(window.viewP95>=0)body.put("cViewP95",window.viewP95);
                    }
                }catch(JSONException ignored){}
            }
            emit(type,body);
        }
        void close(){
            discard();
            closing=true;
            if(engine!=null)engine.close();else released();
        }
        @Override public void released(){
            discard();
            engine=null;closing=true;
            if(window!=null){window.dispose();window=null;}
            if(egl!=null){egl.release();egl=null;}
            activity.musicVideo();
            if(current==this&&transfer)resumePending();
        }
    }
}
