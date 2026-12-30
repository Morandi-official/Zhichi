package cn.twoplay.arcade;

import android.app.*;
import android.content.*;
import android.content.pm.ApplicationInfo;
import android.content.res.loader.ResourcesLoader;
import android.content.res.loader.ResourcesProvider;
import android.database.Cursor;
import android.net.Uri;
import android.os.*;
import dalvik.system.DelegateLastClassLoader;
import java.io.*;
import java.security.MessageDigest;
import java.util.zip.*;

/**
 * Only the private :reader process uses the reader's own classes and resource table.
 * No package installer, downloaded code, hidden APIs or changes to host AndroidX.
 */
public class ReaderFactory extends AppComponentFactory {
    static final String DIGEST="2e20ddb6f384967dc84a7da3c9e43bb9afc35b972207d550c9afd0d065afe119";
    private static File product;
    private static boolean valid(File f) throws Exception {
        if(!f.isFile() || f.canWrite() || f.length()!=74014133L) return false;
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        try(InputStream in=new FileInputStream(f)){
            byte[] buf=new byte[131072];
            for(int n;(n=in.read(buf))!=-1;) hash.update(buf,0,n);
        }
        return DIGEST.equals(new java.math.BigInteger(1,hash.digest()).toString(16));
    }
    private static File readerFile(ApplicationInfo info) throws Exception {
        File dir=new File(info.dataDir,"code_cache/legado");
        if(!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Reader cache");
        File apk=new File(dir,DIGEST+".apk");
        if(valid(apk)) return apk;
        File tmp=File.createTempFile("pack-",".tmp",dir);
        try{
            try(ZipFile zip=new ZipFile(info.sourceDir);
                InputStream in=zip.getInputStream(zip.getEntry("reader/legado.apk"));
                FileOutputStream out=new FileOutputStream(tmp)){
                if(!tmp.setReadOnly()) throw new IOException("Cannot protect reader code");
                byte[] buf=new byte[131072];
                for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
                out.getFD().sync();
            }
            if(!valid(tmp) || !tmp.renameTo(apk)) throw new IOException("Reader integrity");
        }finally{tmp.delete();}
        return apk;
    }
    @Override public ClassLoader instantiateClassLoader(ClassLoader parent, ApplicationInfo info) {
        if(Build.VERSION.SDK_INT>=30 && (info.packageName+".music").equals(Application.getProcessName()))
            return CarModule.load(parent,info);
        if(Build.VERSION.SDK_INT<30 || !(info.packageName+":reader").equals(Application.getProcessName())) return parent;
        try{
            product=readerFile(info);
            String path=product.getAbsolutePath();
            return new DelegateLastClassLoader(path,path+"!/lib/arm64-v8a",parent);
        }catch(Exception e){throw new IllegalStateException("Reader module unavailable",e);}
    }
    @Override public Application instantiateApplication(ClassLoader cl,String name)
            throws InstantiationException, IllegalAccessException, ClassNotFoundException {
        if(CarModule.running())return super.instantiateApplication(cl, "cn.twoplay.arcade.CarEntry");
        return super.instantiateApplication(cl,product==null?name:"io.legado.app.App");
    }
    @Override public Activity instantiateActivity(ClassLoader cl,String name,Intent intent)
            throws InstantiationException,IllegalAccessException,ClassNotFoundException {
        if(CarModule.running() && "com.netease.cloudmusic.activity.CloudMusicRNActivity".equals(name))
            return super.instantiateActivity(cl,"cn.twoplay.arcade.CarHome",intent);
        return super.instantiateActivity(cl,name,intent);
    }
    // A host drawable can have the same ID as a reader dimension. An exact
    // density match beats the reader's default value even with a later loader.
    // Install the pinned reader's numeric values only in this private process.
    static ResourcesProvider numericTable(Context app,File base,String name) throws IOException {
        File table=File.createTempFile("values-", ".arsc", base.getParentFile());
        try {
            try (ZipFile outer=new ZipFile(app.getApplicationInfo().sourceDir)) {
                ZipEntry entry=outer.getEntry(name);
                if(entry==null || entry.getSize()<12 || entry.getSize()>16*1024*1024)
                    throw new IOException("Reader value table missing");
                try (InputStream input=outer.getInputStream(entry);
                     FileOutputStream out=new FileOutputStream(table)) {
                    byte[] block=new byte[32768];
                    for(int n;(n=input.read(block))!=-1;) out.write(block,0,n);
                }
            }
            try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(table,ParcelFileDescriptor.MODE_READ_ONLY)){
                return ResourcesProvider.loadFromTable(fd,null);
            }
        } finally {
            table.delete(); // the loader retains its own descriptor
        }
    }
    public static final class Bootstrap extends ContentProvider {
        @Override public boolean onCreate(){
            Application app=(Application)getContext().getApplicationContext();
            final ResourcesLoader assets=new ResourcesLoader();
            try(ParcelFileDescriptor fd=ParcelFileDescriptor.open(product,ParcelFileDescriptor.MODE_READ_ONLY)){
                assets.addProvider(ResourcesProvider.loadFromApk(fd));
                assets.addProvider(numericTable(app,product,"reader/values.arsc"));
            }catch(IOException e){throw new IllegalStateException("Reader assets unavailable",e);}
            app.getResources().addLoaders(assets);
            app.registerActivityLifecycleCallbacks(new ReaderCall.Windows());
            app.registerActivityLifecycleCallbacks(new Application.ActivityLifecycleCallbacks(){
                @Override public void onActivityPreCreated(Activity a,Bundle state){
                    a.getResources().addLoaders(assets);
                    ReaderSeeds.install(app);
                    String name=a.getClass().getName();
                    a.setTheme(name.endsWith(".PermissionActivity")?0x7f140000:
                        name.contains(".association.")||name.endsWith(".SharedReceiverActivity")?0x7f14000d:0x7f140013);
                }
                public void onActivityCreated(Activity a,Bundle b){}
                public void onActivityStarted(Activity a){}
                public void onActivityResumed(Activity a){ReaderShelf.install(a);ReaderCloud.resume(a);}
                public void onActivityPaused(Activity a){ReaderShelf.pause(a);ReaderCloud.pause(a);}
                public void onActivityStopped(Activity a){}
                public void onActivitySaveInstanceState(Activity a,Bundle b){}
                public void onActivityDestroyed(Activity a){}
            });
            ReaderBootstrap.initialize(app);
            return true;
        }
        public Cursor query(Uri u,String[] p,String s,String[] args,String sort){return null;}
        public String getType(Uri u){return null;}
        public Uri insert(Uri u,ContentValues v){return null;}
        public int update(Uri u,ContentValues v,String s,String[] args){return 0;}
        public int delete(Uri u,String s,String[] args){return 0;}
    }
}
