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
        answer="ok";
    }
    @Override public void onStart() {
        Context c=getTargetContext();
        if(Build.VERSION.SDK_INT==35 && Build.HARDWARE.startsWith("ranchu") &&
           "cn.twoplay.arcade.unity".equals(c.getPackageName())){
            try {if("day-write".equals(phase)||"day-reopen".equals(phase))day(c);else check(c);}catch(Exception e){answer="failed";}
        }
        Bundle result=new Bundle();
        result.putString("fixture",answer);
        finish("ok".equals(answer)?-1:0,result);
    }
}
