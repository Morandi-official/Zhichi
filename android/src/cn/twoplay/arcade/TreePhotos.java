package cn.twoplay.arcade;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient.FileChooserParams;
import android.webkit.WebView;

import java.util.ArrayList;
import java.util.Locale;

/** Photo input for the packaged tree only. No camera intent, broad storage
 * permission, path conversion or persisted URI grant. */
final class TreePhotos {
    private static final int LIMIT=5;
    // WebChromeClient's chooser callback does not identify its source frame.
    // Require the foreground local editor on both sides of the system sheet.
    private static final String EDITOR="(function(){try{"
            +"var f=document.getElementById('christmas-scene');"
            +"if(!f||document.activeElement!==f||!f.getClientRects().length||"
            +"f.contentWindow.location.href.split('#')[0]!=='"+LocalSite.CHRISTMAS_RUNTIME+"')return false;"
            +"var d=f.contentDocument,i=d.getElementById('file'),e=d.getElementById('editor');"
            +"return !!(d.body.dataset.role!=='guest'&&e&&e.open&&i&&e.contains(i)&&i.type==='file'&&i.accept==='image/*');"
            +"}catch(x){return false}})()";
    private final MainActivity activity;
    private long until;
    private int generation,request;
    private boolean multiple;
    private volatile boolean sheet;
    private WebView owner;
    private ValueCallback<Uri[]> reply;

    TreePhotos(MainActivity host){activity=host;}
    boolean prompting(){return sheet;}
    void interaction(boolean valid){until=valid?SystemClock.uptimeMillis()+1800:0;}

    void choose(WebView view,ValueCallback<Uri[]> callback,FileChooserParams params){
        int mode=params.getMode();
        String[] types=params.getAcceptTypes();
        if(reply!=null || !activity.mayPickPhotos(view) || SystemClock.uptimeMillis()>=until
                || params.isCaptureEnabled() || (mode!=FileChooserParams.MODE_OPEN && mode!=FileChooserParams.MODE_OPEN_MULTIPLE)
                || types==null || types.length!=1 || !"image/*".equalsIgnoreCase(types[0])){
            callback.onReceiveValue(null);return;
        }
        until=0;
        reply=callback;owner=view;multiple=mode==FileChooserParams.MODE_OPEN_MULTIPLE;
        final int ticket=++generation;
        view.evaluateJavascript(EDITOR,allowed->{
            if(generation!=ticket || reply==null)return;
            if(!"true".equals(allowed) || !activity.mayPickPhotos(view)){cancel();return;}
            sheet=true;
            request=2200+ticket%500;
            if(Build.VERSION.SDK_INT>=33){
                try{
                    Intent pick=new Intent(MediaStore.ACTION_PICK_IMAGES).setType("image/*");
                    if(multiple)pick.putExtra(MediaStore.EXTRA_PICK_IMAGES_MAX,LIMIT);
                    activity.startActivityForResult(pick,request);
                    return;
                }catch(RuntimeException unavailable){ /* older OEM photo module */ }
            }
            try{
                Intent pick=new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("image/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,multiple);
                activity.startActivityForResult(pick,request);
            }catch(RuntimeException unavailable){cancel();}
        });
    }

    boolean result(int code,int result,Intent data){
        if(!sheet || code!=request)return false;
        sheet=false;
        if(result!=Activity.RESULT_OK || data==null || !activity.trusted(owner)){cancel();return true;}
        ArrayList<Uri> selected=new ArrayList<>(LIMIT);
        try{
            ClipData items=data.getClipData();
            int count=items==null?0:Math.min(items.getItemCount(),multiple?LIMIT:1);
            if(count==0)selected.add(data.getData());
            for(int i=0;i<count;i++){
                Uri uri=items.getItemAt(i).getUri();
                if(!selected.contains(uri))selected.add(uri);
            }
        }catch(RuntimeException badParcel){cancel();return true;}
        final int ticket=generation;
        // A cloud-backed provider may take time to answer MIME queries. Never
        // block WebView's UI thread or call controls on those requests.
        Context app=activity.getApplicationContext();
        new Thread(()->{
            selected.removeIf(uri->!readableImage(app,uri));
            activity.runOnUiThread(()->{
                if(generation!=ticket || reply==null)return;
                if(selected.isEmpty() || !activity.trusted(owner)){cancel();return;}
                owner.evaluateJavascript(EDITOR,allowed->{
                    if(generation!=ticket || reply==null)return;
                    finish("true".equals(allowed) && activity.trusted(owner)?selected.toArray(new Uri[0]):null);
                });
            });
        },"TreePhotoTypes").start();
        return true;
    }

    private static boolean readableImage(Context app,Uri uri){
        if(uri==null || !"content".equals(uri.getScheme()) || uri.getAuthority()==null)return false;
        try{
            if(app.checkUriPermission(uri,Process.myPid(),Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    !=PackageManager.PERMISSION_GRANTED)return false;
            ProviderInfo provider=app.getPackageManager().resolveContentProvider(uri.getAuthority(),0);
            if(provider!=null && provider.applicationInfo.uid==Process.myUid())return false;
            String type=app.getContentResolver().getType(uri);
            return type!=null && type.toLowerCase(Locale.ROOT).matches("image/(jpeg|jpg|png|gif|webp|avif|heic|heif|bmp)");
        }catch(RuntimeException unavailable){return false;}
    }

    void cancel(){until=0;finish(null);}
    private void finish(Uri[] files){
        ValueCallback<Uri[]> cb=reply;
        owner=null;reply=null;sheet=false;
        if(cb!=null)try{cb.onReceiveValue(files);}catch(IllegalStateException gone){/* renderer closed */}
    }
}
