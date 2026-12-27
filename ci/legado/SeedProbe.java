package cn.twoplay.arcade;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

/**
 * Only in the isolated test host. :reader is stopped first and is never started by
 * this activity. No exported DB API, SQL arguments, file paths or network access.
 * The probe only plants synthetic user data and inspects committed state. It never
 * calls the production importer or changes the real Android reader's book progress.
 */
final class SeedProbe {
    private static final String TAG="ReaderSeedProbe";
    private static final String CUSTOM="https://fixture.invalid/user-only";
    private static final String SOURCES="book_sources";
    private static final String PREFS="upgrade_qa_only";
    private static final String[] FIELDS={"bookSourceUrl","bookSourceName","enabled","bookSourceComment","customOrder"};
    private static final String FILTER="bookSourceUrl=?";
    private static final String OVERLAP="SyntheticConflict";
    private static final String PRIVATE="SyntheticUser";
    private static final String EDITED="SyntheticEdit";
    private static final class Check extends RuntimeException {
        Check(String code){super(code);}
    }
    private static void check(boolean b,String code){if(!b)throw new Check(code);}
    static void run(Context ctx,String op){
        try{
            boolean old="baseline".equals(op),write=old||"post".equals(op);
            check(old||write||"restart".equals(op)||"reinstall".equals(op),"phase");
            int code=ctx.getPackageManager().getPackageInfo(ctx.getPackageName(),0).versionCode;
            check(code==(old?150:151),"version");
            File dbFile=ctx.getDatabasePath("legado.db");
            check(dbFile.isFile(),"missing-db");
            String body;
            try(InputStream in=ctx.getAssets().open("qa-expected.json");
                ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];
                for(int n;(n=in.read(b))!=-1;)out.write(b,0,n);
                body=new String(out.toByteArray(),StandardCharsets.UTF_8);
            }
            JSONArray list=new JSONArray(body);
            check(list.length()>=3,"minimum-rules");
            SharedPreferences p=ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE);
            int existing;
            try(SQLiteDatabase db=SQLiteDatabase.openDatabase(dbFile.getPath(),null,
                    write?SQLiteDatabase.OPEN_READWRITE:SQLiteDatabase.OPEN_READONLY)){
                if(write)db.beginTransaction();
                try{
                    String progress=bookProgress(db);
                    if(old){
                        check(!p.contains("progress"),"not-clean");
                        Map<String,Entry> before=read(db);
                        int chosen=0;
                        SharedPreferences.Editor edits=p.edit().putString("progress",progress);
                        Set<String> conflicts=new HashSet<>();
                        for(int i=0;i<list.length();i++){
                            String key=list.getJSONObject(i).getString("u");
                            if(before.containsKey(key)){conflicts.add(key);continue;}
                            if(chosen<3)edits.putString("key"+chosen++,key);
                        }
                        check(chosen==3,"native-conflicts");
                        check(edits.putStringSet("preexisting",conflicts).putInt("initial",before.size()).commit(),"baseline");
                        plant(db,CUSTOM,PRIVATE);
                        plant(db,p.getString("key0",null),OVERLAP);
                    }
                    check(progress.equals(p.getString("progress",null)),"progress-reset");
                    Map<String,Entry> map=read(db);
                    String same=p.getString("key0",null);
                    String edited=p.getString("key1",null);
                    String deleted=p.getString("key2",null);
                    expectEntry(map,CUSTOM,PRIVATE,"user");
                    expectEntry(map,same,OVERLAP,"same-url");
                    existing=p.getStringSet("preexisting",Collections.emptySet()).size();
                    int base=p.getInt("initial",-1);
                    if(old){
                        check(map.size()==base+2,"plant-count");
                        check(!map.containsKey(edited)&&!map.containsKey(deleted),"unexpected-seeds-before");
                    }else{
                        boolean mutated=!write;
                        // The final update changes only the catalogue fingerprint.
                        // Prove this cold launch evaluated a second real batch, not
                        // just that nothing happened to the user's edited data.
                        try(Cursor c=db.rawQuery("select count(*) from zhichi_reader_seeds where id like 'batch:%'",null)){
                            check(c.moveToFirst()&&c.getInt(0)==("reinstall".equals(op)?2:1),"missing-batch");
                        }
                        Set<String> conflicts=p.getStringSet("preexisting",Collections.emptySet());
                        for(int i=0;i<list.length();i++){
                            JSONObject r=list.getJSONObject(i);
                            String u=r.getString("u");
                            Entry e=map.get(u);
                            if(mutated&&deleted.equals(u)){check(e==null,"recreated-deleted");continue;}
                            check(e!=null,"missing-source");
                            if(u.equals(same)||conflicts.contains(u))continue;
                            if(mutated&&edited.equals(u)){expectEntry(map,edited,EDITED,"edit");continue;}
                            check(r.getString("n").equals(e.name),"source-title");
                            check(!r.has("e")||r.getBoolean("e")==e.enabled,"source-switch");
                        }
                        check(map.size()==base+list.length()-existing+1-(mutated?1:0),"unexpected-count");
                        if(!mutated){
                            check(db.update(SOURCES,fields(EDITED),FILTER,new String[]{edited})==1,"edit");
                            check(db.delete(SOURCES,FILTER,new String[]{deleted})==1,"delete");
                            Map<String,Entry> changed=read(db);
                            expectEntry(changed,edited,EDITED,"write-edit");
                            check(!changed.containsKey(deleted),"write-delete");
                        }
                    }
                    try(Cursor c=db.rawQuery("pragma quick_check",null)){
                        check(c.moveToFirst()&&"ok".equals(c.getString(0)),"sqlite");
                    }
                    if(write)db.setTransactionSuccessful();
                }finally{if(write)db.endTransaction();}
            }
            Log.i(TAG,"PASS "+op+" catalog="+list.length()+" existing="+existing+" progress=nonzero");
        }catch(Check e){Log.e(TAG,"FAIL "+e.getMessage());}
        catch(Throwable e){Log.e(TAG,"FAIL type-"+e.getClass().getSimpleName());}
    }
    private static String bookProgress(SQLiteDatabase db){
        try(Cursor c=db.rawQuery("select bookUrl,durChapterIndex,durChapterPos from books where name like ?",
                new String[]{"%RiverLantern%"})){
            check(c.getCount()==1&&c.moveToFirst(),"book-absent");
            int chapter=c.getInt(1),offset=c.getInt(2);
            check(chapter>0||offset>0,"book-at-start");
            check(c.getString(0)!=null&&!c.getString(0).isEmpty(),"missing-book-key");
            return chapter+"-"+offset+"-"+c.getString(0);
        }
    }
    private static final class Entry {
        String name,comment;
        int rank;
        boolean enabled;
        Entry(Cursor c){
            name=c.getString(1);enabled=c.getInt(2)!=0;comment=c.getString(3);rank=c.getInt(4);
        }
    }
    private static void expectEntry(Map<String,Entry> map,String url,String name,String prefix){
        Entry e=map.get(url);
        check(e!=null,prefix+"-missing");
        check(name.equals(e.name),prefix+"-name");
        check(!e.enabled,prefix+"-enabled");
        check(("note-"+name).equals(e.comment),prefix+"-note");
        check(e.rank==177,prefix+"-order");
    }
    private static Map<String,Entry> read(SQLiteDatabase db){
        Map<String,Entry> all=new HashMap<>();
        try(Cursor c=db.query(SOURCES,FIELDS,null,null,null,null,null)){
            while(c.moveToNext())check(all.put(c.getString(0),new Entry(c))==null,"duplicate-url");
        }
        return all;
    }
    private static ContentValues fields(String n){
        ContentValues v=new ContentValues();
        v.put("bookSourceName",n);v.put("bookSourceComment","note-"+n);
        v.put("enabled",0);v.put("customOrder",177);
        return v;
    }
    private static void plant(SQLiteDatabase db,String url,String title){
        ContentValues row=fields(title);
        row.put("bookSourceUrl",url);
        try(Cursor c=db.rawQuery("pragma table_info(book_sources)",null)){
            while(c.moveToNext()){
                String key=c.getString(1);
                if(c.getInt(3)==0||!c.isNull(4)||row.containsKey(key))continue;
                if("TEXT".equalsIgnoreCase(c.getString(2)))row.put(key,"");
                else row.put(key,0);
            }
        }
        db.insertOrThrow(SOURCES,null,row);
    }
}
