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
 * No game code, login, player data, product signature, or Internet access.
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
        if(!seed && !"verify".equals(phase)) return;
        SharedPreferences prefs=c.getSharedPreferences("lobby_profile_v1",0);
        SharedPreferences qa=c.getSharedPreferences("ephemeral_update_probe",0);
        if(seed) {
            if(!prefs.getAll().isEmpty() || !qa.getAll().isEmpty()) return;
            String id=UUID.randomUUID().toString().replace("-","");
            String who="0{\"avatar\":7,\"name\":\"莓果猫米露\",\"key\":\""+id+"\"}";
            String life="0{\"xp\":250,\"games\":{\"blade\":{\"count\":6,\"wins\":2}},\"duels\":2,\"online\":6,"
                +"\"badges\":[],\"avatars\":[],\"bond\":{\"seconds\":120,\"by\":{\"watch\":120},\"days\":1,"
                +"\"last\":\"2026-12-25\",\"recent\":[{\"day\":\"2026-12-25\",\"id\":\"watch\",\"seconds\":120}]}}";
            if(!qa.edit().putString("owner",id).commit() ||
               !prefs.edit().putString("self",who).putString("life",life).commit())return;
        }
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
          +"return localStorage.getItem(slot)===marker&&JSON.stringify(get('favorites'))===JSON.stringify(fav)"
          +"&&Object.entries(vol).every(([k,v])=>get(k)===v);})()";
        runOnMainSync(new Runnable(){ @Override public void run(){evaluate(c,js);} });
        if(ready.await(25,TimeUnit.SECONDS)) {
            // localStorage commits asynchronously. Wait before the instrumentation process exits.
            Thread.sleep(2500);
            runOnMainSync(new Runnable(){ @Override public void run(){view.destroy();} });
        }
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
        if("day-write".equals(phase)){
            answer="journal-write";
            if(!inPage(a,"btn('compose').click();btn('sky3').click();"
                    +"if(el('#day-share').checked)return false;"
                    +"el('#day-item').value='看晚霞 下午5点';btn('add').click();"
                    +"el('#day-note').value='AVD130';btn('end1').click();btn('save').click();"
                    +"btn('done0').click();return btn('done0').classList.contains('is-done');"))return;
            Thread.sleep(2600);
        }
        answer="journal-restore";
        if(!inPage(a,"const r=el('[data-owner=mine]');"
                +"if(!r||!['AVD130','雾天','多云','17:00','看晚霞','仅自己'].every(t=>r.textContent.includes(t)))return false;"
                +"if(!btn('done0').classList.contains('is-done'))return false;"
                +"btn('calendar').click();el('.dy-grid .dy-now').click();"
                +"if(!el('[data-owner=mine]'))return false;"
                +"el('nav [data-action=home]').click();return !el('#day');"))return;
        if("day-write".equals(phase)&&!widget(c,a))return;
        answer="ok";
    }
    // API 35, scratch build only. Put the real RemoteViews through the launcher
    // inflation / PendingIntent paths. Do not request launcher binding or write
    // fake shared data into the user's journal.
    private static final int QA_WIDGET_ID=131491;
    private static JSONObject widgetSnapshot(Context c) throws Exception {
        java.lang.reflect.Method snapshot=c.getClassLoader().loadClass("cn.twoplay.arcade.DayData")
            .getDeclaredMethod("snapshot", Context.class);
        snapshot.setAccessible(true);
        return (JSONObject)snapshot.invoke(null,c);
    }
    private static JSONObject widgetToday(JSONObject data) throws Exception {
        String now=java.time.LocalDate.now().toString();
        org.json.JSONArray rows=data.getJSONArray("rows");
        for(int i=0;i<rows.length();i++){
            JSONObject r=rows.getJSONObject(i);
            if(r.optBoolean("mine")&&now.equals(r.getJSONObject("entry").optString("date")))return r;
        }
        throw new IllegalStateException("missing today");
    }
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
    private static boolean awaitChecked(Context c,boolean expected) throws Exception {
        for(int i=0;i<35;i++){
            JSONObject first=widgetToday(widgetSnapshot(c)).getJSONObject("entry")
                .getJSONArray("items").getJSONObject(0);
            if(first.getBoolean("done")==expected)return true;
            Thread.sleep(100);
        }
        return false;
    }
    private boolean widget(Context c,android.app.Activity a) throws Exception {
        String key=Integer.toString(QA_WIDGET_ID);
        SharedPreferences cursor=c.getSharedPreferences("day_widget_pages",0);
        cursor.edit().remove(key).commit();
        try{
            answer="widget-source";
            JSONObject copy=new JSONObject(widgetSnapshot(c).toString());
            JSONObject own=widgetToday(copy);
            if(!own.getJSONObject("entry").getJSONArray("items").getJSONObject(0).getBoolean("done"))return false;
            answer="widget-empty";
            android.view.View empty=widgetView(c,new JSONObject(),110);
            if(widgetPart(empty,"empty").getVisibility()!=0||widgetPart(empty,"hint").getHeight()<1)return false;
            answer="widget-pair";
            org.json.JSONArray tasks=new org.json.JSONArray();
            for(int i=1;i<=16;i++)tasks.put(new JSONObject().put("text","散步"+i).put("done",false));
            own.getJSONObject("entry").put("items",tasks).put("note","").put("after",new org.json.JSONArray());
            JSONObject peer=new JSONObject(own.toString()).put("mine",false).put("shared",true);
            peer.getJSONObject("entry").put("items",new org.json.JSONArray().put(new JSONObject().put("text","看星星")));
            copy.put("me",new JSONObject().put("name","云朵")).put("peer",new JSONObject().put("name","月光"))
                .put("pair","fixture").put("rows",new org.json.JSONArray().put(own).put(peer));
            android.view.View pair=widgetView(c,copy,110);
            android.view.ViewGroup feed=(android.view.ViewGroup)widgetPart(pair,"feed");
            if(feed.getChildCount()!=2||feed.getChildAt(1).getHeight()<8||
                !"云朵".equals(widgetText(feed.getChildAt(0),"name"))||
                !"月光".equals(widgetText(feed.getChildAt(1),"name"))||
                !"看星星".equals(widgetText(feed.getChildAt(1),"text"))||
                widgetPart(feed.getChildAt(1),"check").getVisibility()!=8||
                !"1/9".equals(widgetText(pair,"page")))return false;
            answer="widget-tablet";
            android.content.res.Configuration config=new android.content.res.Configuration(c.getResources().getConfiguration());
            config.uiMode=config.uiMode&~48|32;
            android.view.View tablet=widgetView(c.createConfigurationContext(config),copy,280);
            if(((android.view.ViewGroup)widgetPart(tablet,"feed")).getChildCount()!=8)return false;
            answer="widget-pages";
            widgetTap(pair,"prev");
            for(int i=0;i<30&&cursor.getInt(key,-1)!=16;i++)Thread.sleep(100);
            android.view.View last=widgetView(c,copy,110);
            if(!"9/9".equals(widgetText(last,"page"))||!"散步16".equals(widgetText(last,"text")))return false;
            widgetTap(last,"next");
            for(int i=0;i<30&&cursor.getInt(key,-1)!=0;i++)Thread.sleep(100);
            if(cursor.getInt(key,-1)!=0)return false;
            answer="widget-uncheck";
            android.view.View v=widgetView(c,widgetSnapshot(c),120);
            if(!widgetPart(v,"toggle").getContentDescription().toString().startsWith("撤销完成："))return false;
            widgetTap(v,"toggle");
            if(!awaitChecked(c,false))return false;
            answer="widget-stale";
            widgetTap(v,"toggle");
            Thread.sleep(350);
            if(!awaitChecked(c,false))return false;
            answer="widget-check";
            v=widgetView(c,widgetSnapshot(c),120);
            if(!widgetPart(v,"toggle").getContentDescription().toString().startsWith("完成："))return false;
            widgetTap(v,"toggle");
            if(!awaitChecked(c,true))return false;
            answer="widget-weather";
            widgetTap(v,"sky0");
            for(int i=0;i<40;i++){
                if(inPage(a,"return !!el('#day-layer [data-day=sky0][aria-pressed=true]');"))return true;
                Thread.sleep(200);
            }
            return false;
        }finally{
            cursor.edit().remove(key).commit();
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
            try {if("day-alarm".equals(phase))alarm(c);else if("day-write".equals(phase)||"day-reopen".equals(phase))day(c);else check(c);}catch(Exception e){answer+="-failed";}
        }
        Bundle result=new Bundle();
        result.putString("fixture",answer);
        finish("ok".equals(answer)?-1:0,result);
    }
}
