package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;

/** Only the test build contains this instrumentation and its private activity. */
public final class MediaLabDriver extends Instrumentation {
    private Bundle options;
    static volatile MediaLabDriver active;
    private boolean opening;
    private boolean foreground(){
        return "1".equals(options.getString("foreground",""));
    }
    private Intent request(){
        Intent i=new Intent(getTargetContext(),MediaLabActivity.class);
        for(String k:new String[]{"mode","size","rate","seconds","host","stamp","profile","load","refresh","path","seed","preview","bridge","policy","view","scene","pair","slot","sweep","wire"})
            i.putExtra(k,options.getString(k,""));
        return i;
    }
    // Some ROMs disallow starting a private Activity from instrumentation
    // without a visible caller. Wait for the normal launcher and its focus.
    @Override public void callActivityOnResume(Activity app){
        super.callActivityOnResume(app);
        if(active!=this||!foreground()||opening||!(app instanceof MainActivity))return;
        opening=true;
        android.view.View view=app.getWindow().getDecorView();
        view.post(new Runnable(){
            int attempts;
            @Override public void run(){
                if(active!=MediaLabDriver.this)return;
                if(!app.isFinishing()&&!app.isDestroyed()&&app.hasWindowFocus()){
                    try{app.startActivity(request());}
                    catch(RuntimeException e){LabStats.line("FAIL code=visible");done(false);}
                }else if(++attempts<65)view.postDelayed(this,100);
                else{LabStats.line("FAIL code=focus");done(false);}
            }
        });
    }
    @Override public void onCreate(Bundle args){
        super.onCreate(args);
        options=args==null?new Bundle():args;
        active=this;
        start();
    }
    @Override public void onStart(){
        try{
            if(foreground()){
                LabStats.line("ARMED ready=1");
                return;
            }
            startActivitySync(request().addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }catch(RuntimeException e){
            LabStats.line("FAIL code=launch");
            done(false);
        }
    }
    void done(boolean ok){
        if(active!=this)return;
        active=null;
        Bundle result=new Bundle();
        result.putString("status",ok?"complete":"incomplete");
        finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
    }
}
