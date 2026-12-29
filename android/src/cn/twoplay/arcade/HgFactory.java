package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.Intent;
import android.content.res.loader.ResourcesLoader;
import android.content.res.loader.ResourcesProvider;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;
import android.widget.HorizontalScrollView;
import android.widget.LinearLayout;
import android.widget.TextView;
import dalvik.system.DelegateLastClassLoader;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * The short-drama activity runs beside the existing call and WebView. Its
 * Media3 and AndroidX classes are loaded privately; its resources belong to
 * that Activity alone, never to Application or the lobby's Resources.
 */
public final class HgFactory extends ReaderFactory {
    private static final String ENTRY="reader/hongguo.apk";
    private static Application host;
    private static volatile Module module;

    @Override public Application instantiateApplication(ClassLoader cl,String name)
            throws InstantiationException, IllegalAccessException, ClassNotFoundException {
        Application app=super.instantiateApplication(cl,name);
        host=app;
        return app;
    }

    static void prepare(Context context) throws Exception {
        if(module==null)load(context);
    }

    private static synchronized Module load(Context context) throws Exception {
        if(module!=null)return module;
        File dir=new File(context.getCodeCacheDir(),"hongguo");
        if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Hongguo code cache");
        try(ZipFile pack=new ZipFile(context.getApplicationInfo().sourceDir)){
            ZipEntry digest=pack.getEntry(ENTRY+".sha256"),entry=pack.getEntry(ENTRY);
            if(digest==null||digest.getSize()!=64||entry==null||entry.getSize()<=0||
                    entry.getSize()>16L*1024*1024)throw new IOException("Missing Hongguo package");
            byte[] hex=new byte[64];
            try(java.io.DataInputStream in=new java.io.DataInputStream(pack.getInputStream(digest))){
                in.readFully(hex);
            }
            String hash=new String(hex,StandardCharsets.US_ASCII);
            if(!hash.matches("[a-f0-9]{64}"))throw new IOException("Invalid Hongguo hash");
            // Only load the code signed into this installation. A replacement
            // install atomically replaces this one cache file, never user data.
            File apk=new File(dir,"module.apk");
            if(!valid(apk,entry.getSize(),hash)){
                File part=File.createTempFile("pack-",".tmp",dir);
                try{
                    try(InputStream in=pack.getInputStream(entry); FileOutputStream out=new FileOutputStream(part)){
                        if(!part.setReadOnly())throw new IOException("Cannot protect Hongguo code");
                        byte[] buf=new byte[65536];
                        for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
                        out.getFD().sync();
                    }
                    if(!valid(part,entry.getSize(),hash)||!part.renameTo(apk))throw new IOException("Hongguo integrity");
                }finally{part.delete();}
            }
            return module=new Module(apk);
        }
    }

    private static boolean valid(File file,long size,String hex) throws Exception {
        if(!file.isFile()||file.canWrite()||file.length()!=size)return false;
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(file)){
            byte[] buf=new byte[65536];
            for(int n;(n=in.read(buf))!=-1;)hash.update(buf,0,n);
        }
        byte[] bytes=hash.digest();
        for(int i=0;i<bytes.length;i++)
            if((bytes[i]&255)!=Integer.parseInt(hex.substring(2*i,2*i+2),16))return false;
        return true;
    }

    @Override public Activity instantiateActivity(ClassLoader cl,String name,Intent intent)
            throws InstantiationException, IllegalAccessException, ClassNotFoundException {
        if(!HgPlayer.ACTIVITY.equals(name))return super.instantiateActivity(cl,name,intent);
        try{
            // The regular path preloads off-thread. A task restored by Android
            // after process death may arrive here before the lobby is alive.
            Module m=load(host);
            Activity screen=super.instantiateActivity(m.loader,name,intent);
            screen.registerActivityLifecycleCallbacks(m);
            return screen;
        }catch(Exception e){throw new InstantiationException("Cannot create Hongguo activity");}
    }

    private static final class Module implements Application.ActivityLifecycleCallbacks {
        final DelegateLastClassLoader loader;
        final ResourcesLoader resources=new ResourcesLoader();
        final java.lang.reflect.Method theme;
        Module(File apk) throws Exception {
            // Both BT and Hongguo package Media3 widgets with the same binary
            // names. LayoutInflater caches constructors process-wide, keyed by
            // name, and accepts constructors belonging to *any* parent loader.
            // Delegate-last with the app as parent could therefore reuse a
            // BT AspectRatioFrameLayout inside Hongguo's PlayerView. Use only
            // the framework as parent. The module ships its own dependencies.
            loader=new DelegateLastClassLoader(apk.getAbsolutePath(),Activity.class.getClassLoader());
            Class<?> screen=loader.loadClass(HgPlayer.ACTIVITY);
            if(screen.getClassLoader()!=loader||!Activity.class.isAssignableFrom(screen))
                throw new ClassNotFoundException("Hongguo module");
            theme=screen.getMethod("duoTheme");
            HgPlayer.validate(screen);
            try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(apk,ParcelFileDescriptor.MODE_READ_ONLY)){
                resources.addProvider(ResourcesProvider.loadFromApk(fd));
            }
        }
        @Override public void onActivityPreCreated(Activity a,Bundle b){
            a.getResources().addLoaders(resources);
            try{a.setTheme((int)theme.invoke(a));}
            catch(ReflectiveOperationException e){throw new IllegalStateException("Missing Hongguo theme",e);}
        }
        @Override public void onActivityPostCreated(Activity a,Bundle b){
            // The original catalogue replaces its column on every tab change
            // and rotation. Watch that host only, never the shared WebView.
            ViewGroup content=a.findViewById(android.R.id.content);
            if(content==null||!(content.getChildAt(0) instanceof FrameLayout))return;
            FrameLayout shell=(FrameLayout)content.getChildAt(0);
            if(!(shell.getChildAt(0) instanceof FrameLayout))return;
            FrameLayout root=(FrameLayout)shell.getChildAt(0);
            root.getViewTreeObserver().addOnGlobalLayoutListener(()->fitNavigation(root));
        }
        private static void fitNavigation(FrameLayout root){
            // The TV header squeezes its trailing tools to zero on a phone.
            // Give the original buttons a scrolling parent. Keep their IDs,
            // handlers, selected state and D-pad chain intact.
            int width=root.getWidth();
            if(width<=0||width>=900*root.getResources().getDisplayMetrics().density)return;
            for(int i=0;i<root.getChildCount();i++){
                if(!(root.getChildAt(i) instanceof LinearLayout))continue;
                LinearLayout column=(LinearLayout)root.getChildAt(i);
                if(column.getOrientation()!=LinearLayout.VERTICAL||
                        !(column.getChildAt(0) instanceof LinearLayout))continue;
                LinearLayout bar=(LinearLayout)column.getChildAt(0);
                if(bar.getOrientation()!=LinearLayout.HORIZONTAL||bar.getChildCount()<7||
                        !(bar.getChildAt(1) instanceof TextView)||!(bar.getChildAt(2) instanceof TextView)||
                        !"首页".contentEquals(((TextView)bar.getChildAt(1)).getText())||
                        !"搜索".contentEquals(((TextView)bar.getChildAt(2)).getText()))continue;
                HorizontalScrollView rail=new HorizontalScrollView(root.getContext());
                rail.setFillViewport(true);
                rail.setHorizontalFadingEdgeEnabled(true);
                View focus=bar.findFocus();
                ViewGroup.LayoutParams params=bar.getLayoutParams();
                column.removeViewAt(0);
                rail.addView(bar,new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.WRAP_CONTENT,ViewGroup.LayoutParams.WRAP_CONTENT));
                column.addView(rail,0,params);
                if(focus!=null)focus.requestFocus();
                return;
            }
        }
        public void onActivityCreated(Activity a,Bundle b){}
        public void onActivityStarted(Activity a){}
        public void onActivityResumed(Activity a){}
        public void onActivityPaused(Activity a){}
        public void onActivityStopped(Activity a){}
        public void onActivitySaveInstanceState(Activity a,Bundle b){}
        public void onActivityDestroyed(Activity a){}
    }
}
