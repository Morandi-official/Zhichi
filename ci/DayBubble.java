package cn.twoplay.dayprobe;

import android.app.Activity;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import java.io.OutputStream;

/** Only installed on a throwaway emulator. Separate UID, no network, camera or mic. */
public final class DayBubble extends Activity {
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(!Settings.canDrawOverlays(this))throw new IllegalStateException();
        try {
            ContentValues v=new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME,"DayFixture.png");
            v.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
            v.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/DayFixture");
            v.put(MediaStore.Images.Media.IS_PENDING,1);
            Uri uri=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,v);
            Bitmap b=Bitmap.createBitmap(320,320,Bitmap.Config.ARGB_8888);
            b.eraseColor(0xfff08c7f);
            try(OutputStream out=getContentResolver().openOutputStream(uri)){
                if(!b.compress(Bitmap.CompressFormat.PNG,100,out))throw new IllegalStateException();
            }
            v.clear();v.put(MediaStore.Images.Media.IS_PENDING,0);
            if(getContentResolver().update(uri,v,null,null)!=1)throw new IllegalStateException();
            WindowManager wm=(WindowManager)getApplicationContext().getSystemService(WINDOW_SERVICE);
            WindowManager.LayoutParams p=new WindowManager.LayoutParams(45,45,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT);
            p.gravity=Gravity.TOP|Gravity.END;p.alpha=.55f;p.y=70;p.setTitle("DayProbeBubble");
            View mark=new View(getApplicationContext());
            mark.setBackgroundColor(0xff007c84);
            wm.addView(mark,p);
            mark.postDelayed(new Runnable(){public void run(){moveTaskToBack(true); android.util.Log.i("DayProbe","FIXTURE_READY");}},750);
        }catch(Exception failure){throw new IllegalStateException("fixture setup failed");}
    }
}
