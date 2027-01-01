package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import java.io.IOException;
import java.util.List;
import static org.junit.Assert.*;

public class PublicFeedTest {
    private static final String NAME="乡里手艺人", TITLE="我在家乡记录竹编师傅修补旧竹椅";
    private static final String GID="7724291005565993507", UID="3493628530132219", MID="1866774865801227";
    private static final long NOW=1798545600L;
    private static final String BODY="清晨，我带着一把用了二十多年的旧竹椅，沿着河边石板路走到村口的竹器铺。"
            +"师傅先把干裂的竹篾拆下来，重新选取长短合适的竹片，浸水后削到厚薄均匀。"
            +"他教孩子们顺着竹子的纹理慢慢编织，收口时再仔细打磨一遍。几位老人坐在树下，讲起从前赶集的故事。";

    private static JSONObject cell()throws Exception{
        JSONObject base=new JSONObject().put("gidStr",GID).put("groupID",Long.parseLong(GID)).put("title",TITLE)
                .put("articleSource",NAME).put("publishTime",NOW-600).put("itemStatus",20);
        JSONObject user=new JSONObject().put("name",NAME).put("userID",Long.parseLong(UID)).put("userVerified",0);
        return new JSONObject().put("articleBase",base).put("userInfo",user)
                .put("cellCtrl",new JSONObject().put("cellType",0))
                .put("articleClassification",new JSONObject().put("groupSource",2).put("bizTag",22).put("bizID",10))
                .put("containsElements",new JSONObject().put("hasVideo",false));
    }
    private static JSONObject card(JSONObject c)throws Exception{
        return new JSONObject().put("dataType",1).put("assembleCell",new JSONObject().put("itemCell",c));
    }
    private static String response(JSONObject... rows)throws Exception{
        JSONArray data=new JSONArray();
        for(JSONObject row:rows)data.put(row);
        return new JSONObject().put("message","success").put("errno",20100).put("data",data).toString();
    }
    private static List<Story> parse(JSONObject c)throws Exception{
        return PublicFeed.parse("news_hot",response(card(c)),NOW);
    }
    private static JSONObject details()throws Exception{
        JSONObject author=new JSONObject().put("screen_name",NAME).put("id",Long.parseLong(MID));
        return new JSONObject().put("title",TITLE).put("source",NAME).put("gid",GID)
                .put("media_user",author).put("creator_uid",Long.parseLong(UID)).put("media_id",MID)
                .put("group_source",2).put("biz_tag","图文").put("is_pgc_article",true)
                .put("content","<p>"+BODY+"</p>");
    }
    private static String detail(JSONObject data)throws Exception{
        return new JSONObject().put("success",true).put("data",data).toString();
    }

    @Test public void ordinaryAuthorWithoutBadgeCanPublishAFullArticle()throws Exception{
        List<Story> rows=PublicFeed.parse("recommend",response(new JSONObject(),card(cell()),card(cell())),NOW);
        assertEquals(1,rows.size());
        Story s=rows.get(0);
        assertEquals(NAME,s.source);assertEquals(TITLE,s.title);assertEquals(UID,s.authorId);
        assertEquals("https://www.toutiao.com/article/"+GID+"/",s.url);
        assertEquals(BODY,LongRead.parse(s,detail(details())).text);
        // An old, unbound cache entry is not evidence of the author's public UID.
        Story unbound=new Story(TITLE,NAME,s.date,s.url);
        assertThrows(IOException.class,()->LongRead.parse(unbound,detail(details())));
    }
    @Test public void bindingSurvivesSeparateMediaAndCreatorIds()throws Exception{
        Story s=parse(cell()).get(0);
        for(String key:new String[]{"creator_uid","media_id","source","gid","title"}){
            JSONObject d=details().put(key,"5555555555");
            assertThrows(key,IOException.class,()->LongRead.parse(s,detail(d)));
        }
        for(String key:new String[]{"screen_name","id"}){
            JSONObject d=details();d.getJSONObject("media_user").put(key,"5555555");
            assertThrows(key,IOException.class,()->LongRead.parse(s,detail(d)));
        }
        for(String key:new String[]{"is_ad","is_rumor","need_pay","is_partial","is_private"}){
            assertThrows(key,IOException.class,()->LongRead.parse(s,detail(details().put(key,true))));
        }
    }
    @Test public void noSpoofedInstitutionOrConflictingCardIdentity()throws Exception{
        for(String name:new String[]{"央 视 新 闻","人民日报官方","国务院","头条辟谣","某市医保局"}){
            JSONObject c=cell();
            c.getJSONObject("articleBase").put("articleSource",name);
            c.getJSONObject("userInfo").put("name",name);
            assertTrue(name,parse(c).isEmpty());
        }
        JSONObject c=cell();c.getJSONObject("articleBase").put("groupID",12345L);
        assertTrue(parse(c).isEmpty());
        c=cell();c.getJSONObject("userInfo").put("name","另一位作者");
        assertTrue(parse(c).isEmpty());
        c=cell();c.getJSONObject("userInfo").put("userID","4492956276");
        assertTrue(parse(c).isEmpty());
    }
    @Test public void excludeAdsVideosOldPaidAndRiskyRecommendations()throws Exception{
        for(String key:new String[]{"isAd","isPaid","isRumor","adInfo","isPreview","needLogin","promotionInfo"}){
            assertTrue(key,parse(cell().put(key,1)).isEmpty());
        }
        JSONObject c=cell();c.getJSONObject("userInfo").put("banStatus",1);
        assertTrue(parse(c).isEmpty());
        c=cell();c.getJSONObject("containsElements").put("hasVideo",true);
        assertTrue(parse(c).isEmpty());
        c=cell();c.getJSONObject("articleClassification").put("bizTag",23);
        assertTrue(parse(c).isEmpty());
        c=cell();c.getJSONObject("articleBase").put("publishTime",NOW-8*86400L);
        assertTrue(parse(c).isEmpty());
        for(String t:new String[]{"惊天内幕！错过后悔","【广告】现金活动","我给你免费荐股，跟我买入","医生不会告诉你的养生秘籍","人社新规！每人领取养老金","花生被点名了！前列腺病人吃它就能好","退休金提前发？每人新领一千元"}){
            c=cell();c.getJSONObject("articleBase").put("title",t);
            assertTrue(t,parse(c).isEmpty());
        }
    }
    private static JSONObject legacy()throws Exception{
        JSONObject author=new JSONObject().put("name",NAME).put("user_id",UID);
        return new JSONObject().put("cell_type",0).put("group_source",2).put("source",NAME)
                .put("title",TITLE).put("user_info",author).put("group_id_str",GID)
                .put("group_id",Long.parseLong(GID)).put("item_id",Long.parseLong(GID))
                .put("url","https://example.org/sponsor").put("publish_time",NOW-1800);
    }
    private static JSONObject envelope(JSONObject row)throws Exception{
        return new JSONObject().put("code","").put("content",row.toString());
    }
    @Test public void legacyCardsWorkAcrossOpenCategoriesAndDeduplicateAgainstModernCards()throws Exception{
        JSONObject mirror=cell();
        mirror.getJSONObject("articleBase").remove("groupID");
        mirror.getJSONObject("articleBase").remove("articleSource");
        mirror.getJSONObject("articleClassification").put("bizID",11);
        JSONObject row=legacy().put("itemCell",mirror).put("media_info",new JSONObject().put("user_id",UID)
                .put("name",NAME)).put("raw_ad_data",JSONObject.NULL);
        for(String category:PublicFeed.categories()){
            List<Story> stories=PublicFeed.parse(category,response(new JSONObject().put("content","bad"),
                    envelope(row),card(cell())),NOW);
            assertEquals(category,1,stories.size());
            assertEquals(UID,stories.get(0).authorId);
            assertEquals(BODY,LongRead.parse(stories.get(0),detail(details())).text);
        }
        row.remove("group_id_str");
        row.put("item_id_str",GID);
        assertEquals(1,PublicFeed.parse("recommend",response(envelope(row)),NOW).size());
    }
    @Test public void legacyAdsVideosSpoofsAndMixedEnvelopesStayOut()throws Exception{
        for(String key:new String[]{"is_ad","is_paid","raw_ad_data","is_sponsored","has_video",
                "video_play_info","video_id","is_partial","need_login","is_blocked","is_private","is_risk"}){
            assertTrue(key,PublicFeed.parse("recommend",response(envelope(legacy().put(key,1))),NOW).isEmpty());
        }
        JSONObject bad=cell();
        bad.getJSONObject("userInfo").put("userID","998877");
        JSONObject mixed=card(cell()).put("content",legacy().toString());
        for(JSONObject row:new JSONObject[]{legacy().put("item_id_str","12345"),legacy().put("group_id",1),
                legacy().put("cell_type",32),legacy().put("itemCell",bad),
                legacy().put("media_info",new JSONObject().put("name","另一位作者")),
                legacy().put("optional_data",new JSONObject().put("is_promotion",1)),
                legacy().put("title","12月29日福彩3D26349期：本期看好偶数号码回暖爆发"),
                legacy().put("title","农民退休不等于高枕无忧！明年起，六十五岁老人要提前备好三道关")}){
            assertTrue(row.toString(),PublicFeed.parse("news_hot",response(envelope(row)),NOW).isEmpty());
        }
        assertTrue(PublicFeed.parse("recommend",response(mixed,envelope(legacy()).put("is_ad",1)),NOW).isEmpty());
    }
    @Test public void openTimelineIsFilteredWithoutUsingExternalLinks()throws Exception{
        JSONObject row=legacy();
        JSONObject slot=new JSONObject().put("content",row.toString());
        Story s=PublicFeed.parse("dynamic",response(slot),NOW).get(0);
        assertEquals(UID,s.authorId);assertEquals("https://www.toutiao.com/article/"+GID+"/",s.url);
        slot.put("content",row.put("is_ad",1).toString());
        assertTrue(PublicFeed.parse("dynamic",response(slot),NOW).isEmpty());
        assertThrows(IOException.class,()->PublicFeed.fetch("news_hot&redirect=elsewhere"));
        assertThrows(IOException.class,()->PublicFeed.parse("recommend","{}",NOW));
    }

    @Test public void rotateUniquePublicAuthorsAndOnlyAcceptTheirOwnOtherArticles()throws Exception{
        Story owner=new Story("田里的故事",NAME,"","other","",UID);
        Story second=new Story("乡里新鲜事","北村小何","","","","123456");
        Story invalid=new Story("消息",NAME,"","","","1234&track=1");
        Story desk=new Story("消息","央视新闻","","","",Clips.DESKS.get("央视新闻"));
        List<Story> seeds=java.util.Arrays.asList(invalid,owner,desk,owner,second);
        assertSame(owner,PublicFeed.pickCreator(seeds,0));
        assertSame(second,PublicFeed.pickCreator(seeds,1));
        assertSame(owner,PublicFeed.pickCreator(seeds,2));
        assertThrows(IOException.class,()->PublicFeed.creatorArticles(invalid,"",NOW));
        JSONObject article=cell();
        String response=response(card(article));
        List<Story> others=PublicFeed.creatorArticles(owner,response,NOW);
        assertEquals(1,others.size());
        assertTrue(PublicFeed.creatorArticles(others.get(0),response,NOW).isEmpty());
        article.getJSONObject("userInfo").put("userID",second.authorId);
        assertTrue(PublicFeed.creatorArticles(owner,response(card(article)),NOW).isEmpty());
        assertTrue(PublicFeed.creatorArticles(second,response(card(article)),NOW).isEmpty());
        assertTrue(PublicFeed.creatorArticles(owner,response(card(cell().put("needLogin",1))),NOW).isEmpty());
    }
}
