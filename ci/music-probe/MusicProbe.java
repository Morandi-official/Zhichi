package cn.twoplay.arcade;

import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.content.res.loader.ResourcesLoader;
import android.content.res.loader.ResourcesProvider;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.util.Log;
import android.view.*;
import android.widget.*;
import dalvik.system.DelegateLastClassLoader;
import java.io.*;
import java.security.MessageDigest;
import java.util.zip.*;

/** Disposable offline emulator probe. No real user accounts, control calls, or production secrets. */
public final class MusicProbe extends Activity {
    private static final String TAG = "MusicProbe";
    private static final String MAIN = "com.netease.cloudmusic.home.MainActivity";
    private static final String APPLICATION = "cn.twoplay.arcade.CarEntry";
    private static final String SHA = "c8c533e19f4e3f0481bb19feaf1ce71f2f86a08ce715a49213955d3d9f394121";
    private static final long SIZE = 74347825L;
    private static File product;

    private static boolean emulator() {
        return Build.VERSION.SDK_INT == 35 && ("ranchu".equals(Build.HARDWARE)
            || "goldfish".equals(Build.HARDWARE) || Build.FINGERPRINT.contains("sdk_gphone"));
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (!emulator()) { finish(); return; }
        Button open = new Button(this);
        open.setText("Open offline car UI");
        open.setAllCaps(false);
        open.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                if (Settings.Global.getInt(getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0) != 1) {
                    finish(); return;
                }
                v.setEnabled(false);
                Log.i(TAG, "requested");
                startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
                    .setClassName(getPackageName(),"com.netease.cloudmusic.iot.app.LoadingActivity"));
            }
        });
        FrameLayout root = new FrameLayout(this);
        root.addView(open, new FrameLayout.LayoutParams(-2, -2, Gravity.CENTER));
        setContentView(root);
    }

    private static boolean valid(File f) throws Exception {
        if (!f.isFile() || f.canWrite() || f.length() != SIZE) return false;
        MessageDigest hash = MessageDigest.getInstance("SHA-256");
        try (InputStream in = new FileInputStream(f)) {
            byte[] bytes = new byte[131072];
            for (int n; (n = in.read(bytes)) != -1;) hash.update(bytes, 0, n);
        }
        return SHA.equals(new java.math.BigInteger(1,hash.digest()).toString(16));
    }

    private static File loadModule(ApplicationInfo info) throws Exception {
        File dir = new File(info.dataDir, "code_cache/music-probe");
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
                byte[] bytes = new byte[131072];
                long size = 0;
                for (int n; (n = in.read(bytes)) != -1;) {
                    size += n;
                    if (size > SIZE) throw new IOException("size");
                    out.write(bytes, 0, n);
                }
                out.getFD().sync();
            }
            if (!valid(tmp) || !tmp.renameTo(nested)) throw new IOException("integrity");
        } finally { tmp.delete(); }
        return nested;
    }

    public static final class Factory extends AppComponentFactory {
        @Override public ClassLoader instantiateClassLoader(ClassLoader parent, ApplicationInfo info) {
            if (!(info.packageName + ".music").equals(Application.getProcessName())) return parent;
            if (!emulator()) throw new IllegalStateException("test emulator required");
            Log.i(TAG, "factory");
            try {
                product = loadModule(info);
                ClassLoader cl = new DelegateLastClassLoader(product.getAbsolutePath() + File.pathSeparator + info.sourceDir, info.nativeLibraryDir, parent);
                Log.i(TAG, "module-loaded");
                return cl;
            } catch (Exception e) { throw new IllegalStateException("module unavailable", e); }
        }
        @Override public Activity instantiateActivity(ClassLoader cl,String name,Intent intent)
                throws InstantiationException, IllegalAccessException, ClassNotFoundException {
            if(product!=null && "com.netease.cloudmusic.activity.CloudMusicRNActivity".equals(name))
                return super.instantiateActivity(cl, "cn.twoplay.arcade.CarHome", intent);
            return super.instantiateActivity(cl,name,intent);
        }
        @Override public Application instantiateApplication(ClassLoader cl, String name)
                throws InstantiationException, IllegalAccessException, ClassNotFoundException {
            if (product == null) return super.instantiateApplication(cl, name);
            Application app = super.instantiateApplication(cl, APPLICATION);
            Log.i(TAG, "application");
            return app;
        }
    }

    public static final class Bootstrap extends ContentProvider {
        @Override public boolean onCreate() {
            Application app = (Application) getContext().getApplicationContext();
            if (!APPLICATION.equals(app.getClass().getName())) throw new IllegalStateException("wrong app");
            Log.i(TAG, "attached");
            // Profiling only the disposable fixture's UI thread. Never log arguments.
            new Thread(new Runnable(){public void run(){
                Handler handler = new Handler(Looper.getMainLooper());
                for (int poll = 0; poll < 40; poll++) {
                    java.util.concurrent.CountDownLatch ack = new java.util.concurrent.CountDownLatch(1);
                    handler.post(new Runnable(){public void run(){ack.countDown();}});
                    try {
                        if (!ack.await(2000, java.util.concurrent.TimeUnit.MILLISECONDS)) {
                            StringBuilder frames = new StringBuilder();
                            for (StackTraceElement f : handler.getLooper().getThread().getStackTrace()) {
                                if (frames.length()>1050) break;
                                frames.append(f.getClassName()).append('.').append(f.getMethodName()).append(' ');
                            }
                            Log.i(TAG, "UI-stall " + frames);
                        }
                        Thread.sleep(700);
                    } catch (InterruptedException e) {return;}
                }
            }}).start();
            final ResourcesLoader assets = ((CarEntry)app).art;
            app.setTheme(0x7f12000c);
            app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks() {
                @Override public void onActivityPreCreated(Activity a, Bundle state) {
                    boolean rn="cn.twoplay.arcade.CarHome".equals(a.getClass().getName());
                    if (!rn&&!MAIN.equals(a.getClass().getName())&&!a.getClass().getName().startsWith("com.netease.cloudmusic.iot.app.Loading")) throw new IllegalStateException("unexpected activity");
                    a.getResources().addLoaders(assets);
                    a.setTheme(rn ? 0x7f120129 : 0x7f120011);
                    Log.i(TAG, "precreated");
                }
                @Override public void onActivityCreated(Activity a, Bundle b) { Log.i(TAG, "created"); }
                @Override public void onActivityResumed(Activity a) { Log.i(TAG, "resumed"); }
                @Override public void onActivityStarted(Activity a) {}
                @Override public void onActivityPaused(Activity a) {}
                @Override public void onActivityStopped(Activity a) {}
                @Override public void onActivitySaveInstanceState(Activity a, Bundle b) {}
                @Override public void onActivityDestroyed(Activity a) {}
            });
            Log.i(TAG, "resources");
            return true;
        }
        @Override public Cursor query(Uri u, String[] p, String s, String[] args, String sort) {return null;}
        @Override public String getType(Uri u) {return null;}
        @Override public Uri insert(Uri u, ContentValues v) {return null;}
        @Override public int update(Uri u, ContentValues v, String s, String[] args) {return 0;}
        @Override public int delete(Uri u, String s, String[] args) {return 0;}
    }
}
