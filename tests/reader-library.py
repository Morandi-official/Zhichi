"""JVM bridge test. Pass the path to Android's standalone org.json jar.
The Android cursor facade delegates to Python's actual SQLite engine.
No accounts, remote services or downloaded novel content are used.
"""
import os, re
import sys
import sqlite3
import subprocess
import json
import tempfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
a=root/'android/src/cn/twoplay/arcade'
java={
'android.app.Application':"""
public class Application {
 public String sourceDir="reader.apk";
 public ClassLoader getClassLoader(){return getClass().getClassLoader();}
 public Application getApplicationInfo(){return this;}
}
""",
'android.database.Cursor':"""
import org.json.JSONArray;
public class Cursor implements AutoCloseable{
 private final JSONArray rows;
 private int i=-1;
 public Cursor(JSONArray a){rows=a;}
 public int getColumnCount(){return row().length();}
 public boolean moveToNext(){return ++i<rows.length();}
 public boolean moveToFirst(){i=0;return rows.length()!=0;}
 private JSONArray row(){return rows.optJSONArray(i);}
 public String getString(int n){return row().optString(n);}
 public boolean isNull(int n){return row().isNull(n);}
 public int getInt(int n){return row().optInt(n);}
 public long getLong(int n){return row().optLong(n);}
 public void close(){}
}
""",
'android.database.sqlite.SQLiteDatabase':"""
import java.io.*;
import org.json.*;
import android.database.Cursor;
public class SQLiteDatabase {
 public static final BufferedReader in=new BufferedReader(new InputStreamReader(System.in));
 public boolean isOpen(){return true;}
 public boolean isReadOnly(){return false;}
 public boolean inTransaction(){return yt.b.tx;}
 public int getVersion(){return 137;}
 public Cursor rawQuery(String q,String[] args){return new Cursor(request(q,args));}
 public void execSQL(String q,Object[] args){
  if(!inTransaction())throw new AssertionError("outside transaction");
  request(q,args);
 }
 public JSONArray request(String q,Object[] args){
  try{
   JSONArray params=new JSONArray();
   if(args!=null)for(Object a:args)params.put(a);
   System.out.println(new JSONArray().put(q).put(params));System.out.flush();
   return new JSONArray(in.readLine());
  }catch(Exception ex){throw new AssertionError(ex);}
 }
}
""",
'yt.b':"""
public class b {
 public static boolean tx;
 public static b a(){return new b();}
 public oc.a g(){return new oc.a();}
 public void o(Runnable r){
  tx=true;pc.b.i.request("BEGIN",null);
  try{r.run();pc.b.i.request("COMMIT",null);}
  catch(Throwable e){pc.b.i.request("ROLLBACK",null);throw e;}
  finally{tx=false;}
 }
}
""",
'oc.a':"public class a { public pc.b G(){return new pc.b();} }",
'pc.b':"public class b { public static android.database.sqlite.SQLiteDatabase i=new android.database.sqlite.SQLiteDatabase(); }",
'cn.twoplay.arcade.ReaderSeeds':"""
import java.nio.file.*;
class ReaderSeeds{
 static boolean retired(int n){for(int id:new int[]{RETIRED})if(n==id)return true;return false;}
 static byte[] read(String file)throws Exception{return Files.readAllBytes(Paths.get("seeds.json"));}
}
""",
'cn.twoplay.arcade.Check':"""
import org.json.*;
import android.app.Application;
import android.database.sqlite.SQLiteDatabase;
public class Check{
 public static void main(String[] args)throws Exception{
  Application app=new Application();
  ReaderLibrary.SourceGuard guard=null;
  String raw;
  while((raw=SQLiteDatabase.in.readLine())!=null){
   JSONObject cmd=new JSONObject(raw);
   boolean ok=true;
   if(cmd.has("prior")){
    try{ReaderLibrary.merge(app,cmd.getJSONObject("prior"),cmd.getJSONObject("change"),guard);}
    catch(ReflectiveOperationException e){
     if(!cmd.optBoolean("rollback"))throw e;
     ok=false;
    }
   }
   guard=new ReaderLibrary.SourceGuard();
   System.out.println(ReaderLibrary.snapshot(app,guard).put("ok",ok));
   System.out.flush();
  }
 }
}
"""
}
retired=re.search(r'RETIRED=\{([0-9,]+)\}',(a/'ReaderSeeds.java').read_text()).group(1)
java['cn.twoplay.arcade.ReaderSeeds']=java['cn.twoplay.arcade.ReaderSeeds'].replace('RETIRED',retired)
def bridge(d):
    src=[str(a/'ReaderLibrary.java')]
    for name,body in java.items():
        path=d/(name.replace('.','/')+'.java')
        path.parent.mkdir(exist_ok=True,parents=True)
        path.write_text('package '+name.rsplit('.',1)[0]+';\n'+body)
        src.append(str(path))
    cp=str(Path(sys.argv[1]).resolve())
    subprocess.run(['java','-m','jdk.compiler/com.sun.tools.javac.Main','-encoding','UTF-8','-d',str(d),'-cp',cp,*src],check=True)
    return subprocess.Popen(['java','-ea','-cp',str(d)+os.pathsep+cp,'cn.twoplay.arcade.Check'],cwd=d,text=True,stdin=subprocess.PIPE,stdout=subprocess.PIPE)
def main(d):
    db=sqlite3.connect(':memory:',isolation_level=None)
    db.executescript((root/'tests/reader-library-137.sql').read_text())
    db.execute('PRAGMA foreign_keys=ON')
    seeds=(root/'web-reader/engine/sources.json').read_bytes()
    (d/'seeds.json').write_bytes(seeds)
    for row in json.loads(seeds):
        values=[row['bookSourceUrl'],row['bookSourceName'],row['customOrder'],row['searchUrl']]
        values.extend(json.dumps(row.get(k)) for k in ('ruleSearch','ruleBookInfo','ruleToc','ruleContent'))
        values.extend([row.get('bookSourceGroup'),row.get('bookSourceComment')])
        db.execute('INSERT INTO book_sources(bookSourceUrl,bookSourceName,customOrder,searchUrl,ruleSearch,ruleBookInfo,ruleToc,ruleContent,bookSourceGroup,bookSourceComment,bookSourceType,lastUpdateTime,respondTime,weight,enabledExplore,enabledCookieJar)VALUES(?,?,?,?,?,?,?,?,?,?,0,0,0,0,0,0)',values)
    src='https://m.jjwxc.net'
    url=src+'/book2/1'
    db.execute('INSERT INTO book_groups(groupId,groupName,[order],isPrivate) VALUES(1,"hidden",1,1)')
    for idx,typ,pri,grp in [(1,8,0,0),(2,8,1,0),(3,8,0,1),(4,264,0,0),(5,1032,0,0),(6,32,0,0)]:
        db.execute('INSERT INTO books(bookUrl,origin,name,author,durChapterIndex,durChapterPos,durChapterTitle,durChapterTime,type,isPrivate,[group],customTag)VALUES(?,?,?,"author",2,52,"3",1000,?,?,?,"mine")',(src+'/book2/'+str(idx),src,'b'+str(idx),typ,pri,grp))
    db.execute("INSERT INTO chapters(url,title,isVolume,baseUrl,bookUrl,[index],isVip,isPay) VALUES('keep','3',0,'',?,2,0,0)",(url,))
    db.execute("INSERT INTO bookmarks VALUES(999,'b1','author',?,2,51,'3','excerpt','mine')",(url,))
    db.execute("INSERT INTO bookmarks VALUES(1000,'b2','author',?,2,2,'3','secret','private')",(src+'/book2/2',))
    child=bridge(d)
    def rpc(**message):
        def send(s):
            child.stdin.write(json.dumps(s)+'\n')
            child.stdin.flush()
        send(message)
        while True:
            payload=json.loads(child.stdout.readline())
            if isinstance(payload,dict):return payload
            sql,params=payload
            send(db.execute(sql,params).fetchall())
    try:
        initial=rpc()
        assert initial['skipped']==0 and initial['sources']==[] and len(initial['books'])==1,initial
        inactive=set(map(int,retired.split(',')))
        known=[r['bookSourceUrl'] for i,r in enumerate(json.loads(seeds),1) if i not in inactive]
        assert initial['sourceFlags']==dict.fromkeys(known,True)
        assert src not in initial['sourceFlags']
        b=initial['books'][0]
        m=b['bookmarks'][0]
        assert b['url']==url and b['position']==52 and m['note']=='mine' and len(b['bookmarks'])==1
        assert rpc(prior=initial,change={'books':[],'sources':[]})==initial
        other=dict(b,url=src+'/book2/7',name='b7',title='',chapter=0,position=0,updated=1,bookmarks=[])
        safe=dict(bookSourceName='云书源',bookSourceUrl='https://novels.example.org',searchUrl='https://novels.example.org/search?q={{key}}',
                  ruleSearch=dict(name='a@text',bookUrl='a@href',bookList='li'),ruleToc=dict(chapterName='a@text',chapterList='li',chapterUrl='a@href'),ruleContent=dict(content='p@text'))
        unsafe=dict(safe,bookSourceUrl='https://unsafe.example.org',searchUrl='https://unsafe.example.org/search?q={{key}}',ruleContent=dict(content='@js:unsafe()'))
        replacement=dict(safe,bookSourceUrl=src,searchUrl=src+'/search?q={{key}}')
        addition=dict(other,origin=safe['bookSourceUrl'],url=safe['bookSourceUrl']+'/books/3',name='云端书')
        changed=dict(b,chapter=5,position=283,updated=2000,title='6',bookmarks=[dict(m,chapter=5,position=50,note='new')])
        change=dict(books=[changed,other,addition],sources=[safe,replacement,unsafe])
        s=rpc(prior=initial,change=change)
        assert len(s['books'])==3 and len(s['sources'])==1 and s['sources'][0]['bookSourceName']=='云书源',s
        assert s['books'][0]['position']==283 and len(s['books'][0]['bookmarks'])==2
        assert db.execute('SELECT count(*) FROM chapters').fetchone()==(1,)
        assert db.execute('SELECT customTag FROM books WHERE bookUrl=?',(url,)).fetchone()==('mine',)
        assert db.execute('SELECT tocUrl,originName,type FROM books WHERE name="云端书"').fetchone()==('','云书源',8)
        assert s==rpc(prior=s,change=change)
        personal=safe['bookSourceUrl']
        preset=known[0]
        unknown='https://unknown.example.net'
        def flags(prior,bits):
            return rpc(prior=prior,change=dict(books=[],sourceFlags=bits))
        assert s['sourceFlags'][personal]
        old=flags(s,{personal:False,preset:False,src:False,unknown:True})
        assert not old['sourceFlags'][personal] and not old['sourceFlags'][preset]
        assert db.execute('SELECT enabled FROM book_sources WHERE bookSourceUrl=?',(src,)).fetchone()==(1,)
        assert not db.execute('SELECT 1 FROM book_sources WHERE bookSourceUrl=?',(unknown,)).fetchone()
        assert rpc(prior=old,change=dict(books=[]))==old
        assert flags(old,{preset:"true",personal:1})==old
        # A malformed book in the same transaction rolls the flag update back.
        bad=rpc(prior=old,change=dict(books=[1],sourceFlags={preset:True}),rollback=True)
        assert not bad['ok'] and not bad['sourceFlags'][preset]
        # The current DB now has a secret, or the user edited a selector in flight.
        original,=db.execute('SELECT ruleContent FROM book_sources WHERE bookSourceUrl=?',(preset,)).fetchone()
        db.execute('UPDATE book_sources SET loginCheckJs="private" WHERE bookSourceUrl=?',(personal,))
        db.execute('UPDATE book_sources SET ruleContent=? WHERE bookSourceUrl=?',(json.dumps(dict(content='p@text',webJs='run')),preset))
        edited=flags(old,{personal:True,preset:True})
        assert personal not in edited['sourceFlags'] and preset not in edited['sourceFlags']
        assert not db.execute('SELECT enabled FROM book_sources WHERE bookSourceUrl IN (?,?) AND enabled=1',(personal,preset)).fetchall()
        db.execute('UPDATE book_sources SET loginCheckJs=NULL WHERE bookSourceUrl=?',(personal,))
        db.execute('UPDATE book_sources SET ruleContent=? WHERE bookSourceUrl=?',(original,preset))
        old=rpc()
        db.execute('UPDATE book_sources SET enabled=1 WHERE bookSourceUrl=?',(personal,))
        now=flags(old,{personal:False})
        assert now['sourceFlags'][personal]
        s=flags(now,{preset:True})
        assert s['sourceFlags'][preset]
        # A matching rule in the server response cannot overwrite an in-flight
        # deletion. Trailing slash aliases are never toggled ambiguously.
        db.execute("INSERT INTO book_sources(bookSourceUrl,bookSourceName,bookSourceType,lastUpdateTime,respondTime,weight) VALUES(?, 'alias',0,0,0,0)",(personal+'/',))
        alias=flags(s,{personal:False})
        assert personal not in alias['sourceFlags']
        assert db.execute('SELECT enabled FROM book_sources WHERE bookSourceUrl=?',(personal,)).fetchone()==(1,)
        db.execute('DELETE FROM book_sources WHERE bookSourceUrl=?',(personal+'/',))
        s=rpc()
        db.execute('DELETE FROM book_sources WHERE bookSourceUrl=?',(personal,))
        missing=rpc(prior=s,change=dict(books=[],sources=[safe],sourceFlags={personal:True}))
        assert personal not in missing['sourceFlags'] and not missing['sources']
        s=rpc(prior=missing,change=dict(books=[],sources=[safe]))
        assert s['sourceFlags'][personal]
        print('PASS public preset + personal flags, unknown/retired, legacy response, late edits, credentials and rollback')
        notes=dict(books=[dict(changed,bookmarks=[dict(m,note='web')])])
        updated=rpc(prior=s,change=notes)
        assert updated['books'][0]['bookmarks'][0]['note']=='web'
        db.execute("UPDATE bookmarks SET content='local' WHERE time=999")
        changedNote=rpc(prior=updated,change=dict(books=[dict(changed,bookmarks=[dict(m,note='remote')])]))
        assert changedNote['books'][0]['bookmarks'][0]['note']=='local'
        db.execute('UPDATE books SET durChapterPos=901 WHERE bookUrl=?',(url,))
        race=rpc(prior=s,change=dict(books=[dict(changed,updated=3000)]))
        assert race['books'][0]['position']==901
        placeholder=dict(changed,chapter=0,position=0,title='开篇',updated=9999,bookmarks=[])
        assert rpc(prior=race,change=dict(books=[placeholder]))['books'][0]['position']==901
        db.execute('UPDATE books SET durChapterIndex=0,durChapterPos=0,durChapterTime=9999 WHERE bookUrl=?',(url,))
        unread=rpc()
        restored=rpc(prior=unread,change=dict(books=[dict(race['books'][0],updated=2500)]))
        assert restored['books'][0]['position']==901 and restored['books'][0]['updated']==2500
        race=restored
        invalid=rpc(prior=race,change={'books':[dict(changed,updated=4000),1]},rollback=True)
        assert invalid['books'][0]['position']==901 and not invalid['ok']
        db.execute("UPDATE book_sources SET header='example' WHERE bookSourceUrl=?",(safe['bookSourceUrl'],))
        assert rpc()['sources']==[]
        print('PASS native v137: presets, privacy, empty merge, new book/source, progress, marks, duplicate, concurrent write, rollback')
    finally:
        child.stdin.close()
        assert child.wait(timeout=6)==0
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as d:main(Path(d))
