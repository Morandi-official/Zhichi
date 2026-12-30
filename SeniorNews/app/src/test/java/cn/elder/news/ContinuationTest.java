package cn.elder.news;

import java.util.*;
import org.junit.Test;
import static org.junit.Assert.*;
import static cn.elder.news.ClipGesture.Action.*;

public class ContinuationTest {
    private final ClipGesture swipe=new ClipGesture();
    private void down(){swipe.start(160,240,8,1,540);}
    private Story row(int i){return new Story("田园见闻第"+i+"期","大河村","","https://news.test/"+i);}
    @Test public void upGoesForwardDownGoesBackAndOnlyOnce(){
        down();assertEquals(NEXT,swipe.end(161,152));
        assertEquals(NONE,swipe.end(161,80));
        down();assertEquals(PREVIOUS,swipe.end(171,315));
    }
    @Test public void ordinaryTapAndShortDragsDoNotSwitch(){
        down();assertEquals(TAP,swipe.end(162,237));
        down();assertEquals(NONE,swipe.end(162,203));
        down();swipe.move(112,170);assertEquals(NONE,swipe.end(162,237));
        down();assertEquals(NONE,swipe.end(300,111));
        down();swipe.move(280,230);assertEquals(NONE,swipe.end(160,105));
    }
    @Test public void cancelMultiTouchOrRotationDisarmsTheStroke(){
        down();swipe.move(160,104);swipe.cancel();
        assertEquals(NONE,swipe.end(160,102));
        down();assertEquals(TAP,swipe.end(160,240));
    }
    @Test public void minimumDistanceScalesWithDisplayAndHeight(){
        swipe.start(450,810,24,3,2160);
        assertEquals(NONE,swipe.end(460,690));
        swipe.start(450,810,24,3,2160);
        assertEquals(NEXT,swipe.end(470,570));
        swipe.start(320,160,8,1,320);
        assertEquals(PREVIOUS,swipe.end(330,212));
    }
    @Test public void reuseManualScrollAndDoNotWrapToEarlierNews(){
        List<Story> items=Arrays.asList(row(1),row(2),row(3),row(4),row(5));
        Recent heard=new Recent();heard.add(row(4),null);
        assertEquals(Collections.singletonList(items.get(4)),Paper.unseenAfter(items,row(3),heard));
        assertTrue(Paper.unseenAfter(items,row(5),heard).isEmpty());
    }
    @Test public void rolloverDeduplicatesByTitleAsWellAsUrlAndCapsPrefetch(){
        Recent heard=new Recent();heard.add(row(10),null);
        List<Story> items=new ArrayList<>();
        items.add(new Story("田园见闻 第10期！","另一家","","test-2"));
        for(int i=10;i<=120;i++)items.add(row(i));
        List<Story> extra=Paper.unseenAfter(items,row(5),heard);
        assertEquals(9,extra.size());assertEquals(row(11).url,extra.get(0).url);
        assertEquals(row(19).url,extra.get(8).url);
        assertFalse(heard.contains(row(11),null));
    }
    @Test public void continuationNeverChangesTheChosenNewsSource(){
        Story hot=new Story("简讯",Paper.HOT,"","https://www.toutiao.com/trending/123456/");
        assertTrue(Paper.belongs(Paper.HOT,hot));
        assertFalse(Paper.belongs(Paper.FRONT,hot));
        assertFalse(Paper.belongs(Paper.HOME,hot));
        String[] providers=Feeds.sources();
        Story cctv=new Story("新闻",providers[0],"","https://news.cctv.com/");
        assertTrue(Paper.belongs(Paper.HOME,cctv));
        assertTrue(Paper.belongs(providers[0],cctv));
        assertFalse(Paper.belongs(providers[1],cctv));
        for(Story s:Arrays.asList(cctv,hot,row(3))){
            assertFalse(Paper.belongs(Paper.SAVED,s));
            assertFalse(Paper.belongs(Paper.HISTORY,s));
        }
    }
}
