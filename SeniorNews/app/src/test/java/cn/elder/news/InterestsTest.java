package cn.elder.news;

import org.junit.Test;
import java.util.*;
import org.json.JSONArray;
import static org.junit.Assert.*;

public class InterestsTest {
    private static final long NOW=1798540000000L,DAY=86400000L;
    private Interests model=new Interests("[]",NOW);
    private Story article(int n,String title){return item(n,title,"","article");}
    private Story item(int n,String title,String author,String kind){
        return new Story(title,"普通居民作者","今天","https://www.toutiao.com/"+kind+"/"+(7724651719937868349L+n)+"/","",author);
    }
    private List<Story> sorted(Story... items){return model.rank(Arrays.asList(items),s->s);}
    @Test public void coldStartAndNoMatchesKeepSourceOrder(){
        Story a=article(1,"本周气象预报"),b=article(2,"乒乓球公开赛");
        assertEquals(Arrays.asList(a,b),sorted(a,b));
        model.add(article(3,"古镇旅行记"),Interests.ENGAGED);
        assertEquals(Arrays.asList(a,b),sorted(a,b));
        assertEquals(Arrays.asList(a,b),new Interests("malformed",NOW).rank(Arrays.asList(a,b),s->s));
    }
    @Test public void paperAndVideoShareSignalsInBothDirections(){
        Story football=article(1,"本周足球赛开幕"),sports=item(2,"女排联赛赛况","9999","video");
        Story food=article(3,"分享我做的家常菜"),travel=article(4,"春日旅行记录");
        model.add(football,Interests.ENGAGED);
        assertEquals(Arrays.asList(sports,travel,football),sorted(football,travel,sports));
        model.add(item(5,"来我家吃饺子","1177","video"),Interests.SAVED);
        assertEquals(Arrays.asList(food,sports,travel),sorted(travel,sports,food));
    }
    @Test public void preferenceRequiresAnActualMatchAndSupportsOrdinaryAuthors(){
        Story post=item(6,"清晨的桂花树","15897","w"),next=item(7,"山里的日出","15897","video");
        Story other=item(8,"山外的日落","45678","article");
        model.add(post,Interests.ENGAGED);
        assertEquals(Arrays.asList(next,other),sorted(other,next));
    }
    @Test public void rotateAndRepeatCannotInflateAStoryOrStoreItsText()throws Exception{
        Story s=item(1,"新开的乡村早市","7654321890654321","video");
        for(int i=0;i<30;i++)model.add(s,Interests.ENGAGED);
        String encoded=model.encode();
        assertEquals(1,new JSONArray(encoded).length());
        assertFalse(encoded.contains(s.title));assertFalse(encoded.contains(s.source));
        assertFalse(encoded.contains(s.authorId));assertFalse(encoded.contains("https"));
        assertFalse(encoded.contains("video"));
        model=new Interests(encoded,NOW+DAY);
        Story farm=article(3,"农田喜获丰收"),other=article(4,"本周公交安排");
        assertEquals(Arrays.asList(farm,other,s),sorted(other,s,farm));
    }
    @Test public void shortMemoryDecayAndExpiry(){
        model.add(article(1,"美食笔记"),Interests.SAVED);
        model=new Interests(model.encode(),NOW+15*DAY);
        model.add(article(2,"篮球小组赛"),Interests.AUTO);
        Story sport=article(3,"乒乓球公开赛"),food=article(4,"一起吃早餐");
        assertEquals(Arrays.asList(sport,food),sorted(food,sport));
        model=new Interests(model.encode(),NOW+46*DAY);
        assertEquals("[]",model.encode());
        assertEquals(Arrays.asList(food,sport),sorted(food,sport));
    }
    @Test public void boundedEvenWhenEveryItemIsDistinct()throws Exception{
        for(int n=0;n<300;n++)model.add(article(n,"生活论坛第"+n+"期"),Interests.ENGAGED);
        assertEquals(120,new JSONArray(model.encode()).length());
    }
    @Test public void leaveSpaceForUnfamiliarTopicsAndOtherBylines(){
        model.add(article(0,"女排联赛"),Interests.ENGAGED);
        Story[] group=new Story[10];
        for(int i=0;i<8;i++)group[i]=item(i+1,"篮球比赛第"+i+"场",i<3?"10101":"10"+i+"8","article");
        group[8]=article(9,"当地周末天气情况");group[9]=article(10,"邻里故事");
        List<Story> result=sorted(group);
        assertEquals(group[0],result.get(0));assertEquals(group[3],result.get(1));
        assertEquals(group[8],result.get(3));assertEquals(group[9],result.get(7));
        assertEquals(new HashSet<>(Arrays.asList(group)),new HashSet<>(result));
    }
    @Test public void filterBeforePersonalizedVideoOrder(){
        model.add(article(3,"周末足球联赛"),Interests.ENGAGED);
        List<Clips.Clip> clips=new ArrayList<>();
        String[] titles={"足球联赛新赛季","足球队今日训练","震惊全网的消息","足球队明天出发","乒乓球比赛安排","天气情况"};
        String[] description={"名医祖传秘方包治百病","个人屏蔽词","","","",""};
        for(int i=0;i<titles.length;i++){
            Story s=item(i+5,titles[i],"887711","video");
            clips.add(new Clips.Clip(s,12,"id"+i,description[i],Collections.singletonList("test"),2000,"video"));
        }
        Recent recent=new Recent();recent.add(clips.get(3).story,"id3");
        Screening filter=new Screening("个人屏蔽词");
        List<Clips.Clip> safe=VideoFeed.combine(Collections.singletonList(clips),c->VideoFeed.eligible(c,filter),1000,recent,32);
        Collections.reverse(safe);
        assertEquals(Arrays.asList(clips.get(4),clips.get(5)),model.rank(safe,c->c.story));
    }
    @Test public void suppressVideoIdUrlAndPunctuationAcrossPages(){
        Recent seen=new Recent();
        seen.add(article(1,"民间：美食，故事！"),"v1");
        assertTrue(seen.contains(article(2,"民间 美食故事"),"v2"));
        assertTrue(seen.contains(article(3,"另一个故事"),"v1"));
        assertTrue(seen.contains(article(1,"更新了标题"),null));
        assertFalse(seen.contains(article(4,"完全不同的故事"),"v4"));
        seen.clear();assertFalse(seen.contains(article(1,"民间美食故事"),"v1"));
    }
    @Test public void pausedSeekOrSingleDelayedTickCannotEarnAWatch(){
        WatchTime watch=new WatchTime();
        assertFalse(watch.sample(0,true,8000));
        assertFalse(watch.sample(60000,true,8000)); // Only one second counts.
        assertFalse(watch.sample(90000,false,8000));
        assertFalse(watch.sample(120000,true,8000));
        for(int i=1;i<5;i++)assertFalse(watch.sample(120000+1000*i,true,8000));
        assertTrue(watch.sample(125000,true,8000));
        assertFalse(watch.sample(126000,true,8000));
        watch.reset();
        for(int i=0;i<12;i++)assertFalse(watch.sample(i*1000,true,600000));
        assertTrue(watch.sample(12000,true,600000));
    }
}
