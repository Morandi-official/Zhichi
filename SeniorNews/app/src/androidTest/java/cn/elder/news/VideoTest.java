package cn.elder.news;

import android.app.*;
import android.content.*;
import android.content.res.Configuration;
import android.os.SystemClock;
import android.test.InstrumentationTestCase;
import android.util.Log;
import android.view.*;
import android.widget.*;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.ExoPlayer;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.BooleanSupplier;
import cn.elder.news.Clips.Clip;

/** Exercises the signed app on a dedicated AVD with a real news feed. */
@UnstableApi
public class VideoTest extends InstrumentationTestCase {
    private VideoActivity a;
    private static final String TAG="VideoQA";
    private void ui(Runnable task){getInstrumentation().runOnMainSync(task);}
    private View root(){return a.getWindow().getDecorView();}
    private TextView find(View v,String label){
        if(v instanceof TextView&&label.contentEquals(((TextView)v).getText()))return (TextView)v;
        if(v instanceof ViewGroup){
            ViewGroup g=(ViewGroup)v;
            for(int i=0;i<g.getChildCount();i++){
                TextView b=find(g.getChildAt(i),label);
                if(b!=null)return b;
            }
        }
        return null;
    }
    private void until(String label,BooleanSupplier test,int seconds){
        long end=SystemClock.elapsedRealtime()+seconds*1000L;
        while(SystemClock.elapsedRealtime()<end){
            AtomicBoolean result=new AtomicBoolean();
            ui(()->result.set(test.getAsBoolean()));
            if(result.get()){Log.i(TAG,"PASS "+label);return;}
            SystemClock.sleep(380);
        }
        fail("Timed out "+label);
    }
    private void click(String label){
        until(label,()->find(root(),label)!=null,40);
        ui(()->find(root(),label).performClick());
    }
    private void nearEnd(){
        ui(()->a.player.seekTo(Math.max(0,a.player.getDuration()-2800)));
    }
    private boolean playing(){
        return a.player!=null&&a.player.getPlaybackState()==Player.STATE_READY&&
                a.player.getVideoFormat()!=null&&a.player.getAudioFormat()!=null
                &&a.player.getCurrentPosition()>150&&a.player.isPlaying();
    }
    private void vertical(boolean up){
        ui(()->{
            View stage=root().findViewWithTag("fullVideo");
            long down=SystemClock.uptimeMillis();
            for(int i=0;i<=5;i++){
                int action=i==0?MotionEvent.ACTION_DOWN:i==5?MotionEvent.ACTION_UP:MotionEvent.ACTION_MOVE;
                float y=stage.getHeight()*(.5f+(up?-1:1)*i*.062f);
                MotionEvent e=MotionEvent.obtain(down,down+i*55,action,stage.getWidth()*.5f,y,0);
                e.setSource(InputDevice.SOURCE_TOUCHSCREEN);
                try{stage.dispatchTouchEvent(e);}finally{e.recycle();}
            }
        });
    }
    private boolean rendering(){
        androidx.media3.exoplayer.DecoderCounters counters=a.player.getVideoDecoderCounters();
        if(counters==null)return false;
        counters.ensureUpdated();
        return counters.renderedOutputBufferCount>0;
    }
    public void testAcrossBatches()throws Exception{acrossBatches(false,false);}
    public void testAcrossShortPage()throws Exception{acrossBatches(true,false);}
    public void testHandsFree()throws Exception{acrossBatches(true,true);}
    private void acrossBatches(boolean shortPage,boolean handsFree)throws Exception{
        Context c=getInstrumentation().getTargetContext();
        Paper p=Paper.get(c);
        boolean wasAuto=p.prefs.getBoolean("video.auto",true);
        int wasRound=p.prefs.getInt("video.round",0);
        p.prefs.edit().putBoolean("video.auto",true).putInt("video.round",shortPage?0:3).commit();
        a=(VideoActivity)getInstrumentation().startActivitySync(new Intent(c,VideoActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try{
            until("online batch ready",()->a.clips.size()>=4,290);
            // Prefer a short item for full-duration playback on the software
            // emulator. Only the normal refresh button may change the list.
            for(int n=0;!shortPage&&n<2;n++){
                Clip end=a.clips.get(a.clips.size()-1);
                if(end.seconds>=10&&end.seconds<=65)break;
                int round=p.prefs.getInt("video.round",0);
                click("换一批");
                until("fresh online batch",()->p.prefs.getInt("video.round",0)!=round&&a.clips.size()>=4,290);
            }
            ListView list=root().findViewWithTag("clips");
            if(shortPage){
                // Keep a prefix of the real first page so the last item can be
                // played in full in a bounded time. Don't change the cursor,
                // seen IDs, any item, any response or the next page.
                ui(()->{
                    int keep=a.clips.size(),best=Integer.MAX_VALUE;
                    for(int n=1;n<a.clips.size();n++){
                        Clip clip=a.clips.get(n);
                        int score=handsFree?clip.seconds:Math.abs(clip.seconds-14)+(clip.seconds<11?100:0);
                        if(score<=best){best=score;keep=n+1;}
                    }
                    Log.i(TAG,"Initial online page="+a.clips.size()+" test prefix="+keep);
                    a.clips.subList(keep,a.clips.size()).clear();
                    ListAdapter rows=list.getAdapter();
                    if(rows instanceof HeaderViewListAdapter)rows=((HeaderViewListAdapter)rows).getWrappedAdapter();
                    ((BaseAdapter)rows).notifyDataSetChanged();
                });
            }
            int size=a.clips.size(),at=size-1;
            Clip last=a.clips.get(at);
            Log.i(TAG,"first batch size="+size+" last="+last.seconds+"s");
            ui(()->list.setSelection(at));
            until("last row visible",()->find(root(),last.story.title)!=null,70);
            ui(()->list.performItemClick(list.getChildAt(at-list.getFirstVisiblePosition()),at,at));
            until("last row decoded",()->a.index==at&&a.rendered>0&&playing(),280);
            ExoPlayer original=a.player;
            if(handsFree){
                // No controls, rotations or seeks between the two playing items.
                int before=a.rendered;
                until("next online page playing without user input",()->{
                    if(a.index!=size||a.clips.size()<=size||!playing()||a.player.getCurrentMediaItem()==null)return false;
                    Clip next=a.clips.get(size);
                    if(!next.videoId.equals(a.player.getCurrentMediaItem().mediaId)
                            ||!(a.rendered>before||a.player==original&&rendering()))return false;
                    a.player.pause();
                    Log.i(TAG,"Natural continuation "+size+" -> "+a.clips.size()+
                            " successor="+next.seconds+"s position="+a.player.getCurrentPosition());
                    return true;
                },350+2*last.seconds);
                assertSame(last,a.clips.get(at));
                ui(()->find(root().findViewWithTag("fullVideo"),"‹ 返回").performClick());
                until("return to extended list",()->a.index<0&&a.player==null&&a.clips.size()>size,120);
                return;
            }
            click("暂停");
            until("paused on last row",()->!original.getPlayWhenReady(),65);
            until("automatic page appended during playback",()->a.clips.size()>size&&a.index==at,300);
            assertSame(last,a.clips.get(at));
            Clip following=a.clips.get(size);
            Recent seen=new Recent();Screening filter=new Screening(p.words());
            for(Clip clip:a.clips){
                assertTrue(VideoFeed.eligible(clip,filter)&&p.allowed(clip.story));
                assertFalse(seen.contains(clip.story,clip.videoId));seen.add(clip.story,clip.videoId);
            }
            Log.i(TAG,"PASS unique screened video batch "+size+" -> "+a.clips.size()+" successor="+following.seconds+"s");
            click("转横屏");
            until("landscape",()->a.getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE,130);
            click("转竖屏");
            until("portrait",()->a.getResources().getConfiguration().orientation==Configuration.ORIENTATION_PORTRAIT,130);
            assertSame(original,a.player);
            // A seek tests remote byte-range support rather than continuous
            // playback. Play this item all the way through from its first frame.
            Log.i(TAG,"Playing to natural end without seeking");
            int before=a.rendered;
            click("继续");
            until("first next-batch video plays",()->{
                if(a.index!=size||!playing()||a.player.getCurrentMediaItem()==null
                        ||!following.videoId.equals(a.player.getCurrentMediaItem().mediaId)
                        ||!(a.rendered>before||a.player==original&&rendering()))return false;
                a.player.pause();
                return true;
            },350+2*last.seconds);
            ui(()->find(root().findViewWithTag("fullVideo"),"连播 开").performClick());
            until("auto disabled",()->!p.prefs.getBoolean("video.auto",true),60);
            until("pause after continuation",()->!a.player.getPlayWhenReady(),70);
            vertical(false);
            until("swipe down to preceding batch",()->a.index==at&&a.clips.get(a.index)==last,120);
            vertical(true);
            until("swipe up with auto off",()->a.index==size&&!p.prefs.getBoolean("video.auto",true),120);
            ui(()->find(root().findViewWithTag("fullVideo"),"‹ 返回").performClick());
            until("return to extended list",()->a.index<0&&a.clips.size()>size&&a.player==null,120);
            Log.i(TAG,"PASS cross-batch continuous video and both fullscreen swipe directions");
        }finally{
            ui(a::finish);
            p.prefs.edit().putBoolean("video.auto",wasAuto).putInt("video.round",wasRound).commit();
        }
    }
    /** A gesture at the live list boundary must load even with autoplay off. */
    public void testBoundarySwipes()throws Exception{
        Context c=getInstrumentation().getTargetContext();
        Paper p=Paper.get(c);
        boolean wasAuto=p.prefs.getBoolean("video.auto",true);
        int round=p.prefs.getInt("video.round",0);
        p.prefs.edit().putBoolean("video.auto",false).commit();
        a=(VideoActivity)getInstrumentation().startActivitySync(new Intent(c,VideoActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try{
            until("online batch ready",()->a.clips.size()>=4,290);
            int size=a.clips.size(),at=size-1;
            Clip last=a.clips.get(at);
            ListView list=root().findViewWithTag("clips");
            ui(()->list.setSelection(at));
            until("last row visible",()->find(root(),last.story.title)!=null,80);
            ui(()->{
                list.performItemClick(list.getChildAt(at-list.getFirstVisiblePosition()),at,at);
                a.player.pause();
            });
            until("fullscreen ready",()->a.index==at&&root().findViewWithTag("fullVideo").getHeight()>0,90);
            assertEquals(size,a.clips.size());
            vertical(true);
            until("up through last card loads next batch",()->{
                if(a.index!=size||a.clips.size()<=size||a.player==null||a.player.getCurrentMediaItem()==null)return false;
                if(!a.clips.get(size).videoId.equals(a.player.getCurrentMediaItem().mediaId))return false;
                a.player.pause();return true;
            },300);
            assertSame(last,a.clips.get(at));
            Clip next=a.clips.get(size);
            int loaded=a.clips.size();
            Log.i(TAG,"swipe-loaded "+size+" -> "+loaded);
            vertical(false);
            until("down across the boundary",()->a.index==at&&a.clips.get(a.index)==last
                    &&a.player!=null&&last.videoId.equals(a.player.getCurrentMediaItem().mediaId),120);
            vertical(true);
            until("back to same next video",()->a.index==size&&a.clips.get(size)==next
                    &&a.player!=null&&next.videoId.equals(a.player.getCurrentMediaItem().mediaId),120);
            ui(()->find(root().findViewWithTag("fullVideo"),"‹ 返回").performClick());
            until("player released",()->a.index<0&&a.clips.size()==loaded&&a.player==null,120);
            assertFalse(p.prefs.getBoolean("video.auto",true));
            Log.i(TAG,"PASS manual up/down/up across the network boundary, auto remains off");
        }finally{
            ui(a::finish);
            p.prefs.edit().putBoolean("video.auto",wasAuto).putInt("video.round",round).commit();
        }
    }
    public void testOnlineVideo()throws Exception{
        Context c=getInstrumentation().getTargetContext();
        Paper paper=Paper.get(c);
        boolean previous=paper.prefs.getBoolean("video.auto",true);
        paper.prefs.edit().putBoolean("video.auto",true).putInt("video.round",0).commit();
        a=(VideoActivity)getInstrumentation().startActivitySync(new Intent(c,VideoActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        try{
            until("real video list",()->a.clips.size()>=3,210);
            java.util.Set<String> authors=new java.util.HashSet<>();
            int recommended=0;
            for(Clip candidate:a.clips){
                authors.add(candidate.story.source);
                if(!candidate.channel.isEmpty())recommended++;
                assertTrue(VideoFeed.eligible(candidate,new Screening(paper.words())));
            }
            Log.i(TAG,"authors="+authors.size()+" public="+recommended);
            int pos=0;
            long lowest=Long.MAX_VALUE;
            for(int i=0;i<a.clips.size()-1;i++){
                Clip x=a.clips.get(i),y=a.clips.get(i+1);
                long score=Math.abs(x.seconds-29)+Math.abs(y.seconds-11)*3L;
                if(x.seconds<15||y.seconds<7||y.seconds>30)score+=1200;
                if(i+2>=a.clips.size())score+=2000; // Verify there is another entry to stop before.
                if(score<lowest){lowest=score;pos=i;}
            }
            final int at=pos;
            Clip first=a.clips.get(at),second=a.clips.get(at+1);
            Log.i(TAG,"queue="+a.clips.size()+" selected="+at+" "+first.story.source+" "+first.story.url+" "+first.seconds+"s then "+second.story.source+" "+second.story.url+" "+second.seconds+"s");
            ui(()->((ListView)root().findViewWithTag("clips")).setSelection(at));
            until("selected row visible",()->find(root(),first.story.title)!=null,60);
            ui(()->{
                ListView rows=root().findViewWithTag("clips");
                rows.performItemClick(rows.getChildAt(at-rows.getFirstVisiblePosition()),at,at);
            });
            until("fullscreen first frame and advancing AV",()->a.index==at&&a.rendered>0&&playing(),250);
            ExoPlayer original=a.player;
            click("暂停");
            until("paused",()->!original.getPlayWhenReady(),50);
            long[] position={0};
            ui(()->{
                position[0]=original.getCurrentPosition();
                Log.i(TAG,"first="+original.getVideoFormat().sampleMimeType+" audio="+original.getAudioFormat().sampleMimeType+" ms="+position[0]+" duration="+original.getDuration());
            });
            assertTrue(root().findViewWithTag("fullVideo")!=null);
            click("转横屏");
            until("landscape",()->a.getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE&&root().getWidth()>root().getHeight(),120);
            assertSame(original,a.player);
            click("转竖屏");
            until("portrait",()->a.getResources().getConfiguration().orientation==Configuration.ORIENTATION_PORTRAIT&&root().getWidth()<root().getHeight(),120);
            assertSame(original,a.player);
            until("same video and position",()->a.index==at&&Math.abs(original.getCurrentPosition()-position[0])<1200,20);
            int before=a.rendered;
            nearEnd();
            click("继续");
            until("auto advance on end",()->a.index==at+1,210);
            until("second frame and advancing AV",()->{
                if(a.index!=at+1||!playing()||a.player.getCurrentMediaItem()==null||
                        !second.videoId.equals(a.player.getCurrentMediaItem().mediaId))return false;
                androidx.media3.exoplayer.DecoderCounters counters=a.player.getVideoDecoderCounters();
                if(counters==null)return false;
                counters.ensureUpdated();
                return counters.renderedOutputBufferCount>0&&(a.rendered>before||a.player==original);
            },230);
            assertSame("auto playback kept the player",original,a.player);
            ui(()->find(root().findViewWithTag("fullVideo"),"连播 开").performClick());
            until("toggle disabled",()->!paper.prefs.getBoolean("video.auto",true),45);
            // This item plays without seeking. Check the actual end event, not just the toggle label.
            long[] last={-1};
            until("stop at end with auto off",()->{
                if(a.player==null||a.index!=at+1)return false;
                long now=a.player.getCurrentPosition();
                if(now/3000!=last[0]){
                    last[0]=now/3000;
                    Log.i(TAG,"second item position="+now+"/"+a.player.getDuration());
                }
                return a.player.getPlaybackState()==Player.STATE_ENDED;
            },Math.max(300,second.seconds*25));
            SystemClock.sleep(1500);
            ui(()->assertEquals(at+1,a.index));
            ui(()->find(root().findViewWithTag("fullVideo"),"‹ 返回").performClick());
            until("release and return",()->a.index<0&&a.player==null&&root().findViewWithTag("fullVideo")==null,100);
        }finally{
            ui(a::finish);paper.prefs.edit().putBoolean("video.auto",previous).apply();
        }
    }
}
