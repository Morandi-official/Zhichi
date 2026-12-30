package cn.elder.news;

import org.json.*;
import org.junit.Test;
import java.io.IOException;
import java.util.*;
import static org.junit.Assert.*;

public class HeadlinesTest {
    private static final String NAME="央视新闻",ID="7724678185010479626";
    private static JSONObject author()throws Exception{
        return new JSONObject().put("user_id",4492956276L).put("user_verified",1)
            .put("name",NAME).put("verified_content","央视新闻官方账号");
    }
    private static JSONObject row()throws Exception{
        return new JSONObject().put("source",NAME).put("user_info",author()).put("cell_type",0)
            .put("group_source",2).put("title","社区图书馆正式对外开放").put("publish_time",1786677750L)
            .put("item_id_str",ID).put("group_id",Long.parseLong(ID)).put("has_image",true);
    }
    private static String sample(JSONObject...rows)throws Exception{
        JSONArray list=new JSONArray();
        for(JSONObject r:rows)list.put(new JSONObject().put("content",r.toString()));
        return new JSONObject().put("message","success").put("data",list).toString();
    }
    @Test public void exactLongIdAndPublisherAreRequired() throws Exception {
        List<Story> ok=Headlines.parse(NAME,sample(row(),row()));
        assertEquals(1,ok.size());Story item=ok.get(0);
        assertTrue(Headlines.full(item));assertFalse(Paper.hot(item));
        assertEquals("https://www.toutiao.com/article/"+ID+"/",item.url);
        assertEquals("",item.image);
        assertTrue(Headlines.parse(NAME,sample(
            row().put("user_info",author().put("user_id",1234)),
            row().put("user_info",author().put("name","新闻")),
            row().put("user_info",author().put("user_verified",false)),
            row().put("source","某资讯"),row().put("group_id",42))).isEmpty());
        assertThrows(IOException.class,()->Headlines.parse("未认证账号",sample(row())));
    }
    @Test public void skipPromotionsVideosAndSensationalPosts()throws Exception{
        for(String key:new String[]{"is_ad","is_promotion","is_paid","is_pay","is_rumor","is_live","has_video","ban_status"})
            assertTrue(key,Headlines.parse(NAME,sample(row().put(key,1))).isEmpty());
        assertTrue(Headlines.parse(NAME,sample(row().put("label","赞助"),
            row().put("cell_type",23),row().put("group_source",12),row().put("title","劲爆！豪门恩怨引发骂战"),
            row().put("title","直播丨社区图书馆开馆"))).isEmpty());
        JSONObject root=new JSONObject(sample(row()));
        root.getJSONArray("data").getJSONObject(0).put("is_ad",true);
        assertTrue(Headlines.parse(NAME,root.toString()).isEmpty());
    }
    @Test public void rejectFailedOrAmbiguousEndpoints()throws Exception{
        assertThrows(IOException.class,()->Headlines.parse(NAME,"{}"));
        assertFalse(Headlines.full(new Story("标题",NAME,"","https://www.toutiao.com/article/"+ID+"/?to=ad")));
        assertFalse(Headlines.full(new Story("标题",NAME,"","https://www.toutiao.com.invalid/article/"+ID+"/")));
    }
}
