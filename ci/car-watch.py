"""Disposable AVD only. No credentials, account data, audio, titles or images in logs."""
from pathlib import Path
import os
def instrument(folder):
    assert os.environ['MEDIA_CASE']=='car' and Path('private/host.txt').read_text()=='127.0.0.1:29443'
    app=folder/'MainActivity.java'
    def hook(p,mark,ins):
        s=p.read_text()
        assert s.count(mark)==1,mark
        p.write_text(s.replace(mark,mark+ins))
    def log(tag):return 'android.util.Log.i("MotionQA","CS'+str(tag)+'");'
    hook(app,'if(!"open".equals(op)||!musicLaunchGesture(tap)||!music.available())return false;',log(3))
    hook(app,'if("available".equals(op))return music.available();',log(2))
    hook(app,'readerTouch=musicTouch=-5000;\n                readerVoice.stop();',log(4))
    hook(app,'@JavascriptInterface public void qaCount(int t,int frames,int requests,int sent,int cost,int hidden){',
         'if(t<8000)qaPulse();')
    hook(app,'private volatile WebView game;',"""
    private boolean pulsing;
    private void qaPulse(){
        runOnUiThread(()->{
            if(pulsing)return;
            pulsing=true;
            final long begin=android.os.SystemClock.elapsedRealtime();
            final android.os.Handler h=new android.os.Handler(android.os.Looper.getMainLooper());
            h.post(new Runnable(){
                public void run(){
                    long ms=android.os.SystemClock.elapsedRealtime()-begin;
                    android.app.ActivityManager.RunningAppProcessInfo state=new android.app.ActivityManager.RunningAppProcessInfo();
                    android.app.ActivityManager.getMyMemoryState(state);
                    android.util.Log.i("MotionQA","HQ"+ms+","+state.importance+","+(game!=null&&game.isShown()?1:0)+","+(inCall?1:0));
                    if(ms<360000)h.postDelayed(this,3000);
                }
            });
        });
    }
""")
    session=folder/'CarSession.java'
    hook(session,'out.send(SHOWN,b);visible=true;',log(6))
    hook(session,'if(overlay!=null&&RN.equals(component(a)))overlay.show(a);','if(RN.equals(component(a)))'+log(7))
    hook(session,'out.send(HIDDEN,null);',log(8))
    ui=folder/'CarWindow.java'
    hook(ui,'if(!room.equals(sid)){revoke();sid=room;', 'android.util.Log.i("MotionQA","CS"+(room.isEmpty()?10:9));')
    if os.environ.get('CAR_VIEWPORT')=='car-bound' and not (folder/'RoomLink.java').exists():
        # Isolate process priority as a variable. Only a visible, in-app
        # window binds the host and releases it automatically on stop.
        (folder/'ProbeLink.java').write_text("""package cn.twoplay.arcade;
public final class ProbeLink extends android.app.Service{
 public android.os.IBinder onBind(android.content.Intent req){android.util.Log.i("MotionQA","CS21");return new android.os.Binder();}
}
""")
        manifest=Path('android/AndroidManifest.xml')
        manifest.write_text(manifest.read_text().replace('</application>','<service android:name="cn.twoplay.arcade.ProbeLink" android:exported="false"/></application>'))
        hook(session,'private final HashSet<Activity> started=new HashSet<>();',"""
        private android.content.Context bound;
        private final android.content.ServiceConnection conn=new android.content.ServiceConnection(){
            public void onServiceConnected(android.content.ComponentName a,IBinder b){}
            public void onServiceDisconnected(android.content.ComponentName a){}
        };""")
        hook(session,'started.add(a);',"""
            if(bound==null&&out!=null){
                android.content.Context ctx=a.getApplicationContext();
                if(ctx.bindService(new Intent(ctx,ProbeLink.class),conn,android.content.Context.BIND_AUTO_CREATE))bound=ctx;
            }""")
        hook(session,'if(out!=null&&started.isEmpty()){',"""
                if(bound!=null){bound.unbindService(conn);bound=null;}
""")

    if os.environ.get("CAR_VIEWPORT") in ("car-return","car-contact"):
        hook(app,'musicInteraction(event,action,obscured);',"""
        if(action==0||action==1||action==3)android.util.Log.i("MotionQA","CS"+(30+action));""")
        hook(app,'@JavascriptInterface public boolean musicAction(String token,String op,String value){',log(35))
        hook(app,'private volatile WebView game;',"""
    """)
        marker='@JavascriptInterface public boolean hgReady()'
        body=app.read_text()
        assert body.count(marker)==1
        app.write_text(body.replace(marker,"""
        @JavascriptInterface public void qaAction(int status){
            if(status>=41&&status<=99)android.util.Log.i("MotionQA","CS"+status);
        }
        """+marker))
        js=Path("web/app.js")
        hook(js,'function launchMusic(button,fromPair=false){',"""
 window.Duo.qaAction(81);""")
        hook(js,"document.addEventListener('click',e=>{","""
 if(e.target.closest('.mini-open'))window.Duo.qaAction(82);""")

        js.write_text(js.read_text()+"""
;['pointerdown','pointerup','pointercancel','click'].forEach((k,i)=>{
 window.addEventListener(k,e=>{
  const x=e.target,tag=x.closest('.mini-open')?1:x.closest('.mini-music')?2:x.closest('#duocall')?3:x.closest('button.cloud-pass')?4:x.closest('[data-action]')?5:6;
  setTimeout(()=>window.Duo.qaAction(40+i*10+tag),0)
 },true)
})
""")
