package cn.twoplay.arcade;

import android.content.*;
import android.os.Handler;
import android.content.res.loader.ResourcesLoader;
import android.content.res.loader.ResourcesProvider;
import android.os.ParcelFileDescriptor;
import java.io.File;
import java.io.IOException;

/** The original application reads string resources during attachBaseContext,
 * before Android starts providers. Supply its own resources at that point. */
public final class CarEntry extends com.netease.cloudmusic.CloudMusicApplication {
    final ResourcesLoader art = new ResourcesLoader();
    @Override protected void attachBaseContext(Context c) {
        File file = new File(c.getCodeCacheDir(),
            "car-player/c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121.apk");
        try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY)){
            art.addProvider(ResourcesProvider.loadFromApk(fd));
            art.addProvider(ReaderFactory.numericTable(c,file,"music/values.arsc"));
        }catch(IOException e){throw new IllegalStateException("missing package resources",e);}
        c.getResources().addLoaders(art);
        super.attachBaseContext(new PrivateEvents(c));
    }
    /** Android 14 requires an explicit receiver scope on dynamically registered events. */
    static final class PrivateEvents extends ContextWrapper {
        PrivateEvents(Context c){super(c);}
        @Override public Intent registerReceiver(BroadcastReceiver r,IntentFilter filter) {
            return super.registerReceiver(r,filter,Context.RECEIVER_NOT_EXPORTED);
        }
        @Override public Intent registerReceiver(BroadcastReceiver r,IntentFilter filter,String perm,Handler handler) {
            return super.registerReceiver(r,filter,perm,handler,Context.RECEIVER_NOT_EXPORTED);
        }
        @Override public Intent registerReceiver(BroadcastReceiver r,IntentFilter filter,int flags) {
            return super.registerReceiver(r,filter,scope(flags));
        }
        @Override public Intent registerReceiver(BroadcastReceiver r,IntentFilter filter,String perm,Handler handler,int flags) {
            return super.registerReceiver(r,filter,perm,handler,scope(flags));
        }
        private static int scope(int flags) {
            return (flags&~(Context.RECEIVER_EXPORTED|Context.RECEIVER_VISIBLE_TO_INSTANT_APPS))|Context.RECEIVER_NOT_EXPORTED;
        }
    }
}
