package cn.twoplay.arcade;

import android.app.Application;
import android.content.Context;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;

/**
 * Legado comic-arm64 3.26.34, digest pinned at build time and by ReaderFactory.
 * Call from an internal provider in :reader after attaching the reader resources,
 * before Application.onCreate(). Use a child loader that resolves AndroidX in the reader.
 * Never run from CinemaApplication or the Unity process.
 */
public final class ReaderBootstrap {
    private static final String[] INITIALIZERS = {
        "splitties.init.AppCtxInitializer", "com.king.logx.initialize.LogXInitializer",
        "okhttp3.internal.platform.PlatformInitializer", "androidx.lifecycle.ProcessLifecycleInitializer"
    };
    private static boolean finished;
    private ReaderBootstrap() {}
    static String check(Application app, ClassLoader loader) {
        if (Build.VERSION.SDK_INT < 28 || !Application.getProcessName().equals(app.getPackageName()+":reader"))
            return "process";
        if (!app.getClass().getName().equals("io.legado.app.App") || app.getClass().getClassLoader()!=loader)
            return "application";
        if (!"androidx.startup".equals(app.getString(0x7f1301f9))) return "startup string";
        if (!"Base.AppTheme".equals(app.getResources().getResourceEntryName(0x7f140013))) return "app theme";
        return null;
    }
    public static synchronized void initialize(Application app) {
        if (finished) return;
        ClassLoader loader=app.getClass().getClassLoader();
        String failed=check(app,loader);
        if (failed!=null) throw new IllegalStateException("Reader isolation check failed: "+failed);
        WebView.setDataDirectorySuffix("reader");
        app.setTheme(0x7f140013);
        try {
            Class<?> startup=loader.loadClass("sc.a");
            Class<?> initializer=loader.loadClass("sc.b");
            if (startup.getClassLoader()!=loader || initializer.getClassLoader()!=loader)
                throw new IllegalStateException("Incorrect reader AndroidX class loader");
            Bundle metadata = new Bundle();
            for (String name:INITIALIZERS) {
                if (!initializer.isAssignableFrom(loader.loadClass(name)))
                    throw new IllegalStateException("Reader initializer is not bundled: "+name);
                metadata.putString(name, "androidx.startup");
            }
            Object init=startup.getMethod("c", Context.class).invoke(null, app);
            startup.getMethod("a",Bundle.class).invoke(init,metadata);
            finished=true;
        } catch (ReflectiveOperationException e) {
            throw new IllegalStateException("Reader startup mismatch", e);
        }
    }
}
