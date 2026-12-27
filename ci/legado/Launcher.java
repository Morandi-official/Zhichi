package cn.twoplay.arcade;

import android.app.Activity;
import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Intent;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.Bundle;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Offline synthetic reader fixture for the throwaway hosted AVD only. */
public final class Launcher extends Activity {
    static final String TITLE = "RiverLantern";
    static final Uri BOOK = Uri.parse("content://cn.twoplay.arcade.unity.qa.fixture/"+TITLE+".txt");
    static final Uri RULES=Uri.parse("content://cn.twoplay.arcade.unity.qa.fixture/LegadoRules.json");
    private static final int PICK=61;
    private static final int READ = Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private static final int PERSIST = Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;
    private static final String LOG = "DuoReaderFixture";

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if(b!=null)return;
        if(getIntent().getBooleanExtra("qa_rules",false)) {
            grantUriPermission(getPackageName(),RULES,READ|PERSIST);
            if(!canRead(RULES))throw new IllegalStateException("No rules grant");
            android.util.Log.i(LOG,"fixture rules permission");
            open(RULES);
            return;
        }
        if(!getIntent().getBooleanExtra("qa_book",false)) {
            startActivity(new Intent().setClassName(getPackageName(),"io.legado.app.ui.main.MainActivity"));
            return;
        }
        android.util.Log.i(LOG,"fixture entry");
        // This is the same explicit URI-permission test used by Legado's Uri.canRead().
        grantUriPermission(getPackageName(),BOOK,READ|PERSIST);
        if(canRead(BOOK)) {
            android.util.Log.i(LOG,"fixture permission");
            open(BOOK);
        } else {
            // Some Android images allow same-UID provider access without issuing
            // a grant. Obtain the OS grant through the actual document picker.
            android.util.Log.i(LOG,"fixture needs picker");
            publishCopy();
            startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                .setType("text/plain").addFlags(READ|PERSIST),PICK);
        }
    }
    private boolean canRead(Uri u){
        return checkUriPermission(u,android.os.Process.myPid(),android.os.Process.myUid(),READ)==android.content.pm.PackageManager.PERMISSION_GRANTED;
    }
    private void publishCopy(){
        android.content.ContentResolver resolver=getContentResolver();
        ContentValues values=new ContentValues();
        values.put("_display_name",TITLE+".txt");
        values.put("mime_type","text/plain");
        values.put("is_pending",1);
        Uri copy=resolver.insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI,values);
        if(copy==null)throw new IllegalStateException("MediaStore fixture unavailable");
        try(InputStream in=new FileInputStream(new File(getFilesDir(),TITLE+".txt"));
            OutputStream out=resolver.openOutputStream(copy)){
            byte[] buf=new byte[4096];
            for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
        }catch(IOException e){throw new IllegalStateException("Cannot stage synthetic book",e);}
        values.clear();values.put("is_pending",0);
        resolver.update(copy,values,null,null);
    }
    @Override protected void onActivityResult(int code,int result,Intent data) {
        super.onActivityResult(code,result,data);
        if(code!=PICK||result!=RESULT_OK||data==null)throw new IllegalStateException("No test book selected");
        Uri uri=data.getData();
        if(uri==null||!"content".equals(uri.getScheme())||!canRead(uri))throw new IllegalStateException("No fixture grant");
        try(Cursor c=getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(c==null||!c.moveToFirst()||!(TITLE+".txt").equals(c.getString(0)))
                throw new IllegalStateException("Unexpected document");
        }
        if((data.getFlags()&PERSIST)!=0)getContentResolver().takePersistableUriPermission(uri,READ);
        android.util.Log.i(LOG,"fixture document granted");
        open(uri);
    }
    private void open(Uri uri) {
        Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,RULES.equals(uri)?"application/json":"text/plain")
            .setClassName(getPackageName(),"io.legado.app.ui.association.FileAssociationActivity")
            .addFlags(READ|PERSIST);
        android.util.Log.i(LOG,"fixture dispatched");
        startActivity(view);
        finish();
    }

    public static final class Book extends ContentProvider {
        private File file,rules;
        private static void valid(Uri u) {
            if(!BOOK.equals(u)&&!RULES.equals(u)) throw new IllegalArgumentException("Unknown test fixture");
        }
        @Override public boolean onCreate(){
            rules=new File(getContext().getFilesDir(),"LegadoRules.json");
            try(InputStream source=getContext().getAssets().open("qa-sources.json");
                FileOutputStream out=new FileOutputStream(rules)) {
                byte[] buf=new byte[8192];
                for(int n;(n=source.read(buf))!=-1;)out.write(buf,0,n);
            }catch(IOException e){throw new IllegalStateException("Pinned source list unavailable",e);}
            file=new File(getContext().getFilesDir(),TITLE+".txt");
            if(!file.isFile()){
                StringBuilder lines=new StringBuilder();
                for(int i=1;i<=3;i++){
                    lines.append("第").append(i).append("章 Golden Cove ").append(i).append("\n\n");
                    for(int j=1;j<=9;j++)lines.append("MintBeacon ").append(i).append(" ").append(j)
                        .append(". A little boat crossed the quiet water. We counted the stars.\n");
                    lines.append("\n");
                }
                try(FileOutputStream out=new FileOutputStream(file)){
                    out.write(lines.toString().getBytes(StandardCharsets.UTF_8));
                }catch(IOException e){throw new IllegalStateException("Synthetic fixture unavailable",e);}
            }
            return true;
        }
        @Override public Cursor query(Uri uri,String[] cols,String selection,String[] args,String order) {
            valid(uri);
            android.util.Log.i(LOG,"fixture query");
            if(cols==null)cols=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE,"mime_type","last_modified","_id"};
            File selected=RULES.equals(uri)?rules:file;
            MatrixCursor c=new MatrixCursor(cols);
            MatrixCursor.RowBuilder row=c.newRow();
            for(String k:cols){
                if(OpenableColumns.DISPLAY_NAME.equals(k))row.add(selected.getName());
                else if(OpenableColumns.SIZE.equals(k))row.add(selected.length());
                else if("mime_type".equals(k))row.add(getType(uri));
                else if("_id".equals(k))row.add(1);
                else if("last_modified".equals(k))row.add(selected.lastModified());
                else row.add(null);
            }
            return c;
        }
        @Override public String getType(Uri uri){valid(uri);return RULES.equals(uri)?"application/json":"text/plain";}
        @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
            valid(uri);
            if(!"r".equals(mode))throw new FileNotFoundException("read only");
            ParcelFileDescriptor fd=ParcelFileDescriptor.open(RULES.equals(uri)?rules:file,ParcelFileDescriptor.MODE_READ_ONLY);
            android.util.Log.i(LOG,RULES.equals(uri)?"read pinned JSON":"read synthetic text");
            return fd;
        }
        @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
        @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
        @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    }
}
