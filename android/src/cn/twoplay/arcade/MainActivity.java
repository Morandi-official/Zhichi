package cn.twoplay.arcade;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import org.json.JSONObject;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.net.Uri;
import android.net.http.SslError;
import android.os.Build;
import android.os.Bundle;
import android.os.Message;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.provider.Settings;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ClientCertRequest;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.HttpAuthHandler;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

@SuppressWarnings("deprecation")
public final class MainActivity extends Activity {
    private static final int PAPER = 0xfffaf7f3;
    private static final int MATCH = ViewGroup.LayoutParams.MATCH_PARENT;
    private FrameLayout stage;
    private volatile WebView game;
    private final MediaFrames browseFrames=new MediaFrames(),sandFrames=new MediaFrames(),musicFrames=new MediaFrames(6);
    String offerBrowse(WebView owner,String sid,byte[] frame){
        return owner!=null&&owner==game?browseFrames.offer(sid,frame,SystemClock.elapsedRealtime()):null;
    }
    String offerSand(WebView owner,String sid,byte[] frame){
        return owner!=null&&owner==game?sandFrames.offer(sid,frame,SystemClock.elapsedRealtime()):null;
    }
    void clearBrowse(){browseFrames.clear();}
    void clearSandFrames(){sandFrames.clear();}
    private WebResourceResponse takeFrame(WebView v,WebResourceRequest req,String url){
        byte[] data=null;
        if(v==game&&!req.isForMainFrame()&&"GET".equals(req.getMethod())&&url.length()==MediaFrames.PREFIX.length()+32){
            String token=url.substring(MediaFrames.PREFIX.length());
            long now=SystemClock.elapsedRealtime();
            data=browseFrames.take(token,now);
            if(data==null)data=sandFrames.take(token,now);
            if(data==null)data=musicFrames.take(token,now);
        }
        boolean gone=data==null;
        if(gone)data=new byte[0];
        java.util.Map<String,String> h=new java.util.HashMap<>();
        h.put("Cache-Control","no-store");h.put("Cross-Origin-Resource-Policy","same-origin");
        h.put("Content-Length",Integer.toString(data.length));h.put("X-Content-Type-Options","nosniff");
        return new WebResourceResponse("application/octet-stream",null,gone?410:200,gone?"Gone":"OK",
                h,new java.io.ByteArrayInputStream(data));
    }
    private volatile boolean foreground;
    private boolean paused, edgeToEdge;
    private CarSession music;
    private final ReaderCall readerCall=new ReaderCall(this::readerBackground);
    private void readerBackground(){
        if(!foreground&&!cinema.active()&&!music.switching()&&!isDestroyed())pauseGame();
    }
    private CarUpload musicLog;
    private volatile WebView musicPage;
    private volatile long musicTouch=-5000;
    private volatile long readerTouch=-5000;
    private volatile boolean musicLaunchOnly;
    private long musicDown=-1;
    private boolean musicAway;
    private boolean inCall, mediaReady;
    private SessionVitals vitals;
    private String lastInsets;
    private final BtSession cinema = new BtSession(this);
    private final SandHost sand=new SandHost(this);
    private final SandReport sandReport=new SandReport(this);
    private final CallMedia calls = new CallMedia(this);
    private final RtcRoom rtcRoom = new RtcRoom(this,calls);
    private final ReaderFetch readerFetch=new ReaderFetch(this,this::readerEvent);
    private final ReaderVoice readerVoice=new ReaderVoice(this,this::readerEvent);
    private final Station station=new Station(this,this::stationEvent);
    private final ReaderFiles readerFiles=new ReaderFiles(this,this::readerEvent);
    private final DayMedia dayMedia=new DayMedia(this);
    private final java.util.concurrent.atomic.AtomicReference<String> dayTarget=new java.util.concurrent.atomic.AtomicReference<>("");
    private volatile long dayTouch=-5000;
    private final DayGesture dayGesture=new DayGesture();
    private static final int DAY_NOTIFY=2903;
    private final TreePhotos photos = new TreePhotos(this);
    private Runnable removeBackHandler;
    private long lastBuzz, lastCopy;
    // Only a fresh, unobscured interaction on the foreground app can arm
    // storage actions. The JS interface also exists in the game iframe.
    private volatile WebView storageOwner;
    private volatile long storageTap;
    private static final AudioAttributes TOUCH = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();

    private int lobbyOrientation() {
        return getResources().getConfiguration().smallestScreenWidthDp >= 600
            ? ActivityInfo.SCREEN_ORIENTATION_USER : ActivityInfo.SCREEN_ORIENTATION_PORTRAIT;
    }

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        music=new CarSession(this,getPackageName());
        musicLog=new CarUpload(this,count->runOnUiThread(()->{
            if(musicLog.enabled()&&trusted(game))game.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('duoCarPerf',{detail:"+count+"}))",null);
        }));
        music.performance(musicLog::enabled,musicLog::sample);
        music.display(new CarStage.Output(){
            @Override public void panel(android.view.Surface surface,int w,int h){
                rtcRoom.musicSurface(surface,w,h);
            }
            public boolean talking(){return inCall;}
            public boolean measuring(){return rtcRoom.musicMeasuring();}
            public void timing(android.view.Surface s,int fps,int p95,int max){rtcRoom.musicSample(s,fps,p95,max);}
            public int speed(){MusicLane l=rtcRoom.musicLane();return l==null?0:l.rate();}
            public int repair(){MusicLane l=rtcRoom.musicLane();return l==null?0:l.key();}
            public boolean playing(){MusicLane l=rtcRoom.musicLane();return l!=null&&l.live();}
            public void motion(String sid,Bundle b){
                MusicLane lane=rtcRoom.musicLane();
                if(lane==null||!trusted(game)||!music.visible()||game!=musicPage)return;
                long age=SystemClock.elapsedRealtime()-b.getLong("at");
                if(age<0)return;
                lane.publish(sid,b.getByteArray("avc"),b.getInt("w"),b.getInt("h"),
                        b.getInt("hz"),b.getBoolean("idr"),(int)Math.min(age,5000));
            }
            @Override public void picture(String sid,byte[] jpeg){
                if(!trusted(game)||!music.visible()||game!=musicPage)return;
                String key=musicFrames.offer(sid,jpeg,SystemClock.elapsedRealtime());
                if(key!=null)game.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoMusicPicture',{detail:{sid:'"+sid+"',key:'"+key+"'}}))",null);
            }
        });
        vitals = new SessionVitals(getApplication());
        if (getRequestedOrientation()!=lobbyOrientation()) setRequestedOrientation(lobbyOrientation());
        // Only known read/compose destinations. No content or edits via launcher intents.
        if(state==null)dayTarget.set(DayData.route(getIntent()));
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        Window window=getWindow();
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams params=window.getAttributes();
            params.layoutInDisplayCutoutMode=Build.VERSION.SDK_INT >= 30
                    ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                    : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            window.setAttributes(params);
        }
        if (Build.VERSION.SDK_INT >= 30) window.setDecorFitsSystemWindows(false);
        stage=new FrameLayout(this);
        stage.setBackgroundColor(PAPER);
        stage.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener() {
            @Override public WindowInsets onApplyWindowInsets(View v, WindowInsets insets) {
                fitScreen(v,insets);
                return insets;
            }
        });
        setContentView(stage);
        immersive();
        if (Build.VERSION.SDK_INT >= 33) removeBackHandler=ModernBack.install(this);
        startSite();
    }

    private void immersive() {
        Window w=getWindow();
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController bars=w.getInsetsController();
            if (bars != null) {
                bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                bars.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
            }
        } else {
            w.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
        if (stage != null) stage.requestApplyInsets();
    }

    void fitScreen(View v, WindowInsets insets) {
        boolean expand=edgeToEdge;
        int l=0,t=0,r=0,b=0;
        int ml=0,mt=0,mr=0,mb=0;
        if (Build.VERSION.SDK_INT >= 30) {
            Insets safe=insets.getInsetsIgnoringVisibility(WindowInsets.Type.displayCutout()
                    | (expand ? WindowInsets.Type.systemGestures() : 0));
            Insets ui=insets.getInsets(WindowInsets.Type.ime() | WindowInsets.Type.captionBar());
            ml=ui.left;mt=ui.top;mr=ui.right;mb=ui.bottom;
            l=Math.max(safe.left,ui.left);r=Math.max(safe.right,ui.right);
            t=Math.max(safe.top,ui.top);b=Math.max(safe.bottom,ui.bottom);
        } else if (Build.VERSION.SDK_INT >= 28) {
            DisplayCutout cut=insets.getDisplayCutout();
            if (cut != null) {
                l=cut.getSafeInsetLeft();t=cut.getSafeInsetTop();
                r=cut.getSafeInsetRight();b=cut.getSafeInsetBottom();
            }
            if (Build.VERSION.SDK_INT >= 29 && expand) {
                Insets edge=insets.getSystemGestureInsets();
                l=Math.max(l,edge.left);r=Math.max(r,edge.right);
                t=Math.max(t,edge.top);b=Math.max(b,edge.bottom);
            }
        }
        // Draw scenes in either orientation through cutouts and under transparent gesture
        // areas. Only the game controls need to avoid those edges. The keyboard
        // and freeform title bar still resize the entire content area.
        if (expand) {
            // A transparent gesture region can display the game. A physical
            // notch cannot. Keep both measurements for immersive layouts.
            int cl=0,ct=0,cr=0,cb=0;
            if (Build.VERSION.SDK_INT >= 28) {
                DisplayCutout cut=insets.getDisplayCutout();
                if (cut!=null) {
                    cl=Math.max(0,cut.getSafeInsetLeft()-ml);
                    ct=Math.max(0,cut.getSafeInsetTop()-mt);
                    cr=Math.max(0,cut.getSafeInsetRight()-mr);
                    cb=Math.max(0,cut.getSafeInsetBottom()-mb);
                }
            }
            publishInsets(l-ml,t-mt,r-mr,b-mb,cl,ct,cr,cb);
            l=ml;t=mt;r=mr;b=mb;
        } else {
            publishInsets(0,0,0,0,0,0,0,0);
        }
        if (v.getPaddingLeft()!=l || v.getPaddingTop()!=t || v.getPaddingRight()!=r || v.getPaddingBottom()!=b)
            v.setPadding(l,t,r,b);
    }

    private void publishInsets(int l,int t,int r,int b,int cl,int ct,int cr,int cb) {
        if (!trusted(game))return;
        String values=l+","+t+","+r+","+b+","+cl+","+ct+","+cr+","+cb;
        if (values.equals(lastInsets))return;
        lastInsets=values;
        game.evaluateJavascript("(function(){if(!document.documentElement)return;var a=["+values+"],p={},cut={},s=document.documentElement.style;"
                +"['left','top','right','bottom'].forEach(function(k,i){"
                +"cut[k]=Math.ceil(a[i+4]/(window.devicePixelRatio||1));p[k]=Math.ceil(a[i]/(window.devicePixelRatio||1));"
                +"s.setProperty('--duo-safe-'+k,p[k]+'px')});"
                +"window.duoCutoutInsets=cut;window.duoSafeInsets=p;window.dispatchEvent(new Event('duoInsets'))})()",null);
    }

    @Override public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);sand.changed(config);
        lastInsets=null;
        immersive();
    }
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);sand.focus(focused);
        if (!focused) {readerTouch=musicTouch=-5000;musicDown=-1;storageOwner=null;dayGesture.clear();dayMedia.cancelHold();}
        if (focused) { immersive(); calls.resume(); resumeCallAudio(); }
    }

    private void startSite() {
        stage.removeAllViews();
        edgeToEdge=false;
        lastInsets=null;
        WebView.setWebContentsDebuggingEnabled(false);
        WebView w=new WebView(this);
        final ProfileStore profile=new ProfileStore(getApplicationContext());
        game=w;
        w.setBackgroundColor(PAPER);
        w.setSaveEnabled(false);
        w.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        w.setOverScrollMode(View.OVER_SCROLL_NEVER);
        w.setHorizontalScrollBarEnabled(false);
        w.setVerticalScrollBarEnabled(false);
        WebSettings settings=w.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // Local game settings only.
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(true);
        settings.setGeolocationEnabled(false);
        // The user starts play in the main document. The emulator's audio
        // graph comes up later, after the child has loaded its WASM module.
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setTextZoom(100);
        settings.setUseWideViewPort(true);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        CookieManager cookies=CookieManager.getInstance();
        cookies.setAcceptCookie(false);
        cookies.setAcceptThirdPartyCookies(w,false);
        w.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                calls.request(w,request);
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                calls.cancel(request);
            }
            @Override public boolean onCreateWindow(WebView view, boolean dialog, boolean gesture, Message reply) {
                return false;
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> reply, FileChooserParams params) {
                photos.choose(view,reply,params);
                return true;
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                cb.invoke(origin,false,false);
            }
        });
        w.setDownloadListener(new DownloadListener() {
            @Override public void onDownloadStart(String url, String agent, String disposition, String type, long size) {}
        });
        w.setWebViewClient(new WebViewClient() {
            // The app starts the main document with loadUrl. Only the
            // allowlisted, packaged child documents may navigate.
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return !trusted(view) || !LocalSite.isRuntimeFrame(req);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {return true;}
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                String url=req.getUrl().toString();
                if(url.startsWith(MediaFrames.PREFIX))return takeFrame(v,req,url);
                return profile.attach(req,LocalSite.open(getAssets(),req));
            }
            @Override public void onPageStarted(WebView v,String url,Bitmap icon) {
                if (game!=v)return;
                readerTouch=musicTouch=-5000;musicDown=-1;music.dispose();
                musicPage=LocalSite.isStart(url)?v:null;
                clearBrowse();clearSandFrames();
                photos.cancel();
                storageOwner=null;
                mediaReady=false;
                endCall();
                if (!LocalSite.isStart(url)) {v.stopLoading(); failed(v);}
            }
            @Override public void onPageFinished(WebView v,String url) {
                if (game==v&&LocalSite.isStart(url)) {
                    lastInsets=null;
                    stage.requestApplyInsets();
                    visibility(!foreground&&!calls.prompting());
                }
            }
            @Override public void onReceivedSslError(WebView v,SslErrorHandler h,SslError error) { h.cancel(); }
            @Override public void onReceivedClientCertRequest(WebView v,ClientCertRequest r) { r.cancel(); }
            @Override public void onReceivedHttpAuthRequest(WebView v,HttpAuthHandler h,String host,String realm) { h.cancel(); }
            @Override public void onReceivedHttpError(WebView v,WebResourceRequest r,WebResourceResponse error) {
                if (r.isForMainFrame()) failed(v);
            }
            @Override public void onReceivedError(WebView v,WebResourceRequest r,WebResourceError error) {
                if (r.isForMainFrame()) failed(v);
            }
            @Override public boolean onRenderProcessGone(WebView v,RenderProcessGoneDetail info) {
                failed(v);
                return true;
            }
        });
        w.addJavascriptInterface(new NativeActions(w,profile),"Duo");
        w.addJavascriptInterface(profile,"DuoProfile");
        stage.addView(w,new FrameLayout.LayoutParams(MATCH,MATCH));
        w.loadUrl(LocalSite.START);
    }

    private void failed(final WebView broken) {
        if (game==broken){sand.stop();cinema.close();}
        if (game!=broken)return;
        readerTouch=musicTouch=-5000;musicDown=-1;musicPage=null;music.dispose();
        photos.cancel();
        storageOwner=null;
        endCall();
        game=null;
        stage.removeView(broken);
        stage.post(new Runnable(){
            @Override public void run(){broken.destroy();}
        });
        LinearLayout panel=new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);panel.setGravity(Gravity.CENTER);
        TextView message=new TextView(this);message.setText(R.string.web_failed);
        message.setTextColor(0xfff4f5ff);message.setTextSize(21);
        Button retry=new Button(this);retry.setText(R.string.reload);
        retry.setOnClickListener(new View.OnClickListener(){
            @Override public void onClick(View v){if(game==null&&!isFinishing())startSite();}
        });
        panel.addView(message);panel.addView(retry);
        stage.addView(panel,new FrameLayout.LayoutParams(MATCH,MATCH));
    }

    boolean trusted(WebView owner) {
        return owner!=null&&game==owner&&!isFinishing()&&!isDestroyed()&&LocalSite.isStart(owner.getUrl());
    }
    boolean visibleApp(WebView owner) {
        return (foreground || cinema.visible() || (inCall && (music.visible()||readerCall.visible()))) && trusted(owner);
    }
    boolean mayPickPhotos(WebView owner) {
        return foreground && hasWindowFocus() && trusted(owner) && owner.getParent()==stage
                && !cinema.active() && !sand.active() && !calls.prompting();
    }
    private boolean mediaHost(){return foreground&&hasWindowFocus()&&game!=null&&game.getParent()==stage;}
    boolean dayMediaAvailable(boolean photo){return (photo||!inCall)&&mayPickPhotos(game);}
    void dayEvent(String json){
        if(trusted(game))game.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoDay',{detail:JSON.parse("+
            JSONObject.quote(json)+")}))",null);
    }
    private void stationEvent(JSONObject message){
        if(trusted(game))game.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoStation',{detail:JSON.parse("+
                JSONObject.quote(message.toString())+")}))",null);
    }
    private void readerEvent(JSONObject message){
        if(trusted(game))game.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoReader',{detail:JSON.parse("+
                JSONObject.quote(message.toString())+")}))",null);
    }
    private void daySetting(String op,JSONObject args){
        try{
            if("configure".equals(op)){
                DayReminders.configure(this,args);
                if(Build.VERSION.SDK_INT>=33&&(args.optInt("lead",-1)>=0||!args.optString("morning").isEmpty()||
                    !args.optString("evening").isEmpty())&&checkSelfPermission("android.permission.POST_NOTIFICATIONS")!=0){
                    requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"},DAY_NOTIFY);
                    return;
                }
            }else if("notifications".equals(op)){
                startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE,getPackageName()));
            }else if("exact".equals(op)&&Build.VERSION.SDK_INT>=31){
                startActivity(new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));
            }else if("pin".equals(op)){
                AppWidgetManager manager=AppWidgetManager.getInstance(this);
                if(!manager.isRequestPinAppWidgetSupported()||
                    !manager.requestPinAppWidget(new ComponentName(this,DayWidget.class),null,null))
                    dayEvent("{\"type\":\"dayHelp\"}");
                return;
            }
            dayEvent("{\"type\":\"daySettings\"}");
        }catch(RuntimeException ignored){dayEvent("{\"type\":\"dayHelp\"}");}
    }
    @Override protected void onNewIntent(Intent i){
        super.onNewIntent(i);
        String target=DayData.route(i);
        if(!target.isEmpty()){
            dayTarget.set(target);
            dayEvent("{\"type\":\"dayOpen\"}");
        }
    }
    boolean choosingPhotos(){return photos.prompting();}
    @Override protected void onActivityResult(int code,int result,Intent data) {
        if(!station.result(code,result,data)&&!readerFiles.result(code,result,data)&&!dayMedia.result(code,result,data)&&!photos.result(code,result,data))super.onActivityResult(code,result,data);
    }
    boolean atHome() {return foreground;}
    boolean captureFocus(){return hasWindowFocus()||cinema.visible()||sand.keyFocus();}
    // Only a previously granted call can move from native RTC to WebView.
    // The player and reader each own a separate focused Android window.
    boolean mayContinueCapture(WebView owner){
        return inCall&&visibleApp(owner)&&(captureFocus()||music.visible()||readerCall.visible());
    }
    void sandFocused(){
        if(sand.keyFocus()&&visibleApp(game)){calls.resume();resumeCallAudio();}
    }
    void cinemaInteraction(){calls.interaction();}
    void cinemaBackground(){pauseGame();}
    void cinemaForeground(){
        if(paused){paused=false;visibility(false);}
    }
    void restoreWeb(WebView owner){
        if(game!=owner || isDestroyed())return;
        owner.setBackgroundColor(PAPER);
        if(owner.getParent()==null)stage.addView(owner,new FrameLayout.LayoutParams(MATCH,MATCH));
        lastInsets=null;stage.requestApplyInsets();
    }
    private void cinemaCommand(WebView owner,String sid,String action,String arg){
        if(!trusted(owner)||sand.active())return;
        if("begin".equals(action)){
            storageOwner=null;
            if(foreground && hasWindowFocus())cinema.begin(owner,sid,arg);
            else owner.evaluateJavascript("window.duoBT&&window.duoBT("+org.json.JSONObject.quote(sid)+",'fail',null)",null);
        }else cinema.command(sid,action,arg);
    }
    private void storageInteraction() {
        if (foreground && hasWindowFocus() && !cinema.active() && !edgeToEdge && !playingFast &&
                trusted(game) && game.getParent()==stage) {
            storageTap=SystemClock.uptimeMillis();
            storageOwner=game;
        } else storageOwner=null;
    }
    // A floating video call can cover another part of the screen. In that case
    // permit local player and reader launches. Any direct obstruction, even just at
    // DOWN or MOVE, invalidates the whole tap, as does switching fingers.
    private void musicInteraction(MotionEvent event,int action,int obscured) {
        int flags=event.getFlags();
        if(action==MotionEvent.ACTION_DOWN){
            readerTouch=musicTouch=-5000;
            musicLaunchOnly=false;
            musicDown=event.getDownTime();
        }
        if(action==MotionEvent.ACTION_CANCEL||event.getPointerCount()!=1||
                (flags&MotionEvent.FLAG_WINDOW_IS_OBSCURED)!=0||
                musicDown!=event.getDownTime()||!foreground||!hasWindowFocus()){
            readerTouch=musicTouch=-5000;musicDown=-1;return;
        }
        if((flags&obscured)!=0)musicLaunchOnly=true;
        if(action!=MotionEvent.ACTION_UP)return;
        musicDown=-1;
        if(musicPage==game&&trusted(game)&&game.getParent()==stage&&
                !cinema.active()&&!sand.active()&&!playingFast)
            readerTouch=musicTouch=SystemClock.uptimeMillis();
    }
    @Override public boolean dispatchTouchEvent(MotionEvent event) {
        int action=event.getActionMasked();
        int obscured=MotionEvent.FLAG_WINDOW_IS_OBSCURED;
        if(Build.VERSION.SDK_INT>=29)obscured|=MotionEvent.FLAG_WINDOW_IS_PARTIALLY_OBSCURED;
        if((event.getFlags()&obscured)!=0 || action==MotionEvent.ACTION_CANCEL)storageOwner=null;
        else if(action==MotionEvent.ACTION_UP)storageInteraction();
        boolean userTap=action==MotionEvent.ACTION_UP && (event.getFlags()&obscured)==0;
        musicInteraction(event,action,obscured);
        if(action==MotionEvent.ACTION_DOWN||userTap)dayTouch=(event.getFlags()&obscured)==0?SystemClock.uptimeMillis():-5000;
        if(!dayGesture.touch(event,action,mediaHost()))dayMedia.cancelHold();
        else if(action==MotionEvent.ACTION_DOWN)dayMedia.press(DayVoice.TOUCH);
        else if(action==MotionEvent.ACTION_UP)dayMedia.releasePress(DayVoice.TOUCH);
        photos.interaction(userTap);
        calls.entryTap(userTap);
        if ((action==MotionEvent.ACTION_DOWN||action==MotionEvent.ACTION_UP)
                && (event.getFlags() & MotionEvent.FLAG_WINDOW_IS_OBSCURED)==0)calls.interaction();
        return sand.dispatch(event)||super.dispatchTouchEvent(event);
    }
    // Only the local WebView owns the two faders. Never use the system
    // mixer to implement them, as speaker routes may combine both streams.
    private void endCall(){
        rtcRoom.end();
        inCall=false;sand.call(false);musicVideo();
        BtEncoder.setCallActive(false);
        cinema.updateAudioMode();
        calls.end();
    }
    void resumeCallAudio(){
        if(inCall && visibleApp(game))calls.startAudio();
    }
    boolean separateAudio(){return inCall && mediaReady;}
    void mediaStep(int step){
        if(separateAudio() && visibleApp(game) && step>=-100 && step<=100)
            game.evaluateJavascript("window.duoMediaKey&&window.duoMediaKey("+step+")",null);
    }
    boolean mediaKey(KeyEvent event){
        int code=event.getKeyCode();
        if(code!=KeyEvent.KEYCODE_VOLUME_UP && code!=KeyEvent.KEYCODE_VOLUME_DOWN &&
                code!=KeyEvent.KEYCODE_VOLUME_MUTE)return false;
        if(!separateAudio())return false;
        if(code==KeyEvent.KEYCODE_VOLUME_UP && cinema.raiseVideo(event))return true;
        if(!visibleApp(game))return false;
        if(event.getAction()==KeyEvent.ACTION_DOWN &&
                (code!=KeyEvent.KEYCODE_VOLUME_MUTE || event.getRepeatCount()==0))
            mediaStep(code==KeyEvent.KEYCODE_VOLUME_UP?5:code==KeyEvent.KEYCODE_VOLUME_DOWN?-5:0);
        return true;
    }
    @Override public boolean dispatchKeyEvent(KeyEvent event) {
        if(mediaKey(event))return true;
        int code=event.getKeyCode();
        if(code==KeyEvent.KEYCODE_ENTER||code==KeyEvent.KEYCODE_DPAD_CENTER||code==KeyEvent.KEYCODE_SPACE){
            if(event.getAction()==KeyEvent.ACTION_DOWN&&event.getRepeatCount()==0){
                readerTouch=dayTouch=SystemClock.uptimeMillis();
                if(mediaHost()){dayGesture.keyDown();dayMedia.press(DayVoice.KEY);}
            }else if(event.getAction()==KeyEvent.ACTION_UP){dayGesture.keyUp();dayMedia.releasePress(DayVoice.KEY);}
        }
        if (event.getAction()==KeyEvent.ACTION_UP &&
                (code==KeyEvent.KEYCODE_ENTER||code==KeyEvent.KEYCODE_DPAD_CENTER
                ||code==KeyEvent.KEYCODE_SPACE)){
            calls.interaction();storageInteraction();photos.interaction(true);calls.entryTap(true);
        }
        return super.dispatchKeyEvent(event);
    }
    @Override public void onRequestPermissionsResult(int code,String[] names,int[] results) {
        super.onRequestPermissionsResult(code,names,results);
        dayMedia.permission(code,results);
        if(code==DAY_NOTIFY){DayReminders.rearm(this);dayEvent("{\"type\":\"daySettings\"}");return;}
        calls.result(code,names,results);
    }
    private boolean playingFast;
    boolean fastGame(){return playingFast;}
    @Override public void onLowMemory(){super.onLowMemory();sand.trim();}
    private void gameRefresh() {
        sand.rate(playingFast && foreground);
        // Ask Android for a supported, same-resolution mode. A multiple
        // of 30 avoids fractional cadence for the two original movies.
        // The OS retains final control over thermal and power limits.
        try {
            Window window=getWindow();
            WindowManager.LayoutParams layout=window.getAttributes();
            float hz=0;
            android.os.PowerManager power=getSystemService(android.os.PowerManager.class);
            if(playingFast && foreground && power!=null && !power.isPowerSaveMode()) {
                android.view.Display display=getWindowManager().getDefaultDisplay();
                android.view.Display.Mode current=display.getMode();
                for(android.view.Display.Mode mode:display.getSupportedModes()) {
                    if(mode.getPhysicalWidth()!=current.getPhysicalWidth() ||
                            mode.getPhysicalHeight()!=current.getPhysicalHeight())continue;
                    float rate=mode.getRefreshRate();
                    if(rate>hz && (Math.abs(rate-90)<1 || Math.abs(rate-120)<1))hz=rate;
                }
                if(current.getRefreshRate()>hz+1)hz=0;
            }
            if(layout.preferredRefreshRate!=hz) {
                layout.preferredRefreshRate=hz;
                window.setAttributes(layout);
            }
        } catch(RuntimeException ignored) { /* use the system display mode */ }
    }
    private void visibility(boolean hidden) {
        if (trusted(game)) game.evaluateJavascript(
                hidden?"if(typeof window.duoVisibility==='function')window.duoVisibility(true)"
                      :"if(typeof window.duoVisibility==='function')window.duoVisibility(false)",null);
    }
    @Override protected void onStart() {
        super.onStart();
        // A translucent game activity can leave this visible activity in
        // STARTED after returning from Recents, without a subsequent resume.
        if(!foreground&&sand.windowActive())resumeVisible();
    }
    @Override protected void onResume() {
        super.onResume();readerCall.close();resumeVisible();
        music.home();
        // Recents can restore the embedded window first. Its original
        // receipt was already retired when the user left the app.
        if(musicAway)musicEvent("returned");
        DayReminders.rearm(this);
        dayEvent("{\"type\":\"dayResume\"}");
    }
    private void resumeVisible(){
        foreground=true;paused=false;sand.activity(true);gameRefresh();cinema.resumePanel();
        if(game!=null){game.onResume();visibility(false);}
        calls.resume();
        resumeCallAudio();
        immersive();
    }
    void musicVideo(){
        if(music!=null)music.video(inCall&&rtcRoom.musicVideo());
        if(readerCall.switching())readerCall.video(inCall&&rtcRoom.musicVideo());
    }
    private void clearMotion(){
        MusicLane lane=rtcRoom.musicLane();
        if(lane!=null){lane.changed(null);lane.scope("",null,0,false);}
        musicFrames.clear();
    }
    // Short-lived frame handles use the same origin, lifecycle and one-use
    // rules as the browser. The decoder sees only this active follow id.
    private void motionGuest(MusicLane lane,String sid,byte[] bytes){
        long now=SystemClock.elapsedRealtime();
        String key=musicFrames.offer(sid,bytes,now);
        if(key!=null)runOnUiThread(()->{
            if(lane!=rtcRoom.musicLane()||SystemClock.elapsedRealtime()-now>110||
                    !foreground||!trusted(game)||musicPage!=game||music.visible())return;
            game.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoMusicMotion',{detail:{sid:'"+sid+"',key:'"+key+"'}}))",null);
        });
    }
    private void musicEvent(String state){
        if("shown".equals(state)){musicVideo();resumeCallAudio();}
        else clearMotion();
        musicAway="background".equals(state);
        if(trusted(game))game.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('duoMusic',{detail:{state:"+JSONObject.quote(state)+"}}))",null);
        if(("failed".equals(state)||"background".equals(state))&&!foreground&&!cinema.active())pauseGame();
    }
    private void pauseGame() {
        music.close();
        if(paused)return;
        paused=true;
        endCall();
        if(game!=null){visibility(true);game.onPause();}
    }
    private void hideVisible(){
        readerTouch=musicTouch=-5000;
        sand.activity(false);cinema.pausePanel();foreground=false;gameRefresh();
        music.miniClose();
    }
    @Override protected void onPause() {
        readerVoice.stop();
        dayGesture.clear();dayMedia.pause();
        storageOwner=null;
        // The non-interactive :sand window does not cover this view. Keep
        // the surface, touch bridge and live call until actual backgrounding.
        if(sand.windowActive()){super.onPause();return;}
        hideVisible();
        // A runtime permission sheet can pause the host activity. Keep the
        // existing room and tracks until the user responds or truly leaves.
        // BtSession tracks the visible activity stack across Android
        // dialogs and navigation between the lobby and player.
        // The embedded player has its own process. Only its per-launch
        // acknowledgement may keep the current room alive across this switch.
        if(!music.switching()&&!readerCall.switching()&&!cinema.active()&&!calls.prompting()&&!dayMedia.prompting())pauseGame();
        super.onPause();
    }
    @Override protected void onStop() {
        if(foreground)hideVisible();
        if(!music.switching()&&!readerCall.switching()&&!cinema.active())pauseGame();
        super.onStop();
    }
    @Override protected void onDestroy() {
        readerCall.close();musicLog.close();musicPage=null;music.dispose();
        readerFetch.destroy();readerVoice.stop();readerFiles.destroy();station.close();
        dayMedia.destroy();
        photos.cancel();
        sand.destroy();vitals.close();clearBrowse();clearSandFrames();
        cinema.dispose();
        endCall();
        if(removeBackHandler!=null){removeBackHandler.run();removeBackHandler=null;}
        if(game!=null){
            WebView old=game;game=null;
            stage.removeView(old);
            old.removeJavascriptInterface("DuoProfile");old.removeJavascriptInterface("Duo");old.stopLoading();old.destroy();
        }
        super.onDestroy();
    }

    private void back() {
        if(sand.cancelLoading()||sand.menuBack())return;
        final WebView owner=game;
        if(!trusted(owner)){finish();return;}
        owner.evaluateJavascript("(function(){if(typeof window.duoBack!=='function')return false;"
                +"window.duoBack();return true})()",new ValueCallback<String>(){
            @Override public void onReceiveValue(String value){
                if(owner==game&&!"true".equals(value))finish();
            }
        });
    }
    @Override public void onBackPressed(){back();}
    private static final class ModernBack {
        static Runnable install(final MainActivity activity) {
            final android.window.OnBackInvokedCallback cb=new android.window.OnBackInvokedCallback(){
                @Override public void onBackInvoked(){activity.back();}
            };
            activity.getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,cb);
            return new Runnable(){
                @Override public void run(){activity.getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(cb);}
            };
        }
    }

    // JavaScript interface methods run on WebView's bridge thread. Check the
    // live, visible document again on the UI thread before each native action.
    public final class NativeActions {
        private final WebView owner;
        private final StorageStats storage=new StorageStats();
        private long reportedAt;
        private final ProfileStore profile;
        NativeActions(WebView view,ProfileStore store){owner=view;profile=store;}
        @JavascriptInterface public void carDiagnostics(String token,boolean value){
            if(owner!=game||!profile.memberAllows(token))return;
            if(!value)musicLog.allow(false);
            runOnUiThread(()->{
                if(!trusted(owner)||owner!=game||!profile.memberAllows(token))return;
                musicLog.allow(value);
                if(!value)music.performanceOff();
            });
        }
        @JavascriptInterface public boolean stationAction(String token,String raw){
            if(owner!=game||!foreground||!profile.memberAllows(token)||raw==null||raw.length()>2200000)return false;
            boolean gesture=SystemClock.uptimeMillis()-dayTouch<2200;
            return owner.post(()->{
                if(trusted(owner)&&owner.getParent()==stage&&!sand.active()&&!cinema.active()&&profile.memberAllows(token))
                    station.action(raw,gesture);
            });
        }
        // Main-frame navigations initiated by JS are intentionally blocked.
        // Only a committed member may request a fresh copy of the bundled
        // document. ProfileStore.attach issues its new one-shot capability.
        private String reopeningToken;
        private long reopeningAt;
        @JavascriptInterface public boolean reopenProfile(String token){
            if(owner!=game||!foreground||!profile.memberAllows(token))return false;
            return owner.post(()->{
                if(!trusted(owner)||!foreground||owner.getParent()!=stage||sand.active()||
                        cinema.active()||!profile.memberAllows(token))return;
                long now=SystemClock.uptimeMillis();
                if(token.equals(reopeningToken)&&now-reopeningAt<3000)return;
                reopeningToken=token;reopeningAt=now;
                owner.loadUrl(LocalSite.START);
            });
        }
        // Only this top document was given the installation capability.
        // A tap in the car process or a remote room event cannot arm this gate.
        private boolean musicLaunchGesture(long tap){
            long age=SystemClock.uptimeMillis()-tap;
            return foreground&&tap==musicTouch&&age>=0&&age<=2200;
        }
        private boolean musicGesture(){
            long tap=musicTouch;
            return !musicLaunchOnly&&musicLaunchGesture(tap);
        }
        @JavascriptInterface public boolean musicAction(String token,String op,String value){
            if(owner!=game||owner!=musicPage||!profile.memberAllows(token)||!"".equals(value))return false;
            if("available".equals(op))return music.available();
            long tap=musicTouch;
            if(!"open".equals(op)||!musicLaunchGesture(tap)||!music.available())return false;
            runOnUiThread(()->{
                if(owner!=musicPage||!trusted(owner))return;
                if(!musicLaunchGesture(tap)||!hasWindowFocus()||!profile.memberAllows(token)||sand.active()||
                        cinema.active()||calls.prompting()||game.getParent()!=stage||music.switching()){
                    musicEvent("failed");return;
                }
                readerTouch=musicTouch=-5000;
                readerVoice.stop();
                music.close();
                if(!music.launch(MainActivity.this::musicEvent))musicEvent("failed");
            });
            return true;
        }
        @JavascriptInterface public String musicSession(String token,String op,String json){
            if(owner!=game||owner!=musicPage||op==null||op.length()>8||json==null||json.length()>160||
                    !profile.allows(token))return "false";
            if("close".equals(op)){music.close();runOnUiThread(()->{music.scope("");clearMotion();});return "true";}
            if(!profile.memberAllows(token)){
                music.close();return "status".equals(op)?"null":"false";
            }
            if(!foreground&&!music.visible())return "status".equals(op)?"null":"false";
            try{
                JSONObject args=new JSONObject(json);
                if("host".equals(op)||"listen".equals(op))
                    return Boolean.toString(args.length()==0&&musicGesture()&&music.connect("listen".equals(op)));
                if("motion".equals(op)){
                    String sid=args.optString("sid","");
                    int ack=args.optInt("n",-2);
                    boolean slow=args.optBoolean("slow");
                    if(!foreground||!sid.matches("[a-f0-9]{32}")||ack< -1)return "false";
                    runOnUiThread(()->{
                        MusicLane lane=rtcRoom.musicLane();
                        if(lane!=null&&foreground&&!music.visible()&&owner==musicPage&&
                                trusted(owner)&&profile.memberAllows(token)){
                            lane.scope(sid,(id,packet)->motionGuest(lane,id,packet),ack,slow);
                        }
                    });
                    return "true";
                }
                if("project".equals(op)||"receive".equals(op)){
                    final boolean viewer="receive".equals(op);
                    final String sid=args.optString("sid","");
                    if(args.length()!=1||!sid.matches("[a-f0-9]{32}")||
                            (viewer?!foreground:!music.visible()))return "false";
                    if(!viewer)runOnUiThread(()->{
                        if(owner==musicPage&&music.visible()&&trusted(owner)&&profile.memberAllows(token)){
                            MusicLane lane=rtcRoom.musicLane();
                            if(lane!=null){
                                lane.changed(()->runOnUiThread(()->{
                                    if(lane==rtcRoom.musicLane()&&music.visible())music.refreshMotion();
                                }));
                                lane.scope(sid,null,0,false);
                            }
                            music.scope(sid);
                        }
                    });
                    return Boolean.toString(music.renew(sid,viewer));
                }
                if("match".equals(op)||"load".equals(op)){
                    String sid=args.optString("sid",""),id=args.optString("id","");
                    if(!foreground||args.length()!=2||!(args.opt("id") instanceof String)||!sid.matches("[a-f0-9]{32}"))return "false";
                    return Boolean.toString("load".equals(op)?music.load(sid,id):music.same(sid,id));
                }
                if("status".equals(op)){
                    String snapshot=args.length()==0?music.status():"";
                    return snapshot.isEmpty()?"null":snapshot;
                }
                Object key=args.opt("id");
                if(!(key instanceof String))return "false";
                if("select".equals(op))
                    return Boolean.toString(args.length()==1&&musicGesture()&&music.select((String)key));
                if(!"control".equals(op))return "false";
                Object type=args.opt("type");
                if("seek".equals(type)){
                    Object pos=args.opt("pos");
                    if(args.length()!=3||(!(pos instanceof Integer)&&!(pos instanceof Long)))return "false";
                    return Boolean.toString(music.control("seek",(String)key,((Number)pos).longValue()));
                }
                if(args.length()==2&&("play".equals(type)||"pause".equals(type)))
                    return Boolean.toString(music.control((String)type,(String)key,0));
            }catch(org.json.JSONException|RuntimeException ignored){}
            return "false";
        }
        // This is the local card, not a capability delegated to a room.
        // Poll an in-memory snapshot only. Transport needs one fresh physical tap.
        @JavascriptInterface public String musicMini(String token,String op,String track,int pos){
            if(owner!=game||owner!=musicPage||op==null||track==null||!profile.memberAllows(token))return "null";
            if("close".equals(op)){
                runOnUiThread(()->{if(owner==musicPage)music.miniClose();});
                return "true";
            }
            if(!foreground||music.visible())return "null";
            if("status".equals(op))return music.miniStatus();
            // As for opening the player, a call bubble elsewhere is fine.
            // The gesture collector rejects a covered touch at any point.
            long tap=musicTouch;
            if(!musicLaunchGesture(tap)||track.isEmpty()||track.length()>64||!track.matches("[a-zA-Z0-9_-]+")||
                    !("seek".equals(op)?pos>=0&&pos<86400000:pos==0&&
                        ("play".equals(op)||"pause".equals(op)||"prev".equals(op)||"next".equals(op))))return "false";
            Runnable rejected=()->runOnUiThread(()->{
                if(owner!=musicPage||owner!=game||!trusted(owner)||!profile.memberAllows(token)||!foreground)return;
                // Only the request's local revision and a fixed verb. A late
                // response must not invalidate the next song's controls.
                owner.evaluateJavascript("window.dispatchEvent(new CustomEvent('duoMusicMiniRejected',{detail:{track:"+
                        JSONObject.quote(track)+",op:"+JSONObject.quote(op)+"}}))",null);
            });
            runOnUiThread(()->{
                if(owner!=musicPage||!trusted(owner)||!profile.memberAllows(token)||!foreground)return;
                if(!hasWindowFocus()||game.getParent()!=stage||music.switching()||sand.active()||
                        cinema.active()||calls.prompting()||!musicLaunchGesture(tap)){
                    rejected.run();return;
                }
                readerTouch=musicTouch=-5000;
                if(!music.miniControl(op,track,pos,rejected))rejected.run();
            });
            return "true";
        }
        @JavascriptInterface public boolean readerAction(String token,String op,String value){
            if(owner!=game||!profile.allows(token)||op==null||value==null||value.length()>("speak".equals(op)?240000:"fetch".equals(op)?8192:512)||op.length()>20)return false;
            // Opening the private reader locally, like opening the music player,
            // tolerates a floating window elsewhere. The tap itself must be clear.
            // Import, speech, day media and other sensitive actions keep dayTouch.
            final boolean launch="native".equals(op);
            final long tap=readerTouch;
            if(launch){
                long age=SystemClock.uptimeMillis()-tap;
                if(Build.VERSION.SDK_INT<30||!value.isEmpty()||!foreground||age<0||age>2200||owner!=musicPage)return false;
            }else if(!"quiet".equals(op)&&!"fetch".equals(op)&&!"cancel".equals(op)&&SystemClock.uptimeMillis()-dayTouch>2200)return false;
            runOnUiThread(()->{
                if(!trusted(owner)||!foreground||sand.active())return;
                if(launch){
                    if(tap!=readerTouch||owner!=musicPage||!profile.allows(token)||!hasWindowFocus()||
                            owner.getParent()!=stage||cinema.active()||calls.prompting())return;
                    readerTouch=musicTouch=-5000;
                    readerVoice.stop();
                    try {
                        Intent target=new Intent().setClassName(getPackageName(),"io.legado.app.ui.main.MainActivity");
                        if(inCall){
                            readerCall.attach(target,new CarStage.Output(){
                                public void panel(android.view.Surface s,int w,int h){rtcRoom.musicSurface(s,w,h);}
                                public boolean talking(){return inCall;}
                                public boolean measuring(){return rtcRoom.musicMeasuring();}
                                public void timing(android.view.Surface s,int fps,int p95,int max){rtcRoom.musicSample(s,fps,p95,max);}
                                public void picture(String sid,byte[] data){} // No book-page capture.
                            });
                            readerCall.video(rtcRoom.musicVideo());
                        }
                        startActivity(target);
                    } catch(RuntimeException unavailable) {
                        readerCall.close();
                        android.widget.Toast.makeText(MainActivity.this,"阅读暂不可用，可从「我的」打开原书架",android.widget.Toast.LENGTH_LONG).show();
                    }
                } else if("pick".equals(op))readerFiles.pick();
                else if("fetch".equals(op)){
                    try{readerFetch.request(new JSONObject(value));}catch(Exception ignored){}
                }else if("cancel".equals(op))readerFetch.cancel();
                else if("speak".equals(op))readerVoice.speak(value);
                else if("quiet".equals(op))readerVoice.stop();
            });
            return true;
        }
        @JavascriptInterface public String dayAction(String token,String op,String raw){
            if(owner!=game||!profile.allows(token)||op==null||raw==null||raw.length()>320000)return "false";
            try{
                JSONObject args=new JSONObject(raw);
                MainActivity a=MainActivity.this;
                switch(op){
                    case "take":return JSONObject.quote(dayTarget.getAndSet(""));
                    case "mirror":return Boolean.toString(DayData.mirror(a,args));
                    case "pending":return DayData.pending(a).toString();
                    case "opened":DayReminders.opened(a);return "true";
                    case "settings":return DayReminders.settings(a).put("pin",
                        AppWidgetManager.getInstance(a).isRequestPinAppWidgetSupported()).toString();
                    case "posts":return Boolean.toString(DayData.posts(a,args));
                    case "media":
                        String input=args.optString("op");
                        String mediaId=args.optString("id");
                        if(!mediaId.matches("[a-zA-Z0-9_-]{1,64}"))return "false";
                        runOnUiThread(()->{
                            if(!trusted(owner)||!profile.allows(token))return;
                            boolean photo="photo".equals(input);
                            if((photo||"record".equals(input))&&!dayGesture.take(photo)){
                                dayMedia.touchRejected(mediaId,photo);return;
                            }
                            dayMedia.action(input,mediaId);
                        });
                        return "true";
                    case "pin":case "configure":case "notifications":case "exact":
                        if(SystemClock.uptimeMillis()-dayTouch>2200)return "false";
                        runOnUiThread(()->{if(trusted(owner)&&foreground)daySetting(op,args);});
                        return "true";
                    default:return "false";
                }
            }catch(Exception ignored){return "false";}
        }
        private boolean enabled(){return foreground&&trusted(owner);}
        @JavascriptInterface public int cameraHighRate(boolean front){
            return owner==game?CameraCapabilities.highRate(MainActivity.this,front):0;
        }
        @JavascriptInterface public void sandReport(){
            runOnUiThread(()->{
                if(!enabled()||!hasWindowFocus()||storageOwner!=owner||cinema.active()||
                        sand.active()||SystemClock.uptimeMillis()-storageTap>1800)return;
                storageOwner=null;
                sandReport.preview(sand.lastFault());
            });
        }
        @JavascriptInterface public boolean sandWindowVisible(){return sand.ownsWindow();}
        @JavascriptInterface public void sandCancel(final String id){
            runOnUiThread(()->{if(trusted(owner)&&sand.owns(id))sand.cancelLoading();});
        }
        @JavascriptInterface public boolean sandNativeReady(){return sand.installed();}
        @JavascriptInterface public void sandStart(final String id){
            runOnUiThread(()->{
                if(!enabled()||cinema.active()||game.getParent()!=stage)return;
                storageOwner=null;
                sand.prepare(owner,stage,id,inCall);
            });
        }
        @JavascriptInterface public void sandVolume(final String id,final int percent){
            runOnUiThread(()->{if(trusted(owner))sand.volume(id,percent);});
        }
        @JavascriptInterface public void sandRect(final String id,final String bounds){
            runOnUiThread(()->{if(trusted(owner))sand.bounds(id,bounds);});
        }
        @JavascriptInterface public int sandDrawRate(final String id){return sand.measured(id);}
        @JavascriptInterface public void sandState(final String id,final boolean hold,final boolean sharing,final boolean stats){
            runOnUiThread(()->{if(trusted(owner))sand.state(id,hold,sharing,stats);});
        }
        @JavascriptInterface public void sandCodec(final String id,final boolean avc){
            runOnUiThread(()->{if(trusted(owner))sand.codec(id,avc);});
        }
        // Compatibility frames cannot read the installation timestamp.
        // Only expose the same one-bit cutover used by the native wallet.
        @JavascriptInterface public boolean oldSandWallet(){
            try{
                long first=getPackageManager().getPackageInfo(getPackageName(),0).firstInstallTime;
                return first>0 && first<1798199472000L;
            }catch(Exception unavailable){return false;}
        }
        @JavascriptInterface public void sandWallet(final String id, final int ticket, final String command,
                                                   final int a, final int b, final int c, final int d){
            runOnUiThread(()->{if(trusted(owner))sand.wallet(id,ticket,command,a,b,c,d);});
        }
        @JavascriptInterface public void sandAck(final String id,final int frame,final boolean congested){
            runOnUiThread(()->{if(trusted(owner))sand.ack(id,frame,congested);});
        }
        @JavascriptInterface public void sandEnd(final String id){
            runOnUiThread(()->{if(trusted(owner)&&sand.owns(id))sand.stop();});
        }
        @JavascriptInterface public String storageStats(){
            if(storageOwner!=owner)return "{}";
            reportedAt=SystemClock.uptimeMillis();
            return storage.read(getApplicationContext());
        }
        private boolean storageAction(){
            if(storageOwner!=owner||reportedAt==0||storageTap<=reportedAt||
                    SystemClock.uptimeMillis()-storageTap>1500)return false;
            reportedAt=SystemClock.uptimeMillis();
            return true;
        }
        @JavascriptInterface public long clearGameCache(){
            return storageAction()?storage.clear(getApplicationContext()):0;
        }
        @JavascriptInterface public void appStorage(){
            if(!storageAction())return;
            runOnUiThread(()->{
                if(!enabled()||storageOwner!=owner||!hasWindowFocus()||cinema.active())return;
                try{
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package",getPackageName(),null)));
                }catch(RuntimeException unavailable){ /* System settings may be restricted. */ }
            });
        }
        @JavascriptInterface public void pairedStats(int mode){vitals.paired(mode);}
        @JavascriptInterface public String sessionVitals(){return vitals.report();}
        @JavascriptInterface public String btAudioLevels(){return owner==game?cinema.audioLevels():"";}
        @JavascriptInterface public String browseCodec(){return BtEncoder.activeCodec();}
        @JavascriptInterface public void cameraBudget(final int fps){
            runOnUiThread(()->{
                if(trusted(owner)&&inCall)BtEncoder.setCameraBudget(fps);
            });
        }
        @JavascriptInterface public void cameraActive(final boolean on){
            runOnUiThread(()->{
                if(trusted(owner)&&inCall)BtEncoder.setCallActive(on);
            });
        }
        @JavascriptInterface public boolean powerLimited(){return vitals.constrained();}
        @JavascriptInterface public int browseHz(){
            return BtSession.refreshLimit(MainActivity.this);
        }
        @JavascriptInterface public boolean cinemaReady(){return cinema.setupDone();}
        @JavascriptInterface public boolean xtReady(){return cinema.xtReady();}
        @JavascriptInterface public boolean hgReady(){return cinema.hgReady();}
        @JavascriptInterface public void cinema(final String sid, final String action, final String arg) {
            if (sid==null||!sid.matches("[a-f0-9]{32}")||action==null||action.length()>12||arg==null||arg.length()>3072)return;
            runOnUiThread(()->cinemaCommand(owner,sid,action,arg));
        }
        @JavascriptInterface public void edgeToEdge(final boolean on){
            runOnUiThread(new Runnable(){
                @Override public void run(){
                    if(!trusted(owner)||edgeToEdge==on)return;
                    if(on)storageOwner=null;
                    edgeToEdge=on;
                    lastInsets=null;
                    stage.requestApplyInsets();
                }
            });
        }
        @JavascriptInterface public void arrivalConsent(final boolean on){
            runOnUiThread(()->{if(trusted(owner))calls.arrivalConsent(owner,on);});
        }
        @JavascriptInterface public void prepareArrival(){
            runOnUiThread(()->{if(trusted(owner)){dayMedia.action("cancel","");calls.prepareArrival(owner);}});
        }
        @JavascriptInterface public void prepareCapture(final boolean mic,final boolean camera){
            runOnUiThread(new Runnable(){
                @Override public void run(){dayMedia.action("cancel","");calls.arm(owner,mic,camera);}
            });
        }
        @JavascriptInterface public boolean capturePrompt(){return calls.prompting()||dayMedia.prompting();}
        @JavascriptInterface public void mediaLevel(final int percent){
            if(percent<0||percent>100)return;
            runOnUiThread(()->{
                if(!trusted(owner))return;
                cinema.setMediaLevel(percent);
                if(!mediaReady){
                    mediaReady=true;
                    cinema.updateAudioMode();
                }
            });
        }
        @JavascriptInterface public boolean hasRtc(){
            return owner==game&&RtcRoom.supported();
        }
        @JavascriptInterface public void rtc(final String id,final String op,final String payload){
            if(owner!=game||op==null||op.length()>12||payload==null||payload.length()>65536||
                id==null||!id.matches("[a-f0-9]{16}"))return;
            runOnUiThread(()->{
                if(!trusted(owner))return;
                if("permit".equals(op)){
                    if(inCall||!visibleApp(owner))return;
                    dayMedia.action("cancel","");
                }else if(!inCall&&!"end".equals(op))return;
                rtcRoom.command(owner,id,op,payload);
            });
        }
        @JavascriptInterface public void callActive(final boolean on){
            runOnUiThread(new Runnable(){
                @Override public void run(){
                    if(!trusted(owner))return;
                    if(!on){endCall();return;}
                    // A call can connect while Android is handing the same
                    // WebView from one BT activity to another. Remember the
                    // request, but wait for a visible surface to route audio.
                    if(!visibleApp(owner)&&!cinema.active())return;
                    dayMedia.action("cancel","");inCall=true;sand.call(true);musicVideo();
                    cinema.updateAudioMode();
                    resumeCallAudio();
                }
            });
        }
        @JavascriptInterface public boolean tabletDisplay(){
            return getResources().getConfiguration().smallestScreenWidthDp>=600;
        }
        @JavascriptInterface public void landscape(final boolean on){
            appOrientation(on&&!tabletDisplay() ? 1 : 0);
        }
        // Mode 0 restores the lobby. Mode 3 allows either orientation in
        // the tree and guest cinema without overriding the system rotation lock.
        @JavascriptInterface public void appOrientation(final int mode){
            runOnUiThread(new Runnable(){
                @Override public void run(){
                    if(!trusted(owner))return;
                    int target=mode==1?ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE:
                        mode==2?ActivityInfo.SCREEN_ORIENTATION_PORTRAIT:
                        mode==3?ActivityInfo.SCREEN_ORIENTATION_USER:lobbyOrientation();
                    if(getRequestedOrientation()!=target)setRequestedOrientation(target);
                }
            });
        }
        @JavascriptInterface public void gameRefresh(final boolean enable) {
            runOnUiThread(()->{
                if(!trusted(owner)||playingFast==enable)return;
                if(enable)storageOwner=null;
                playingFast=enable;
                MainActivity.this.gameRefresh();
            });
        }
        @JavascriptInterface public void buzz(final int ms){
            if(ms<1)return;
            runOnUiThread(new Runnable(){
                @Override public void run(){
                    if(!enabled()||!owner.isHapticFeedbackEnabled())return;
                    long now=SystemClock.uptimeMillis();
                    if(now-lastBuzz<50L)return;
                    try{
                        if(Settings.System.getInt(getContentResolver(),Settings.System.HAPTIC_FEEDBACK_ENABLED,1)==0)return;
                        Vibrator vibrator=getSystemService(Vibrator.class);
                        if(vibrator==null||!vibrator.hasVibrator())return;
                        lastBuzz=now;
                        vibrator.vibrate(VibrationEffect.createOneShot(Math.min(ms,72),VibrationEffect.DEFAULT_AMPLITUDE),TOUCH);
                    }catch(SecurityException ignored){}
                }
            });
        }
        @JavascriptInterface public void copy(final String text){
            if(text==null||text.isEmpty()||text.length()>1024||text.indexOf(0)>=0)return;
            runOnUiThread(new Runnable(){
                @Override public void run(){
                    if(!enabled()||!hasWindowFocus())return;
                    long now=SystemClock.uptimeMillis();
                    if(now-lastCopy<250L)return;
                    ClipboardManager clips=getSystemService(ClipboardManager.class);
                    if(clips==null)return;
                    try{
                        clips.setPrimaryClip(ClipData.newPlainText(getString(R.string.invite),text));
                        lastCopy=now;
                    }catch(SecurityException ignored){}
                }
            });
        }
        @JavascriptInterface public void exit(){
            runOnUiThread(new Runnable(){
                @Override public void run(){if(enabled())finish();}
            });
        }
    }
}
