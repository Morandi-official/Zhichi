"""Compile the unmodified Android transfer service against synthetic SAF providers.
No real document provider, storage configuration, user credential or external connection.
"""
from pathlib import Path
import tempfile,sys,subprocess,json
src=Path.cwd()
here=Path(__file__).resolve().parent
s=src
tools=src/'tools'
jar=Path(sys.argv[1]).resolve(strict=True)
def run(cmd,**kw):subprocess.run(list(map(str,cmd)),check=True,**kw)
with tempfile.TemporaryDirectory(dir=here) as t:
 d=Path(t)
 from shutil import copyfile
 fixture=(s/'tests/station.mjs').read_text().replace("'../server/",repr((s/'server').as_posix()+'/')[:-1])
 fixture=fixture[:fixture.index(' const list={op:')]+"""
 console.log(JSON.stringify({port:target,cert:cert.toString('base64'),device:A,creds}));
 await once(process.stdin,'data');await emptyTmp();
 assert.deepEqual(errors,[]);assert.equal(putCount,6);assert.equal(removed,6)
"""+fixture[fixture.rindex('}finally{'):]
 fixture=fixture.replace('await emptyTmp();','assert.equal((await fs.readdir(tmp)).length,0);')
 (d/'upstream.mjs').write_text(fixture)
 files={
 'android.app.Activity':'''import android.content.*;import android.content.pm.*;import android.net.Uri;import java.util.concurrent.*;
 public class Activity{
  public static final int RESULT_OK=-1;
  public final ContentResolver r=new ContentResolver();
  public final BlockingQueue<Integer> picker=new ArrayBlockingQueue<>(2); public String device;
  public void runOnUiThread(Runnable v){v.run();}
  public ContentResolver getContentResolver(){return r;}
  public void startActivityForResult(Intent i,int code){picker.add(code);}
  public PackageManager getPackageManager(){return new PackageManager();}
  public int checkUriPermission(Uri u,int a,int b,int c){return 0;}
  public boolean hasWindowFocus(){return true;}
  public Activity getSharedPreferences(String k,int m){return this;}
  public String getString(String k,String f){return "credential".equals(k)?device:f;}
 }''',
 'android.content.ContentResolver':'''import android.net.Uri;import android.database.Cursor;import java.io.*;
 public class ContentResolver {
  public byte[] bytes;public ByteArrayOutputStream output;
  public Cursor query(Uri u,String[] columns,Object a,Object b,Object c){return new Cursor(bytes.length);}
  public InputStream openInputStream(Uri u){return new ByteArrayInputStream(bytes);}
  public OutputStream openOutputStream(Uri u,String mode){return output=new ByteArrayOutputStream();}
 }''',
 'android.content.Intent':'''import android.net.Uri;
 public class Intent{
  public static final int FLAG_GRANT_READ_URI_PERMISSION=1, FLAG_GRANT_WRITE_URI_PERMISSION=2;
  public static final String ACTION_OPEN_DOCUMENT="pick",ACTION_CREATE_DOCUMENT="save",CATEGORY_OPENABLE="open",EXTRA_TITLE="title",EXTRA_ALLOW_MULTIPLE="multi";
  public Intent(String s){} public Intent addCategory(String v){return this;} public Intent setType(String v){return this;}
  public void putExtra(String k,Object v){} public Uri getData(){return new Uri();}
 }''',
 'android.content.pm.PackageManager':'''public class PackageManager {public static final int PERMISSION_GRANTED=0;public ProviderInfo resolveContentProvider(String s,int x){return null;}}''',
 'android.content.pm.ProviderInfo':'public class ProviderInfo {public ProviderInfo applicationInfo;public int uid;}',
 'android.database.Cursor':'''public class Cursor implements AutoCloseable{long size;public Cursor(long s){size=s;}public boolean moveToFirst(){return true;}
 public String getString(int n){return "海滨 + №1 #.bin";} public boolean isNull(int i){return false;}public long getLong(int n){return size;}public void close(){}}''',
 'android.net.Uri':'public class Uri{public String getScheme(){return "content";}public String getAuthority(){return "fixture";}}',
 'android.os.Process':'public class Process{public static int myPid(){return 9;}public static int myUid(){return 1071;}}',
 'android.provider.OpenableColumns':'public class OpenableColumns{public static final String DISPLAY_NAME="name",SIZE="size";}',
 'cn.twoplay.arcade.LocalSite':'class LocalSite {static String SAND_EXIT;}',
 'cn.twoplay.arcade.Wire':'''
import org.json.*;import java.io.*;import java.util.*;import java.util.concurrent.*;
import java.security.*;import javax.net.ssl.*;
import java.security.cert.CertificateFactory;import android.app.Activity;import android.content.Intent;
public class Wire {
 static int seq;static final Activity app=new Activity();static final BlockingQueue<JSONObject> results=new LinkedBlockingQueue<>();
 static Station station=new Station(app,results::add);
 static JSONObject action(String op,JSONObject args,boolean ok)throws Exception{
  station.action(args.put("op",op).put("seq",++seq).toString(),true);
  boolean file=op.equals("upload")||op.equals("download");
  if(file)assert station.result(app.picker.poll(10,TimeUnit.SECONDS),Activity.RESULT_OK,new Intent("result"));
  int progress=-1;
  while(true){
   JSONObject r=results.poll(20,TimeUnit.SECONDS);assert r!=null&&r.getInt("seq")==seq;
   if(r.has("progress")){int p=r.getInt("progress");assert p>progress&&p>=0&&p<=100;progress=p;continue;}
   assert r.optBoolean("ok")==ok:op+" "+r.optString("message");
   assert !r.has("session")&&!r.has("password")&&!r.has("device");
   if(file)assert progress>=99;
   return r;
  }
 }
 public static void main(String[] args)throws Exception{
  try{
   JSONObject cfg=new JSONObject(new BufferedReader(new InputStreamReader(System.in)).readLine());
   int port=cfg.getInt("port");app.device=cfg.getString("device");
   byte[] pub=Base64.getDecoder().decode(cfg.getString("cert"));
   KeyStore store=KeyStore.getInstance("PKCS12");store.load(null,null);
   store.setCertificateEntry("localfixture",CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(pub)));
   TrustManagerFactory factory=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());factory.init(store);
   SSLContext tls=SSLContext.getInstance("TLS");tls.init(null,factory.getTrustManagers(),new SecureRandom());
   HttpsURLConnection.setDefaultSSLSocketFactory(tls.getSocketFactory());
   LocalSite.SAND_EXIT="https://127.0.0.1:"+port+"/v1/sand-exit";
   assert !action("status",new JSONObject(),true).has("mounts");
   action("login",new JSONObject().put("username","nobody").put("password","invalid"),false);
   assert action("login",cfg.getJSONObject("creds"),true).getJSONArray("mounts").length()==3;
   app.r.bytes=new byte[3*1024*1024+91];new Random(7001).nextBytes(app.r.bytes);
   for(String disk: new String[]{"mobile","local","quark"}){
    String rich="<p><strong>小花 🌼</strong> 海岸</p>";
    JSONObject req=new JSONObject().put("store",disk).put("ttl",3600);
    action("text",new JSONObject(req.toString()).put("text",rich).put("rich",true),true);
    action("upload",req,true);
    JSONArray rows=action("list",req,true).getJSONArray("rows");assert rows.length()==2;
    for(int n=0;n<rows.length();n++){
     JSONObject row=rows.getJSONObject(n);
     if("text".equals(row.getString("kind"))){
      JSONObject read=action("read",row,true);assert read.getBoolean("rich")&&rich.equals(read.getString("text"));
     }else{
      action("download",row,true);
      assert Arrays.equals(app.r.bytes,app.r.output.toByteArray());
     }
     action("remove",row,false);action("remove",row.put("confirm",true),true);
    }
    assert action("list",req,true).getJSONArray("rows").length()==0;
    System.out.println("PASS "+disk+" native Activity, synthetic SAF, 3 MiB + 91 bytes, progress, rich text and confirmed remove");
   }
   action("logout",new JSONObject(),true);action("list",new JSONObject().put("store","mobile"),false);
  }finally{station.close();}
 }
}'''
 }
 for name,text in files.items():
  package,unit=name.rsplit('.',1)
  (d/(unit+'.java')).write_text('package '+package+';\n'+text)
 copyfile(src/'android/src/cn/twoplay/arcade/Station.java',d/'Station.java')
 run(['java','-Xmx170m','-jar',tools/'ecj.jar','-17','-proc:none','-nowarn','-cp',jar,'-d',d,*d.glob('*.java')],timeout=100)
 with subprocess.Popen(['node',str(d/'upstream.mjs')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True) as p:
  data=p.stdout.readline()
  try:
   assert json.loads(data)['port']>1024
   run(['java','-ea','-Xmx130m','-cp',str(d)+':'+str(jar),'cn.twoplay.arcade.Wire'],timeout=140,input=data,text=True)
  finally:
   if p.poll() is None:p.stdin.write('stop\n');p.stdin.close()
   assert p.wait(25)==0
