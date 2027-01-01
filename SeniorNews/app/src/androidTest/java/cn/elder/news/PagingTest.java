package cn.elder.news;

import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.os.SystemClock;
import android.test.InstrumentationTestCase;
import android.util.Log;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.widget.ListView;
import androidx.media3.common.util.UnstableApi;
import cn.elder.news.Clips.Clip;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Live, signed release on a dedicated test AVD. Both appends are touch-driven. */
@UnstableApi
public class PagingTest extends InstrumentationTestCase {
    private void ui(Runnable action){getInstrumentation().runOnMainSync(action);}
    private void waitFor(String event,BooleanSupplier test,int seconds){
        long until=SystemClock.elapsedRealtime()+seconds*1000L;
        boolean[] passed={false};
        do{
            ui(()->passed[0]=test.getAsBoolean());
            if(passed[0]){Log.i("ScrollQA","PASS "+event);return;}
            SystemClock.sleep(700);
        }while(SystemClock.elapsedRealtime()<until);
        fail("Timed out "+event);
    }
    private <T extends Activity> T open(Class<T> type){
        Context context=getInstrumentation().getTargetContext();
        Intent intent=new Intent(context,type).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return type.cast(getInstrumentation().startActivitySync(intent));
    }
    private void swipeNearEnd(Activity a,String tag,int size){
        ListView list=a.getWindow().getDecorView().findViewWithTag(tag);
        ui(()->list.setSelection(Math.max(0,size-3)));
        waitFor("position close to end",()->list.getLastVisiblePosition()>=size-3&&list.getHeight()>0,90);
        ui(()->{
            long down=SystemClock.uptimeMillis();
            for(int i=0;i<6;i++){
                int action=i==0?MotionEvent.ACTION_DOWN:i==5?MotionEvent.ACTION_UP:MotionEvent.ACTION_MOVE;
                MotionEvent event=MotionEvent.obtain(down,down+100*i,action,list.getWidth()*.4f,list.getHeight()*(.68f-.09f*i),0);
                event.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                try{list.dispatchTouchEvent(event);}finally{event.recycle();}
            }
        });
    }
    public void testArticleScroll()throws Exception{
        MainActivity a=open(MainActivity.class);
        Paper p=Paper.get(a);
        try{
            waitFor("screened online feed",()->a.rows.size()>=3&&a.rows.size()==p.feed(Paper.FRONT).size()
                    &&System.currentTimeMillis()-p.time(Paper.FRONT)<600000,480);
            List<Story> prior=new ArrayList<>(a.rows);
            int n=prior.size();
            swipeNearEnd(a,"news",n);
            waitFor("more full stories",()->a.rows.size()>n,420);
            List<Story> after=new ArrayList<>(a.rows);
            Recent unique=new Recent();
            for(int i=0;i<after.size();i++){
                Story s=after.get(i);assertTrue(p.allowed(s));assertFalse(unique.contains(s,null));
                unique.add(s,null);
                if(i<n)assertEquals(prior.get(i).url,s.url);
                else assertFalse(p.body(s).trim().isEmpty());
            }
            Log.i("ScrollQA","PASS screened full articles "+n+" -> "+after.size());
            String old=p.prefs.getString("personal.signals","[]");
            String seen=p.prefs.getString("personal.seen",null);
            boolean enabled=p.personal();
            try{
                p.personal(true);p.forgetInterests();
                int at=n;
                ui(()->{
                    ListView list=a.getWindow().getDecorView().findViewWithTag("news");
                    list.performItemClick(list.getChildAt(at-list.getFirstVisiblePosition()),at,at);
                });
                waitFor("accepted body visible",()->a.opened&&a.body!=null&&!a.body.isEmpty(),100);
                waitFor("local reading signal",()->!p.prefs.getString("personal.signals","[]").equals("[]"),60);
                assertFalse(p.prefs.getString("personal.signals","[]").contains(a.selected.title));
                String viewed=p.prefs.getString("personal.seen","[]");
                assertFalse(viewed.equals("[]"));
                assertFalse(viewed.contains(a.selected.url));
                assertFalse(viewed.contains(a.selected.title));
                p.personal(false);p.forgetInterests();p.learned(after.get(0),Interests.ENGAGED);
                p.exposed(after.get(0),"fixture");
                assertFalse(p.prefs.contains("personal.seen"));
                assertEquals("[]",p.prefs.getString("personal.signals","[]"));
                Log.i("ScrollQA","PASS preference pause and reset");
            }finally{
                p.prefs.edit().putString("personal.signals",old).putString("personal.seen",seen)
                        .putBoolean("personal.enabled",enabled).commit();
            }
        }finally{ui(a::finish);}
    }
    public void testVideoScroll(){
        VideoActivity a=open(VideoActivity.class);
        Paper p=Paper.get(a);
        try{
            waitFor("screened video list",()->a.clips.size()>=3,360);
            List<Clip> prior=new ArrayList<>(a.clips);
            int n=prior.size();
            swipeNearEnd(a,"clips",n);
            waitFor("more videos",()->a.clips.size()>n,420);
            List<Clip> after=new ArrayList<>(a.clips);
            Recent unique=new Recent();Screening filter=new Screening(p.words());
            for(int i=0;i<after.size();i++){
                Clip c=after.get(i);
                assertFalse(unique.contains(c.story,c.videoId));unique.add(c.story,c.videoId);
                assertTrue(p.allowed(c.story));assertTrue(VideoFeed.eligible(c,filter));
                if(i<n)assertTrue(VideoFeed.same(prior.get(i),c));
            }
            assertNull(a.player);
            Log.i("ScrollQA","PASS filtered unique videos "+n+" -> "+after.size());
        }finally{ui(a::finish);}
    }
}
