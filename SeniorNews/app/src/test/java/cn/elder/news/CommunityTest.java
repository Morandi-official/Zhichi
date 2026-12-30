package cn.elder.news;

import java.util.*;
import org.junit.Test;
import org.json.*;
import static org.junit.Assert.*;

public class CommunityTest {
    static final long NOW=1798542450L;
    static final String ID="7712345678123456789";
    static final String TEXT="今天跟着村里的老师傅学做竹篮。先把竹子劈成细条，慢慢编成圆底，忙了一上午，终于编成一个小篮子。";
    JSONObject post()throws Exception{
        return new JSONObject().put("group_source",5).put("cell_type",32)
                .put("thread_id_str",ID).put("thread_id",ID).put("id",ID)
                .put("content",TEXT).put("publish_time",NOW-500)
                .put("user",new JSONObject().put("user_id","123456789").put("name","东村小满"));
    }
    Community.Batch read(JSONObject row)throws Exception{
        JSONObject data=new JSONObject().put("content",row.toString());
        String root=new JSONObject().put("message","success").put("data",new JSONArray().put(data)).toString();
        return Community.parse(root,"7712345678123456790",NOW);
    }
    @Test public void independentCreatorWithNoBadgeCanPublishAPost()throws Exception{
        Community.Batch batch=read(post());
        assertEquals(1,batch.posts.size());
        Story item=batch.posts.keySet().iterator().next();
        assertTrue(Community.post(item));
        assertFalse(Paper.hot(item));
        assertEquals("东村小满",item.source);
        assertEquals(TEXT,batch.posts.get(item).text);
        Story restored=Paper.decode(Paper.encode(Collections.singletonList(item))).get(0);
        assertEquals("123456789",restored.authorId);
        assertEquals("",Paper.decode("[[\"标题\",\"署名\",\"日期\",\"原文地址\",\"\"]]").get(0).authorId);
    }
    @Test public void noPaidHiddenTruncatedOrSpoofedPosts()throws Exception{
        for(String key:new String[]{"is_ad","is_promotion","is_paid","is_rumor","has_more","is_truncated","has_video","is_deleted"})
            assertTrue(key,read(post().put(key,true)).posts.isEmpty());
        assertTrue(read(post().put("id","1234")).posts.isEmpty());
        assertTrue(read(post().put("publish_time",NOW-8*86400)).posts.isEmpty());
        assertTrue(read(post().put("user",post().getJSONObject("user").put("name","央视新闻"))).posts.isEmpty());
        assertTrue(read(post().put("user",post().getJSONObject("user").put("user_id",""))).posts.isEmpty());
    }
    @Test public void screenTextAfterOrdinaryOpeningAndFilterHeadlineBait()throws Exception{
        for(String sentence:new String[]{"私 信我了解详情","优惠券已发到直播间","祖传秘方，包治百病","请扫码领福利","网传未经证实的信息","进商品橱窗"})
            assertTrue(sentence,read(post().put("content",TEXT+sentence)).posts.isEmpty());
        for(String title:new String[]{"房主要发财了","再放王炸","看到这个大家不淡定了","接下来把网友都看羡慕了","这是叛徒最可怕的地方"})
            assertTrue(title,Screening.unsuitable(title));
    }
    @Test public void mediaProfileSupplementsPublicArticlesWithoutDuplicatingThem(){
        List<Story> open=new ArrayList<>();
        for(int i=0;i<6;i++)open.add(new Story("村里的竹编课"+i,"东村小满","","a"+i));
        Story other=new Story("小镇新开老年大学","社区记者","","b");
        List<Story> result=Headlines.blend(open,Arrays.asList(other,open.get(0)));
        assertEquals(7,result.size());
        assertEquals(open.subList(0,4),result.subList(0,4));
        assertEquals(other,result.get(4));
        assertTrue(result.containsAll(open));
    }
}
