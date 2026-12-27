package cn.twoplay.pipmock;

import android.app.Activity;
import android.content.Context;
import android.graphics.PixelFormat;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.WindowManager;
import android.widget.TextView;

/**
 * Visible QA label for a throwaway, offline API 35 emulator only.
 * Non-interactive, no input listener, no accounts, no capture, no persistence.
 */
public final class CornerBadge extends Activity {
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        final int turn=getIntent().getIntExtra("round",0);
        if(turn<1 || !Settings.canDrawOverlays(this)){
            Log.i("DuoPipFixture","unavailable");
            finish();
            return;
        }
        final Context base=getApplicationContext();
        final WindowManager manager=base.getSystemService(WindowManager.class);
        final TextView mark=new TextView(base);
        mark.setText("TEST");
        mark.setTextColor(0xffffffff);
        mark.setTextSize(14);
        mark.setGravity(Gravity.CENTER);
        mark.setBackgroundColor(0xff17467a);
        mark.setImportantForAccessibility(TextView.IMPORTANT_FOR_ACCESSIBILITY_NO);
        WindowManager.LayoutParams box=new WindowManager.LayoutParams(94,70,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE | WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.OPAQUE);
        box.gravity=Gravity.RIGHT|Gravity.TOP;
        box.x=12;
        box.y=13;
        box.setTitle("Offline test badge");
        manager.addView(mark,box);
        final Handler main=new Handler(Looper.getMainLooper());
        final long deadline=SystemClock.uptimeMillis()+150000;
        main.postDelayed(new Runnable(){
            public void run(){
                if(!mark.isAttachedToWindow())return;
                long t=SystemClock.uptimeMillis();
                if(t>deadline){manager.removeView(mark);return;}
                int[] xy=new int[2];
                mark.getLocationOnScreen(xy);
                Log.i("DuoPipFixture","pin "+turn+" "+t+" "+xy[0]+" "+xy[1]+" "+
                     (xy[0]+mark.getWidth())+" "+(xy[1]+mark.getHeight()));
                main.postDelayed(this,420);
            }
        },700);
        finish();
    }
}
