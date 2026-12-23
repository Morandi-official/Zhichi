package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager.LayoutParams;

/**
 * The engine needs a real, framework-attached Activity in its own process.
 * This window never takes input and never hosts a second rendering surface.
 * MainActivity owns the actual game view, call and spectator capture.
 */
public final class SandActivity extends Activity {
    private SandPlayerService service;

    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        Window w=getWindow();
        w.addFlags(LayoutParams.FLAG_NOT_FOCUSABLE | LayoutParams.FLAG_NOT_TOUCHABLE);
        w.clearFlags(LayoutParams.FLAG_DIM_BEHIND);
        w.setBackgroundDrawableResource(android.R.color.transparent);
        w.setWindowAnimations(0);
        service=SandPlayerService.claim(this,getIntent().getIntExtra("launch",0));
        if(service==null)finish();
    }
    @Override protected void onResume(){
        super.onResume();
        if(service!=null)service.windowResumed(this,true);
    }
    @Override protected void onPause(){
        if(service!=null)service.windowResumed(this,false);
        super.onPause();
    }
    @Override public void setRequestedOrientation(int ignored){ /* MainActivity owns rotation. */ }
    @Override protected void onDestroy(){
        if(service!=null)service.windowClosed(this);
        service=null;
        super.onDestroy();
    }
}
