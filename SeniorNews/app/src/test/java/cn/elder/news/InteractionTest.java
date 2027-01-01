package cn.elder.news;

import org.junit.Test;
import static org.junit.Assert.*;

public class InteractionTest {
    @Test public void readingPausesAndProgressivelyUpgradesOneSelection(){
        ReadingTime r=new ReadingTime();
        assertEquals(-1,r.nextDelay());
        assertEquals(0,r.update(0,true));
        assertEquals(8000,r.nextDelay());
        assertEquals(0,r.update(3000,false));
        assertEquals(-1,r.nextDelay());
        assertEquals(0,r.update(63000,true));
        assertEquals(5000,r.nextDelay());
        assertEquals(0,r.update(67999,true));
        assertEquals(Interests.LIGHT,r.update(68000,true));
        assertEquals(0,r.update(68000,true));
        assertEquals(17000,r.nextDelay());
        assertEquals(Interests.ENGAGED,r.update(85000,true));
        assertEquals(30000,r.nextDelay());
        assertEquals(Interests.FINISHED,r.update(115000,true));
        assertEquals(-1,r.nextDelay());
        assertEquals(0,r.update(200000,true));
    }
    @Test public void delayedCallbackDoesNotAccumulateMultipleAwardsAndSelectionChangeResets(){
        ReadingTime r=new ReadingTime();
        r.update(1000,true);
        assertEquals(Interests.ENGAGED,r.update(30000,false));
        r.reset();
        assertEquals(0,r.update(120000,true));
        assertEquals(8000,r.nextDelay());
        assertEquals(0,r.update(121000,false));
        assertEquals(0,r.update(140000,false));
    }
    @Test public void singleForwardFlickNeedsAGlimpseAndTheCardMustActuallyLeave(){
        Object a=new Object(),b=new Object();
        QuickPass q=new QuickPass();
        q.visible(a,1000);q.visible(a,1470);q.down(3,1500);
        q.visible(b,1600);
        assertSame(a,q.finish(a,4,1720,170,22));
        assertNull(q.finish(a,5,1730,190,12));
        q.down(4,2200);
        assertNull(q.finish(b,4,2400,150,14));
        q.down(4,2400);
        assertNull(q.finish(a,5,2600,150,14));
        q.down(4,2600);q.cancel();
        assertNull(q.finish(b,5,2800,150,14));
    }
    @Test public void readingSlowScrollBackwardsAndRebindingAreNotSkips(){
        Object row=new Object();
        QuickPass q=new QuickPass();
        q.visible(row,0);q.down(0,130);
        assertNull(q.finish(row,1,400,200,0));
        q.down(0,500);assertNull(q.finish(row,1,1200,280,0));
        q.down(0,1300);assertNull(q.finish(row,1,1450,-200,0));
        q.down(0,1500);assertNull(q.finish(row,1,1700,180,190));
        q.down(0,1800);assertNull(q.finish(row,1,2000,50,0));
        q.down(0,7700);assertNull(q.finish(row,2,7950,320,0));
    }
}
