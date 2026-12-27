package cn.twoplay.arcade;

import android.content.Context;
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
            "music-probe/c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121.apk");
        try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY)){
            art.addProvider(ResourcesProvider.loadFromApk(fd));
        }catch(IOException e){throw new IllegalStateException("missing package resources",e);}
        c.getResources().addLoaders(art);
        super.attachBaseContext(c);
    }
}
