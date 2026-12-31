package cn.twoplay.shelfprobe;

import android.content.ContentValues;
import android.content.Context;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Test APK only, signed by the job's throwaway key. No network, account or host
 * changes. Simulate user source table edits while the reader is stopped.
 * Subsequent probes open the real, synthetic Legado database read-only.
 */
final class UpgradeGate {
    private static final String MANUAL="https://manual-upgrade.invalid";
    private static final String HOST="cn.twoplay.arcade.unity";
    private static final String TABLE="book_sources";
    private static final String MATCH="bookSourceUrl=?";
    static String stage="guard";

    private static void need(boolean yes) {
        if(!yes)throw new IllegalStateException();
    }

    private static JSONObject catalogue(ShelfFixture test) throws Exception {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(InputStream in=test.getContext().getAssets().open("expected.json")){
            byte[] buf=new byte[1024];
            for(int n;(n=in.read(buf))!=-1;){
                need(out.size()+n<=32768);
                out.write(buf,0,n);
            }
        }
        return new JSONObject(new String(out.toByteArray(),StandardCharsets.UTF_8));
    }

    private static void identity(Context ctx,SharedPreferences qa,boolean first) throws Exception {
        String id=qa.getString("owner","");
        need(id.matches("[0-9a-f]{32}"));
        SharedPreferences device=ctx.getSharedPreferences("duo_install_v2",0);
        need(device.getBoolean("offline",false));
        String secret=device.getString("credential","");
        need(secret.matches("[0-9a-f]{64}"));
        String fingerprint=Base64.encodeToString(MessageDigest.getInstance("SHA-256")
                .digest(secret.getBytes(StandardCharsets.UTF_8)),Base64.NO_WRAP);
        String name=null;
        for(String row:new String[]{ctx.getSharedPreferences("lobby_profile_v1",0).getString("self",""),
                                   device.getString("owner","")}){
            need(row.startsWith("0"));
            JSONObject self=new JSONObject(row.substring(1));
            need(id.equals(self.getString("key")) && self.getInt("avatar")==2);
            String alias=self.getString("name");
            need(alias.matches("熊猫竹团|竹林里的团团|团团的竹筏|春笋小团|听雨的竹团"));
            if(name==null)name=alias;
            else need(name.equals(alias));
        }
        if(first){
            need(!qa.contains("identity")&&!qa.contains("alias"));
            need(qa.edit().putString("identity",fingerprint).putString("alias",name).commit());
        }
        need(fingerprint.equals(qa.getString("identity",""))&&name.equals(qa.getString("alias","")));
    }

    private static long scalar(SQLiteDatabase db,String sql,String... params) {
        return DatabaseUtils.longForQuery(db,sql,params);
    }

    private static void row(SQLiteDatabase db,String url,String expected,int order) {
        try(Cursor c=db.rawQuery("SELECT enabled,bookSourceName,bookSourceGroup,customOrder "+
                "FROM book_sources WHERE "+MATCH,new String[]{url})){
            if(expected==null){need(!c.moveToFirst());return;}
            need(c.getCount()==1 && c.moveToFirst());
            if("enabled".equals(expected)){
                need(c.getInt(0)==1 && !c.getString(1).isEmpty());
                if(order>0)need(c.getInt(3)>order);
            }else if("retired".equals(expected)){
                need(c.getInt(0)==0 && !c.getString(1).isEmpty());
            }else{
                need(c.getInt(0)==0 && expected.equals(c.getString(1)) && "OfflineQA".equals(c.getString(2)));
                if(order>0)need(c.getInt(3)==order);
            }
        }
    }

    private static ContentValues edits(String name) {
        ContentValues v=new ContentValues();
        v.put("bookSourceName",name);
        v.put("enabled",0);
        v.put("bookSourceGroup","OfflineQA");
        return v;
    }

    private static void add(SQLiteDatabase db,String from,String url,String name,int order) {
        ContentValues v=new ContentValues();
        try(Cursor c=db.rawQuery("SELECT * FROM book_sources WHERE "+MATCH,new String[]{from})){
            need(c.moveToFirst());
            DatabaseUtils.cursorRowToContentValues(c,v);
        }
        v.putAll(edits(name));
        v.put("bookSourceUrl",url);
        v.put("customOrder",order);
        db.insertOrThrow(TABLE,null,v);
    }

    private static void prepare(SQLiteDatabase db,SharedPreferences qa,JSONArray old,JSONArray extra) throws Exception {
        stage="initial";
        for(int i=0;i<old.length();i++)row(db,old.getString(i),"enabled",0);
        for(int i=0;i<extra.length();i++)row(db,extra.getString(i),null,0);
        row(db,MANUAL,null,0);
        int count=(int)scalar(db,"SELECT count(*) FROM book_sources");
        int ceiling=(int)scalar(db,"SELECT max(customOrder) FROM book_sources");
        need(count>=old.length() && ceiling>0 && ceiling<99980);
        need(qa.edit().putInt("sources",count).putInt("ceiling",ceiling).commit());
        stage="custom";
        db.beginTransaction();
        try{
            // A user deleting a preset does not remove the reader's seed marker.
            need(db.delete(TABLE,MATCH,new String[]{old.getString(0)})==1);
            need(db.update(TABLE,edits("EditedLocal"),MATCH,new String[]{old.getString(1)})==1);
            // Two user imports. For a seed migration the second can occupy a new preset URL.
            add(db,old.getString(2),MANUAL,"AddedLocal",ceiling+1);
            add(db,old.getString(2),(extra.length()>0?extra.getString(0):"https://extra-import.invalid"),"AlreadyMine",ceiling+2);
            // Synthetic user import at #56, excluded from defaults but still the user's own row.
            if(extra.length()>0)add(db,old.getString(2),extra.getString(7),"PrivateUserImport",ceiling+3);
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }

    private static void checkRules(SQLiteDatabase db,SharedPreferences qa,JSONArray old,JSONArray extra,
                                   boolean migrated) throws Exception {
        int initial=qa.getInt("sources",-1),ceiling=qa.getInt("ceiling",-1);
        need(initial>=old.length() && ceiling>0);
        stage="deleted";
        row(db,old.getString(0),null,0);
        stage="edited";
        row(db,old.getString(1),"EditedLocal",0);
        stage="unchanged";
        boolean policy=extra.length()>0;
        for(int i=2;i<old.length();i++)row(db,old.getString(i),
                policy&&migrated&&i==3?"retired":"enabled",0);
        stage="manual";
        row(db,MANUAL,"AddedLocal",ceiling+1);
        stage="collision";
        row(db,(extra.length()>0?extra.getString(0):"https://extra-import.invalid"),"AlreadyMine",ceiling+2);
        stage="appended";
        int manual=policy?3:2,appended=0;
        for(int i=1;i<extra.length();i++){
            int id=old.length()+i+1;
            if(id==56){row(db,extra.getString(i),"PrivateUserImport",ceiling+3);continue;}
            boolean include=migrated&&!(id>=56&&id<=64||id==66);
            row(db,extra.getString(i),include?"enabled":null,ceiling+manual);
            if(include)appended++;
        }
        need(appended==(migrated&&policy?14:0));
        // Keep the exact custom entries, the original disabled #4, and every unrelated old row.
        need(scalar(db,"SELECT count(*) FROM book_sources")==initial-1+manual+appended);
        need(scalar(db,"SELECT count(DISTINCT customOrder) FROM book_sources WHERE customOrder>?",
                Integer.toString(ceiling))==manual+appended);
        stage="batches";
        need(scalar(db,"SELECT count(*) FROM zhichi_reader_seeds WHERE id LIKE 'batch:%'")==
                (migrated&&extra.length()>0?2:1));
    }

    static void run(ShelfFixture test,String phase) throws Exception {
        Context ctx=test.getTargetContext();
        need(Build.VERSION.SDK_INT==35 && Build.HARDWARE.startsWith("ranchu") && HOST.equals(ctx.getPackageName()));
        need(Settings.Global.getInt(ctx.getContentResolver(),Settings.Global.AIRPLANE_MODE_ON,0)==1);
        boolean seed="seed161".equals(phase),save="checkpoint161".equals(phase);
        boolean before="before".equals(phase),after="after".equals(phase),again="repeat".equals(phase);
        need(seed||save||before||after||again);
        JSONObject expected=catalogue(test);
        int code=expected.getInt("code");
        need((code==166 || code==185) && ctx.getPackageManager().getPackageInfo(HOST,0)
                .getLongVersionCode()==(seed||save?161:code));
        stage="identity";
        SharedPreferences qa=ctx.getSharedPreferences("ephemeral_update_probe",0);
        identity(ctx,qa,seed);
        stage="manifest";
        JSONArray old=expected.getJSONArray("old"),extra=expected.getJSONArray("extra");
        need(old.length()==48 && old.length()+extra.length()==expected.getInt("count"));
        need(code==166?extra.length()==0:extra.length()==25);
        String previous=expected.getString("previous"),current=expected.getString("current");
        need(previous.equals(current)==(extra.length()==0));
        stage="database";
        File path=ctx.getDatabasePath("legado.db");
        need(path.isFile());
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.toString(),null,
                seed?SQLiteDatabase.OPEN_READWRITE:SQLiteDatabase.OPEN_READONLY)){
            need(db.getVersion()==137);
            if(seed){
                prepare(db,qa,old,extra);
                stage="bookseed";
                ShelfFixture.seed(ctx,db);
            }
            checkRules(db,qa,old,extra,after||again);
            // Counting batch markers alone would not catch a wrong digest.
            String batch="SELECT count(*) FROM zhichi_reader_seeds WHERE id=?";
            need(scalar(db,batch,previous)==1);
            need(scalar(db,batch,current)==(after||again||extra.length()==0?1:0));
            stage="books";
            ShelfFixture.verify(db,!seed);
            if(!seed){
                stage="offset";
                int pos=(int)scalar(db,"SELECT durChapterPos FROM books WHERE bookUrl=?",ShelfFixture.url(1));
                if(save)need(pos>0 && !qa.contains("pos") && qa.edit().putInt("pos",pos).commit());
                // A subsequent actual page read can legitimately reflow the text.
                if(!again)need(pos==qa.getInt("pos",-1));
            }
        }
    }
}
