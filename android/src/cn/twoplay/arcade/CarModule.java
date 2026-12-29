package cn.twoplay.arcade;

import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.content.res.loader.ResourcesLoader;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.view.*;
import dalvik.system.DelegateLastClassLoader;
import java.io.*;
import java.security.MessageDigest;
import java.util.zip.*;

/** Only an internal player process opens the pinned, read-only car package. */
public final class CarModule {
    private CarModule(){}
    private static final String MAIN = "com.netease.cloudmusic.home.MainActivity";
    private static final String APPLICATION = "cn.twoplay.arcade.CarEntry";
    private static final String SHA = "c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121";
    private static final long SIZE = 74347825L;
    private static File product;

    private static boolean sealed(File f) {
        return f.isFile() && !f.canWrite() && f.length() == SIZE;
    }
    private static boolean pinned(MessageDigest hash) {
        return SHA.equals(new java.math.BigInteger(1,hash.digest()).toString(16));
    }
    private static boolean valid(File f) throws Exception {
        if (!sealed(f)) return false;
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] bytes = new byte[131072];
            for (int n; (n = in.read(bytes)) != -1;) hash.update(bytes, 0, n);
        }
        return pinned(hash);
    }

    private static File loadModule(ApplicationInfo info) throws Exception {
        File dir = new File(info.dataDir, "code_cache/car-player");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("code cache");
        File nested = new File(dir, SHA + ".apk");
        if (valid(nested)) return nested;
        File tmp = File.createTempFile("module-", ".tmp", dir);
        try {
            try (ZipFile zip = new ZipFile(info.sourceDir);
                 InputStream in = zip.getInputStream(zip.getEntry("music/car62.apk"));
                 FileOutputStream out = new FileOutputStream(tmp)) {
                // Android 14+ requires a read-only dynamic module, including during the copy.
                if (!tmp.setReadOnly()) throw new IOException("read only");
                // Verify the byte stream as we copy it instead of immediately
                // re-reading 74 MB on the player's startup thread. Cache hits
                // still check the entire on-disk module on every process start.
                MessageDigest hash = MessageDigest.getInstance("SHA-256");
                byte[] bytes = new byte[131072];
                long size = 0;
                for (int n; (n = in.read(bytes)) != -1;) {
                    size += n;
                    if (size > SIZE) throw new IOException("size");
                    out.write(bytes, 0, n);
                    hash.update(bytes, 0, n);
                }
                if (size != SIZE || !pinned(hash)) throw new IOException("integrity");
                out.getFD().sync();
            }
            if (!sealed(tmp) || !tmp.renameTo(nested)) throw new IOException("integrity");
        } finally { tmp.delete(); }
        return nested;
    }


    static boolean running(){return product!=null;}
    static ClassLoader load(ClassLoader parent, ApplicationInfo info) {
        try {
            product=loadModule(info);
            return new DelegateLastClassLoader(product.getAbsolutePath()+File.pathSeparator+info.sourceDir,
                    info.nativeLibraryDir,parent);
        } catch (Exception e) { throw new IllegalStateException("Car module unavailable",e); }
    }

    public static final class Bootstrap extends ContentProvider {
        @Override public boolean onCreate() {
            Application app=(Application)getContext().getApplicationContext();
            if (!APPLICATION.equals(app.getClass().getName())) throw new IllegalStateException("Wrong host");
            // Android permits only one androidx.startup provider per package.
            // The car process has a separate copy of the original AndroidX.
            try {
                ClassLoader loader=getClass().getClassLoader();
                Class<?> init=loader.loadClass("androidx.startup.AppInitializer");
                Object registry=init.getMethod("getInstance", Context.class).invoke(null, app);
                init.getMethod("initializeComponent", Class.class).invoke(registry,
                    loader.loadClass("androidx.lifecycle.ProcessLifecycleInitializer"));
            } catch (ReflectiveOperationException e) {
                throw new IllegalStateException("Unable to initialize player lifecycle",e);
            }
            CarSession.install(app);
            final ResourcesLoader assets = ((CarEntry)app).art;
            app.setTheme(0x7f12000c);
            app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                private final java.util.WeakHashMap<Activity, Boolean> boosted=new java.util.WeakHashMap<>();
                @Override public void onActivityPreCreated(Activity a, Bundle state) {
                    boolean rn="cn.twoplay.arcade.CarHome".equals(a.getClass().getName());
                    if (!rn&&!MAIN.equals(a.getClass().getName())&&!a.getClass().getName().startsWith("com.netease.cloudmusic.iot.app.Loading")) throw new IllegalStateException("unexpected activity");
                    a.getResources().addLoaders(assets);
                    a.setTheme(rn ? 0x7f120129 : 0x7f120011);

                }
                @Override public void onActivityCreated(Activity a, Bundle b) {}
                @Override public void onActivityPostCreated(Activity a, Bundle b) {
                    if ("com.netease.cloudmusic.iot.app.LoadingActivity".equals(a.getClass().getName()))
                        CarPrompt.watch(a);
                }
                @Override public void onActivityResumed(Activity a) {
                    if (Build.VERSION.SDK_INT<35 || !("cn.twoplay.arcade.CarHome".equals(a.getClass().getName())
                            || MAIN.equals(a.getClass().getName()))) return;
                    // Hint at a faster cadence for UI redraws on adaptive panels.
                    // Do not pin a display mode or run a continuous frame loop.
                    try {
                        PowerManager power=a.getSystemService(PowerManager.class);
                        if (power==null || power.isPowerSaveMode() ||
                                power.getCurrentThermalStatus()>=PowerManager.THERMAL_STATUS_MODERATE) return;
                        View decor=a.getWindow().getDecorView();
                        // Android 15 defines CATEGORY_DEFAULT as Float.NaN.
                        if (Float.isNaN(decor.getRequestedFrameRate())) {
                            decor.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_HIGH);
                            boosted.put(a,Boolean.TRUE);
                        }
                    } catch (RuntimeException | LinkageError unavailable) { /* system cadence */ }
                }
                @Override public void onActivityStarted(Activity a) {}
                @Override public void onActivityPaused(Activity a) {
                    if (Build.VERSION.SDK_INT<35 || boosted.remove(a)==null) return;
                    try {
                        View decor=a.getWindow().peekDecorView();
                        if (decor!=null && decor.getRequestedFrameRate()==View.REQUESTED_FRAME_RATE_CATEGORY_HIGH)
                            decor.setRequestedFrameRate(View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
                    } catch (RuntimeException | LinkageError unavailable) { /* system cadence */ }
                }
                @Override public void onActivityStopped(Activity a) {}
                @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {}
                @Override public void onActivityDestroyed(Activity a) {}
            });

            return true;
        }
        @Override public Cursor query(Uri u, String[] p, String s, String[] args, String sort) {return null;}
        @Override public String getType(Uri u) {return null;}
        @Override public Uri insert(Uri u, ContentValues v) {return null;}
        @Override public int update(Uri u, ContentValues v, String s, String[] args) {return 0;}
        @Override public int delete(Uri u, String s, String[] args) {return 0;}
    }
}
