package cn.twoplay.cloudprobe;

import android.app.Instrumentation;
import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Looper;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.DataOutputStream;
import java.io.InputStream;
import java.lang.reflect.Constructor;
import java.lang.reflect.Method;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Never packaged with the product. Uses the app's own profile and save APIs.
 * Only offline scratch-signed API 35 emulator installations with a synthetic
 * profile can transfer this run's single test slot. No shell data extraction. */
public final class CloudFixture extends Instrumentation {
    private static final String PKG="cn.twoplay.arcade.unity";
    private static final String URL="https://appassets.androidplatform.net/ui/index.html";
    private static final String SLOT="appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1";
    private static final String EXPECT="{\"qa_fixture\":true,\"levels_unlocked\":[1,1,1,1,0,0,0,0,0,0,0,0]}";
    private static final int MAX=1500000;
    private String phase,nonce,stage="start",token;
    private Object profile;
    private Method install,archive;
    private WebView view;
    private volatile String result;
    private final CountDownLatch ready=new CountDownLatch(1);

    private void require(boolean condition,String marker) {
        stage=marker;
        if(!condition)throw new IllegalStateException(marker);
    }
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        phase=args.getString("phase","");
        nonce=args.getString("nonce","");
        start();
    }
    private void bridge(Context c) throws Exception {
        stage="bridge";
        Class<?> cls=c.getClassLoader().loadClass("cn.twoplay.arcade.ProfileStore");
        Constructor<?> ctor=cls.getDeclaredConstructor(Context.class);
        ctor.setAccessible(true);
        profile=ctor.newInstance(c);
        Method attach=cls.getDeclaredMethod("attach",WebResourceRequest.class,WebResourceResponse.class);
        attach.setAccessible(true);
        WebResourceRequest request=new WebResourceRequest(){
            public Uri getUrl(){return Uri.parse(URL);}
            public boolean isForMainFrame(){return true;}
            public boolean isRedirect(){return false;}
            public boolean hasGesture(){return false;}
            public String getMethod(){return "GET";}
            public Map<String,String> getRequestHeaders(){return Collections.emptyMap();}
        };
        WebResourceResponse page=new WebResourceResponse("text/html","UTF-8",200,"OK",
                Collections.<String,String>emptyMap(),c.getAssets().open("index.html"));
        WebResourceResponse actual=(WebResourceResponse)attach.invoke(profile,request,page);
        ByteArrayOutputStream html=new ByteArrayOutputStream();
        try(InputStream stream=actual.getData()){
            byte[] b=new byte[2048];
            int n;
            while((n=stream.read(b))>0){html.write(b,0,n);require(html.size()<16384,"index-size");}
        }
        Matcher m=Pattern.compile("name=\"duo-profile\" content=\"([^\"]+)\"").matcher(html.toString("UTF-8"));
        require(m.find(),"profile-capability");
        token=m.group(1);
        String snapshot=(String)cls.getMethod("open",String.class).invoke(profile,token);
        require(snapshot!=null&&snapshot.startsWith("{"),"open-profile");
        install=cls.getMethod("installation",String.class,String.class,String.class);
        archive=cls.getMethod("sandArchive",String.class,String.class,String.class);
        require(archive.isAnnotationPresent(JavascriptInterface.class),"js-public");
        new JSONObject((String)install.invoke(profile,token,"open",""));
        JSONObject wrong=new JSONObject((String)archive.invoke(profile,"wrong","read",""));
        require(!wrong.getBoolean("ok")&&"denied".equals(wrong.optString("error")),"reject-bad-capability");
    }
    private JSONObject call(String op,String data) throws Exception {
        long[] wait={0,800,2000,5000};
        for(long delay:wait){
            if(delay>0)Thread.sleep(delay);
            stage="archive-"+op;
            JSONObject r=new JSONObject((String)archive.invoke(profile,token,op,data));
            if(!"busy".equals(r.optString("error")))return r;
        }
        stage="native-still-busy";
        throw new IllegalStateException();
    }
    private String hex(byte[] bytes){
        char[] digits="0123456789abcdef".toCharArray();
        StringBuilder s=new StringBuilder();
        for(byte b:bytes)s.append(digits[(b&255)>>>4]).append(digits[b&15]);
        return s.toString();
    }
    // Only for this isolated offline fixture. Report the schema of the
    // synthetic wallet, never its contents or private preference names.
    private String kind(Object o){
        if(o instanceof JSONObject)return "O";
        if(o instanceof org.json.JSONArray)return "A";
        if(o instanceof Integer)return "I";
        if(o instanceof Long)return "L";
        if(o instanceof String)return "S";
        if(o instanceof Double)return "D";
        if(o==null)return "M";
        return "X";
    }
    private String inspect(Context c,JSONObject result){
        StringBuilder s=new StringBuilder(result.optBoolean("empty")?"empty":result.optString("error","unknown"));
        try{
            java.io.File root=new java.io.File(c.getDataDir(),"shared_prefs");
            String expected=PKG+".v2.playerprefs";
            java.io.File name=new java.io.File(root,expected+".xml");
            s.append("-file").append(name.length());
            Class<?> archive=c.getClassLoader().loadClass("cn.twoplay.arcade.SandArchive");
            Method read=archive.getDeclaredMethod("read",java.io.File.class);
            read.setAccessible(true);
            try{read.invoke(null,name);}
            catch(java.lang.reflect.InvocationTargetException fail){
                Throwable cause=fail.getCause();
                s.append("-").append(cause.getClass().getSimpleName());
                for(StackTraceElement e:cause.getStackTrace())if(e.getClassName().contains("SandArchive")){
                    s.append("-").append(e.getMethodName()).append(e.getLineNumber());break;
                }
            }
            String data=null;
            for(java.io.File f:root.listFiles()){
                String n=f.getName();
                if(!n.endsWith(".xml")||f.length()>6291456)continue;
                boolean same=n.equals(expected+".xml");
                Map<String,?> m=c.getSharedPreferences(n.substring(0,n.length()-4),0).getAll();
                if(same)s.append("-keys").append(m.size());
                if(!m.containsKey("UserData"))continue;
                s.append(same?"-main":"-other").append(kind(m.get("UserData")));
                if(m.get("UserData") instanceof String)data=(String)m.get("UserData");
            }
            if(data==null)return s.toString();
            s.append("-len").append(data.length());
            if(data.startsWith("%")){s.append("-encoded");data=Uri.decode(data);}
            JSONObject obj=new JSONObject(data);
            s.append("-sand").append(kind(obj.opt("sand")));
            JSONObject g=obj.optJSONObject("sand");
            if(g==null)return s.toString();
            s.append("-shape");
            for(String k:new String[]{"gold","curLevelId","props","playedLevelIds","ownCollects","guideRecord","adRecord","localRecord"}){
                Object v=g.opt(k);s.append(kind(v));
                if(v instanceof org.json.JSONArray){
                    org.json.JSONArray a=(org.json.JSONArray)v;s.append(a.length()).append(kind(a.opt(0)));
                }
                if(v instanceof JSONObject&&((JSONObject)v).has("zhichiWalletV2"))
                    s.append("W").append(kind(((JSONObject)v).opt("zhichiWalletV2")));
            }
            if(g.optJSONObject("props")!=null)for(String k:new String[]{"remove","refresh","magnet"})
                s.append(kind(g.getJSONObject("props").opt(k)));
        }catch(Throwable t){s.append("-inspect-").append(t.getClass().getSimpleName());}
        return s.toString();
    }
    private String digest(JSONObject save) throws Exception {
        require(save.getBoolean("ok")&&!save.getBoolean("empty"),"present");
        byte[] b=Base64.decode(save.getString("data"),Base64.NO_WRAP);
        require(b.length==save.getInt("size")&&b.length>0&&b.length<=1048576,"size");
        String sha=hex(MessageDigest.getInstance("SHA-256").digest(b));
        require(sha.equals(save.getString("sha256")),"digest");
        return sha;
    }
    private String blade(Context c,final String restore) throws Exception {
        stage="webview";
        final String program="(()=>{if(location.href!=="+JSONObject.quote(URL)+")return false;"
                +"const k="+JSONObject.quote(SLOT)+";"
                +(restore==null?"":"if(localStorage.getItem(k)!==null)return false;localStorage.setItem(k,"+JSONObject.quote(restore)+");")
                +"return localStorage.getItem(k)})()";
        runOnMainSync(new Runnable(){@Override public void run(){
            view=new WebView(c);
            view.getSettings().setBlockNetworkLoads(true);
            view.getSettings().setDomStorageEnabled(true);
            view.getSettings().setJavaScriptEnabled(true);
            view.setWebViewClient(new WebViewClient(){
                private boolean seen;
                @Override public void onPageFinished(WebView page,String url){
                    if(seen)return;
                    seen=true;
                    page.evaluateJavascript(program,new android.webkit.ValueCallback<String>(){
                        public void onReceiveValue(String value){result=value;ready.countDown();}
                    });
                }
            });
            view.loadDataWithBaseURL(URL,"<!doctype html><title>Test</title>","text/html","UTF-8",null);
        }});
        require(ready.await(25,TimeUnit.SECONDS),"web-timeout");
        if(restore!=null)Thread.sleep(2800);
        runOnMainSync(new Runnable(){@Override public void run(){view.destroy();}});
        require(result!=null&&EXPECT.equals(new JSONTokener(result).nextValue()),"blade-exact");
        return EXPECT;
    }
    private String owner(String row)throws Exception{
        require(row.startsWith("0")||row.startsWith("1"),"profile-prefix");
        JSONObject who=new JSONObject(row.substring(1));
        String key=who.getString("key");
        require(key.matches("[0-9a-f]{32}")&&who.getInt("avatar")==7&&"莓果猫米露".equals(who.getString("name")),"fixture-owner");
        return key;
    }
    private void allow(String row)throws Exception{
        owner(row);
        require("ok".equals(install.invoke(profile,token,"allow",row)),"allow-offline");
    }
    private void send(DataOutputStream out,JSONObject frame)throws Exception{
        byte[] data=frame.toString().getBytes(StandardCharsets.UTF_8);
        require(data.length>0&&data.length<=MAX,"wire-size");
        out.writeInt(data.length);out.write(data);out.flush();
    }
    private JSONObject receive(DataInputStream in)throws Exception{
        int n=in.readInt();require(n>0&&n<=MAX,"receive-size");
        byte[] data=new byte[n];in.readFully(data);
        return new JSONObject(new String(data,StandardCharsets.UTF_8));
    }
    private void test(Context c)throws Exception{
        require(!Looper.getMainLooper().equals(Looper.myLooper())&&PKG.equals(c.getPackageName())&&
                Build.VERSION.SDK_INT==35&&Build.HARDWARE.startsWith("ranchu")&&nonce.matches("[a-f0-9]{32}"),"scratch-emulator");
        SharedPreferences prefs=c.getSharedPreferences("lobby_profile_v1",0);
        SharedPreferences test=c.getSharedPreferences("ephemeral_update_probe",0);
        SharedPreferences installState=c.getSharedPreferences("duo_install_v2",0);
        boolean restoring="import".equals(phase);
        if(restoring)require(prefs.getAll().isEmpty()&&test.getAll().isEmpty()&&installState.getAll().isEmpty(),"empty-target");
        else require(test.contains("owner")&&installState.getBoolean("offline",false),"scratch-profile");
        bridge(c);
        String row=prefs.getString("self","");
        if(!restoring){
            require(owner(row).equals(test.getString("owner",null)),"legacy-owner");
            allow(row);
        }
        try(Socket s=new Socket(InetAddress.getByName("127.0.0.1"),31943)){
            s.setSoTimeout(45000);
            DataOutputStream out=new DataOutputStream(s.getOutputStream());
            DataInputStream in=new DataInputStream(s.getInputStream());
            send(out,new JSONObject().put("nonce",nonce).put("phase",phase));
            JSONObject request=receive(in);
            require(nonce.equals(request.optString("nonce")),"loopback-handoff");
            if(restoring){
                row=request.getString("self");
                String slot=request.getString("blade");
                require(EXPECT.equals(slot),"expected-slot");
                require("denied".equals(call("read","").optString("error")),"reject-unowned-read");
                owner(row);
                require("ok".equals(install.invoke(profile,token,"repair",row)),"register-repair");
                require(installState.getBoolean("restorePending",false),"handoff-pending");
                JSONObject initial=call("read","");
                require(initial.getBoolean("ok")&&initial.getBoolean("empty"),"empty-board");
                JSONObject data=new JSONObject().put("data",request.getString("data")).put("sha256",request.getString("sha256"));
                String restore=data.toString();
                require(!call("restore",data.put("sha256","ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff").toString()).getBoolean("ok"),"reject-bad-checksum");
                require(call("read","").getBoolean("empty"),"unchanged-empty");
                JSONObject applied=call("restore",restore);
                require(applied.getBoolean("ok")&&applied.getBoolean("restored"),"import");
                JSONObject repeat=call("restore",restore);
                require(repeat.getBoolean("ok")&&!repeat.getBoolean("restored"),"idempotent");
                require(test.edit().putString("owner",owner(row)).commit(),"target-marker");
            }
            JSONObject current=call("read","");
            if(!current.optBoolean("ok")||current.optBoolean("empty")){
                stage=inspect(c,current);
                throw new IllegalStateException();
            }
            String sha=digest(current);
            if(restoring)require(sha.equals(request.getString("sha256")),"restored-bytes");
            String slot=blade(c,restoring?request.getString("blade"):null);
            if(restoring){
                allow(row);
                require(!installState.getBoolean("restorePending",true),"repair-complete");
            }
            JSONObject report=new JSONObject().put("self",row).put("sha256",sha).put("size",current.getInt("size")).put("blade",slot);
            if("export".equals(phase))report.put("data",current.getString("data"));
            send(out,report);
            require(in.readUnsignedByte()==1,"ack");
        }
    }
    @Override public void onStart(){
        boolean ok=false;
        try{test(getTargetContext());ok=true;}catch(Throwable e){stage=stage+"-"+e.getClass().getSimpleName();}
        Bundle b=new Bundle();b.putString("transfer",ok?"ok":stage);
        finish(ok?-1:0,b);
    }
}
