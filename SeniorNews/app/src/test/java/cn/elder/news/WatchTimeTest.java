package cn.elder.news;

import org.junit.Test;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import static org.junit.Assert.*;

public final class WatchTimeTest {
    private final WatchTime watch=new WatchTime();
    private int frames;

    private int tick(long ms,long position,long duration){
        return watch.sample(ms,position,duration,++frames,false);
    }
    private List<Integer> play(int seconds,int length,boolean automatic){
        List<Integer> weights=new ArrayList<>();
        for(int i=0;i<=seconds*2;i++){
            int signal=watch.sample(i*500L,i*500L,length*1000L,++frames,automatic);
            if(signal!=0)weights.add(signal);
        }
        return weights;
    }

    @Test public void manualViewingUpgradesOncePerThreshold(){
        assertEquals(Arrays.asList(Interests.LIGHT,Interests.ENGAGED,Interests.FINISHED),play(20,20,false));
        watch.reset(0);
        assertEquals(Arrays.asList(Interests.LIGHT,Interests.ENGAGED,Interests.FINISHED),play(6,6,false));
        watch.reset(0);
        assertEquals(Collections.singletonList(Interests.LIGHT),play(10,300,false));
        watch.reset(0);
        assertEquals(Arrays.asList(Interests.LIGHT,Interests.ENGAGED),play(30,300,false));
    }
    @Test public void sameTimeOnDifferentLengthVideosReflectsCompletion(){
        assertEquals(Arrays.asList(Interests.LIGHT,Interests.ENGAGED,Interests.FINISHED),play(17,20,false));
        watch.reset(0);
        assertEquals(Arrays.asList(Interests.LIGHT,Interests.ENGAGED),play(17,30,false));
        watch.reset(0);
        assertEquals(Collections.singletonList(Interests.LIGHT),play(17,90,false));
        watch.reset(0);
        assertEquals(Collections.singletonList(Interests.LIGHT),play(17,-1,false));
    }
    @Test public void autoplayIsWeakOnlyWhenMostlyViewed(){
        assertTrue(play(80,100,true).isEmpty());
        watch.reset(0);
        assertEquals(Collections.singletonList(Interests.AUTO),play(20,20,true));
        watch.reset(0);
        assertTrue(play(2,6,true).isEmpty());
    }
    @Test public void actualExposureIsReportedOnlyOnceEachTime(){
        tick(0,0,12000);
        tick(500,500,12000);
        assertFalse(watch.takeExposure());
        tick(1000,1000,12000);
        assertTrue(watch.takeExposure());
        tick(1500,1500,12000);
        assertFalse(watch.takeExposure());
        watch.reset(0);
        assertFalse(watch.takeExposure());
        assertTrue(play(1,20,false).isEmpty());
        assertTrue(watch.takeExposure());
    }
    @Test public void aSkipRequiresAStableShortViewNearTheBeginning(){
        assertFalse(watch.quickSkip(20_000));
        tick(0,0,20_000);
        tick(500,500,20_000);
        assertFalse(watch.quickSkip(20_000));
        tick(1000,1000,20_000);
        assertTrue(watch.quickSkip(20_000));
        tick(2500,2500,20_000);
        assertTrue(watch.quickSkip(20_000));
        assertFalse(watch.quickSkip(6_000));
        assertFalse(watch.quickSkip(-1));
        tick(3500,3500,20_000);
        assertFalse(watch.quickSkip(20_000));
        watch.reset(600);
        play(2,20,false);
        assertFalse(watch.quickSkip(20_000));
    }
    @Test public void interruptionsDoNotAccumulateTimeOrTriggerSkips(){
        tick(0,0,20_000);
        tick(500,500,20_000);
        watch.pause();
        assertEquals(0,tick(60_000,500,20_000));
        assertEquals(0,tick(60_500,1000,20_000));
        assertTrue(watch.takeExposure());
        assertFalse(watch.quickSkip(20_000));
        watch.reset(0);
        watch.interrupt(); // e.g. user rotated or dragged the seek bar before the first frame
        play(2,20,false);
        assertFalse(watch.quickSkip(20_000));
    }
    @Test public void noFramesOrNoPositionChangeOrDelayedTickCannotBuyCompletion(){
        for(int i=0;i<12;i++)assertEquals(0,watch.sample(500*i,500*i,6000,1,false));
        assertFalse(watch.takeExposure());
        assertFalse(watch.quickSkip(6000));
        watch.reset(0);
        for(int i=0;i<12;i++)assertEquals(0,tick(500*i,1000,6000));
        assertFalse(watch.takeExposure());
        assertFalse(watch.quickSkip(6000));
        watch.reset(0);
        tick(0,0,6000);
        assertEquals(0,tick(60_000,5900,6000));
        assertFalse(watch.takeExposure());
        assertFalse(watch.quickSkip(6000));
    }
    @Test public void jumpsAndReplayOfTheSameSectionDoNotCompleteTheVideo(){
        tick(0,0,12000);
        tick(500,500,12000);
        assertEquals(0,tick(1000,11500,12000)); // Jump detected even without the seek callback.
        assertEquals(0,tick(1500,12000,12000));
        assertFalse(watch.quickSkip(12000));
        watch.reset(0);
        for(int i=0;i<5;i++){
            watch.interrupt();
            for(int step=0;step<=4;step++)assertEquals(0,tick(i*3000L+step*500L,step*500L,6000));
        }
        assertTrue(watch.takeExposure());
        assertFalse(watch.quickSkip(6000));
    }
}
