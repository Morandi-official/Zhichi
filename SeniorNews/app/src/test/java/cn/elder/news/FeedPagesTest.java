package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.*;

public class FeedPagesTest {
    private static final long TIME=1798551371L;
    private static final String DESK="desk.4492956276";

    private static JSONObject modern(long timestamp)throws Exception{
        return new JSONObject().put("assembleCell",new JSONObject().put("behotTime",timestamp)
                .put("cursor",timestamp*1000+999).put("itemCell",new JSONObject()
                        .put("articleBase",new JSONObject().put("publishTime",timestamp-3000))));
    }
    private static JSONObject legacy(long timestamp)throws Exception{
        JSONObject row=new JSONObject().put("behot_time",timestamp).put("title","不应保存此标题")
                .put("publish_time",timestamp-7000).put("cursor",timestamp*1000+999);
        return new JSONObject().put("content",row.toString());
    }
    private static JSONObject feed(JSONObject... cards)throws Exception{
        JSONArray list=new JSONArray();
        for(JSONObject card:cards)list.put(card);
        return new JSONObject().put("message","success").put("errno",20100)
                .put("data",list).put("has_more",true).put("offset",0);
    }

    @Test public void resumesBothFormatsFromRankingTimeInSeconds()throws Exception{
        FeedPages pages=new FeedPages();
        FeedPages.Page modern=pages.begin("recommend");
        assertEquals("",modern.query());
        modern.accept(feed(modern(TIME+10),modern(TIME)));
        pages.begin("dynamic").accept(feed(legacy(TIME+5),legacy(TIME-10),new JSONObject().put("content","invalid")));
        assertEquals("dynamic=1798551361;recommend=1798551371",pages.encode());
        FeedPages restored=new FeedPages(pages.encode());
        assertEquals("&max_behot_time=1798551371",restored.begin("recommend").query());
        assertEquals("&max_behot_time=1798551361",restored.begin("dynamic").query());
        assertEquals("",restored.begin("video").query());
    }

    @Test public void newsroomOffsetsAndPublicTimeAreNotInterchangeable()throws Exception{
        FeedPages pages=new FeedPages();
        JSONObject response=feed(legacy(TIME)).put("offset",1798547588335L);
        pages.begin(DESK).accept(response);
        pages.begin("news_world").accept(response);
        FeedPages copy=new FeedPages(pages.encode());
        assertEquals("&offset=1798547588335",copy.begin(DESK).query());
        assertEquals("&max_behot_time="+TIME,copy.begin("news_world").query());
        copy.begin(DESK).accept(response.put("offset",1798542235485L));
        assertEquals("&offset=1798542235485",copy.begin(DESK).query());
        assertEquals("",copy.begin("desk.4377795668").query());
    }

    @Test public void failurePreservesProgressWhileExhaustionResetsOnlyOneChannel()throws Exception{
        FeedPages pages=new FeedPages("video="+TIME+";news_sports="+TIME);
        pages.begin("video").accept(feed(modern(TIME-10)).put("message","error"));
        pages.begin("video").accept(feed(modern(TIME-10)).put("errno",403));
        pages.begin("video").accept(new JSONObject());
        assertEquals("&max_behot_time="+TIME,pages.begin("video").query());
        for(JSONObject last:new JSONObject[]{feed(),feed(modern(TIME)),feed(modern(TIME+1)),
                feed(modern(TIME-1)).put("has_more",false),feed(new JSONObject())}){
            pages.begin("video").accept(feed(modern(TIME-1)));
            pages.begin("video").accept(last);
            assertEquals("",pages.begin("video").query());
            assertEquals("&max_behot_time="+TIME,pages.begin("news_sports").query());
        }
    }

    @Test public void staleResponsesCannotOverwriteANewerResult()throws Exception{
        FeedPages pages=new FeedPages();
        FeedPages.Page stale=pages.begin("video");
        FeedPages.Page current=pages.begin("video");
        current.accept(feed(modern(TIME)));
        stale.accept(feed(modern(TIME-300)));
        current.accept(feed(modern(TIME-400)));
        assertEquals("video="+TIME,pages.encode());
    }

    @Test public void concurrentChannelsSurviveOneCombinedSnapshot()throws Exception{
        FeedPages pages=new FeedPages();
        ExecutorService pool=Executors.newFixedThreadPool(4);
        CountDownLatch go=new CountDownLatch(1);
        try{
            List<Future<Void>> tasks=new ArrayList<>();
            for(String key:OpenVideos.categories()){
                tasks.add(pool.submit(()->{
                    FeedPages.Page request=pages.begin(key);
                    go.await();
                    request.accept(feed(modern(TIME)));
                    new FeedPages(pages.encode());
                    return null;
                }));
            }
            go.countDown();
            for(Future<Void> job:tasks)job.get(10,TimeUnit.SECONDS);
            FeedPages copy=new FeedPages(pages.encode());
            for(String key:OpenVideos.categories())
                assertEquals("&max_behot_time="+TIME,copy.begin(key).query());
        }finally{pool.shutdownNow();}
    }

    @Test public void rejectsUntrustedNamesAndNonDecimalOrWrongUnitParameters()throws Exception{
        for(String bad:new String[]{null,"","x=y","news_car=1","news_hot=-1798551371",
                "video=1798551371&aid=99","video=1798551371000",DESK+"="+TIME,
                "unknown="+TIME,"desk.9000000000=1798547588335","video=17985513e2"}){
            assertEquals("",new FeedPages(bad).encode());
        }
        FeedPages pages=new FeedPages();
        assertThrows(IllegalArgumentException.class,()->pages.begin("video&redirect=x"));
        assertThrows(IOException.class,()->OpenVideos.fetch("video&redirect=x",pages));
        assertThrows(IOException.class,()->PublicFeed.fetch("video",pages));
        assertThrows(IOException.class,()->Headlines.fetch("仿冒账号",pages));
        pages.begin("video").accept(feed(new JSONObject().put("assembleCell",
                new JSONObject().put("behotTime","1798551371&extra=y"))));
        assertEquals("",pages.encode());
    }
}
