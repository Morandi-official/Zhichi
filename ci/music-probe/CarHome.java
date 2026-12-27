package cn.twoplay.arcade;
import android.content.Context;

/** Scope the original activity's dynamic receivers to this UID on Android 14+. */
public final class CarHome extends com.netease.cloudmusic.activity.CloudMusicRNActivity {
    @Override protected void attachBaseContext(Context c) {
        super.attachBaseContext(new CarEntry.PrivateEvents(c));
    }
}
