package cn.elder.news;

import android.app.Instrumentation;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.os.*;
import android.test.InstrumentationTestCase;
import android.util.Log;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.*;
import java.util.function.BooleanSupplier;

/** Run against the signed target using a test AVD. No test fixture ships in the target APK. */
public class ReaderTest extends InstrumentationTestCase {
    private MainActivity a;
    private final String tag="ReaderQA";
    private void ui(Runnable r){getInstrumentation().runOnMainSync(r);}
    private void await(String name,BooleanSupplier rule,int seconds){
        long limit=SystemClock.elapsedRealtime()+seconds*1000L;
        do{
            AtomicBoolean satisfied=new AtomicBoolean();
            ui(()->satisfied.set(rule.getAsBoolean()));
            if(satisfied.get()){Log.i(tag,"PASS "+name);return;}
            SystemClock.sleep(500);
        }while(SystemClock.elapsedRealtime()<limit);
        fail("Timed out: "+name);
    }
    private View find(View v,String t){
        if(v instanceof TextView && t.equals(((TextView)v).getText().toString()))return v;
        if(v instanceof ViewGroup){
            ViewGroup group=(ViewGroup)v;
            for(int i=0;i<group.getChildCount();i++){
                View x=find(group.getChildAt(i),t);if(x!=null)return x;
            }
        }
        return null;
    }
    private View button(String name){
        try{
            java.lang.reflect.Field field=MainActivity.class.getDeclaredField("modal");
            field.setAccessible(true);
            android.app.Dialog dialog=(android.app.Dialog)field.get(a);
            Window window=dialog!=null&&dialog.isShowing()?dialog.getWindow():a.getWindow();
            return find(window.getDecorView(),name);
        }catch(ReflectiveOperationException e){throw new AssertionError(e);}
    }
    private void click(String name){
        await(name+" present",()->button(name)!=null,45);
        ui(()->button(name).performClick());
    }
    private void launch(){
        Context c=getInstrumentation().getTargetContext();
        Intent i=new Intent(c,MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        a=(MainActivity)getInstrumentation().startActivitySync(i);
    }
    private void rotate(boolean wide){
        ui(()->a.setRequestedOrientation(wide?ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE:ActivityInfo.SCREEN_ORIENTATION_PORTRAIT));
        await(wide?"landscape":"portrait",()->a.wide==wide,70);
    }
    private void openTop(){
        await("list",()->a.rows!=null&&!a.rows.isEmpty(),100);
        await("visible story",()->button(a.rows.get(0).title)!=null,60);
        ui(()->{
            View v=button(a.rows.get(0).title);
            ListView parent=(ListView)v.getParent().getParent();
            parent.performItemClick((View)v.getParent(),0,0);
        });
        await("online body",()->a.body!=null&&a.body.length()>=35,120);
    }
    /** This path is also available on a new phone before any feed has loaded. */
    public void testDisplaySettings(){
        SharedPreferences prefs=Paper.get(getInstrumentation().getTargetContext()).prefs;
        int size=prefs.getInt("font",1),weight=prefs.getInt("font.weight",1);
        boolean contrast=prefs.getBoolean("font.contrast",false);
        try{
            new ReadingStyle(0,false).save(prefs,1);
            launch();rotate(false);
            click("设置");click("字体与配色");click("超大");click("特粗");click("高对比");
            click("取消");
            assertEquals(1,prefs.getInt("font",-1));
            assertEquals(0,ReadingStyle.load(prefs).weight);
            assertFalse(ReadingStyle.load(prefs).contrast);

            click("设置");click("字体与配色");click("特大");click("加粗");click("高对比");
            rotate(true);
            await("keep draft through rotation",()->button("特大")!=null&&button("特大").isSelected()
                &&button("加粗").isSelected()&&button("高对比").isSelected(),30);
            click("确定");
            assertEquals(2,prefs.getInt("font",-1));
            assertEquals(1,ReadingStyle.load(prefs).weight);
            assertTrue(ReadingStyle.load(prefs).contrast);
            click("字体");
            ui(()->{
                assertTrue(button("特大").isSelected());
                assertTrue(button("加粗").isSelected());
                assertTrue(button("高对比").isSelected());
            });
            click("取消");
        }finally{
            if(a!=null)ui(a::finish);
            new ReadingStyle(weight,contrast).save(prefs,size);
        }
    }
    public void testNews() throws Exception{
        launch();rotate(false);
        Paper p=Paper.get(a);
        assertEquals(Paper.FRONT,a.channel);
        await("verified full article feed",()->!p.feed(Paper.FRONT).isEmpty()
            &&a.rows.size()>=3&&a.rows.size()==p.feed(Paper.FRONT).size()&&Headlines.full(a.rows.get(0)),420);
        await("headlines with preloaded editorial photos",()->{
            int count=0,pictures=0;
            for(Story s:a.rows){
                if(Community.post(s))continue;
                if(!Headlines.full(s))return false;
                if(!s.image.isEmpty())pictures++;
                if(Thumbnails.ready(s))count++;
            }
            return count>0&&count>=Math.min(2,pictures);
        },180);
        int ready=0,firstPhoto=-1;
        for(int i=0;i<a.rows.size();i++)if(Headlines.full(a.rows.get(i))&&Thumbnails.ready(a.rows.get(i))){
            ready++;if(firstPhoto<0)firstPhoto=i;
        }
        Log.i(tag,"preloaded images="+ready);
        final int position=firstPhoto;
        Story target=a.rows.get(position);
        Article full=p.article(target);
        assertTrue(full.text.length()>=100);assertFalse(full.photos.isEmpty());
        assertFalse(full.text.contains("<script"));assertFalse(full.text.contains("<img"));
        assertEquals(full.text,p.body(target));assertEquals(full.spoken(),p.article(target).spoken());
        Log.i(tag,"verified articles "+a.rows.size()+" opened="+target.url+" chars="+full.text.length()+" images="+full.photos.size());
        await("first story visible",()->button(a.rows.get(0).title)!=null,70);
        ui(()->((ListView)button(a.rows.get(0).title).getParent().getParent()).setSelection(position));
        await("illustrated story visible",()->button(target.title)!=null,70);
        ui(()->{
            View v=button(target.title);
            ((ListView)v.getParent().getParent()).performItemClick((View)v.getParent(),position,position);
        });
        await("full text opens",()->full.text.equals(a.body),90);
        await("inline photo placeholder",()->a.getWindow().getDecorView().findViewWithTag("figure")!=null,60);
        ui(()->{
            View picture=a.getWindow().getDecorView().findViewWithTag("figure");
            FrameLayout frame=(FrameLayout)picture.getParent();
            ((ScrollView)frame.getParent().getParent()).scrollTo(0,frame.getTop());
        });
        await("decoded inline photo",()->{
            ImageView image=a.getWindow().getDecorView().findViewWithTag("figure");
            return image!=null&&image.getDrawable()!=null;
        },150);
        rotate(true);assertEquals(target.url,a.selected.url);assertEquals(full.text,a.body);
        rotate(false);assertEquals(target.url,a.selected.url);assertEquals(full.text,a.body);
        click("‹ 返回");click("设置");click("新闻来源");click("综合");
        for(String name:Feeds.sources()){
            await("feed "+name,()->!p.feed(name).isEmpty(),125);
            List<Story> l=p.feed(name);
            boolean ok=false;
            for(int j=0;j<Math.min(l.size(),4);j++){
                try{
                    String t=p.body(l.get(j));
                    assertTrue(t.length()>=35);
                    assertFalse(t.contains("<script"));assertFalse(t.contains("adInContent"));
                    assertEquals(t,p.body(l.get(j)));
                    Log.i(tag,"body "+name+" length="+t.length()+" list="+l.size());
                    ok=true;break;
                }catch(IOException|java.util.concurrent.ExecutionException ignored){}
            }
            assertTrue(name,ok);
        }
        openTop();
        Story before=a.selected;String body=a.body;
        rotate(true);assertSame(before,a.selected);assertEquals(body,a.body);
        rotate(false);assertSame(before,a.selected);assertEquals(body,a.body);
        ui(()->{
            assertNull(button("收藏"));assertNull(button("已收藏"));
            assertNotNull(button("字体"));assertNotNull(button("下一篇"));
        });
        click("‹ 返回");click("设置");click("最近读过");
        openTop();
        await("resume reading",()->a.selected!=null&&a.selected.url.equals(before.url)&&body.equals(a.body),80);
        click("‹ 返回");click("‹ 头条");
        await("full news list",()->a.rows.size()>0&&Headlines.full(a.rows.get(0)),80);
        Log.i(tag,"full news list "+a.rows.size());
        click("设置");click("新闻来源");click("综合");ui(a::finish);
    }
    public void testPlayback()throws Exception{
        launch();rotate(false);
        Context c=getInstrumentation().getTargetContext();
        Paper p=Paper.get(c);
        String old=p.prefs.getString("list."+Paper.HISTORY,"[]");
        // The risk list survives upgrades. Always exercise fresh body filtering, even on a
        // previously tested device where the old fixture would be removed before queuing.
        String run="fixture-"+UUID.randomUUID()+"-";
        Story a1=new Story("早安","验收","",run+"1");
        Story a2=new Story("晚安","验收","",run+"2");
        File one=new File(c.getFilesDir(),"articles/"+Paper.key(a1)), two=new File(c.getFilesDir(),"articles/"+Paper.key(a2));
        Story unsafe=new Story("周末生活","验收","",run+"b");
        File blocked=new File(c.getFilesDir(),"articles/"+Paper.key(unsafe));
        try{
            try(FileOutputStream o=new FileOutputStream(blocked)){o.write("祖传秘方，包治百病。".getBytes("UTF-8"));}
            // Two short local articles exercise the production body cache, neural synthesis,
            // playback head, media controls and transition without a network dependency.
            try(FileOutputStream o=new FileOutputStream(one)){o.write(new Article("天晴。").encode().getBytes("UTF-8"));}
            try(FileOutputStream o=new FileOutputStream(two)){o.write(new Article("好梦。").encode().getBytes("UTF-8"));}
            List<Story> order=Arrays.asList(a1,unsafe,a2);
            assertEquals(3,p.visible(order).size());
            Log.i(tag,"PASS all three titles eligible before body screening");
            ui(()->ReaderService.start(a,order,0,false));
            await("service",ReaderService::active,60);
            await("first PCM",()->ReaderService.active()&&!ReaderService.live.preparing,900);
            click("暂停");await("paused",()->ReaderService.active()&&ReaderService.live.paused,50);
            ReaderService service=ReaderService.live;
            rotate(true);assertSame(service,ReaderService.live);assertEquals(a1.url,a.selected.url);
            rotate(false);assertSame(service,ReaderService.live);assertEquals(a1.url,a.selected.url);
            click("继续");
            await("next article",()->ReaderService.active()&&a.selected!=null&&a2.url.equals(a.selected.url),1500);
            assertEquals(a2.url,service.current().url);
            assertEquals(2,service.position);
            await("drain and finish",()->!ReaderService.active(),1200);
            assertTrue(p.feed(Paper.HISTORY).get(0).url.equals(a2.url));
            assertFalse(p.allowed(unsafe));
            assertEquals(-1,Paper.find(p.feed(Paper.HISTORY),unsafe));
            Log.i(tag,"PASS prevented playback of unsafe text");
        }finally{
            ui(()->{ReaderService.control(ReaderService.STOP);a.finish();});
            one.delete();two.delete();blocked.delete();
            Set<String> risk=new LinkedHashSet<>(p.prefs.getStringSet("risk",Collections.emptySet()));
            risk.remove(unsafe.url);
            p.prefs.edit().putString("list."+Paper.HISTORY,old).putStringSet("risk",risk).commit();
        }
    }
}
