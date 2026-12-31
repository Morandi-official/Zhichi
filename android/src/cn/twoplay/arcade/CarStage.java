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
        default int speed(){return 0;}
        default int repair(){return 0;}
        default boolean playing(){return false;}
        default void motion(String sid,Bundle b){}
        default boolean talking(){return false;}
        default boolean measuring(){return false;}
        default void timing(Surface s,int fps,int p95,int max){}
    }
    private Output output;
    private ResultReceiver control;
    private String sid="";
    private long until;
    private boolean call;
    // RtcWindow owns and releases this handle. Reuse its identity on resize,
    // and forget it before detaching the sink or leaving the player.
    private Surface published;
    private int epoch,sequence,target;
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
    private int lastRate,lastRepair;
    private boolean lastPlaying;
    void sendConfig(){
        if(control==null)return;
        Bundle b=new Bundle();
        b.putBoolean("call",call);
        // Native video can be absent during an accepted relay call.
        b.putBoolean("talking",call||(output!=null&&output.talking()));
        if(!call||output==null||!output.measuring())epoch=0;
        else if(epoch==0)epoch=++sequence;
        b.putInt("epoch",epoch);
        b.putString("sid",SystemClock.elapsedRealtime()<until?sid:"");
        lastRate=output!=null&&call&&SystemClock.elapsedRealtime()<until?output.speed():0;
        lastRepair=lastRate>0?output.repair():0;
        lastPlaying=lastRate>0&&output.playing();
        b.putInt("hz",lastRate);b.putInt("repair",lastRepair);
        b.putBoolean("playing",lastPlaying);
        control.send(CarWindow.CONFIG,b);
    }
    @SuppressWarnings("deprecation")
    @Override protected void onReceiveResult(int code,Bundle b){
        if(code==CarWindow.PANEL){
            Surface s=b==null?null:b.getParcelable("output");
            if(output!=null&&call&&s!=null&&s.isValid()&&b.getInt("w")>0&&b.getInt("h")>0){
                published=s;target=b.getInt("target");
                output.panel(s,b.getInt("w"),b.getInt("h"));
            }else{
                if(s!=null)s.release();
                unpublish();
            }
        }else if(code==CarWindow.PANEL_SIZE&&output!=null&&call&&published!=null&&b!=null&&
                target==b.getInt("target")){
            int w=b.getInt("w"),h=b.getInt("h");
            if(w>0&&h>0&&published.isValid())output.panel(published,w,h);
        }else if(code==CarWindow.PANEL_SAMPLE&&b!=null&&output!=null&&call&&epoch!=0&&
                epoch==b.getInt("epoch")&&target==b.getInt("target")&&published!=null&&
                published.isValid()&&output.measuring()){
            long age=SystemClock.elapsedRealtime()-b.getLong("at");
            int fps=b.getInt("fps"),tail=b.getInt("p95"),max=b.getInt("max");
            if(age>=0&&age<2000&&fps>=0&&fps<=240&&tail>=-1&&tail<=max&&max>=0&&max<=60000)
                output.timing(published,fps,tail,max);
        }else if(output!=null&&code==CarWindow.READY&&b!=null){
            control=b.getParcelable("control");
            sendConfig();
        }else if(output!=null&&code==CarWindow.MOTION&&call&&b!=null&&
                SystemClock.elapsedRealtime()<until&&!sid.isEmpty()&&sid.equals(b.getString("sid"))){
            output.motion(sid,b);
            if(lastRate!=output.speed()||lastRepair!=output.repair()||lastPlaying!=output.playing())sendConfig();
        }else if(output!=null&&code==CarWindow.PICTURE&&b!=null&&
                SystemClock.elapsedRealtime()<until&&!sid.isEmpty()&&sid.equals(b.getString("sid"))){
            byte[] jpeg=b.getByteArray("jpeg");
            if(jpeg!=null&&jpeg.length>6&&jpeg.length<=96*1024-17)output.picture(sid,jpeg);
        }
    }
    void close(){
        call=false;
        unpublish();
        output=null;
        follow("");
        control=null;
    }
}
