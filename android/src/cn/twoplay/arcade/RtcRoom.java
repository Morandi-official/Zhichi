package cn.twoplay.arcade;

import android.net.Uri;
import android.os.Build;
import android.webkit.WebView;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.webrtc.EglBase;

/** One foreground media grant per accepted local room. Only the existing
 * encrypted room channel transports SDP and short-lived ICE credentials. */
final class RtcRoom {
    private final MainActivity activity;
    private final CallMedia calls;
    private Session current;

    static boolean supported(){
        // Production ships the 64-bit ARM library. The independent test
        // harness exercises the same engine on an x86_64 emulator.
        return Build.SUPPORTED_ABIS.length>0&&"arm64-v8a".equals(Build.SUPPORTED_ABIS[0]);
    }
    RtcRoom(MainActivity activity,CallMedia calls){this.activity=activity;this.calls=calls;}
    boolean musicVideo(){return current!=null&&!current.closing&&current.window!=null;}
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
            if(!s.allowed||!activity.visibleApp(web))return;
            JSONObject data=new JSONObject(payload);
            if(op.equals("transfer")){
                if(s.transfer)return;
                s.transfer=true;
                s.close();
                return;
            }
            if(s.closing)return;
            if(op.equals("start")){
                if(!s.started)s.start(data);
            }else if(s.engine!=null){
                switch(op){
                    case "ice":case "offer":case "answer":
                        s.engine.signal(op,data);break;
                    case "configure":
                        if(!s.video&&data.optBoolean("video")&&!calls.allowResumeCamera(web)){
                            s.emit("blocked",new JSONObject());return;
                        }
                        s.options(data);
                        s.engine.update(data);break;
                    case "position":
                        s.window.layout(data);break;
                    default:break;
                }
            }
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
        void emit(String type,JSONObject body){
            if(current!=this||!activity.trusted(web))return;
            String data=body==null?"{}":body.toString();
            if(data.length()>65536)return;
            web.evaluateJavascript("window.__duoRtc&&window.__duoRtc("+JSONObject.quote(id)+","+
                JSONObject.quote(type)+",JSON.parse("+JSONObject.quote(data)+"))",null);
        }
        void options(JSONObject data){
            video=data.optBoolean("video",true);
            collect=data.optBoolean("stats",false);
            if(window!=null)window.meter(collect);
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
            if("stats".equals(type)){
                if(!collect||body==null)return;
                try{
                    body.remove("cViewFps");
                    int fps=window.visibleFps();
                    if(fps>=0&&fps<=240)body.put("cViewFps",fps);
                }catch(JSONException ignored){}
            }
            emit(type,body);
        }
        void close(){
            closing=true;
            if(engine!=null)engine.close();else released();
        }
        @Override public void released(){
            engine=null;closing=true;
            if(window!=null){window.dispose();window=null;}
            if(egl!=null){egl.release();egl=null;}
            activity.musicVideo();
            if(current==this&&transfer){
                // A one-time hand-off to the existing fallback. Never keep
                // both camera clients or both audio devices open at once.
                boolean ok=calls.transfer(web,video);
                emit(ok?"transferred":"denied",new JSONObject());
                current=null;
            }
        }
    }
}
