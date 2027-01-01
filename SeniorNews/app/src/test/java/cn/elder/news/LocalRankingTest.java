package cn.elder.news;

import java.util.*;
import org.json.JSONArray;
import org.junit.Test;
import static org.junit.Assert.*;

public class LocalRankingTest {
    private static final long NOW=1798540000000L,DAY=86400000L;
    private static Story make(int id,String title){
        return new Story(title,"社区作者","12-12","https://www.toutiao.com/article/"+(7724651719937868349L+id)+"/");
    }
    private static List<Story> rank(Interests m,Story... data){return m.rank(Arrays.asList(data),s->s);}
    @Test public void longerReadBeatsQuickReadAndSkipOnlyReducesNewRelatedItems()throws Exception{
        Interests m=new Interests("[]",NOW);
        Story farm=make(1,"乡村趣事"),sport=make(2,"篮球联赛新闻"),car=make(3,"汽车保养心得");
        Story related=make(4,"农田里的春耕"),match=make(5,"女排夺冠"),road=make(6,"电动车如何充电"),other=make(7,"下周气温");
        m.add(farm,Interests.LIGHT);
        m.add(sport,Interests.ENGAGED);
        assertEquals(match,rank(m,related,match).get(0));
        m.add(farm,Interests.FINISHED);
        m.add(car,Interests.SKIP);
        m=new Interests(m.encode(),NOW+1000);
        assertEquals(Arrays.asList(related,match,other,road),rank(m,match,road,related,other));
        assertEquals(3,new JSONArray(m.encode()).length());
    }
    @Test public void skipsDecayFasterAndNeverOverwriteAnActualView(){
        Story skip=make(1,"盆景记录"),next=make(2,"入冬花卉养护"),other=make(3,"旅游出行");
        Interests m=new Interests("[]",NOW);
        m.add(skip,Interests.SKIP);
        assertEquals(Arrays.asList(other,next),rank(m,next,other));
        assertEquals("[]",new Interests(m.encode(),NOW+7*DAY).encode());
        m.add(skip,Interests.LIGHT);
        String saved=m.encode();
        m=new Interests(saved,NOW+DAY);
        m.add(skip,Interests.SKIP);
        assertEquals(saved,m.encode());
        assertEquals(Arrays.asList(next,other),rank(m,other,next));
    }
    @Test public void hundredsOfFlicksCannotEraseAnEstablishedPreference()throws Exception{
        Interests m=new Interests("[]",NOW);
        m.add(make(99,"秦腔欣赏"),Interests.LIGHT);
        for(int i=100;i<400;i++)m.add(make(i,"秦腔第"+i+"期"),Interests.SKIP);
        assertEquals(33,new JSONArray(m.encode()).length());
        Story a=make(2,"本周评弹专场"),b=make(3,"旅游纪念");
        assertEquals(a,rank(m,b,a).get(0));
    }
    @Test public void fullPositiveHistoryStillLearnsButSkipsHaveLimitedSpace()throws Exception{
        Interests m=new Interests("[]",NOW);
        for(int i=1;i<=120;i++)m.add(make(i,"田间春耕日记"+i),Interests.ENGAGED);
        for(int i=121;i<300;i++)m.add(make(i,"汽车新车试驾"+i),Interests.SKIP);
        JSONArray saved=new JSONArray(m.encode());
        assertEquals(120,saved.length());
        int skipped=0;
        for(int i=0;i<saved.length();i++)if(saved.getJSONArray(i).getInt(4)==Interests.SKIP)skipped++;
        assertEquals(8,skipped);
        Story next=make(301,"车展消息"),other=make(302,"本地气温");
        assertEquals(Arrays.asList(other,next),rank(new Interests(m.encode(),NOW+1000),next,other));
    }
    @Test public void rememberedViewsMoveAfterUnseenWithoutDiscardingFallback(){
        SeenItems m=new SeenItems("[]",NOW);
        Story c=make(1,"乡亲们在田间一起分享丰收喜悦"),oldPage=make(2,"书法展览");
        Story sameTitle=make(3,"【视频】乡亲们在田间一起分享丰收喜悦！"),different=make(4,"老街新景");
        Story newUrl=make(5,"新的标题");
        assertTrue(m.remember(c,"v12345"));
        assertFalse(m.remember(c,null));
        assertFalse(m.encode().contains("v12345"));
        assertFalse(m.encode().contains("http"));
        assertFalse(m.encode().contains("乡亲"));
        Recent previous=new Recent();previous.add(oldPage,null);
        List<Story> input=Arrays.asList(sameTitle,oldPage,newUrl,different);
        SeenItems reopened=new SeenItems(m.encode(),NOW+DAY);
        assertEquals(Arrays.asList(different,oldPage,sameTitle,newUrl),
                reopened.freshFirst(input,s->s,s->s==newUrl?"v12345":null,previous));
        assertEquals(input,new SeenItems(m.encode(),NOW+3*DAY).freshFirst(input,s->s,s->null,null));
        assertEquals(Collections.singletonList(c),m.freshFirst(Collections.singletonList(c),s->s,s->null,null));
    }
    @Test public void seenHistoryBoundedAndFaultTolerant()throws Exception{
        SeenItems m=new SeenItems("[bad",NOW);
        assertEquals("[]",m.encode());
        for(int i=0;i<300;i++)m.remember(make(i,"周末见闻 "+i),null);
        assertEquals(120,new JSONArray(m.encode()).length());
        assertEquals("[]",new SeenItems(m.encode(),NOW-1).encode());
    }
}
