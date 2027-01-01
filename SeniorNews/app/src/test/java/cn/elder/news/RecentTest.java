package cn.elder.news;

import org.junit.Test;

import static org.junit.Assert.*;

public class RecentTest {
    private static final String ID="7724651719937868350";
    private static final String TITLE="大河村的老渡口重新开通了便民公交";
    private static Story story(String title,String url){
        return new Story(title,"小镇居民","2026-08-01 08:00",url);
    }

    @Test public void sameGroupAcrossMobileShareAndCanonicalLinks(){
        Recent seen=new Recent();
        String canonical="https://www.toutiao.com/article/"+ID+"/";
        Story first=story(TITLE,canonical);
        seen.add(first,null);
        for(String url:new String[]{
                "https://m.toutiao.com/i"+ID+"/?utm_source=test",
                "https://toutiao.com/group/"+ID+"#detail",
                "https://www.toutiao.com/video/"+ID+"/?from=feed",
                "https://www.toutiao.com/a"+ID+"/"}){
            assertTrue(url,seen.contains(story("标题已变",url),null));
        }
        assertEquals(canonical,first.url);
        assertFalse(seen.contains(story("别的新闻","https://www.toutiao.com/article/"+(Long.parseLong(ID)+1)+"/"),null));
        assertFalse(seen.contains(story("同号异站","https://www.toutiao.com.example.org/group/"+ID),null));
        assertFalse(seen.contains(story("同号话题","https://www.toutiao.com/trending/"+ID+"/"),null));
    }

    @Test public void removeOnlyTrackingParametersAndFragmentsOnOtherNewsSites(){
        Recent seen=new Recent();
        seen.add(story("村民的故事","https://example.org/watch?utm_source=home&id=1&spm=abc#anchor"),null);
        assertTrue(seen.contains(story("标题变体","https://example.org/watch?id=1&utm_medium=app"),null));
        assertFalse(seen.contains(story("下一集","https://example.org/watch?id=2"),null));
        assertFalse(seen.contains(story("下一集","https://example.org/watch?id=1&episode=2"),null));
    }

    @Test public void matchEditorialDecorationsButPreserveActualUpdates(){
        Recent seen=new Recent();
        seen.add(story(TITLE,"original"),null);
        for(String title:new String[]{
                "【快讯】"+TITLE+"【附视频】", "【视频】"+TITLE+"！", "视频 ｜ "+TITLE+"（附图）", "组图："+TITLE,
                TITLE+"（来源：小镇居民）", TITLE+"【现场视频】",
                "大河村的老渡口\u200b重新开通了，便民公交。"}){
            assertTrue(title,seen.contains(story(title,"repost"),"distinct-id"));
        }
        for(String title:new String[]{
                "小河村的老渡口重新开通了便民公交",TITLE+"（后续）",
                "大河村的老渡口没有重新开通便民公交",TITLE+"（来源：另一个作者）"}){
            assertFalse(title,seen.contains(story(title,"follow-up"),null));
        }
        assertNotEquals(Recent.normalizedTitle(story("【视频】赶集","1")),
                Recent.normalizedTitle(story("赶集","2")));
    }

    @Test public void distinguishDatesNumbersAndPeople(){
        for(String[] pair:new String[][]{
                {"李大爷在村里的老渡口捡到了一个书包","王大爷在村里的老渡口捡到了一个书包"},
                {"第1期老照片中的乡村记忆","第2期老照片中的乡村记忆"},
                {"明天最低气温-5℃","明天最低气温5℃"},
                {"上半年同比增加3.5%","上半年同比增加35%"},
                {"增幅达到35%","增幅达到35"},
                {"免票日1/12","免票日11/2"},
                {"球赛终场比分11:2","球赛终场比分1:12"},
                {"11月2日开通","1月12日开通"},
                {"第一场比分11-12","第一场比分111-2"}}){
            assertNotEquals(pair[0],Recent.normalizedTitle(story(pair[0],"a")),
                    Recent.normalizedTitle(story(pair[1],"b")));
        }
        assertEquals(Recent.normalizedTitle(story("比分３：２！","1")),
                Recent.normalizedTitle(story("比分 3:2","2")));
    }

    @Test public void dailyBulletinsAreOnlyGroupedWithinTheirPublicationDay(){
        Recent seen=new Recent();
        String headline="每日菜场果蔬价格播报";
        seen.add(story(headline,"first"),null);
        assertTrue(seen.contains(new Story(headline,"小镇居民","2026-08-01 17:00","evening"),null));
        assertFalse(seen.contains(new Story(headline,"小镇居民","2026-08-02 08:00","next"),null));
    }

    @Test public void boundedWindowIgnoresEmptyKeysAndCanReset(){
        Recent seen=new Recent();
        seen.add(story("",""),"");
        assertFalse(seen.contains(story("",""),""));
        for(int n=0;n<=512;n++)seen.add(story("新闻"+n,"item:"+n),"v"+n);
        assertFalse(seen.contains(story("新闻0","item:0"),"v0"));
        assertTrue(seen.contains(story("新标题","新链接"),"v1"));
        assertTrue(seen.contains(story("新闻１！","其他链接"),null));
        assertTrue(seen.contains(story("其他标题","item:1"),null));
        seen.clear();
        assertFalse(seen.contains(story("新闻1","item:1"),"v1"));
    }
}
