package cn.twoplay.arcade;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Application;
import android.content.DialogInterface;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.AtomicFile;
import android.util.Base64;
import android.view.View;
import android.view.WindowManager;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.util.Locale;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManagerFactory;
import org.json.JSONObject;

/** Only in the Legado process. A deliberate first pairing, then serialized merges.
 * No external app access, password storage, raw response logs or synchronous UI disk I/O. */
final class ReaderCloud {
    private static final Handler UI=new Handler(Looper.getMainLooper());
    private static final ScheduledExecutorService IO=Executors.newSingleThreadScheduledExecutor();
    private static final String MAIN="io.legado.app.ui.main.MainActivity";
    private static volatile String status="";
    private static volatile boolean active;
    private static ScheduledFuture<?> timer;
    private static SSLSocketFactory tls;
    private static final int MAX=8*1024*1024;
    private static final class Auth extends IOException {private static final long serialVersionUID=1L;}
    private static final class Full extends IOException {private static final long serialVersionUID=1L;}
    private ReaderCloud(){}

    // The same host's :443 trusts only the private app CA. Trust the public
    // ISRG roots for this endpoint alone. Retain Android's built-in IP verifier.
    private static SSLSocketFactory factory() throws Exception {
        if(tls!=null)return tls;
        KeyStore store=KeyStore.getInstance(KeyStore.getDefaultType());
        store.load(null);
        CertificateFactory cf=CertificateFactory.getInstance("X.509");
        int n=0;
        for(String der:new String[]{"MIIFazCCA1OgAwIBAgIRAIIQz7DSQONZRGPgu2OCiwAwDQYJKoZIhvcNAQELBQAwTzELMAkGA1UEBhMCVVMxKTAnBgNVBAoTIEludGVybmV0IFNlY3VyaXR5IFJlc2VhcmNoIEdyb3VwMRUwEwYDVQQDEwxJU1JHIFJvb3QgWDEwHhcNMTUwNjA0MTEwNDM4WhcNMzUwNjA0MTEwNDM4WjBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJuZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBYMTCCAiIwDQYJKoZIhvcNAQEBBQADggIPADCCAgoCggIBAK3oJHP0FDfzm54rVygch77ct984kIxuPOZXoHj3dcKi/vVqbvYATyjb3miGbESTtrFj/RQSa78f0uoxmyF+0TM8ukj13Xnfs7j/EvEhmkvBioZxaUpmZmyPfjxwv60pIgbz5MDmgK7iS4+3mX6UA5/TR5d8mUgjU+g4rk8Kb4Mu0UlXjIB0ttov0DiNewNwIRt18jA8+o+u3dpjq+sWT8KOEUt+zwvo/7V3LvSye0rgTBIlDHCNAymg4VMk7BPZ7hm/ELNKjD+Jo2FR3qyHB5T0Y3HsLuJvW5iB4YlcNHlsdu87kGJ55tukmi8mxdAQ4Q7e2RCOFvu396j3x+UCB5iPNgiV5+I3lg02dZ77DnKxHZu8A/lJBdiB3QW0KtZB6awBdpUKD9jf1b0SHzUvKBds0pjBqAlkd25HN7rOrFleaJ1/ctaJxQZBKT5ZPt0m9STJEadao0xAH0ahmbWnOlFuhjuefXKnEgV4We0+UXgVCwOPjdAvBbI+e0ocS3MFEvzG6uBQE3xDk3SzynTnjh8BCNAw1FtxNrQHusEwMFxIt4I7mKZ9YIqioymCzLq9gwQbooMDQaHWBfEbwrbwqHyGO0aoSCqI3Haadr8faqU9GY/rOPNk3sgrDQoo//fb4hVC1CLQJ13hef4Y53CIrU7m2Ys6xt0nUW7/vGT1M0NPAgMBAAGjQjBAMA4GA1UdDwEB/wQEAwIBBjAPBgNVHRMBAf8EBTADAQH/MB0GA1UdDgQWBBR5tFnme7bl5AFzgAiIyBpY9umbbjANBgkqhkiG9w0BAQsFAAOCAgEAVR9YqbyyqFDQDLHYGmkgJykIrGF1XIpu+ILlaS/V9lZLubhzEFnTIZd+50xx+7LSYK05qAvqFyFWhfFQDlnrzuBZ6brJFe+GnY+EgPbk6ZGQ3BebYhtF8GaV0nxvwuo77x/Py9auJ/GpsMiu/X1+mvoiBOv/2X/qkSsisRcOj/KKNFtY2PwByVS5uCbMiogziUwthDyC3+6WVwW6LLv3xLfHTjuCvjHIInNzktHCgKQ5ORAzI4JMPJ+GslWYHb4phowim57iaztXOoJwTdwJx4nLCgdNbOhdjsnvzqvHu7UrTkXWStAmzOVyyghqpZXjFaH3pO3JLF+l+/+sKAIuvtd7u+Nxe5AW0wdeRlN8NwdCjNPElpzVmbUq4JUagEiuTDkHzsxHpFKVK7q4+63SM1N95R1NbdWhscdCb+ZAJzVcoyi3B43njTOQ5yOf+1CceWxG1bQVs5ZufpsMljq4Ui0/1lvh+wjChP4kqKOJ2qxq4RgqsahDYVvTH9w7jXbyLeiNdd8XM2w9U/t7y0Ff/9yi0GE44Za4rF2LN9d11TPAmRGunUHBcnWEvgJBQl9nJEiU0Zsnvgc/ubhPgXRR4Xq37Z0j4r7g1SgEEzwxA57demyPxgcYxn/eR44/KJ4EBs+lVDR3veyJm+kXQ99b21/+jh5Xos1AnX5iItreGCc=","MIICGzCCAaGgAwIBAgIQQdKd0XLq7qeAwSxs6S+HUjAKBggqhkjOPQQDAzBPMQswCQYDVQQGEwJVUzEpMCcGA1UEChMgSW50ZXJuZXQgU2VjdXJpdHkgUmVzZWFyY2ggR3JvdXAxFTATBgNVBAMTDElTUkcgUm9vdCBYMjAeFw0yMDA5MDQwMDAwMDBaFw00MDA5MTcxNjAwMDBaME8xCzAJBgNVBAYTAlVTMSkwJwYDVQQKEyBJbnRlcm5ldCBTZWN1cml0eSBSZXNlYXJjaCBHcm91cDEVMBMGA1UEAxMMSVNSRyBSb290IFgyMHYwEAYHKoZIzj0CAQYFK4EEACIDYgAEzZvVn4CDCuwJSvMWSj5cz3es3mcFDR0HttwW+1qLFNvicWDEukWVEYmO6gbf9yoWHKS5xcUy4APgHoIYOIvXRdgKam7mAHf7AlF9ItgKbppbd9/w+kHsOdx1ymgHDB/qo0IwQDAOBgNVHQ8BAf8EBAMCAQYwDwYDVR0TAQH/BAUwAwEB/zAdBgNVHQ4EFgQUfEKWrt5LSDv6kviejM9ti6lyN5UwCgYIKoZIzj0EAwMDaAAwZQIwe3lORlCEwkSHRhtFcP9Ymd70/aTSVaYgLXTWNLxBo1BfASdWtL4ndQavEi51mI38AjEAi/V3bNTIZargCyzuFJ0nN6T5U6VR5CmD1/iQMVtCnwr1/q4AaOeMSQ+2b1tbFfLn"}){
            store.setCertificateEntry("isrg"+(++n),cf.generateCertificate(
                new ByteArrayInputStream(Base64.decode(der,Base64.DEFAULT))));
        }
        TrustManagerFactory f=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        f.init(store);
        SSLContext c=SSLContext.getInstance("TLS");
        c.init(null,f.getTrustManagers(),null);
        return tls=c.getSocketFactory();
    }
    private static JSONObject request(String op, JSONObject body, String token) throws Exception {
        URL u=new URL("https",new URL(LocalSite.SAND_EXIT).getHost(),8443,"/read/api/"+op);
        HttpsURLConnection h=(HttpsURLConnection)u.openConnection();
        try{
            h.setSSLSocketFactory(factory());
            h.setUseCaches(false);h.setInstanceFollowRedirects(false);
            h.setConnectTimeout(8000);h.setReadTimeout(22000);
            h.setDoOutput(true);h.setRequestMethod("POST");
            h.setRequestProperty("Content-Type","application/json");
            h.setRequestProperty("Origin","https://"+u.getAuthority());
            h.setRequestProperty("X-Reader","1");
            if(token!=null)h.setRequestProperty("X-Reader-Native",token);
            byte[] data=body.toString().getBytes(StandardCharsets.UTF_8);
            if(data.length>MAX)throw new Full();
            h.setFixedLengthStreamingMode(data.length);
            try(OutputStream out=h.getOutputStream()){out.write(data);}
            int code=h.getResponseCode();
            if(code==401)throw new Auth();
            if(code==413)throw new Full();
            if(code!=200)throw new IOException();
            try(InputStream in=h.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                byte[] block=new byte[16384];int k;
                while((k=in.read(block))!=-1){
                    if(buf.size()+k>MAX)throw new Full();
                    buf.write(block,0,k);
                }
                return new JSONObject(buf.toString("UTF-8"));
            }
        }finally{h.disconnect();}
    }
    private static AtomicFile file(Application app){
        return new AtomicFile(new File(app.getNoBackupFilesDir(),"zhichi-reader-cloud-v1"));
    }
    private static JSONObject account(Application app)throws Exception{
        AtomicFile f=file(app);
        if(!f.getBaseFile().exists())return new JSONObject();
        return new JSONObject(new String(f.readFully(),StandardCharsets.UTF_8));
    }
    private static void commit(Application app,JSONObject record)throws Exception{
        AtomicFile f=file(app);FileOutputStream out=f.startWrite();
        try{out.write(record.toString().getBytes(StandardCharsets.UTF_8));f.finishWrite(out);}
        catch(Exception ex){f.failWrite(out);throw ex;}
    }
    private static void toast(Activity a,String text){
        if(a!=null)UI.post(()->{if(!a.isDestroyed()&&!a.isFinishing())Toast.makeText(a,text,Toast.LENGTH_LONG).show();});
    }
    private static void sync(Application app,Activity notify){
        try{
            JSONObject store=account(app);
            String token=store.optString("token","");
            if(token.isEmpty())return;
            Thread.currentThread().setContextClassLoader(app.getClass().getClassLoader());
            JSONObject state=ReaderLibrary.snapshot(app);
            byte[] local=state.toString().getBytes(StandardCharsets.UTF_8);
            if(local.length>MAX)throw new Full();
            String hash=Base64.encodeToString(MessageDigest.getInstance("SHA-256").digest(local),Base64.NO_WRAP);
            int rev=store.optInt("revision",-1);
            JSONObject data=null;
            if(rev>=0 && hash.equals(store.optString("hash"))){
                data=request("sync",new JSONObject().put("probe",true).put("revision",rev),token);
                if(!data.optBoolean("unchanged"))data=null;
            }
            if(data==null){
                data=request("sync",new JSONObject().put("revision",rev).put("state",state),token);
                if(!data.getString("user").equals(store.getString("user")))throw new Auth();
                ReaderLibrary.merge(app,state,data);
                store.put("revision",data.getInt("revision")).put("hash",hash)
                    .put("skipped",data.optInt("skipped",0));
                commit(app,store);
            }
            int skip=store.optInt("skipped",0);
            status="已同步 · "+android.text.format.DateFormat.format("MM-dd HH:mm",System.currentTimeMillis())
                +(skip==0?"":" · "+skip+" 项仅本地保留");
        }catch(Auth e){
            status="授权已到期，请重新连接";
            try{JSONObject o=account(app);o.remove("token");commit(app,o);}catch(Exception ignored){}
        }catch(Full e){status="同步内容较大，已保留本机数据";}
        catch(Exception|LinkageError e){status="同步未完成，已保留本机数据，稍后自动重试";}
        toast(notify,status);
    }
    static synchronized void resume(Activity a){
        active=true;
        Application app=a.getApplication();
        if(timer!=null)timer.cancel(false);
        timer=IO.scheduleWithFixedDelay(()->{if(active)sync(app,null);},
            MAIN.equals(a.getClass().getName())?1:5,45,TimeUnit.SECONDS);
    }
    static synchronized void pause(Activity a){
        active=false;
        if(timer!=null)timer.cancel(false);
        Application app=a.getApplication();
        timer=IO.schedule(()->sync(app,null),1000,TimeUnit.MILLISECONDS);
    }
    private static void revoke(String token){
        try{request("unlink",new JSONObject(),token);}catch(Exception ignored){}
    }
    private static void show(Activity a,AlertDialog d){
        if(a.isDestroyed()||a.isFinishing())return;
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        d.show();
    }
    private static AlertDialog.Builder builder(Activity a){
        return new AlertDialog.Builder(a,android.R.style.Theme_DeviceDefault_Dialog_Alert);
    }
    static void settings(Activity a){
        Application app=a.getApplication();
        IO.execute(()->{
            try{
                JSONObject current=account(app);
                UI.post(()->{
                    if(a.isDestroyed()||a.isFinishing())return;
                    if(current.has("token")){
                        show(a,builder(a).setTitle("跨端同步 · "+current.optString("user"))
                            .setMessage((status.isEmpty()?"已连接网页书架":status)+"\n\n打开或离开阅读时自动同步。公开网络书、进度、书签和兼容的书源会合并。私密书和本地文件留在本机。")
                            .setPositiveButton("立即同步",(d,i)->IO.execute(()->sync(app,a)))
                            .setNeutralButton("断开连接",(d,i)->IO.execute(()->{
                                try{
                                    JSONObject old=account(app);String key=old.getString("token");
                                    old.remove("token");commit(app,old);status="";
                                    toast(a,"已断开，书架和进度均保留");revoke(key);
                                }catch(Exception ex){toast(a,"断开失败，请重试");}
                            })).setNegativeButton("关闭",null).create());
                    }else enter(a,current.optString("user",""));
                });
            }catch(Exception ex){toast(a,"无法读取连接设置，本机书架已保留");}
        });
    }
    private static void enter(Activity a,String prior){
        int pad=Math.round(24*a.getResources().getDisplayMetrics().density);
        EditText input=new EditText(a);
        input.setSingleLine();input.setHint("16 位私人阅读码");
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        LinearLayout view=new LinearLayout(a);view.setPadding(pad,0,pad,0);view.addView(input,-1,-2);
        AlertDialog d=builder(a).setTitle("连接网页书架")
          .setMessage("输入与 iPhone 网页相同的私人阅读码。"+(prior.isEmpty()?"":"此书架已关联"+prior+"，请使用原阅读码。"))
          .setView(view).setPositiveButton("下一步",null).setNegativeButton("取消",null).create();
        show(a,d);
        d.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener(v->{
            String code=input.getText().toString().trim().replaceFirst("^读者[一二]\\s+","").replaceAll("[\\s-]","").toUpperCase(Locale.ROOT);
            if(!code.matches("[A-Z2-9]{16}")){input.setError("请核对 16 位阅读码");return;}
            v.setEnabled(false);
            IO.execute(()->{
                try{
                    JSONObject session=request("link",new JSONObject().put("code",code),null);
                    String who=session.getString("user"),token=session.getString("token");
                    if(!token.matches("[a-zA-Z0-9_-]{43}"))throw new IOException();
                    if(!prior.isEmpty()&&!prior.equals(who)){revoke(token);throw new Auth();}
                    UI.post(()->{
                        if(!d.isShowing()||a.isDestroyed()||a.isFinishing()){IO.execute(()->revoke(token));return;}
                        input.setText("");d.dismiss();
                        AlertDialog confirm=builder(a).setTitle("确认连接「"+who+"」")
                            .setMessage("请确认这是你在网页使用的身份。将合并两端的网络书架、进度、书签和公开书源，并备份到夸克。空书架不会覆盖已有藏书。私密分组、本地文件和含登录信息的规则留在本机。")
                            .setPositiveButton("连接并合并",(dialog,i)->IO.execute(()->{
                                try{
                                    Application app=a.getApplication();
                                    commit(app,session);sync(app,a);
                                }catch(Exception ex){toast(a,"连接未保存，请重试");}
                            })).setNegativeButton("取消",(dialog,i)->IO.execute(()->revoke(token))).create();
                        confirm.setOnCancelListener(dialog->IO.execute(()->revoke(token)));
                        show(a,confirm);
                    });
                }catch(Exception e){
                    UI.post(()->{if(d.isShowing()){v.setEnabled(true);input.setError(e instanceof Auth?"请核对原阅读码":"暂时无法连接，请重试");}});
                }
            });
        });
    }
}
