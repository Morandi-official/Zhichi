"""Run the native credential loading and pairing logic with fake Android dispatch and HTTPS.
Pass path of Android standalone org.json jar. No private credentials, APK or network."""
from pathlib import Path
import tempfile,sys,subprocess
source=Path(__file__).resolve().with_name("ReaderCloud.java")
if not source.is_file():
    source=source.parents[1]/"android/src/cn/twoplay/arcade/ReaderCloud.java"
s=source.read_text()
def section(start,end):return s[s.index(start):s.index(end,s.index(start))]
for item in ["WindowManager.LayoutParams.FLAG_SECURE", "REVEAL_MS=45000L",
             "UI.postDelayed(hide,REVEAL_MS)", "sheet.cancel()", "number.setText(\"\")",
             "number.setSaveEnabled(false)", "input.setSaveEnabled(false)",
             "commit(app,new JSONObject().put(\"user\",who).put(\"token\",token))"]:
    assert item in s
for item in ['ClipboardManager','setPrimaryClip','Log.d(','System.out','putString(']:
    assert item not in s
java="""
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.*;
import org.json.*;
class Probe{
  static class Context { static int MODE_MULTI_PROCESS=4; }
  static class LocalSite { static String SAND_EXIT="https://app.invalid/v1/sand-exit"; }
  static void need(boolean v){if(!v)throw new AssertionError();}
  static String device="a".repeat(64),key="b".repeat(32),token="s".repeat(43);
  static String code="ABCD-2345-EFGH-6789",normal=code.replace("-","");
  static int requests=0,links=0,revokes=0,confirms=0,http=200;
  static volatile long screen=0; static volatile boolean active=true;
  static String who="读者二",reply="读者二",responseCode=code,err="";
  static class SharedPreferences{
    String owner;
    boolean permitted=true,pending=false;
    String getString(String k,String def){return k.equals("owner")?owner:k.equals("credential")?device:def;}
    boolean getBoolean(String k,boolean def){return k.equals("offline")?permitted:k.equals("restorePending")?pending:def;}
  }
  static class Application{
     SharedPreferences auth=new SharedPreferences();
     SharedPreferences getSharedPreferences(String k,int mode){need(k.equals("duo_install_v2")&&mode==4);return auth;}
  }
  static class Activity{
    Application app=new Application();
    Application getApplication(){return app;}
  }
  static class View{void setEnabled(boolean e){}}
  static class AlertDialog{boolean open=true;void dismiss(){open=false;}}
  static class Dispatch{
    void execute(Runnable script){script.run();}
    void post(Runnable script){script.run();}
  }
  static Dispatch UI=new Dispatch(),IO=new Dispatch();
  static boolean visible(Activity a,AlertDialog d){return d.open&&active;}
  static void confirm(Activity a,String u,String t){need(u.equals(who)&&t.equals(token));confirms++;}
  static JSONObject request(String op,JSONObject obj,String unused)throws Exception{
    need(op.equals("link")&&obj.getString("code").equals(normal)&&unused==null);
    links++;
    return new JSONObject().put("user",reply).put("token",token);
  }
  static void revoke(String t){need(t.equals(token));revokes++;}
  static void toast(Activity a,String message){need(!message.contains(code)&&!message.contains(token)&&!message.contains(normal));err=message;}
  static class Connection extends HttpsURLConnection{
    final ByteArrayOutputStream body=new ByteArrayOutputStream();
    Connection(URL u){super(u);requests++;need(u.toString().equals("https://app.invalid/v1/reader-code"));}
    public void connect(){}
    public void disconnect(){}
    public boolean usingProxy(){return false;}
    public String getCipherSuite(){return "";}
    public java.security.cert.Certificate[] getLocalCertificates(){return null;}
    public java.security.cert.Certificate[] getServerCertificates(){return null;}
    public OutputStream getOutputStream(){return body;}
    public int getResponseCode(){
      need(device.equals(getRequestProperty("X-Zhichi-Install"))&&"application/json".equals(getRequestProperty("Content-Type")));
      need(!getInstanceFollowRedirects()&&!getUseCaches()&&"POST".equals(getRequestMethod()));
      try{
        JSONObject json=new JSONObject(body.toString("UTF-8"));
        need(json.length()==1&&json.getString("key").equals(key));
      }catch(Exception e){throw new AssertionError(e);}
      return http;
    }
    public InputStream getInputStream(){
      try{return new ByteArrayInputStream(new JSONObject().put("user",who).put("code",Probe.responseCode).toString().getBytes(StandardCharsets.UTF_8));}
      catch(Exception e){throw new AssertionError(e);}
    }
  }
"""
java+=section('    private static final class Auth','    private ReaderCloud')
java+=section('    private static final class Notice','    private static SSLSocketFactory tls;')
java+=section('    private static JSONObject personal','    private static int dp')
java+=section('    private static void connect','    private static void confirm')
java+="""
  static void bad(Application app)throws Exception{
     try{personal(app);throw new AssertionError("expected refusal");}
     catch(IOException e){need(!failure(e).contains(code));}
  }
  static void trylink(Activity a,String prior,String entered){
    connect(a,new AlertDialog(),prior,entered,new View(),()->{});
  }
  public static void main(String[] args)throws Exception{
    URL.setURLStreamHandlerFactory(protocol->{if(!protocol.equals("https"))return null;return new URLStreamHandler(){
      protected URLConnection openConnection(URL u){return new Connection(u);}
    };});
    Activity a=new Activity();
    SharedPreferences auth=a.app.auth;
    String owner="1"+new JSONObject().put("key",key).put("name","Synthetic").put("avatar",12);
    auth.owner=owner;auth.permitted=false;bad(a.app);
    auth.permitted=true;auth.pending=true;bad(a.app);
    auth.pending=false;auth.owner="1{}";bad(a.app);
    need(requests==0);
    auth.owner=owner;
    JSONObject ok=personal(a.app);
    need(requests==1&&ok.getString("user").equals(who)&&ok.getString("code").equals(code)&&links==0);
    for(int status:new int[]{401,403,429,503,302,500}){http=status;bad(a.app);}
    http=200;responseCode="invalid";bad(a.app);
    responseCode="xx".repeat(600);bad(a.app);
    responseCode=code;
    trylink(a,"","A".repeat(16));need(links==0&&confirms==0&&!err.isEmpty());
    trylink(a,"读者一",normal);need(links==0&&confirms==0);
    reply="读者一";trylink(a,"",normal);need(links==1&&revokes==1&&confirms==0);
    reply=who;active=false;trylink(a,"",normal);need(links==1&&confirms==0);
    active=true;trylink(a,"",normal);need(links==2&&confirms==1);
    trylink(a,who,normal);need(links==3&&confirms==2);
    System.out.println("PASS native code authorization, no redirects or caching, invalid data and responses, error privacy, cross-reader rejection, explicit pairing confirmation");
  }
}
"""
with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as scratch:
    f=Path(scratch)/'Probe.java'
    f.write_text(java)
    subprocess.run(['java','-cp',sys.argv[1],str(f)],check=True)
