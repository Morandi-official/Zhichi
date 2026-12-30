package cn.elder.news;

import org.junit.Test;
import java.io.IOException;
import java.util.*;
import static org.junit.Assert.*;

public class ArticleTest {
    @Test public void cacheKeepsBodyCaptionOrderAndUrlsSeparate() throws Exception {
        String lead="在社区读书。";
        String body=lead+"\n活动圆满结束。";
        Article a=new Article(body,Arrays.asList(
            new Article.Photo(body.length(),"https://example.org/3","散场"),
            new Article.Photo(lead.length(),"https://example.org/1","图书馆"),
            new Article.Photo(lead.length(),"https://example.org/2","邻居们"),
            new Article.Photo(lead.length(),"https://example.org/1","重复"),
            new Article.Photo(-1,"https://example.org/4","无效"),
            new Article.Photo(body.length()+1,"https://example.org/5","越界")));
        Article b=Article.decode(a.encode());
        assertEquals(body,b.text);
        assertEquals(3,b.photos.size());assertEquals(lead.length(),b.photos.get(0).offset);
        assertEquals(a.spoken(),b.spoken());assertEquals("https://example.org/1",b.photos.get(0).url);
        assertEquals("在社区读书。图注，图书馆图注，邻居们活动圆满结束。图注，散场",b.spoken().replace("\n",""));
        assertFalse(b.spoken().contains("https"));
        assertTrue(new Screening("图书馆").excludes(b.spoken()));
    }

    @Test public void preservesOldTextAndRejectsBrokenNewCache() throws Exception {
        Article old=Article.decode("旧版正文。\n后一段。");
        assertEquals(old.text,old.spoken());assertTrue(old.photos.isEmpty());
        assertThrows(IOException.class,()->Article.decode("NEWS3\n[123,"));
    }

    @Test public void narrationIncludesLastParagraphAndCaptionExactlyOnce() throws Exception {
        StringBuilder text=new StringBuilder();
        for(int i=0;i<300;i++)text.append("春日清晨，居民在河畔散步，欣赏花园风光。\n");
        int index=text.length();
        text.append("最后一位游客离开展馆。");
        Article b=Article.decode(new Article(text.toString(),Collections.singletonList(
            new Article.Photo(index,"https://example.org/last","合影留念"))).encode());
        List<String> queue=SpeechText.split(b.spoken());
        String joined=String.join("",queue).replaceAll("[^一-龥]","");
        assertTrue(queue.size()>=300);
        assertEquals(300,joined.split("河畔",-1).length-1);
        assertEquals(1,joined.split("合影留念",-1).length-1);
        assertTrue(joined.endsWith("欣赏花园风光图注合影留念最后一位游客离开展馆"));
    }
}
