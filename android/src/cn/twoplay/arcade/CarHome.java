package cn.twoplay.arcade;
import android.content.Context;

/** Scope the original activity's dynamic receivers to this UID on Android 14+. */
public final class CarHome extends com.netease.cloudmusic.activity.CloudMusicRNActivity {
    @Override protected void attachBaseContext(Context c) {
        super.attachBaseContext(new CarEntry.PrivateEvents(c));
    }

    private CarPower cadence;
    @Override protected void onResume() {
        super.onResume();
        if (android.os.Build.VERSION.SDK_INT >= 35 && cadence == null) {
            cadence = new CarPower(getWindow());
            cadence.start();
        }
    }
    @Override protected void onPause() {
        if (cadence != null) {
            cadence.stop();
            cadence = null;
        }
        super.onPause();
    }
}
