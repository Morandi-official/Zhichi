package cn.twoplay.arcade;

import android.app.Application;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.database.sqlite.SQLiteStatement;
import android.util.Log;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.ByteArrayInputStream;
import java.io.Reader;
import java.lang.reflect.Array;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;

/**
 * Initial catalogue for the pinned 3.26.34 comic-arm64 reader. The reader
 * owns its database, schema upgrades, JSON parser, entity converters and
 * invalidation tracker. Never open its file with a separate SQLite helper.
 */
final class ReaderSeeds {
    private static final String TAG="ReaderSeeds";
    private static final String SEEN="zhichi_reader_seeds";
    // Positions in the append-only ci.179 catalogue, one-based. Keep reader/sources.json
    // intact: old book/source links and earlier batch digests depend on these indices.
    private static final int[] RETIRED={4,56,57,58,59,60,61,62,63,64,66};
    private static final String RETIREMENT="policy:default-sources:"+java.util.Arrays.toString(RETIRED);
    private static boolean retired(int ordinal){
        for(int id:RETIRED)if(ordinal==id)return true;
        return false;
    }

    private static final int LIMIT=1024*1024;
    private static final AtomicBoolean started=new AtomicBoolean();

    private ReaderSeeds() {}

    // Application.onCreate has finished when the first activity is created.
    // Never wait on disk, Koin or Room on the UI thread.
    static void install(Application app) {
        if(!started.compareAndSet(false,true))return;
        Thread job=new Thread(new Runnable(){
            @Override public void run(){runOnce(app);}
        },"reader-catalog");
        job.setContextClassLoader(app.getClass().getClassLoader());
        job.start();
    }

    private static void runOnce(Application app){
        int stage=0;
        try {
            byte[] json=read(app.getApplicationInfo().sourceDir);
            String batch="batch:"+android.util.Base64.encodeToString(
                MessageDigest.getInstance("SHA-256").digest(json),android.util.Base64.NO_WRAP);
            stage=1;
            ClassLoader loader=app.getClass().getClassLoader();
            Store store=new Store(loader);
            if(!store.applied(batch)||!store.applied(RETIREMENT)){
                stage=2;
                List<?> rules=parse(loader,json);
                stage=3;
                store.importOnce(batch,rules);
            }
            Log.i(TAG,"ready");
        } catch(Exception | LinkageError failure) {
            // No exception text, SQL, URLs, paths or other profile data.
            // Failed transactions have no marker and can retry on re-entry.
            started.set(false);
            Log.w(TAG,"unavailable "+stage);
        }
    }

    static byte[] read(String sourceDir) throws Exception {
        try(ZipFile apk=new ZipFile(sourceDir)) {
            ZipEntry part=apk.getEntry("reader/sources.json");
            if(part==null||part.getSize()<2||part.getSize()>LIMIT)throw new IllegalArgumentException();
            try(InputStream in=apk.getInputStream(part)){
                ByteArrayOutputStream out=new ByteArrayOutputStream((int)part.getSize());
                byte[] buf=new byte[8192];
                for(int n;(n=in.read(buf))!=-1;){
                    if(out.size()+n>LIMIT)throw new IllegalArgumentException();
                    out.write(buf,0,n);
                }
                if(out.size()!=part.getSize())throw new IllegalArgumentException();
                return out.toByteArray();
            }
        }
    }

    // BookSourceViewModel.parseBookSourceImport(Reader) -> Sources.sources.
    // Only accept a bundled array, never a remote "sourceUrls" manifest.
    private static List<?> parse(ClassLoader loader,byte[] json) throws Exception {
        int i=0;
        while(i<json.length && Character.isWhitespace((char)json[i]))i++;
        if(i==json.length || json[i]!='[')throw new IllegalArgumentException();
        try(Reader input=new InputStreamReader(new ByteArrayInputStream(json),StandardCharsets.UTF_8)){
            Object doc=loader.loadClass("uz.x1").getMethod("u",Reader.class).invoke(null,input);
            Class<?> sources=loader.loadClass("uz.h");
            if(!sources.isInstance(doc))throw new IllegalStateException();
            List<?> list=(List<?>)sources.getField("a").get(doc);
            if(list==null||list.isEmpty())throw new IllegalArgumentException();
            return list;
        }
    }

    private static String key(String url) {
        if(url==null)throw new IllegalArgumentException();
        String s=url.trim();
        while(s.endsWith("/"))s=s.substring(0,s.length()-1);
        // Our vetted sources are host-only. Treat case and the trailing slash
        // as equivalent for those URLs, without changing any stored value.
        int sep=s.indexOf("://");
        if(sep<0)return s;
        int end=s.indexOf('/',sep+3);
        return end<0?s.toLowerCase(Locale.ROOT):s.substring(0,end).toLowerCase(Locale.ROOT)+s.substring(end);
    }

    private static final class Store {
        private final Object room,dao;
        private final SQLiteDatabase db;
        private final Class<?> entity;
        private final Method transaction,insert,getUrl,getName,setOrder;

        Store(ClassLoader loader) throws Exception {
            // AppDatabaseKt.appDb -> RoomDatabase.openHelper.writableDatabase.
            // getWritableDatabase waits for the native schema and migrations.
            room=loader.loadClass("yt.b").getMethod("a").invoke(null);
            Object helper=room.getClass().getMethod("g").invoke(room);
            Object support=loader.loadClass("oc.a").getMethod("G").invoke(helper);
            db=(SQLiteDatabase)loader.loadClass("pc.b").getField("i").get(support);
            if(!db.isOpen() || db.isReadOnly() || db.getVersion()!=137)throw new IllegalStateException();
            transaction=room.getClass().getMethod("o",Runnable.class);
            entity=loader.loadClass("io.legado.app.data.entities.BookSource");
            getUrl=entity.getMethod("getBookSourceUrl");
            getName=entity.getMethod("getBookSourceName");
            setOrder=entity.getMethod("setCustomOrder",int.class);
            dao=room.getClass().getMethod("F").invoke(room);
            insert=loader.loadClass("zt.r1").getMethod("f",Array.newInstance(entity,0).getClass());
        }

        boolean applied(String batch) {
            try(Cursor table=db.rawQuery("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?",new String[]{SEEN})){
                if(!table.moveToFirst())return false;
            }
            try(Cursor c=db.rawQuery("SELECT 1 FROM "+SEEN+" WHERE id=?",new String[]{batch})){
                return c.moveToFirst();
            }
        }

        void importOnce(String batch,List<?> rules) throws Exception {
            List<String> ids=new ArrayList<>(rules.size());
            Set<String> distinct=new HashSet<>();
            for(Object row:rules){
                String url=(String)getUrl.invoke(row);
                String name=(String)getName.invoke(row);
                String id=key(url);
                if(!id.startsWith("https://")||id.length()<=8||name==null||name.trim().isEmpty()||!distinct.add(id))
                    throw new IllegalArgumentException();
                ids.add(id);
            }
            transaction.invoke(room,new Runnable(){
                @Override public void run(){write(batch,rules,ids,distinct);}
            });
        }

        // Earlier releases recorded a URL claim even when it already belonged to
        // the user. It cannot prove ownership. Never delete a row. The BookSource
        // equals() override compares URLs only. Compare the 33 actual constructor
        // fields (including all nested rules) through this release's typed Room DAO.
        private void disableOriginal(Object expected,String url){
            try{
                Object row=dao.getClass().getMethod("d",String.class).invoke(dao,url);
                if(row==null)return;
                for(int i=1;i<=33;i++){
                    Method field=entity.getMethod("component"+i);
                    if(!java.util.Objects.equals(field.invoke(expected),field.invoke(row)))return;
                }
            }catch(ReflectiveOperationException | LinkageError unsupported){
                // No reliable match means no permission to modify an old source.
                return;
            }
            try(SQLiteStatement stop=db.compileStatement("UPDATE book_sources SET enabled=0 WHERE bookSourceUrl=? AND enabled=1")){
                stop.bindString(1,url);
                stop.executeUpdateDelete();
            }
        }

        private void write(String batch,List<?> rules,List<String> ids,Set<String> distinct){
            if(!db.inTransaction())throw new IllegalStateException();
            db.execSQL("CREATE TABLE IF NOT EXISTS "+SEEN+"(id TEXT NOT NULL PRIMARY KEY) WITHOUT ROWID");
            boolean installed=applied(batch);
            boolean migrate=!applied(RETIREMENT);
            if(installed&&!migrate)return;
            Set<String> existing=new HashSet<>();
            // The upstream manager can normalize duplicate customOrder values.
            // Append new sources after user rows, never reorder the user's list.
            Set<Integer> occupied=new HashSet<>();
            int high=-1;
            try(Cursor c=db.rawQuery("SELECT bookSourceUrl,customOrder FROM book_sources",null)){
                while(c.moveToNext()){
                    String id=key(c.getString(0));
                    if(distinct.contains(id))existing.add(id);
                    int rank=c.getInt(1);
                    occupied.add(rank);
                    if(rank>high)high=rank;
                }
            }
            // Claim each URL once, even if it already belonged to the user.
            // Its marker survives their later edits and deletions.
            List<Object> add=new ArrayList<>();
            try(SQLiteStatement claim=db.compileStatement("INSERT OR IGNORE INTO "+SEEN+"(id) VALUES(?)")){
                for(int i=0;i<ids.size();i++){
                    String id=ids.get(i);
                    claim.bindString(1,id);
                    boolean fresh=claim.executeUpdateDelete()==1;
                    if(retired(i+1)){
                        if(migrate&&!fresh&&existing.contains(id))disableOriginal(rules.get(i),id);
                        continue;
                    }
                    if(installed||!fresh||existing.contains(id))continue;
                    // SourceHelp.adjustSortNumber() renumbers every source
                    // outside +/-99999 or on duplicate positions. Use an empty
                    // slot if the user already occupies the upper boundary.
                    do {
                        if(high>=99999)high=-99999;
                        else high++;
                        if(occupied.size()>=199999)throw new IllegalStateException();
                    } while(occupied.contains(high));
                    occupied.add(high);
                    Object row=rules.get(i);
                    try{setOrder.invoke(row,high);}
                    catch(ReflectiveOperationException e){throw new IllegalStateException(e);}
                    add.add(row);
                }
                if(!add.isEmpty()){
                    // The original DAO uses REPLACE. Only call it with
                    // absent keys under the same Room write transaction.
                    Object rows=Array.newInstance(entity,add.size());
                    for(int i=0;i<add.size();i++)Array.set(rows,i,add.get(i));
                    try{insert.invoke(dao,rows);}
                    catch(ReflectiveOperationException e){throw new IllegalStateException(e);}
                }
                if(!installed){
                    claim.bindString(1,batch);
                    if(claim.executeUpdateDelete()!=1)throw new IllegalStateException();
                }
                if(migrate){
                    claim.bindString(1,RETIREMENT);
                    if(claim.executeUpdateDelete()!=1)throw new IllegalStateException();
                }
            }
        }
    }
}
