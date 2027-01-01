"""Offline Room transaction regression for the Android preset policy. Requires JDK 17+.
The simulated DAO rejects replacements. No real books, APKs, accounts or network."""
from pathlib import Path
import subprocess
import tempfile

root = Path(__file__).resolve().parents[1]
source = (root/'android/src/cn/twoplay/arcade/ReaderSeeds.java').read_text()
policy = source[source.index('    private static final String SEEN'):source.index('    private static volatile String syncVersion')]
# Compile the actual transaction, including its typed-field comparison.
transaction = source[source.index('        private static boolean historicalRank'):source.rindex('\n    }')]

java = '''
import java.lang.reflect.*;
import java.util.*;

class Probe {
''' + policy + '''
 static class Row {
   final int id;
   int order;
   boolean enabled=true;
   String rule="original";
   Row(int n,int at){id=n;order=at;}
   public void setCustomOrder(int n){order=n;}
''' + ''.join('   public Object component%d(){return %s;}\n' % (n, {
    1:'id', 6:'order', 7:'enabled', 29:'rule'
}.get(n,'null')) for n in range(1,34)) + '''
 }
 final Map<String,Row> rows=new HashMap<>();
 final Set<String> claims=new HashSet<>();
 boolean applied(String key){return claims.contains(key);}
 public Row d(String url){return rows.get(url);}
 public void add(Row[] values){
   for(Row r:values)if(rows.putIfAbsent(key(r.id),r)!=null)throw new AssertionError("replaced a user row");
 }
 final Probe db=this,dao=this;
 final Class<?> entity=Row.class;
 final Method setOrder,insert;
 Probe()throws Exception{
   setOrder=Row.class.getMethod("setCustomOrder",int.class);
   insert=Probe.class.getMethod("add",Row[].class);
 }
 class Cursor implements AutoCloseable {
   final Iterator<Map.Entry<String,Row>> it=rows.entrySet().iterator();
   Map.Entry<String,Row> entry;
   boolean moveToNext(){if(!it.hasNext())return false;entry=it.next();return true;}
   String getString(int i){assert i==0;return entry.getKey();}
   int getInt(int i){assert i==1;return entry.getValue().order;}
   public void close(){}
 }
 class SQLiteStatement implements AutoCloseable {
   final boolean disable;
   String value;
   SQLiteStatement(boolean b){disable=b;}
   void bindString(int i,String k){assert i==1;value=k;}
   int executeUpdateDelete(){
     if(!disable)return claims.add(value)?1:0;
     Row r=rows.get(value);
     if(!r.enabled)return 0;
     r.enabled=false;return 1;
   }
   public void close(){}
 }
 boolean inTransaction(){return true;}
 Cursor rawQuery(String sql,String[] args){
   assert sql.equals("SELECT bookSourceUrl,customOrder FROM book_sources");return new Cursor();
 }
 SQLiteStatement compileStatement(String sql){
   boolean disable=sql.equals("UPDATE book_sources SET enabled=0 WHERE bookSourceUrl=? AND enabled=1");
   assert disable||sql.startsWith("INSERT OR IGNORE INTO "+SEEN);
   return new SQLiteStatement(disable);
 }
 void execSQL(String sql){assert sql.startsWith("CREATE TABLE IF NOT EXISTS "+SEEN);}
 static String key(int id){return "https://fixture-"+id+".invalid";}
 static String key(String url){return url;}
''' + transaction + '''
 void install(int count){
   List<Row> rules=new ArrayList<>();List<String> ids=new ArrayList<>();
   for(int i=1;i<=count;i++){rules.add(new Row(i,i-1));ids.add(key(i));}
   write("batch:"+count,rules,ids,new HashSet<>(ids));
 }
 void previous(int[] old,int prefix){
   for(int i=1;i<=73;i++){
     claims.add(key(i));
     if(i<=prefix||!contains(old,i))rows.put(key(i),new Row(i,rows.size()));
   }
   claims.add("batch:73");
   if(old.length>0)claims.add(policy(old));
 }
 void check(int[] old,int prefix)throws Exception{
   previous(old,prefix);
   // Manually re-enabled after a previous migration.
   if(old.length>0)rows.put(key(4),new Row(4,3));
   rows.remove(key(7));
   Row user=new Row(74,400);user.rule="user";rows.put(key(74),user);
   Map<String,Row> before=new HashMap<>(rows);
   install(75);
   assert rows.get(key(74))==user&&user.enabled;
   assert rows.get(key(75)).order==401&&rows.get(key(75)).enabled;
   assert !rows.containsKey(key(7));
   for(Row r:before.values()){
     assert rows.get(key(r.id))==r;
     boolean retire=contains(RETIRED,r.id)&&!contains(old,r.id);
     assert r.enabled!=retire : "order mismatch: id "+r.id+" rank "+r.order;
   }
   // A user may still change the result. Neither a retry nor a
   // subsequent catalogue append should undo that choice.
   for(Row r:rows.values())r.enabled=true;
   rows.remove(key(75));install(75);
   claims.remove(RETIREMENT); // a changed list no longer matches the prior composite marker
   install(76);
   assert !rows.containsKey(key(75))&&rows.containsKey(key(76));
   for(Row r:rows.values())assert r.enabled;
 }
 public static void main(String[] args)throws Exception{
   Probe fresh=new Probe();fresh.install(75);
   for(int i=1;i<=75;i++)assert fresh.rows.containsKey(key(i))!=contains(RETIRED,i);
   for(int[] old:new int[][]{new int[0],POLICY_63,POLICY_62})
     for(int prefix:new int[]{0,48,55})new Probe().check(old,prefix);
   Probe edited=new Probe();edited.previous(new int[0],0);
   Row personal=edited.rows.get(key(4));personal.rule="custom selector";
   Row moved=edited.rows.get(key(56));moved.order=800;
   Row disabled=edited.rows.get(key(57));disabled.enabled=false;
   edited.install(75);
   assert personal.enabled&&personal.rule.equals("custom selector")&&moved.order==800&&moved.enabled&&!disabled.enabled;
   System.out.println("PASS fresh, 9 historical orders, same-key import, edited, moved, deleted, re-enabled, next batch");
 }
}
'''
with tempfile.TemporaryDirectory() as td:
    f = Path(td)/'Probe.java'
    f.write_text(java,encoding='utf8')
    subprocess.run(['java','-ea',str(f)],check=True)
