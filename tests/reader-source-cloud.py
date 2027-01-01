"""Compile the exact ReaderCloud sync path with synthetic transport and accounts.
Only dependency is Android's standalone org.json jar. No network or APK."""
import subprocess
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

root = Path(__file__).resolve().parents[1]
source = (root/'android/src/cn/twoplay/arcade/ReaderCloud.java').read_text()
sync = source[source.index('    private static JSONObject flagBase('):source.index('    static synchronized void resume(')]
sync = sync.replace('android.text.format.DateFormat.format', 'date')
java = '''
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONObject;

class Probe {
 static class Application {}
 static class Activity {}
 static class Auth extends Exception {}
 static class Full extends Exception {}
 static String date(String format,long now){return "fixture";}
 static class Base64 {
   static int NO_WRAP;
   static String encodeToString(byte[] x,int mode){return java.util.Base64.getEncoder().encodeToString(x);}
 }
 static class ReaderSeeds {
   static String batch="a";
   static String syncVersion(){return batch;}
 }
 static final String URL="https://books.example.org";
 static final int MAX=1048576;
 static boolean local=false,remote=false,old=false,rejected=false;
 static int probes,merges,revision=9;
 static JSONObject record,prior;
 static String status;
 static JSONObject account(Application a)throws Exception{return new JSONObject(record.toString());}
 static void commit(Application a,JSONObject value){record=value;}
 static void toast(Activity a,String message){}
 static class ReaderLibrary {
   static class SourceGuard {}
   static JSONObject snapshot(Application a,SourceGuard guard)throws Exception{
      return new JSONObject().put("sourceFlags",new JSONObject().put(URL,local));
   }
   static void merge(Application a,JSONObject before,JSONObject response,SourceGuard guard)throws Exception{
      if(rejected)throw new Exception();
      if(response.has("sourceFlags"))local=response.getJSONObject("sourceFlags").getBoolean(URL);
      merges++;
   }
 }
 static JSONObject request(String op,JSONObject body,String token)throws Exception{
   assert "sync".equals(op)&&"test".equals(token);
   if(body.optBoolean("probe")){
       probes++;
       return new JSONObject().put("unchanged",body.getInt("revision")==revision);
   }
   JSONObject state=body.getJSONObject("state");
   assert local==state.getJSONObject("sourceFlags").getBoolean(URL);
   prior=state.getJSONObject("priorFlags");
   JSONObject result=new JSONObject().put("revision",revision).put("user",record.getString("user"));
   if(!old)result.put("sourceFlags",new JSONObject().put(URL,remote).put("https://unknown.example.org",false));
   return result;
 }
''' + sync + '''
 static void pair(String label)throws Exception{
   record=new JSONObject().put("user",label).put("token","test");
 }
 public static void main(String[] args)throws Exception{
   Application app=new Application();
   record=new JSONObject();
   sync(app,null);assert merges==0&&probes==0;
   pair("one");sync(app,null);
   assert merges==1&&probes==0&&prior.length()==0;
   assert record.getJSONObject("sourceFlags").length()==1;
   sync(app,null);assert merges==1&&probes==1;
   local=remote=true;sync(app,null);
   assert merges==2&&probes==1&&!prior.getBoolean(URL);
   sync(app,null);assert merges==2&&probes==2; // priorFlags does not pollute the local hash
   remote=false;revision++;rejected=true;sync(app,null);
   assert merges==2&&record.getJSONObject("sourceFlags").getBoolean(URL);
   rejected=false;sync(app,null);assert merges==3&&!local&&prior.getBoolean(URL);
   sync(app,null);assert merges==4&&!prior.getBoolean(URL);
   ReaderSeeds.batch="b";sync(app,null);assert merges==5;
   old=true;local=true;sync(app,null);
   assert merges==6&&local&&!record.getJSONObject("sourceFlags").getBoolean(URL);
   old=false;pair("two");sync(app,null);assert merges==7&&prior.length()==0;
   record.remove("token");sync(app,null);assert merges==7;
   System.out.println("PASS account isolation, baseline, old response, retries, probe digest, catalogue refresh");
 }
}
'''
with TemporaryDirectory() as temp:
    path = Path(temp)/'Probe.java'
    path.write_text(java, encoding='utf8')
    subprocess.run(['java','-ea','-cp',sys.argv[1],str(path)],check=True)
