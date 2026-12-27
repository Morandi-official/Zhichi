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
    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if(b!=null)return;
        if(getIntent().getBooleanExtra("qa_book",false)) {
            // Ignore any URI, path, text or package supplied to the test entrypoint.
            int read=Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION;
            grantUriPermission(getPackageName(),BOOK,read);
            Intent view=new Intent(Intent.ACTION_VIEW).setDataAndType(BOOK,"text/plain")
                .setClassName(getPackageName(),"io.legado.app.ui.association.FileAssociationActivity")
                .addFlags(read);
            startActivity(view);
            finish();
        } else startActivity(new Intent().setClassName(getPackageName(),"io.legado.app.ui.main.MainActivity"));
    }

    public static final class Book extends ContentProvider {
        private File file;
        private static void valid(Uri u) {
            if(!BOOK.equals(u)) throw new IllegalArgumentException("Unknown test fixture");
        }
        @Override public boolean onCreate(){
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
            if(cols==null)cols=new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE,"mime_type","last_modified","_id"};
            MatrixCursor c=new MatrixCursor(cols);
            MatrixCursor.RowBuilder row=c.newRow();
            for(String k:cols){
                if(OpenableColumns.DISPLAY_NAME.equals(k))row.add(TITLE+".txt");
                else if(OpenableColumns.SIZE.equals(k))row.add(file.length());
                else if("mime_type".equals(k))row.add("text/plain");
                else if("_id".equals(k))row.add(1);
                else if("last_modified".equals(k))row.add(file.lastModified());
                else row.add(null);
            }
            return c;
        }
        @Override public String getType(Uri uri){valid(uri);return "text/plain";}
        @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
            valid(uri);
            if(!"r".equals(mode))throw new FileNotFoundException("read only");
            ParcelFileDescriptor fd=ParcelFileDescriptor.open(file,ParcelFileDescriptor.MODE_READ_ONLY);
            android.util.Log.i("DuoReaderFixture","read synthetic text");
            return fd;
        }
        @Override public Uri insert(Uri u,ContentValues v){throw new UnsupportedOperationException();}
        @Override public int update(Uri u,ContentValues v,String s,String[] a){throw new UnsupportedOperationException();}
        @Override public int delete(Uri u,String s,String[] a){throw new UnsupportedOperationException();}
    }
}
