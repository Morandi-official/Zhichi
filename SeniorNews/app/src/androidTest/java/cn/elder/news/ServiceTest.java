package cn.elder.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioTrack;
import android.os.SystemClock;
import android.test.InstrumentationTestCase;
import android.util.Log;
import java.io.File;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Map;
import java.util.concurrent.atomic.AtomicReference;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

/** Separately test playback without going through the window manager. */
public class ServiceTest extends InstrumentationTestCase {
    public void testHeadlinePlayback()throws Exception{
        Context c=getInstrumentation().getTargetContext();
        List<Story> queue=Arrays.asList(new Story("早安", Paper.HOT,"","test:1"),
                new Story("您好", Paper.HOT,"","test:2"));
        CountDownLatch ready=new CountDownLatch(1),end=new CountDownLatch(1);
        List<Integer> items=new CopyOnWriteArrayList<>();
        getInstrumentation().runOnMainSync(()->{
            ReaderService.listener=()->{
                if(!ReaderService.active()){end.countDown();return;}
                ready.countDown();
                ReaderService service=ReaderService.live;
                Log.i("ReaderQA","item="+service.position+" paused="+service.paused+" preparing="+service.preparing);
                if(!service.preparing&&!items.contains(service.position))items.add(service.position);
            };
            ReaderService.start(c,queue,0,true);
        });
        try{
            assertTrue("service did not start",ready.await(120,TimeUnit.SECONDS));
            getInstrumentation().runOnMainSync(()->ReaderService.control(ReaderService.TOGGLE));
            assertTrue(ReaderService.live.paused);
            getInstrumentation().runOnMainSync(()->ReaderService.control(ReaderService.TOGGLE));
            assertFalse(ReaderService.live.paused);
            assertTrue("playback timeout",end.await(1800,TimeUnit.SECONDS));
            assertEquals(Arrays.asList(0,1),items);
            Log.i("ReaderQA","PASS pause/resume and two-item ordered playback");
        }finally{getInstrumentation().runOnMainSync(()->{
            ReaderService.listener=null; ReaderService.control(ReaderService.STOP);
        });}
    }
    public void testAcrossBatches()throws Exception{across(false);}
    public void testAcrossHeadlineBatches()throws Exception{across(true);}

    private static Object field(Object target,String name)throws Exception{
        Field f=target.getClass().getDeclaredField(name);f.setAccessible(true);
        return f.get(target);
    }

    // Run on a test AVD only. The initial queue has exactly one story. Pending
    // bodies let the normal Paper.loadFront append a batch without a network.
    private void across(boolean headlines)throws Exception{
        Context c=getInstrumentation().getTargetContext();
        Paper paper=Paper.get(c);
        String front="list."+Paper.FRONT;
        Map<String,?> old=paper.prefs.getAll();
        List<File> fixtures=new ArrayList<>();
        List<Story> pool=new ArrayList<>();
        CountDownLatch second=new CountDownLatch(1);
        List<String> spoken=new CopyOnWriteArrayList<>();
        AtomicReference<AudioTrack> audio=new AtomicReference<>();
        AtomicReference<Throwable> error=new AtomicReference<>();
        ReaderService.Listener previous=ReaderService.listener;
        long start=1600000000000000L+System.currentTimeMillis()*20L;
        long version=paper.frontVersion;
        int[] transition={0};
        try{
            for(int i=0;i<13;i++){
                String title=headlines?(i==0?"早安":i==1?"您好":"早报"+i):"测试快讯"+(start+i);
                Story s=new Story(title,"朗读测试","","https://www.toutiao.com/w/"+(start+i)+"/");
                assertTrue(Community.post(s));
                File cache=new File(c.getFilesDir(),"articles/"+Paper.key(s));
                assertFalse(cache.exists());fixtures.add(cache);
                try(FileOutputStream out=new FileOutputStream(cache)){
                    String content=i==0?"天晴。":"好梦。";
                    out.write(new Article(content).encode().getBytes(StandardCharsets.UTF_8));
                }
                pool.add(s);
            }
            List<Story> first=Collections.singletonList(pool.remove(0));
            Story expected=pool.get(0);
            assertTrue(paper.prefs.edit().putString(front,Paper.encode(first))
                    .putString("list.full.pool",Paper.encode(pool)).remove("full.at").remove("full.total")
                    .putInt("full.batches",0).putBoolean("personal.enabled",false).commit());
            assertEquals(1,paper.feed(Paper.FRONT).size());
            getInstrumentation().runOnMainSync(()->{
                ReaderService.listener=()->{
                    if(!ReaderService.active()){second.countDown();return;}
                    ReaderService r=ReaderService.live;
                    if(r.preparing||r.paused||spoken.contains(r.current().url))return;
                    try{
                        assertTrue(r.continuous());assertEquals(headlines,r.headlines);
                        AudioTrack track=(AudioTrack)field(field(r,"session"),"track");
                        assertNotNull(track);
                        if(audio.get()==null)audio.set(track);
                        assertSame(audio.get(),track);
                        spoken.add(r.current().url);
                        Log.i("ReaderQA","spoken position="+r.position+" head="+track.getPlaybackHeadPosition());
                        if(spoken.size()==2){
                            transition[0]=track.getPlaybackHeadPosition();
                            second.countDown();
                        }
                    }catch(Throwable t){error.set(t);second.countDown();}
                };
                ReaderService.start(c,first,0,headlines,Paper.FRONT);
            });
            assertTrue("Timed out awaiting second sample",second.await(1800,TimeUnit.SECONDS));
            if(error.get()!=null)throw new AssertionError(error.get());
            assertTrue("Playback stopped before the second sample",spoken.size()>=2);
            assertEquals(first.get(0).url,spoken.get(0));assertEquals(expected.url,spoken.get(1));
            // A metadata change alone cannot satisfy this check. Wait until the
            // playback head has advanced beyond all previously buffered samples.
            AudioTrack t=audio.get();
            int minimum=transition[0]+t.getBufferSizeInFrames()+128;
            long deadline=SystemClock.elapsedRealtime()+60000L;
            while(t.getPlaybackHeadPosition()<minimum&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(50);
            int head=t.getPlaybackHeadPosition();
            assertTrue("No PCM from next batch",head>=minimum);
            assertEquals(1,paper.prefs.getInt("full.batches",0));
            assertTrue(paper.frontVersion>version);
            assertEquals(expected.url,paper.feed(Paper.FRONT).get(1).url);
            Log.i("ReaderQA","PASS crossing batches titles="+headlines+" queue=1 loaded="+paper.feed(Paper.FRONT).size()
                    +" secondHead="+transition[0]+" verifiedHead="+head+" min="+minimum);
        }finally{
            getInstrumentation().runOnMainSync(()->{
                ReaderService.listener=null;ReaderService.control(ReaderService.STOP);ReaderService.listener=previous;
            });
            SharedPreferences.Editor restore=paper.prefs.edit();
            for(String key:new String[]{front,"list.full.pool","full.at","full.total","full.batches",
                    "full.pages","personal.enabled","list."+Paper.HISTORY}){
                Object value=old.get(key);
                if(value instanceof String)restore.putString(key,(String)value);
                else if(value instanceof Integer)restore.putInt(key,(Integer)value);
                else if(value instanceof Boolean)restore.putBoolean(key,(Boolean)value);
                else restore.remove(key);
            }
            restore.commit();
            for(File f:fixtures)if(f.exists())assertTrue(f.delete());
        }
    }
    public void testHotBoard()throws Exception{
        Paper p=Paper.get(getInstrumentation().getTargetContext());
        List<Story> hot=p.load(Paper.HOT);
        assertTrue(hot.size()>1);
        for(Story s:hot){assertTrue(Paper.hot(s));assertFalse(Feeds.isAd(s.title));}
        Log.i("ReaderQA","PASS hot board "+hot.size());
    }
}
