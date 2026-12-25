package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.app.Instrumentation;
import android.content.Context;
import android.content.res.Configuration;
import android.os.Bundle;
import android.util.DisplayMetrics;
import android.webkit.CookieManager;
import android.webkit.ValueCallback;
import java.io.File;
import java.io.IOException;
import java.net.ServerSocket;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicInteger;

/** Host the pinned XT runtime only while its own screens are used. */
public final class XtRuntime implements Application.ActivityLifecycleCallbacks {
    private static final String XT = "com.chinasoul.xt.";
    private static XtRuntime instance;
    private final Application host;
    private Application.ActivityLifecycleCallbacks callbacks;
    private int logins;
    private boolean acceptBeforeLogin;

    private XtRuntime(Application app) { host=app; }

    static void install(Application app) {
        if (instance != null) return;
        instance=new XtRuntime(app);
        app.registerActivityLifecycleCallbacks(instance);
    }

    static void warm() { instance.init(); }

    private void init() {
        if (callbacks!=null) return;
        Thread.UncaughtExceptionHandler previous=Thread.getDefaultUncaughtExceptionHandler();
        try {
            Class<?> type=Class.forName(XT+"XhsApp");
            Application app=Instrumentation.newApplication(type,host.getBaseContext());
            app.onCreate();
            callbacks=(Application.ActivityLifecycleCallbacks)Class.forName("xt164.a.KA")
                .getConstructor(type).newInstance(app);
        } catch (ReflectiveOperationException failure) {
            throw new IllegalStateException("Unexpected XT runtime",failure);
        } finally {
            Thread.setDefaultUncaughtExceptionHandler(previous);
        }
    }

    // XT sizes its UI to 960 virtual dots and writes directly to DisplayMetrics.
    // A nonempty override gives these Activities their own ResourcesImpl. It
    // must not change the lobby WebView or a subsequent BT player.
    @SuppressWarnings("deprecation")
    public static class Screen extends Activity {
        public Screen() { instance.init(); }
        @Override protected void attachBaseContext(Context base) {
            super.attachBaseContext(base);
            DisplayMetrics m=base.getResources().getDisplayMetrics();
            Configuration config=new Configuration();
            config.fontScale=1f;
            if (!BtWindow.tablet(base)) {
                config.densityDpi=Math.max(1,Math.round(m.widthPixels*160f/960f));
                config.screenWidthDp=960;
                config.screenHeightDp=Math.round(m.heightPixels*960f/Math.max(1,m.widthPixels));
            }
            // Tablets keep live system bounds. A fixed width/height override
            // would freeze the initial aspect ratio across rotations.
            applyOverrideConfiguration(config);
        }
        @Override public void onConfigurationChanged(Configuration next) {
            super.onConfigurationChanged(next);
            if (!BtWindow.tablet(this)) return;
            // Match XT's own onCreate/onResume metrics without replaying
            // either callback (notices, volume, login, playback state).
            DisplayMetrics m=getResources().getDisplayMetrics();
            if (m.widthPixels<=0) return;
            float density=m.widthPixels/960f;
            m.density=density;
            m.scaledDensity=density;
            m.densityDpi=Math.max(1,(int)(density*160f));
        }
    }

    // Some responses contain plain or scheme-relative CDN URLs. Only
    // normalize the media inputs of XT, retaining the exact signed suffix.
    private static final Pattern MEDIA_HOST=Pattern.compile(
        "(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)*"+
        "(?:xhscdn|xiaohongshu|rednotecdn|rednote|fqnovel|fqnovelpic|fqnovelstatic|hongguoduanju)\\.com"+
        "|p[0-9]+-novel(?:-seo|-sign)?\\.byteimg\\.com|p[0-9]+\\.douyinpic\\.com"+
        "|(?:novel|reading)\\.snssdk\\.com");
    public static String media(String source) {
        if (source==null) return null;
        int begin;
        if (source.startsWith("//")) begin=2;
        else if (source.regionMatches(true,0,"http://",0,7)) begin=7;
        else return source;
        int end=begin;
        while (end<source.length()) {
            char c=source.charAt(end);
            if (c=='/' || c=='?' || c=='#') break;
            if (c>127 || end-begin>=257) return source;
            end++;
        }
        String host=source.substring(begin,end);
        if (host.endsWith(":80")) host=host.substring(0,host.length()-3);
        else if (host.endsWith(":443")) host=host.substring(0,host.length()-4);
        if (host.length()>253 || !MEDIA_HOST.matcher(host.toLowerCase(Locale.ROOT)).matches())
            return source;
        return "https://"+host+source.substring(end);
    }

    public static List<String> streams(List<String> sources) {
        List<String> result=new ArrayList<>(sources.size());
        for (String source:sources) result.add(media(source));
        return result;
    }

    public static File cache(Context context) {
        File root=new File(context.getCacheDir(),"xt");
        if (!root.isDirectory()) root.mkdirs();
        return root;
    }

    // The TV app includes LAN debugging and export panels. Keep listeners
    // unavailable in the host app, using their original failure paths.
    public static ServerSocket noLan() throws IOException {
        throw new IOException("LAN export unavailable");
    }

    // WebView cookies are process-wide. On XT account changes remove only
    // cookies for XT's own sites and finish before XT reseeds the account.
    // No cookie data is logged, persisted or exposed to the room.
    public static void resetLogin(CookieManager cookies, ValueCallback<Boolean> done) {
        String[] hosts={"www.xiaohongshu.com","edith.xiaohongshu.com",
                        "www.rednote.com","webapi.rednote.com"};
        Set<String> removals=new LinkedHashSet<>();
        for (String host:hosts) {
            String url="https://"+host+"/";
            String existing=cookies.getCookie(url);
            if (existing==null) continue;
            for (String pair:existing.split(";")) {
                int pos=pair.indexOf('=');
                if (pos<=0) continue;
                String name=pair.substring(0,pos).trim();
                if (!name.matches("[a-zA-Z0-9!#$%&'*+.^_`|~-]+")) continue;
                String removal=url+" "+name+"=; Max-Age=0; Path=/; Secure";
                removals.add(removal);
                removals.add(removal+"; Domain="+host.substring(host.indexOf('.')+1));
            }
        }
        if (removals.isEmpty()) { done.onReceiveValue(false); return; }
        AtomicInteger pending=new AtomicInteger(removals.size());
        for (String req:removals) {
            int i=req.indexOf(' ');
            cookies.setCookie(req.substring(0,i),req.substring(i+1), result -> {
                if (pending.decrementAndGet()==0) done.onReceiveValue(true);
            });
        }
    }

    private static boolean login(Activity a) {
        return a.getClass().getName().equals(XT+"WebViewLoginActivity");
    }
    @Override public void onActivityCreated(Activity a, Bundle state) {
        if (!(a instanceof Screen)) return;
        if (login(a) && logins++==0) acceptBeforeLogin=CookieManager.getInstance().acceptCookie();
        callbacks.onActivityCreated(a,state);
    }
    @Override public void onActivityStarted(Activity a) {
        if (a instanceof Screen) {
            BtWindow.orient(a);
            callbacks.onActivityStarted(a);
        }
    }
    @Override public void onActivityResumed(Activity a) {
        if (a instanceof Screen) callbacks.onActivityResumed(a);
    }
    @Override public void onActivityPaused(Activity a) {
        if (a instanceof Screen) callbacks.onActivityPaused(a);
    }
    @Override public void onActivityStopped(Activity a) {
        if (a instanceof Screen) callbacks.onActivityStopped(a);
    }
    @Override public void onActivitySaveInstanceState(Activity a, Bundle state) {
        if (a instanceof Screen) callbacks.onActivitySaveInstanceState(a,state);
    }
    @Override public void onActivityDestroyed(Activity a) {
        if (!(a instanceof Screen)) return;
        if (login(a) && logins>0 && --logins==0)
            CookieManager.getInstance().setAcceptCookie(acceptBeforeLogin);
        callbacks.onActivityDestroyed(a);
    }
}
