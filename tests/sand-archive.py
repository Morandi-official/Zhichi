"""Offline two-process tests for Android's native Sand save bridge.
Uses the same reviewed android-json jar as tests/bt-authors.py.
"""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
from hashlib import sha256
from os import pathsep
import sys

ROOT=Path(__file__).resolve().parents[1]
jar=Path(sys.argv[1]).resolve()
assert sha256(jar.read_bytes()).hexdigest()=='dfb7bae2f404cfe0b72b4d23944698cb716b7665171812a0a4d0f5926c0fac79'
stubs={
'android.net.Uri':r'''
 public final class Uri {
    public static String encode(String value){
       return java.net.URLEncoder.encode(value,java.nio.charset.StandardCharsets.UTF_8)
           .replace("+","%20").replace("%21","!").replace("%7E","~").replace("%27","'")
           .replace("%28","(").replace("%29",")");
    }
    public static String decode(String value){
       return java.net.URLDecoder.decode(value.replace("+","%2B"),java.nio.charset.StandardCharsets.UTF_8);
    }
 }
''',
'android.content.Context':'''
 import java.io.File;
 import java.util.HashMap;
 public class Context {
    private final File dir;
    public static final int MODE_PRIVATE=0;
    public Context(File f){dir=f;f.mkdirs();}
    public String getPackageName(){return "cn.twoplay.arcade.unity";}
    public File getDataDir(){return dir;}
    public File getNoBackupFilesDir(){return dir;}
    final HashMap<String,SharedPreferences> map=new HashMap<>();
    public SharedPreferences getSharedPreferences(String key,int mode){return map.computeIfAbsent(key,k->new SharedPreferences());}
 }
''',
'android.content.SharedPreferences':'''
 import java.util.HashMap;
 public class SharedPreferences {
    private final HashMap<String,Object> values=new HashMap<>();
    public String getString(String k,String def){return (String)values.getOrDefault(k,def);}
    public boolean getBoolean(String k,boolean def){return (Boolean)values.getOrDefault(k,def);}
    public SharedPreferences edit(){return this;}
    public SharedPreferences putBoolean(String k,boolean v){values.put(k,v);return this;}
    public SharedPreferences putString(String k,String v){values.put(k,v);return this;}
    public boolean commit(){return true;}
    public void apply(){}
 }
''',
'android.webkit.JavascriptInterface':'public @interface JavascriptInterface {}',
'android.webkit.WebResourceRequest':'''
 public class WebResourceRequest {
    public boolean main;
    public boolean isForMainFrame(){return main;}
    public String getUrl(){return "https://appassets.androidplatform.net/ui/index.html";}
    public String getMethod(){return "GET";}
 }
''',
'android.webkit.WebResourceResponse':'''
 import java.io.*;
 public class WebResourceResponse {
    InputStream stream=new ByteArrayInputStream("<html><head></head></html>".getBytes());
    public int getStatusCode(){return 200;}
    public String getMimeType(){return "text/html";}
    public InputStream getData(){return stream;}
    public void setData(InputStream data){stream=data;}
 }
''',
'cn.twoplay.arcade.LocalSite':'''final class LocalSite{static boolean isStart(String s){return s.endsWith("/ui/index.html");}}''',
'cn.twoplay.arcade.ArchiveCheck':r'''
 import android.content.*;
 import android.webkit.*;
 import java.io.*;
 import java.nio.file.*;
 import static java.nio.charset.StandardCharsets.UTF_8;
 import java.security.MessageDigest;
 import java.util.*;
 import org.json.*;
 public class ArchiveCheck {
    final Path root,file;
    final Context app;
    final ProfileStore store;
    final String key="1".repeat(32),record="0{\"name\":\"旅人\",\"avatar\":2,\"key\":\""+key+"\"}";
    String token;
    ArchiveCheck(Path root)throws Exception{
      this.root=root;app=new Context(root.toFile());store=new ProfileStore(app);
      file=root.resolve("shared_prefs").resolve(app.getPackageName()+".v2.playerprefs.xml");
      WebResourceRequest req=new WebResourceRequest();
      assert !attach(req).contains("duo-profile");
      req.main=true;
      String html=attach(req);
      token=html.split("content=\"")[1].split("\"")[0];
      assert read().optString("error").equals("denied");
      assert store.open(token).equals("{}");
      assert store.open(token).equals("");
      assert read().optString("error").equals("denied");
      assert !status().getBoolean("restorePending");
      assert store.installation(token,"repair",record).equals("ok");
      assert status().getBoolean("restorePending");
    }
    String attach(WebResourceRequest req)throws Exception{
      return new String(store.attach(req,new WebResourceResponse()).getData().readAllBytes(), UTF_8);
    }
    JSONObject status()throws Exception{return new JSONObject(store.installation(token,"open",""));}
    JSONObject read()throws Exception{return new JSONObject(store.sandArchive(token,"read",""));}
    JSONObject restore(JSONObject b)throws Exception{return new JSONObject(store.sandArchive(token,"restore",b.toString()));}
    static JSONObject body(String value)throws Exception{
      byte[] raw=value.getBytes(UTF_8);
      return new JSONObject().put("data",Base64.getEncoder().encodeToString(raw))
        .put("sha256",HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw)));
    }
    void verify()throws Exception{
      String receipt="zhichiMail_"+"ab".repeat(16);
      String data="{\"sand\":{\"schema\":1,\"gold\":0,\"curLevelId\":348,\"playedLevelIds\":[101,102],"+
      "\"ownCollects\":[101,102,348],\"props\":{\"remove\":1,\"refresh\":0,\"magnet\":3},"+
      "\"guideRecord\":{\"zhichiWalletV2\":1,\"zhichiLevelPassV1\":4,\""+receipt+"\":1}},"+
      "\"sandSavedAtUnixMilliseconds\":1798888123456,\"version\":\"海滩 <&> +%😀 1.0.2\"}";
      JSONObject payload=body(data);
      assert read().getBoolean("empty");
      assert restore(new JSONObject(payload.toString()).put("sha256","0".repeat(64))).getString("error").equals("invalid");
      for(String x:new String[]{"","{}","{} trailing","{} ".repeat(10),data+" junk", data.replace("WalletV2","WalletV1"),
         data.replace("\"gold\":0","\"gold\":-1"),data.replace("magnet\":3","magnet\":3.5"),
         data.replace("PassV1\":4","PassV1\":10001"),data.replace(receipt,"zhichiMail_x"),
         data.replace("海滩","界".repeat(350000))}){
         assert restore(body(x)).getString("error").equals("invalid");
      }
      assert read().getBoolean("empty");
      Files.createDirectories(file.getParent());
      String prefs="<?xml version=\"1.0\" encoding=\"utf-8\" standalone=\"yes\" ?>\n<map>"+
       "<int name=\"__UNITY_PLAYERPREFS_VERSION__\" value=\"1\"/><string name=\"other\">PRIVATE</string></map>";
      Files.writeString(file,prefs);
      assert read().getBoolean("empty");
      assert restore(payload).getBoolean("restored");
      assert Files.readString(file).contains("PRIVATE");
      assert Files.readString(file).contains("%E6%B5%B7%E6%BB%A9%20%3C%26%3E%20%2B%25%F0%9F%98%80");
      JSONObject snap=read();
      assert snap.getString("data").equals(payload.getString("data"));
      assert snap.getString("sha256").equals(payload.getString("sha256"));
      assert snap.getInt("size")==data.getBytes(UTF_8).length;
      assert snap.getLong("at")>0;
      assert !restore(payload).getBoolean("restored");
      String original=Files.readString(file);
      assert restore(body(data.replace("348","349"))).optString("error").equals("occupied");
      assert Files.readString(file).equals(original);
      assert store.installation(token,"allow",record).equals("ok");
      assert !status().getBoolean("restorePending");
      Process proc=new ProcessBuilder("java","-ea","-cp",System.getProperty("java.class.path"),
        ArchiveCheck.class.getName(),root.toString(),"hold").redirectError(ProcessBuilder.Redirect.INHERIT).start();
      try{
       assert proc.getInputStream().read()==42;
       assert restore(payload).getString("error").equals("busy");
       assert read().getString("sha256").equals(payload.getString("sha256"));
       Path bak=Path.of(file+".bak");Files.copy(file,bak);
       assert read().getString("error").equals("busy");
       Files.delete(bak);
      }finally{proc.getOutputStream().close();proc.waitFor();}
      assert !restore(payload).getBoolean("restored");
      ArchiveCheck target=new ArchiveCheck(root.resolve("other"));
      assert target.restore(snap).getBoolean("restored");
      assert target.read().getString("data").equals(snap.getString("data"));
      String actual=Files.readString(target.file);
      assert actual.contains("<string name=\"UserData\">%7B%22sand%22%3A");
      assert actual.contains("__UNITY_PLAYERPREFS_VERSION__");
      assert original.indexOf("__UNITY_PLAYERPREFS_VERSION__")==original.lastIndexOf("__UNITY_PLAYERPREFS_VERSION__");
      for(String bad:new String[]{original.replace("%7B","%7X"),original.substring(0,120),"<map><string name=\"UserData\">broken</string></map>",
       "<!DOCTYPE foo SYSTEM 'file:///dev/null'><map/>",original.replace("</map>","<string name=\"UserData\">other</string></map>")}){
        Files.writeString(file,bad);
        assert !read().getBoolean("ok");
        assert !restore(snap).getBoolean("ok");
        assert Files.readString(file).equals(bad);
      }
      String old=token;
      token="wrong";assert read().getString("error").equals("denied");
      token=old;assert store.installation(token,"deny","").equals("ok");
      assert read().getString("error").equals("denied");
      assert store.installation(token,"allow",record).equals("ok");
      app.getSharedPreferences("lobby_profile_v1",0).putString("self",record.replace(key,"a".repeat(32)));
      assert read().getString("error").equals("denied");
      System.out.println("Sand archive: authorization, repair flag, strict limits, wallet receipts, unrelated prefs, interprocess lock, partial writes and exact-byte migration OK");
    }
    public static void main(String[] args)throws Exception{
      if(args.length>1){
       if(!SandArchive.beginPlayer(new Context(new File(args[0]))))throw new IOException();
       System.out.write(42);System.out.flush();System.in.read();return;
      }
      new ArchiveCheck(Path.of(args[0])).verify();
    }
 }
'''}
with TemporaryDirectory() as tmp:
    work=Path(tmp)
    source=ROOT/'android/src/cn/twoplay/arcade'
    files=[source/'ProfileStore.java',source/'SandArchive.java']
    for fqcn,code in stubs.items():
        package,_,cls=fqcn.rpartition('.')
        file=work/(cls+'.java')
        file.write_text('package '+package+';\n'+code)
        files.append(file)
    run(['java','-jar',ROOT/'tools/ecj.jar','-17','-proc:none','-encoding','UTF-8','-cp',jar,'-d',work,*files],check=True)
    run(['java','-ea','-cp',pathsep.join([tmp,str(jar)]),'cn.twoplay.arcade.ArchiveCheck',work/'mock'],check=True,timeout=35)
