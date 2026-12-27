package cn.twoplay.pipmock;

import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Rect;
import android.os.Bundle;
import android.os.SystemClock;
import android.util.Log;
import android.util.Rational;
import android.view.MotionEvent;
import android.view.View;

/**
 * Disposable, permission-free fixtures. One app draws a local animated PiP.
 * The other is a blank calibration target in a different UID. It reports
 * only its own touch flags, without collecting any input from another app.
 */
public final class PipFixture extends Activity {
    private static final String TAG="DuoPipFixture";
    private boolean floating;
    private int round;
    private long heartbeat;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        floating=getPackageName().equals("cn.twoplay.pipfloat");
        round=getIntent().getIntExtra("round",0);
        View view=new View(this) {
            final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas canvas) {
                canvas.drawColor(floating?0xff203147:0xff2a3536);
                if(!floating)return;
                long time=SystemClock.uptimeMillis();
                float w=getWidth(),h=getHeight();
                ink.setColor(0xff55e7c6);
                // Moving bars keep the compositor active without a media session.
                for(int j=0;j<7;j++){
                    float bar=(float)(h*(.2+.13*Math.sin(j*.6+time*.005)));
                    canvas.drawRect(w*(.17f+j*.1f),h*.5f-bar,w*(.23f+j*.1f),h*.5f+bar,ink);
                }
                if(isInPictureInPictureMode() && time-heartbeat>=500){
                    heartbeat=time;
                    Rect r=getWindowManager().getCurrentWindowMetrics().getBounds();
                    Log.i(TAG,"pin "+round+" "+time+" "+r.left+" "+r.top+" "+r.right+" "+r.bottom);
                }
                postInvalidateDelayed(80);
            }
        };
        setContentView(view);
        if(floating)view.postDelayed(new Runnable(){@Override public void run(){
            if(isFinishing()||isDestroyed()||isInPictureInPictureMode())return;
            if(!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE) ||
                    !enterPictureInPictureMode(new PictureInPictureParams.Builder()
                        .setAspectRatio(new Rational(3,4))
                        .setSeamlessResizeEnabled(true).build())){
                Log.i(TAG,"unavailable");
                finishAndRemoveTask();
            }
        }},850);
    }
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        if(floating)return super.dispatchTouchEvent(event);
        int mask=MotionEvent.FLAG_WINDOW_IS_OBSCURED|MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED;
        if(event.getActionMasked()==MotionEvent.ACTION_UP)
            Log.i(TAG,"mask "+round+" "+(event.getFlags()&mask));
        return true;
    }
    @Override public void onPictureInPictureModeChanged(boolean pinned,Configuration c){
        super.onPictureInPictureModeChanged(pinned,c);
        if(floating&&!pinned)Log.i(TAG,"left "+round);
    }
}
