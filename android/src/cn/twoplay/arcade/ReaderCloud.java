package cn.twoplay.arcade;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Application;
import android.content.Context;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.graphics.Typeface;
import android.os.Handler;
import android.os.Looper;
import android.text.InputType;
import android.util.AtomicFile;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.EditText;
import android.widget.TextView;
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
    // Only foreground reader windows may reveal the short-lived view of the code.
    private static AlertDialog sheet;
    private static volatile long screen;
    private static final long REVEAL_MS=45000L;
    private static final class Notice extends IOException {
        private static final long serialVersionUID=1L;
        Notice(String safeMessage){super(safeMessage);}
    }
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
        for(String der:new String[]{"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"}){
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
    // Retain only enabled bits for public origins in this account's current
    // snapshot. Removed origins and newly private rules stay off the wire.
    private static JSONObject flagBase(JSONObject flags,JSONObject allowed)throws Exception{
        JSONObject out=new JSONObject();
        if(flags!=null&&allowed!=null)for(java.util.Iterator<?> it=allowed.keys();it.hasNext();){
            String url=(String)it.next();
            if(flags.opt(url) instanceof Boolean)out.put(url,flags.opt(url));
        }
        return out;
    }
    private static void sync(Application app,Activity notify){
        try{
            JSONObject store=account(app);
            String token=store.optString("token","");
            if(token.isEmpty())return;
            Thread.currentThread().setContextClassLoader(app.getClass().getClassLoader());
            // Capture before the snapshot so a concurrent first install
            // causes a full merge on the next pass.
            String catalogue=ReaderSeeds.syncVersion();
            ReaderLibrary.SourceGuard guard=new ReaderLibrary.SourceGuard();
            JSONObject state=ReaderLibrary.snapshot(app,guard);
            byte[] local=state.toString().getBytes(StandardCharsets.UTF_8);
            if(local.length>MAX)throw new Full();
            MessageDigest digest=MessageDigest.getInstance("SHA-256");
            digest.update(catalogue.getBytes(StandardCharsets.UTF_8));
            String hash=Base64.encodeToString(digest.digest(local),Base64.NO_WRAP);
            int rev=store.optInt("revision",-1);
            JSONObject data=null;
            if(rev>=0 && !catalogue.isEmpty() && hash.equals(store.optString("hash"))){
                data=request("sync",new JSONObject().put("probe",true).put("revision",rev),token);
                if(!data.optBoolean("unchanged"))data=null;
            }
            if(data==null){
                JSONObject eligible=state.getJSONObject("sourceFlags");
                // This is a three-way merge baseline, outside the local digest.
                // Pairing creates a fresh account record without this field.
                state.put("priorFlags",flagBase(store.optJSONObject("sourceFlags"),eligible));
                data=request("sync",new JSONObject().put("revision",rev).put("state",state),token);
                if(!data.getString("user").equals(store.getString("user")))throw new Auth();
                ReaderLibrary.merge(app,state,data,guard);
                JSONObject received=data.optJSONObject("sourceFlags");
                if(received!=null)store.put("sourceFlags",flagBase(received,eligible));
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
        screen++;
        if(sheet!=null&&sheet.getOwnerActivity()==a)sheet.cancel();
        if(timer!=null)timer.cancel(false);
        Application app=a.getApplication();
        timer=IO.schedule(()->sync(app,null),1000,TimeUnit.MILLISECONDS);
    }
    private static void revoke(String token){
        try{request("unlink",new JSONObject(),token);}catch(Exception ignored){}
    }
    private static boolean foreground(Activity a){
        return active&&!a.isDestroyed()&&!a.isFinishing();
    }
    private static boolean visible(Activity a,AlertDialog d){
        return d==sheet&&d.isShowing()&&foreground(a);
    }
    private static boolean show(Activity a,AlertDialog d,Runnable clear){
        if(!foreground(a))return false;
        d.setOwnerActivity(a);
        d.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        d.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        d.setOnDismissListener(dialog->{
            if(sheet==d)sheet=null;
            if(clear!=null)clear.run();
        });
        sheet=d;
        d.show();
        return true;
    }
    private static AlertDialog.Builder builder(Activity a){
        return new AlertDialog.Builder(a,android.R.style.Theme_DeviceDefault_Dialog_Alert);
    }

    // Read the same install credentials as ProfileStore. The lobby and Legado
    // run in different processes. Ask Android to reload on change and always
    // let the server validate the current pair, including after a device change.
    @SuppressWarnings("deprecation")
    private static JSONObject personal(Application app)throws Exception{
        SharedPreferences auth=app.getSharedPreferences("duo_install_v2",Context.MODE_MULTI_PROCESS);
        String device=auth.getString("credential",""),record=auth.getString("owner","");
        if(!auth.getBoolean("offline",false)||auth.getBoolean("restorePending",false)||
                !device.matches("[a-f0-9]{64}")||record.length()<2||record.length()>512||
                (record.charAt(0)!='0'&&record.charAt(0)!='1'))
            throw new Notice("请先回到智齿大厅，完成这台设备的账号绑定。");
        JSONObject identity=new JSONObject(record.substring(1));
        Object name=identity.opt("name"),avatar=identity.opt("avatar"),key=identity.opt("key");
        if(!(name instanceof String)||((String)name).trim().isEmpty()||((String)name).length()>80||
                !(avatar instanceof Integer)||(Integer)avatar<0||(Integer)avatar>=20||
                !(key instanceof String)||!((String)key).matches("[a-f0-9]{32}"))
            throw new Notice("请回到智齿大厅重新确认账号。");
        // This is a native-only request to the app's existing HTTPS origin.
        // No WebView/room messages, URL parameters, cookie storage or redirects.
        HttpsURLConnection c=(HttpsURLConnection)new URL(new URL(LocalSite.SAND_EXIT),"/v1/reader-code").openConnection();
        try{
            c.setUseCaches(false);c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(8000);c.setReadTimeout(10000);
            c.setRequestMethod("POST");c.setDoOutput(true);
            c.setRequestProperty("X-Zhichi-Install",device);
            c.setRequestProperty("Content-Type","application/json");
            c.setRequestProperty("Cache-Control","no-store");
            byte[] payload=new JSONObject().put("key",key).toString().getBytes(StandardCharsets.UTF_8);
            c.setFixedLengthStreamingMode(payload.length);
            try(OutputStream out=c.getOutputStream()){out.write(payload);}
            int status=c.getResponseCode();
            if(status==401||status==403)throw new Notice("这台设备未获授权，请回到智齿大厅确认账号。");
            if(status==429)throw new Notice("查看次数较多，请稍后再试。");
            if(status==503)throw new Notice("私人阅读码暂不可用，请稍后再试。");
            if(status!=200)throw new IOException();
            try(InputStream in=c.getInputStream();ByteArrayOutputStream data=new ByteArrayOutputStream()){
                byte[] buf=new byte[512];int count;
                while((count=in.read(buf))!=-1){
                    if(data.size()+count>1024)throw new IOException();
                    data.write(buf,0,count);
                }
                JSONObject card=new JSONObject(data.toString("UTF-8"));
                if(!card.getString("code").matches("[A-Z2-9]{4}(-[A-Z2-9]{4}){3}")||
                        !card.getString("user").matches("读者[一二]"))throw new IOException();
                return card;
            }
        }finally{c.disconnect();}
    }
    private static String failure(Exception e){
        if(e instanceof Notice)return e.getMessage();
        return e instanceof Auth?"阅读码验证失败，请重新查看。":"暂时无法连接，请检查网络后重试。";
    }
    private static int dp(Activity a,int n){
        return Math.round(a.getResources().getDisplayMetrics().density*n);
    }
    private static LinearLayout panel(Activity a){
        // The embedded MD3 theme resolves buttonBarButtonStyle to a different
        // resource type on some API levels. Use only system dialog defaults.
        LinearLayout box=new LinearLayout(builder(a).getContext());
        box.setOrientation(LinearLayout.VERTICAL);
        box.setPadding(dp(a,20),dp(a,4),dp(a,20),dp(a,4));
        box.setSaveEnabled(false);
        box.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        if(android.os.Build.VERSION.SDK_INT>=30)
            box.setImportantForContentCapture(View.IMPORTANT_FOR_CONTENT_CAPTURE_NO_EXCLUDE_DESCENDANTS);
        return box;
    }
    static void settings(Activity a){
        final long generation=++screen;
        IO.execute(()->{
            try{
                JSONObject current=account(a.getApplication());
                UI.post(()->{
                    if(generation==screen&&foreground(a))menu(a,current.optString("user",""),current.has("token"));
                });
            }catch(Exception ex){toast(a,"无法读取连接设置，本机书架已保留");}
        });
    }
    private static void menu(Activity a,String prior,boolean connected){
        LinearLayout box=panel(a);
        Button see=new Button(box.getContext());
        see.setText("查看我的阅读码");
        box.addView(see,-1,-2);
        EditText input=new EditText(box.getContext());
        AlertDialog.Builder b=builder(a).setView(box);
        if(connected){
            b.setTitle("跨端同步 · "+prior)
             .setMessage((status.isEmpty()?"已连接网页书架":status)+"\n打开或离开阅读时自动同步。")
             .setPositiveButton("立即同步",(d,i)->IO.execute(()->sync(a.getApplication(),a)))
             .setNeutralButton("断开连接",(d,i)->IO.execute(()->{
                try{
                    Application app=a.getApplication();
                    JSONObject old=account(app);String key=old.getString("token");
                    old.remove("token");commit(app,old);status="";
                    toast(a,"已断开，书架和进度均保留");revoke(key);
                }catch(Exception ex){toast(a,"断开失败，请重试");}
             })).setNegativeButton("关闭",null);
        }else{
            input.setSingleLine();input.setHint("或输入 16 位私人阅读码");
            input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
            input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
            input.setSaveEnabled(false);
            input.setImeOptions(android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
            box.addView(input,-1,-2);
            b.setTitle("连接网页书架")
             .setMessage(prior.isEmpty()?"iPhone 网页和安卓使用同一个私人阅读码。":"此书架已关联"+prior+"，请使用原阅读码。")
             .setPositiveButton("下一步",null).setNegativeButton("取消",null);
        }
        AlertDialog d=b.create();
        if(!show(a,d,()->input.setText("")))return;
        see.setOnClickListener(v->{
            d.dismiss();
            reveal(a,prior,connected);
        });
        if(!connected)d.getButton(DialogInterface.BUTTON_POSITIVE).setOnClickListener(v->{
            String code=input.getText().toString().trim().replaceFirst("^读者[一二]\\s+","").replaceAll("[\\s-]","").toUpperCase(Locale.ROOT);
            if(!code.matches("[A-Z2-9]{16}")){input.setError("请核对 16 位阅读码");return;}
            see.setEnabled(false);
            connect(a,d,prior,code,v,()->see.setEnabled(true));
        });
    }
    private static void reveal(Activity a,String prior,boolean connected){
        LinearLayout box=panel(a);
        TextView number=new TextView(box.getContext());
        number.setTypeface(Typeface.MONOSPACE,Typeface.BOLD);
        number.setGravity(Gravity.CENTER);
        number.setSingleLine(true);
        number.setAutoSizeTextTypeUniformWithConfiguration(11,24,1,TypedValue.COMPLEX_UNIT_SP);
        number.setSaveEnabled(false);number.setTextIsSelectable(false);
        number.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        box.addView(number,-1,dp(a,52));
        TextView hint=new TextView(box.getContext());
        hint.setGravity(Gravity.CENTER);
        hint.setText("正在确认这台设备…");
        box.addView(hint,-1,-2);
        AlertDialog.Builder b=builder(a).setTitle("我的阅读码").setView(box).setNegativeButton("关闭",null);
        if(!connected)b.setPositiveButton("用此码连接",null);
        AlertDialog d=b.create();
        Runnable hide=()->{if(d.isShowing())d.dismiss();};
        if(!show(a,d,()->{number.setText("");UI.removeCallbacks(hide);}))return;
        Button use=d.getButton(DialogInterface.BUTTON_POSITIVE);
        if(!connected)use.setVisibility(View.GONE);
        IO.execute(()->{
            try{
                if(!active)return;
                JSONObject card=personal(a.getApplication());
                String who=card.getString("user"),code=card.getString("code");
                UI.post(()->{
                    if(!visible(a,d))return;
                    d.setTitle("我的阅读码 · "+who);
                    number.setText(code);
                    UI.postDelayed(hide,REVEAL_MS);
                    if(!prior.isEmpty()&&!prior.equals(who)){
                        hint.setText("与本机已关联的书架不一致，已阻止合并。\n阅读码将在 45 秒后收起。");
                        return;
                    }
                    hint.setText("在 iPhone 网页输入此码即可登录。\n请勿分享，45 秒后自动收起。");
                    if(!connected){
                        use.setVisibility(View.VISIBLE);
                        use.setOnClickListener(v->connect(a,d,who,number.getText().toString().replace("-",""),v,()->{}));
                    }
                });
            }catch(Exception e){
                String message=failure(e);
                UI.post(()->{if(visible(a,d))hint.setText(message);});
            }
        });
    }
    private static void connect(Activity a,AlertDialog d,String prior,String code,View button,Runnable retry){
        button.setEnabled(false);
        long generation=screen;
        IO.execute(()->{
            try{
                if(generation!=screen||!active)return;
                JSONObject card=personal(a.getApplication());
                String who=card.getString("user");
                if(!prior.isEmpty()&&!prior.equals(who))throw new Notice("此设备与原书架不一致，未合并数据。");
                if(!code.equals(card.getString("code").replace("-","")))throw new Notice("请输入本人的私人阅读码。");
                if(generation!=screen||!active)return;
                JSONObject session=request("link",new JSONObject().put("code",code),null);
                String token=session.getString("token");
                if(!token.matches("[a-zA-Z0-9_-]{43}"))throw new IOException();
                if(!who.equals(session.optString("user"))){revoke(token);throw new Auth();}
                UI.post(()->{
                    if(!visible(a,d)){IO.execute(()->revoke(token));return;}
                    d.dismiss();
                    confirm(a,who,token);
                });
            }catch(Exception e){
                String message=failure(e);
                UI.post(()->{if(visible(a,d)){button.setEnabled(true);retry.run();toast(a,message);}});
            }
        });
    }
    private static void confirm(Activity a,String who,String token){
        AlertDialog d=builder(a).setTitle("确认连接「"+who+"」")
            .setMessage("将合并两端的网络书架、进度、书签和公开书源，并备份到夸克。空书架不会覆盖已有藏书。私密分组、本地文件和含登录信息的规则留在本机。")
            .setPositiveButton("连接并合并",(dialog,i)->IO.execute(()->{
                try{
                    Application app=a.getApplication();
                    commit(app,new JSONObject().put("user",who).put("token",token));
                    sync(app,a);
                }catch(Exception ex){toast(a,"连接未保存，请重试");}
            })).setNegativeButton("取消",(dialog,i)->IO.execute(()->revoke(token))).create();
        d.setOnCancelListener(dialog->IO.execute(()->revoke(token)));
        if(!show(a,d,null))IO.execute(()->revoke(token));
    }
}
