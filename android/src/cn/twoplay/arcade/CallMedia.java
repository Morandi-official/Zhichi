package cn.twoplay.arcade;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import android.webkit.PermissionRequest;
import android.webkit.WebView;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Iterator;

/** One-shot capture grants for the local room. Only prompting() runs off the UI thread. */
final class CallMedia {
    private static final int MIC=1, CAMERA=2;
    private static final String AUDIO=Manifest.permission.RECORD_AUDIO;
    private static final String VIDEO=Manifest.permission.CAMERA;
    private static final long ARM_MS=8000;
    private final MainActivity activity;
    private final ArrayDeque<Grant> queue=new ArrayDeque<>();
    private long interactedUntil,micUntil,cameraUntil;
    private long entryTapUntil,arrivalUntil;
    private volatile boolean prompt;
    private int nextCode=3100,activeCode;
    private Grant waiting;
    private boolean captured;
    private WebView transferOwner;
    private CallAudioRoute route;

    private static final class Grant {
        final WebView owner;
        final PermissionRequest request;
        final int bits;
        boolean attempted,approved;
        java.util.function.Consumer<Boolean> local;
        Grant(WebView view,PermissionRequest req,int mask) {
            owner=view;request=req;bits=mask;
        }
        void finish(boolean allow) {
            if(local!=null){local.accept(allow);return;}
            try {
                if(!allow){request.deny();return;}
                // Never grant an unknown resource added in a future WebView.
                ArrayList<String> resources=new ArrayList<>(2);
                if((bits&MIC)!=0)resources.add(PermissionRequest.RESOURCE_AUDIO_CAPTURE);
                if((bits&CAMERA)!=0)resources.add(PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                request.grant(resources.toArray(new String[0]));
            } catch(IllegalStateException ignored) {
                // The renderer may have canceled its request during the OS sheet.
            }
        }
    }

    CallMedia(MainActivity activity){this.activity=activity;}

    // A translucent system photo sheet can pause the Activity as well.
    // A real onStop still tears down capture under the existing policy.
    boolean prompting(){return prompt || activity.choosingPhotos();}

    void interaction(){interactedUntil=SystemClock.uptimeMillis()+ARM_MS;}

    // Only an unobscured release in the local activity can mark an explicit
    // join. A host may wait for a partner longer than the normal tap window.
    // Store only the intent, never devices, permissions or open tracks.
    void entryTap(boolean clear){
        entryTapUntil=clear?SystemClock.elapsedRealtime()+1800:0;
    }
    void arrivalConsent(WebView owner,boolean on){
        arrivalUntil=0;
        long now=SystemClock.elapsedRealtime();
        if(!on||now>=entryTapUntil||captured||prompting()||!queue.isEmpty()
                ||!activity.atHome()||!activity.trusted(owner)||!activity.hasWindowFocus())return;
        entryTapUntil=interactedUntil=0;
        arrivalUntil=now+300000;
    }
    void prepareArrival(WebView owner){
        long deadline=arrivalUntil;
        arrivalUntil=0;
        if(SystemClock.elapsedRealtime()>=deadline||captured||prompting()||!queue.isEmpty()
                ||!activity.visibleApp(owner)||!activity.captureFocus())return;
        micUntil=cameraUntil=SystemClock.uptimeMillis()+ARM_MS;
    }

    void arm(WebView owner,boolean mic,boolean camera) {
        arrivalUntil=0;
        long now=SystemClock.uptimeMillis();
        if((!mic&&!camera)||!activity.visibleApp(owner)||!activity.captureFocus()
                ||now>=interactedUntil)return;
        interactedUntil=0;
        transferOwner=null;
        micUntil=mic?now+ARM_MS:0;
        cameraUntil=camera?now+ARM_MS:0;
    }

    // Consume the same gesture, arrival consent and Android permission
    // queue as a WebView request, without briefly opening a second camera.
    void nativeGrant(WebView owner,java.util.function.Consumer<Boolean> result) {
        long now=SystemClock.uptimeMillis();
        if(now>=micUntil||now>=cameraUntil||!activity.visibleApp(owner)||!queue.isEmpty()||captured){
            result.accept(false);return;
        }
        cameraUntil=micUntil=0;
        Grant g=new Grant(owner,null,MIC|CAMERA);
        g.local=result;
        queue.addLast(g);
        resume();
    }

    // One transfer inside an already accepted, visible call. Never use it
    // to restore a camera that the user explicitly switched off.
    boolean transfer(WebView owner,boolean video) {
        if(!captured||activeCode!=0||!activity.visibleApp(owner)||!queue.isEmpty()||!allowed(AUDIO)||video&&!allowed(VIDEO))return false;
        transferOwner=owner;
        micUntil=SystemClock.uptimeMillis()+ARM_MS;
        cameraUntil=video?micUntil:0;
        return true;
    }

    boolean allowResumeCamera(WebView owner){
        if(!captured||!activity.visibleApp(owner)||!allowed(VIDEO)||SystemClock.uptimeMillis()>=interactedUntil)return false;
        interactedUntil=0;
        return true;
    }

    void request(WebView owner,PermissionRequest request) {
        if(!activity.visibleApp(owner)||!LocalSite.isAppOrigin(request.getOrigin())||queue.size()>=2){
            request.deny();return;
        }
        int bits=0;
        for(String s:request.getResources()){
            if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(s))bits|=MIC;
            else if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(s))bits|=CAMERA;
            else {request.deny();return;}
        }
        long now=SystemClock.uptimeMillis();
        if(bits==0 || ((bits&MIC)!=0 && now>=micUntil)
                || ((bits&CAMERA)!=0 && now>=cameraUntil)){
            request.deny();return;
        }
        if((bits&MIC)!=0)micUntil=0;
        if((bits&CAMERA)!=0)cameraUntil=0;
        if(transferOwner!=null){
            // RtcRoom issued this grant only after releasing native capture.
            // Consume each authorized resource once. Never prompt from the
            // stopped host, or keep a stale request until the lobby returns.
            boolean ok=owner==transferOwner&&captured&&activeCode==0&&queue.isEmpty()
                    &&activity.mayContinueCapture(owner)&&allowed(AUDIO)
                    &&((bits&CAMERA)==0||allowed(VIDEO));
            if(!ok)micUntil=cameraUntil=0;
            if(micUntil==0&&cameraUntil==0)transferOwner=null;
            new Grant(owner,request,bits).finish(ok);
            return;
        }
        queue.addLast(new Grant(owner,request,bits));
        resume();
    }

    void cancel(PermissionRequest request) {
        for(Iterator<Grant> i=queue.iterator();i.hasNext();){
            if(i.next().request==request){i.remove();break;}
        }
        // Let Android finish any already-issued dialog. Never grant it to
        // another pending web request, even when the resources match.
        if(waiting!=null&&waiting.request==request)waiting=null;
    }

    private boolean allowed(String permission) {
        return activity.checkSelfPermission(permission)==PackageManager.PERMISSION_GRANTED;
    }

    void resume() {
        if(activeCode!=0||!activity.captureFocus())return;
        while(!queue.isEmpty()){
            Grant g=queue.getFirst();
            if(!activity.visibleApp(g.owner))return;
            ArrayList<String> missing=new ArrayList<>(2);
            if((g.bits&MIC)!=0&&!allowed(AUDIO))missing.add(AUDIO);
            if((g.bits&CAMERA)!=0&&!allowed(VIDEO))missing.add(VIDEO);
            if(!missing.isEmpty()&&!g.attempted){
                g.attempted=true;waiting=g;prompt=true;
                activeCode=nextCode++;
                if(nextCode>=60000)nextCode=3100;
                try{
                    activity.requestPermissions(missing.toArray(new String[0]),activeCode);
                    return;
                }catch(IllegalStateException|SecurityException blocked){
                    activeCode=0;waiting=null;
                }
            }
            queue.removeFirst();
            boolean grant=missing.isEmpty()&&(!g.attempted||g.approved);
            if(grant)captured=true;
            g.finish(grant);
        }
        prompt=false;
    }

    void result(int code,String[] names,int[] results) {
        if(code==0||code!=activeCode)return;
        Grant g=waiting;
        waiting=null;activeCode=0;
        if(g!=null){
            g.approved=results.length>0&&names.length==results.length;
            for(int value:results)if(value!=PackageManager.PERMISSION_GRANTED)g.approved=false;
        }
        // Some Android versions call onRequestPermissionsResult before
        // onResume. Wait for the trusted foreground page before granting.
        resume();
    }

    void startAudio() {
        if(captured && route==null)route=CallAudioRoute.start(activity);
    }

    void end() {
        activeCode=0;waiting=null;prompt=false;
        transferOwner=null;
        entryTapUntil=arrivalUntil=0;
        interactedUntil=micUntil=cameraUntil=0;
        while(!queue.isEmpty())queue.removeFirst().finish(false);
        captured=false;
        if(route!=null){route.close();route=null;}
    }
}
