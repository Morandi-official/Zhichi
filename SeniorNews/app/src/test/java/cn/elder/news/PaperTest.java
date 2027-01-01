package cn.elder.news;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.*;

public class PaperTest {
    private Story s(String title,String id){return new Story(title,"来源","今天",id);}
    @Test public void compactDatesKeepLocalDatesAndTimesIntact(){
        assertEquals("04-27 16:03",new Story("报道","来源","2026-04-27 16:03","a").shortDate());
        for(String d:new String[]{"04-27","今天","15:00","20xx-01-01",""})
            assertEquals(d,new Story("报道","来源",d,"a").shortDate());
    }
    @Test public void cacheRoundTripAndEmptyCache(){
        Story a=s("湖畔公园重新开放","a");
        List<Story> single=Collections.singletonList(a);
        assertEquals(0,Paper.find(Paper.decode(Paper.encode(single)),a));
        assertEquals(-1,Paper.find(Paper.decode("{}"),a));
        assertEquals(-1,Paper.find(Paper.decode("<invalid>"),a));
        assertEquals(Paper.key(a),Paper.key(s("重命名","a")));
    }
    @Test public void thumbnailRoundTripPreservesOlderBookmarks(){
        Story old=Paper.decode("[[\"标题\",\"来源\",\"今天\",\"页面\"]]").get(0);
        assertEquals("",old.image);
        Story s=new Story("标题","来源","今天","页面","https://example.org/editorial.jpg");
        assertEquals(s.image,Paper.decode(Paper.encode(Collections.singletonList(s))).get(0).image);
        assertEquals(Paper.key(s),Paper.key(old));
    }
    @Test public void interleaveMissingProviderDeduplicate(){
        Story a=s("新闻甲","a"),b=s("新闻乙","b"),c=s("新闻丙","c");
        assertEquals(Arrays.asList(a,b,c),Paper.combine(Arrays.asList(
            Arrays.asList(a,c),Collections.emptyList(),Arrays.asList(b,s("新闻甲！","d"),s("重复","a")))));
    }
    @Test public void hotBoardOnlyTitlesNoAds()throws Exception{
        String raw="{\"data\":["+
                "{\"ClusterIdStr\":\"123456\",\"Title\":\"今天公园开放\",\"Url\":\"https://example.org/tracker\"},"+
                "{\"ClusterIdStr\":\"333333\",\"Title\":\"优惠活动中\",\"Label\":\"广告\"},"+
                "{\"ClusterIdStr\":\"444444\",\"Title\":\"新房开售中\",\"IsAd\":1},"+
                "{\"ClusterIdStr\":\"555555\",\"Title\":\"点击领券省钱\"},"+
                "{\"ClusterIdStr\":\"666666\",\"Title\":\"<script>bad</script>\"}]}";
        List<Story> titles=Paper.parseHot(raw,"今天");
        assertEquals(1,titles.size());assertEquals("https://www.toutiao.com/trending/123456/",titles.get(0).url);
        assertTrue(Paper.hot(titles.get(0)));
    }
}
