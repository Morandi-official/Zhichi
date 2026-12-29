package cn.twoplay.arcade;

import android.os.Bundle;
import android.os.Parcel;
import android.os.Handler;
import android.os.Looper;
import android.os.ResultReceiver;
import android.os.SystemClock;
import android.view.Surface;

/** One launch, one callback. Never retain an old surface across visits. */
final class CarStage extends ResultReceiver {
    interface Output {
        void panel(Surface surface,int width,int height);
        void picture(String sid,byte[] jpeg);
    }
    private Output output;
    private ResultReceiver control;
    private String sid="";
    private long until;
    private boolean call;
    // RtcWindow owns and releases this handle. Reuse its identity on resize,
    // and forget it before detaching the sink or leaving the player.
    private Surface published;
    CarStage(Output sink){
        super(new Handler(Looper.getMainLooper()));
        output=sink;
    }
    // A ResultReceiver is a binder endpoint, but writing a subclass into a
    // Bundle also writes its app-specific class name. Neither the system
    // reader nor the other loader is guaranteed to resolve that name.
    static ResultReceiver endpoint(ResultReceiver receiver){
        Parcel data=Parcel.obtain();
        try{
            receiver.writeToParcel(data,0);
            data.setDataPosition(0);
            return ResultReceiver.CREATOR.createFromParcel(data);
        }finally{data.recycle();}
    }
    void follow(String session){
        sid=session;until=session.isEmpty()?0:SystemClock.elapsedRealtime()+4800;
        sendConfig();
    }
    void call(boolean on){
        call=on;
        if(!on)unpublish();
        sendConfig();
    }
    private void unpublish(){
        if(published==null)return;
        published=null;
        if(output!=null)output.panel(null,0,0);
    }
    private void sendConfig(){
        if(control==null)return;
        Bundle b=new Bundle();
        b.putBoolean("call",call);
        b.putString("sid",SystemClock.elapsedRealtime()<until?sid:"");
        control.send(CarWindow.CONFIG,b);
    }
    @SuppressWarnings("deprecation")
    @Override protected void onReceiveResult(int code,Bundle b){
        if(code==CarWindow.PANEL){
            Surface s=b==null?null:b.getParcelable("output");
            if(output!=null&&call&&s!=null&&s.isValid()&&b.getInt("w")>0&&b.getInt("h")>0){
                published=s;
                output.panel(s,b.getInt("w"),b.getInt("h"));
            }else{
                if(s!=null)s.release();
                unpublish();
            }
        }else if(code==CarWindow.PANEL_SIZE&&output!=null&&call&&published!=null&&b!=null){
            int w=b.getInt("w"),h=b.getInt("h");
            if(w>0&&h>0&&published.isValid())output.panel(published,w,h);
        }else if(output!=null&&code==CarWindow.READY&&b!=null){
            control=b.getParcelable("control");
            sendConfig();
        }else if(output!=null&&code==CarWindow.PICTURE&&b!=null&&
                SystemClock.elapsedRealtime()<until&&!sid.isEmpty()&&sid.equals(b.getString("sid"))){
            byte[] jpeg=b.getByteArray("jpeg");
            if(jpeg!=null&&jpeg.length>6&&jpeg.length<=96*1024-17)output.picture(sid,jpeg);
        }
    }
    void close(){
        call=false;follow("");
        unpublish();
        output=null;control=null;
    }
}
