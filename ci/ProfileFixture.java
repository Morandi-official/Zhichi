package cn.twoplay.updateprobe;

import android.app.Instrumentation;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** Disposable hosted API 35 AVD only. Runs in the ephemeral scratch-signed app.
 * No real login, player data or product signature. The synthetic Day
 * owner only reads their own empty feed before the offline checks.
 * A marker exercises the exact Blade slot; it is not a playable .sol file. */
public final class ProfileFixture extends Instrumentation {
    private String phase;
    private volatile String answer="timeout";
    private final CountDownLatch ready=new CountDownLatch(1);
    private WebView view;

    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        phase=args==null?"":args.getString("phase","");
        start();
    }
    private void evaluate(Context c, final String script) {
        view=new WebView(c);
        view.getSettings().setJavaScriptEnabled(true);
        view.getSettings().setDomStorageEnabled(true);
        view.getSettings().setBlockNetworkLoads(true);
        view.setWebViewClient(new WebViewClient() {
            @Override public void onPageFinished(WebView web,String url) {
                web.evaluateJavascript(script,new android.webkit.ValueCallback<String>() {
                    @Override public void onReceiveValue(String value){
                        answer="true".equals(value)?"ok":"web-check";
                        ready.countDown();
                    }
                });
            }
        });
        view.loadDataWithBaseURL("https://appassets.androidplatform.net/ui/index.html",
            "<!doctype html><title>QA</title>","text/html","UTF-8",null);
    }
    private void check(Context c) throws Exception {
        boolean seed="seed".equals(phase);
        boolean cache="cache-five".equals(phase), cached="verify-five".equals(phase);
        boolean conflict="wrong-replica".equals(phase);
        if(!seed && !"verify".equals(phase) && !cache && !cached && !conflict) return;
        SharedPreferences prefs=c.getSharedPreferences("lobby_profile_v1",0);
        SharedPreferences qa=c.getSharedPreferences("ephemeral_update_probe",0);
        SharedPreferences access=c.getSharedPreferences("duo_install_v2",0);
        if(seed) {
            if(!prefs.getAll().isEmpty() || !qa.getAll().isEmpty() || !access.getAll().isEmpty()) return;
            // Disposable upgrade emulator only. No account, token or server binding.
            if(!access.edit().putBoolean("offline",true).commit())return;
            String id=UUID.randomUUID().toString().replace("-","");
            String who="0{\"avatar\":7,\"name\":\"莓果猫米露\",\"key\":\""+id+"\"}";
            String life="0{\"xp\":250,\"games\":{\"blade\":{\"count\":6,\"wins\":2}},\"duels\":2,\"online\":6,"
                +"\"badges\":[],\"avatars\":[],\"bond\":{\"seconds\":120,\"by\":{\"watch\":120},\"days\":1,"
                +"\"last\":\"2026-12-25\",\"recent\":[{\"day\":\"2026-12-25\",\"id\":\"watch\",\"seconds\":120}]}}";
            if(!qa.edit().putString("owner",id).commit() ||
               !prefs.edit().putString("self",who).putString("life",life).commit())return;
        }
        if(!access.getBoolean("offline",false))return;
        String id=qa.getString("owner","");
        if(!id.matches("[a-f0-9]{32}"))return;
        String row=prefs.getString("self","");
        if(!row.startsWith("0"))return;
        JSONObject who=new JSONObject(row.substring(1));
        if(!id.equals(who.getString("key"))||who.getInt("avatar")!=7)return;
        String name=who.getString("name");
        if(!seed && (name.isEmpty()||"莓果猫米露".equals(name)))return;
        String js="(()=>{if(location.origin!=='https://appassets.androidplatform.net')return false;"
          +"const slot='appassets.androidplatform.net/ui/flash/blade.swf/so_doubleedged1';"
          +"const marker=JSON.stringify({qa_fixture:true,levels_unlocked:[1,1,1,1,0,0,0,0,0,0,0,0]});"
          +"const fav=['blade','sand'],vol={'level-call':71,'level-game':55,'level-video':63};"
          +"const get=k=>JSON.parse(localStorage.getItem('duo_'+k));"
          +(seed?
            "if(localStorage.length)return false;localStorage.setItem(slot,marker);"
            +"for(const [k,v] of Object.entries({...vol,favorites:fav,prefs:{music:false,sfx:true,haptic:false,quality:'auto',perf:false}}))"
            +"localStorage.setItem('duo_'+k,JSON.stringify(v));":
            "const s=get('self'),l=get('life'),p=get('prefs'),t=get('sand-pass-dec26');"
            +"if(!s||s.key!=="+JSONObject.quote(id)+"||s.avatar!==7||s.name!=="+JSONObject.quote(name)+")return false;"
            +"if(!l||l.xp<250||l.games.blade.count!==6||l.games.blade.wins!==2||l.bond.by.watch!==120)return false;"
            +"if(!p||p.music!==false||p.haptic!==false||p.sfx!==true||p.perf!==false)return false;"
            +"if(!t||t.owner!==s.key||!t.granted)return false;")
          // Only the temporary offline update fixture seeds a mock server response.
          +(cache?"if(get('sand-cloud-passes-v1')!==null)return false;"
            +"localStorage.setItem('duo_sand-cloud-passes-v1',JSON.stringify({owner:s.key,count:5}));":"")
          +(cache||cached?"const extra=get('sand-cloud-passes-v1');"
            +"if(!extra||extra.owner!==s.key||extra.count!==5||extra.count+(t.granted?2:0)!==7)return false;":"")
          // Deliberately diverge the disposable WebView only, after validating
          // the exact test owner's id and the previously edited name.
          +(conflict?"if(s.key==='1'.repeat(32))return false;"
            +"localStorage.setItem('duo_self',JSON.stringify({key:'1'.repeat(32),avatar:3,name:'临时资料'}));":"")
          +"return localStorage.getItem(slot)===marker&&JSON.stringify(get('favorites'))===JSON.stringify(fav)"
          +"&&Object.entries(vol).every(([k,v])=>get(k)===v);})()";
        runOnMainSync(new Runnable(){ @Override public void run(){evaluate(c,js);} });
        if(ready.await(25,TimeUnit.SECONDS)) {
            // localStorage commits asynchronously. Wait before the instrumentation process exits.
            Thread.sleep(2500);
            runOnMainSync(new Runnable(){ @Override public void run(){
                if(cached&&"ok".equals(answer)){
                    answer="pass-display";
                    try{if(passDisplay(c))answer="ok";}catch(Exception e){answer="pass-display-failed";}
                }
                view.destroy();
            } });

        }
    }
    // Model the one spend independently confirmed by the old game's level + wallet.
    // Exercise the real overlay's balance and next serial without mutating Unity.
    private boolean passDisplay(Context c) throws Exception {
        ClassLoader loader=c.getClassLoader();
        Class<?> p=loader.loadClass("cn.twoplay.arcade.SandPassport");
        java.lang.reflect.Constructor<?> ctor=p.getDeclaredConstructor(android.view.View.class,
            loader.loadClass("cn.twoplay.arcade.SandMenu$Actions"),loader.loadClass("cn.twoplay.arcade.SandSettings"));
        ctor.setAccessible(true);
        Object panel=ctor.newInstance(view,null,null);
        java.lang.reflect.Method available=p.getDeclaredMethod("available",int.class,int.class);
        java.lang.reflect.Field tickets=p.getDeclaredField("tickets"),next=p.getDeclaredField("nextSerial");
        available.setAccessible(true);tickets.setAccessible(true);next.setAccessible(true);
        available.invoke(panel,2,1);
        if(tickets.getInt(panel)!=1||next.getInt(panel)!=2)return false;
        for(int n=0;n<2;n++){
            available.invoke(panel,7,1);
            if(tickets.getInt(panel)!=6||next.getInt(panel)!=2)return false;
        }
        return true;
    }
    // Runs only in the disposable GitHub emulator, after the package
    // replacement. Boot the installed MainActivity and drive its actual UI.
    // No debugger, build-time switch, data export or synthetic journal seed.
    private WebView web(android.view.View v) {
        if(v instanceof WebView)return (WebView)v;
        if(v instanceof android.view.ViewGroup){
            android.view.ViewGroup g=(android.view.ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++){
                WebView w=web(g.getChildAt(i));
                if(w!=null)return w;
            }
        }
        return null;
    }
    private boolean inPage(final android.app.Activity a,final String body) throws Exception {
        final CountDownLatch done=new CountDownLatch(1);
        final boolean[] ok={false};
        runOnMainSync(new Runnable(){
            @Override public void run(){
                WebView w=web(a.getWindow().getDecorView());
                if(w==null||!"https://appassets.androidplatform.net/ui/index.html".equals(w.getUrl())){
                    done.countDown();return;
                }
                String js="(()=>{const el=s=>document.querySelector(s),btn=k=>el('[data-day='+k+']');"
                    +"if(!el('nav [data-action=day]'))return false;"+body+"})()";
                w.evaluateJavascript(js,new android.webkit.ValueCallback<String>(){
                    @Override public void onReceiveValue(String v){
                        ok[0]="true".equals(v);done.countDown();
                    }
                });
            }
        });
        return done.await(4,TimeUnit.SECONDS)&&ok[0];
    }
    // Exercise the actual installed MainActivity WebViewClient, including
    // ProfileStore.attach. No URL is opened. A null result delegates transport
    // to WebView. An Android 403 would have blocked every feed POST locally.
    private boolean dayTransport(Context c,final android.app.Activity a) throws Exception {
        java.lang.reflect.Field exit=c.getClassLoader().loadClass("cn.twoplay.arcade.LocalSite")
            .getDeclaredField("SAND_EXIT");
        exit.setAccessible(true);
        java.net.URL base=new java.net.URL((String)exit.get(null));
        String feed=new java.net.URL(base,"/v1/day/feed").toString();
        if(!"https".equals(base.getProtocol())||base.getHost().isEmpty())return false;
        final WebView[] lobby={null};
        final WebViewClient[] handler={null};
        runOnMainSync(new Runnable(){@Override public void run(){
            WebView active=web(a.getWindow().getDecorView());
            if(active!=null&&"https://appassets.androidplatform.net/ui/index.html".equals(active.getUrl())){
                lobby[0]=active;
                handler[0]=active.getWebViewClient();
            }
        }});
        if(handler[0]==null)return false;
        final String origin="https://appassets.androidplatform.net";
        class Request implements android.webkit.WebResourceRequest {
            final String method,url;
            final boolean main,redirect;
            Request(String verb,String uri,boolean frame,boolean followed){
                method=verb;url=uri;main=frame;redirect=followed;
            }
            public android.net.Uri getUrl(){return android.net.Uri.parse(url);}
            public String getMethod(){return method;}
            public boolean hasGesture(){return false;}
            public boolean isForMainFrame(){return main;}
            public boolean isRedirect(){return redirect;}
            public java.util.Map<String,String> getRequestHeaders(){
                return java.util.Collections.singletonMap("Origin",origin);
            }
        }
        for(String method:new String[]{"POST","OPTIONS"}){
            Request valid=new Request(method,feed,false,false);
            if(handler[0].shouldInterceptRequest(lobby[0],valid)!=null)return false;
            for(Request invalid:new Request[]{
                 new Request(method,feed,true,false),new Request(method,feed,false,true),
                 new Request(method,feed+"?to=elsewhere",false,false),
                 new Request(method,"https://other.invalid/v1/day/feed",false,false),
                 new Request(method,origin+"/ui/index.html",false,false),
                 new Request(method,base.toString(),false,false),
                 new Request("GET",feed,false,false)}){
                android.webkit.WebResourceResponse response=handler[0].shouldInterceptRequest(lobby[0],invalid);
                if(response==null||response.getStatusCode()!=403)return false;
            }
        }
        return true;
    }
    private void day(Context c) throws Exception {
        if(!c.getSharedPreferences("ephemeral_update_probe",0).contains("owner"))return;
        final android.content.Intent intent=new android.content.Intent(android.content.Intent.ACTION_MAIN)
            .addCategory(android.content.Intent.CATEGORY_LAUNCHER)
            .setClassName(c.getPackageName(),"cn.twoplay.arcade.MainActivity")
            .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK);
        final android.app.Activity a=startActivitySync(intent);
        answer="journal-launch";
        boolean boot=false;
        for(int i=0;i<45;i++){
            if(inPage(a,"el('nav [data-action=day]').click();return !!btn('compose');")){boot=true;break;}
            Thread.sleep(400);
        }
        if(!boot)return;
        answer="day-transport";
        if(!dayTransport(c,a))return;
        if("day-live".equals(phase)){
            // Only load() paints .mo-empty. Exercise actual WebView TLS, CSP,
            // WSS and POST. No binding, mutation, response or identity logging.
            answer="day-list";
            for(int i=0;i<75;i++){
                if(inPage(a,"return !!el('#mo-feed .mo-empty') && !btn('retry');")){
                    answer="ok";return;
                }
                if(i==38)inPage(a,"if(btn('retry'))btn('retry').click();return true;");
                Thread.sleep(400);
            }
            return;
        }
        answer="day-editor";
        if(!inPage(a,"btn('compose').click();const w=el('#mo-write'),m=()=>document.querySelectorAll('.mo-moods [data-day=mood]');"
             +"if(!w||w.value||m().length!==10||!['photo','record','dictate','publish','discard'].every(k=>btn(k)))return false;"
             +"w.value='AVD132';w.dispatchEvent(new Event('input',{bubbles:true}));m()[8].click();"
             +"if(m()[8].getAttribute('aria-pressed')!=='true')return false;"
             +"btn('close').click();btn('compose').click();"
             +"if(el('#mo-write').value!=='AVD132'||m()[8].getAttribute('aria-pressed')!=='true')return false;"
             +"btn('discard').click();btn('compose').click();"
             +"if(el('#mo-write').value||el('.mo-moods [aria-pressed=true]'))return false;"
             +"btn('discard').click();return !el('#mo-write');"))return;
        answer="day-calendar";
        if(!inPage(a,"btn('calendar').click();"
             +"if(document.querySelectorAll('#mo-month .dm-grid [data-dm-date]').length<28)return false;"
             +"el('[data-dm-stats]').click();if(document.querySelectorAll('.dm-stats>div').length!==10)return false;"
             +"el('[data-dm-stats]').click();el('[data-dm-date].dy-now').click();"
             +"if(!btn('all')||el('#mo-month'))return false;btn('all').click();return !!btn('compose');"))return;
        answer="day-reminders";
        if(!inPage(a,"btn('settings').click();btn('reminders').click();"
             +"const am=el('#day-morning'),pm=el('#day-evening');"
             +"if(am.type!=='time'||pm.type!=='time'||!btn('saveReminders')||document.querySelectorAll('.dy-mini svg').length!==7)return false;"
             +"am.value='07:30';pm.value='22:15';if(am.value!=='07:30'||pm.value!=='22:15')return false;"
             +"btn('clearmorning').click();btn('clearevening').click();if(am.value||pm.value)return false;"
             +"btn('close').click();return !el('#day-morning')&&!!btn('compose');"))return;
        if("day-write".equals(phase)&&!widget(c,a))return;
        answer="ok";
    }
    // API 35, scratch build only. Put the real RemoteViews through the launcher
    // inflation / PendingIntent paths. Do not request launcher binding or write
    // fake shared data into the user's journal.
    private static final int QA_WIDGET_ID=132491;
    private android.view.View widgetView(final Context c,JSONObject data,final int height) throws Exception {
        ClassLoader loader=c.getClassLoader();
        Class<?> w=loader.loadClass("cn.twoplay.arcade.DayWidget");
        Class<?> f=loader.loadClass("cn.twoplay.arcade.DayWidget$Feed");
        java.lang.reflect.Constructor<?> constructor=f.getDeclaredConstructor(JSONObject.class);
        constructor.setAccessible(true);
        java.lang.reflect.Method page=w.getDeclaredMethod("page", Context.class,int.class,f,int.class,int.class);
        page.setAccessible(true);
        final android.widget.RemoteViews remote=(android.widget.RemoteViews)page.invoke(
            null,c,QA_WIDGET_ID,constructor.newInstance(data),316,height);
        final android.view.View[] result={null};
        final Throwable[] error={null};
        runOnMainSync(new Runnable(){
            @Override public void run(){
                try{
                    android.widget.FrameLayout root=new android.widget.FrameLayout(c);
                    android.view.View view=remote.apply(c,root);
                    root.addView(view);
                    float dp=c.getResources().getDisplayMetrics().density;
                    root.measure(android.view.View.MeasureSpec.makeMeasureSpec(Math.round(316*dp),1073741824),
                        android.view.View.MeasureSpec.makeMeasureSpec(Math.round(height*dp),1073741824));
                    root.layout(0,0,root.getMeasuredWidth(),root.getMeasuredHeight());
                    result[0]=view;
                }catch(Throwable e){error[0]=e;}
            }
        });
        if(error[0]!=null)throw new Exception(error[0]);
        return result[0];
    }
    private static android.view.View widgetPart(android.view.View parent, String key) throws Exception {
        Class<?> ids=parent.getContext().getClassLoader().loadClass("cn.twoplay.arcade.R$id");
        android.view.View view=parent.findViewById(ids.getField("day_widget_"+key).getInt(null));
        if(view==null)throw new IllegalStateException("widget ID "+key);
        return view;
    }
    private static String widgetText(android.view.View parent,String key) throws Exception {
        return ((android.widget.TextView)widgetPart(parent,key)).getText().toString();
    }
    private void widgetTap(android.view.View v,String key) throws Exception {
        final android.view.View button=widgetPart(v,key);
        final boolean[] clicked={false};
        runOnMainSync(new Runnable(){@Override public void run(){clicked[0]=button.performClick();}});
        if(!clicked[0])throw new IllegalStateException("no pending click "+key);
    }
    private boolean widget(Context c,android.app.Activity a) throws Exception {
        String key=Integer.toString(QA_WIDGET_ID);
        SharedPreferences cursor=c.getSharedPreferences("day_widget_pages",0);
        cursor.edit().remove(key).remove("head"+key).commit();
        try{
            answer="widget-empty";
            android.view.View empty=widgetView(c,new JSONObject(),110);
            if(widgetPart(empty,"empty").getVisibility()!=0||widgetPart(empty,"hint").getHeight()<1||
                    !widgetText(empty,"intro").contains("心情"))return false;
            answer="widget-pair";
            long at=System.currentTimeMillis();
            org.json.JSONArray posts=new org.json.JSONArray();
            for(int n=15;n>0;n--){
                org.json.JSONArray media=new org.json.JSONArray();
                if(n==3)media.put(new JSONObject().put("mime","image/jpeg"))
                    .put(new JSONObject().put("mime","audio/mp4").put("duration",9));
                JSONObject post=new JSONObject().put("id","test-"+n).put("mine",n!=3)
                    .put("at",at-60000L*n).put("text",n==3?"看星星":"散步"+n)
                    .put("mood",n==15?JSONObject.NULL:Integer.valueOf(n==3?8:(n-1)%10)).put("media",media);
                posts.put(post);
            }
            JSONObject copy=new JSONObject().put("me",new JSONObject().put("name","云朵"))
                .put("peer",new JSONObject().put("name","月光")).put("pair","fixture").put("posts",posts);
            android.view.View pair=widgetView(c,copy,110);
            android.view.ViewGroup feed=(android.view.ViewGroup)widgetPart(pair,"feed");
            if(feed.getChildCount()!=2||feed.getChildAt(1).getHeight()<8||
                !"云朵".equals(widgetText(feed.getChildAt(0),"name"))||
                !"散步1".equals(widgetText(feed.getChildAt(0),"text"))||
                !"月光".equals(widgetText(feed.getChildAt(1),"name"))||
                !"1 张照片 · 9 秒语音  看星星".equals(widgetText(feed.getChildAt(1),"text"))||
                !widgetPart(feed.getChildAt(1),"name").getContentDescription().toString().contains("甜蜜")||
                widgetPart(feed.getChildAt(1),"check").getVisibility()!=8||
                !"1/8".equals(widgetText(pair,"page")))return false;
            answer="widget-unbound";
            android.view.View alone=widgetView(c,new JSONObject(copy.toString()).put("pair",""),110);
            android.view.ViewGroup solo=(android.view.ViewGroup)widgetPart(alone,"feed");
            if(!"散步2".equals(widgetText(solo.getChildAt(1),"text")))return false;
            answer="widget-tablet";
            android.content.res.Configuration config=new android.content.res.Configuration(c.getResources().getConfiguration());
            config.uiMode=config.uiMode&~48|32;
            android.view.View tablet=widgetView(c.createConfigurationContext(config),copy,280);
            if(((android.view.ViewGroup)widgetPart(tablet,"feed")).getChildCount()!=8)return false;
            answer="widget-pages";
            widgetTap(pair,"prev");
            for(int i=0;i<30&&cursor.getInt(key,-1)!=14;i++)Thread.sleep(100);
            android.view.View last=widgetView(c,copy,110);
            if(!"8/8".equals(widgetText(last,"page"))||!"散步15".equals(widgetText(last,"text"))||
                    widgetPart(last,"mood").getVisibility()!=8)return false;
            answer="widget-new-post";
            JSONObject fresh=new JSONObject(copy.toString());
            fresh.getJSONArray("posts").getJSONObject(14).put("id","fresh").put("text","新动态");
            android.view.View latest=widgetView(c,fresh,110);
            if(!"新动态".equals(widgetText(latest,"text"))||!"1/8".equals(widgetText(latest,"page")))return false;
            widgetTap(last,"next");
            for(int i=0;i<30&&cursor.getInt(key,-1)!=0;i++)Thread.sleep(100);
            if(cursor.getInt(key,-1)!=0)return false;
            answer="widget-mood";
            if(!inPage(a,"return !!btn('compose');"))return false;
            widgetTap(pair,"sky0");
            for(int i=0;i<40;i++){
                if(inPage(a,"return !!el(\"#day-layer [data-day=mood][data-i='0'][aria-pressed=true]\");"))return true;
                Thread.sleep(200);
            }
            return false;
        }finally{
            cursor.edit().remove(key).remove("head"+key).commit();
        }
    }

    // Disposable AVD only, after pm grant ... android.permission.POST_NOTIFICATIONS.
    // Test rows never enter DayData or leave this process. Use real Android services.
    private boolean taskAlert(android.app.NotificationManager nm,boolean wanted) throws Exception {
        for(int i=0;i<50;i++){
            boolean found=false;
            for(android.service.notification.StatusBarNotification s:nm.getActiveNotifications()){
                if(!"day_reminders_v1".equals(s.getTag())||s.getId()!=27112)continue;
                found=true;
                android.app.Notification n=s.getNotification();
                if(!"QA reminder".contentEquals(n.extras.getCharSequence(android.app.Notification.EXTRA_TEXT))
                        ||n.contentIntent==null||!n.contentIntent.isActivity()||!n.contentIntent.isImmutable()
                        ||n.getSmallIcon()==null||n.visibility!=android.app.Notification.VISIBILITY_PRIVATE)return false;
            }
            if(found==wanted)return true;
            Thread.sleep(100);
        }
        return false;
    }
    private void alarm(Context c) throws Exception {
        if(Build.VERSION.SDK_INT!=35||!Build.HARDWARE.startsWith("ranchu")
                ||!"cn.twoplay.arcade.unity".equals(c.getPackageName()))return;
        answer="alarm-setup";
        Class<?> receiver=c.getClassLoader().loadClass("cn.twoplay.arcade.DayReminders");
        if(c.getPackageManager().getReceiverInfo(new android.content.ComponentName(c,receiver),0).exported)return;
        java.lang.reflect.Method settings=receiver.getDeclaredMethod("settings",Context.class);
        settings.setAccessible(true);
        JSONObject cfg=(JSONObject)settings.invoke(null,c);
        if(!cfg.getBoolean("granted")||cfg.getInt("lead")!=-1
                ||!cfg.getString("morning").isEmpty()||!cfg.getString("evening").isEmpty())return;
        java.lang.reflect.Method update=receiver.getDeclaredMethod("update",Context.class,SharedPreferences.class,
                boolean.class,org.json.JSONArray.class);
        update.setAccessible(true);
        SharedPreferences p=c.getSharedPreferences("ephemeral_reminder_probe",0);
        android.app.NotificationManager nm=c.getSystemService(android.app.NotificationManager.class);
        org.json.JSONArray empty=new org.json.JSONArray();
        try{
            answer="alarm-rearm";
            java.time.ZonedDateTime first=java.time.ZonedDateTime.now().plusMinutes(10).withSecond(0).withNano(0);
            p.edit().clear().putString("morning",first.toLocalTime().toString()).apply();
            update.invoke(null,c,p,true,empty);
            if(p.getLong("next",0)!=first.toInstant().toEpochMilli())return;
            java.time.ZonedDateTime second=first.plusMinutes(15);
            p.edit().putString("morning",second.toLocalTime().toString()).apply();
            update.invoke(null,c,p,true,empty);
            if(p.getLong("next",0)!=second.toInstant().toEpochMilli())return;
            answer="alarm-local";
            p.edit().clear().putInt("lead",0).putLong("next",0).apply();
            java.time.LocalDateTime now=java.time.LocalDateTime.now().withSecond(0).withNano(0);
            JSONObject task=new JSONObject().put("text","QA reminder").put("time",now.toLocalTime().toString()).put("done",false);
            JSONObject entry=new JSONObject().put("date",now.toLocalDate().toString())
                .put("items",new org.json.JSONArray().put(task));
            JSONObject row=new JSONObject().put("entry",entry).put("mine",false);
            org.json.JSONArray rows=new org.json.JSONArray().put(row);
            update.invoke(null,c,p,true,rows);
            if(!p.getStringSet("sent",java.util.Collections.emptySet()).isEmpty()||p.contains("next"))return;
            row.put("mine",true);
            p.edit().putLong("next",0).apply();
            update.invoke(null,c,p,true,rows);
            if(!taskAlert(nm,true))return;
            answer="alarm-done";
            task.put("done",true);
            update.invoke(null,c,p,true,rows);
            if(!taskAlert(nm,false)||p.contains("next"))return;
            task.put("done",false);
            update.invoke(null,c,p,true,rows);
            Thread.sleep(300);
            if(!taskAlert(nm,false)||p.getStringSet("sent",java.util.Collections.emptySet()).size()!=1)return;
            answer="ok";
        }finally{
            update.invoke(null,c,p,false,empty);
            p.edit().clear().commit();
        }
    }
    @Override public void onStart() {
        Context c=getTargetContext();
        if(Build.VERSION.SDK_INT==35 && Build.HARDWARE.startsWith("ranchu") &&
           "cn.twoplay.arcade.unity".equals(c.getPackageName())){
            try {if("day-alarm".equals(phase))alarm(c);else if("day-live".equals(phase)||"day-write".equals(phase)||"day-reopen".equals(phase))day(c);else check(c);}catch(Exception e){answer+="-failed";}
        }
        Bundle result=new Bundle();
        result.putString("fixture",answer);
        finish("ok".equals(answer)?-1:0,result);
    }
}
