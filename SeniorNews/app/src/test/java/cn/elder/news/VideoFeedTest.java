package cn.elder.news;

import org.junit.Test;
import java.util.*;
import cn.elder.news.Clips.Clip;
import static org.junit.Assert.*;

public class VideoFeedTest {
    private Clip item(int n,String title,String description,long expires){
        Story s=new Story(title,"央视新闻","","https://www.toutiao.com/video/"+(7724651719937868349L+n)+"/");
        return new Clip(s,22,"video"+n,description,Arrays.asList("test"),expires);
    }
    @Test public void rotateAllPublishersAndSkipStaleAddresses(){
        Set<String> all=new HashSet<>();
        for(int round=0;round<10;round++){
            List<String> group=VideoFeed.desks(Clips.DESKS.keySet(),round);
            assertEquals(3,group.size());assertEquals(3,new HashSet<>(group).size());
            all.addAll(group);
        }
        assertTrue(all.size()>=20);assertEquals(Clips.DESKS.keySet(),all);
        assertFalse(VideoFeed.fresh(item(0,"今日天气预报","",145),100));
        assertTrue(VideoFeed.fresh(item(0,"今日天气预报","",146),100));
    }
    @Test public void interleaveAndScreenBeforeCreatingThePlaybackQueue(){
        Clip a=item(1,"今天铁路增开列车","",2000);
        Clip b=item(2,"社区书店恢复营业","",2000);
        Clip bad=item(3,"社区发布健康消息","祖传秘方，包治百病。",2000);
        Clip spam=item(4,"震惊全网的消息","",2000);
        Clip words=item(5,"今年全国新增公园","测试关键词",2000);
        Clip c=item(6,"公交线路延伸到村口","",2000);
        Clip old=item(7,"气象台发布降雨预警","",150);
        Clip other=item(8,"今天铁路增开列车！","",2000);
        List<List<Clip>> groups=Arrays.asList(Arrays.asList(a,b,bad,c),Arrays.asList(words,old,spam,other,a));
        Screening p=new Screening("测试关键词");
        assertEquals(Arrays.asList(a,b,c),VideoFeed.combine(groups,x->VideoFeed.eligible(x,p),1000));
        assertFalse(VideoFeed.eligible(a,new Screening("铁路")));
        assertTrue(VideoFeed.same(a,item(1,"今天铁路增开列车","",3000)));
        assertFalse(VideoFeed.same(a,other));
    }
}
