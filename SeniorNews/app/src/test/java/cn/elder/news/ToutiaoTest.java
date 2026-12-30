package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

import static org.junit.Assert.*;

public class ToutiaoTest {
    private static final String TITLE="沿江步道周末恢复开放";
    private static final String STORY="沿江步道周末起恢复开放，沿途增设了休息长椅和无障碍通道。";
    private static final String EXTRA="建议市民错峰出行，注意脚下安全。";
    private static JSONObject user(String name,String institution)throws Exception{
        return new JSONObject().put("name",name).put("user_verified",1)
                .put("verified_content",institution+"官方账号");
    }
    private static JSONObject video(String name,String text)throws Exception{
        return new JSONObject().put("cell_type",49)
            .put("raw_data",new JSONObject().put("user",new JSONObject().put("info",user(name,name)))
                .put("title",text));
    }
    private static JSONObject post(JSONObject author,String text)throws Exception{
        return new JSONObject().put("cell_type",32).put("user",author).put("content",text);
    }
    private static String response(JSONObject... cards)throws Exception{
        JSONArray a=new JSONArray();
        for(JSONObject card:cards)a.put(new JSONObject().put("content",card.toString()));
        return new JSONObject().put("message","success").put("errno",20100).put("data",a).toString();
    }
    private static String parse(JSONObject... cards)throws Exception{
        return Toutiao.parse(TITLE,response(cards));
    }

    @Test public void distinguishesCaptionPostAndExcerpt()throws Exception{
        assertEquals("新华网  ·  视频配文\n"+STORY,
                parse(video("新华网","#媒体原创 "+STORY+" #步道 #出行")));
        assertEquals("央视新闻  ·  微头条\n"+STORY+"\n"+EXTRA,
                parse(post(user("央视新闻","央视新闻"),STORY+"\n"+EXTRA)));
        JSONObject article=new JSONObject().put("cell_type",0).put("title",TITLE)
                .put("abstract",STORY).put("user_info",user("人民日报","人民日报").put("user_verified",true))
                .put("url","http://example.org/do-not-open");
        assertEquals("人民日报  ·  文章摘要\n"+STORY,parse(article));
    }

    @Test public void requiresExplicitVerifiedMediaAndRejectsNamesakes()throws Exception{
        assertEquals("",parse(post(user("新华网","新华网").put("user_verified",0),STORY),
                post(user("人民日报","模仿人民日报"),STORY),
                post(user("某账号","商场"),STORY),
                post(user("某账号","新华社").put("verified_content","头条新锐创作者"),STORY),
                post(user("某账号","新华社").put("verified_content","医院主任医师"),STORY),
                post(user("央视新闻","央视新闻").put("ban_status",true),STORY)));
    }

    @Test public void skipsIndividualAdsAndAvoidsPartialQuotes()throws Exception{
        JSONObject ad=video("新华网",STORY);
        ad.getJSONObject("raw_data").put("is_ad",1);
        assertEquals("",parse(ad,post(user("央视新闻","央视新闻"),STORY).put("raw_ad_data",new JSONObject()),
                video("光明网",STORY+"点我购买"),video("央视网",STORY+"赞助商广告，点击领券"),
                video("央广网",STORY+"立即下单立减三百元"),video("人民日报",STORY+"评论区留言送好礼"),
                video("封面新闻",STORY+"包治百病"),video("人民网",STORY+"躺赚高额回报"),
                video("三沙卫视",STORY+" https://example.org/"),
                video("红星新闻",STORY+"详情请看…")));
        assertEquals("央视新闻  ·  视频配文\n"+STORY,parse(ad,video("央视新闻",STORY)));
        assertEquals("",Toutiao.parse("一招根治高血压",response(video("新华网",STORY+"一招根治高血压"))));
    }

    @Test public void limitsDuplicatesAndAvoidsAdjacentTopics()throws Exception{
        assertEquals("",parse(video("新华网","气象部门今日发布强对流天气预警，请市民注意高空坠物。")));
        assertEquals("",parse(video("新华网","在沿江一带预计将有较强降雨，水库水位上涨，市民要注意防汛。")));
        assertEquals("",Toutiao.parse("外交部：敦促相关各方保持克制",
                response(video("央视网","外交部：中方将加强与非洲的基础设施协作并深化贸易往来。"))));
        String result=parse(video("人民网",STORY),video("今日头条",STORY),
                video("人民网",STORY+EXTRA),video("新华社",STORY+EXTRA),
                video("新华网",STORY),video("光明网","沿江步道无障碍改造基本完成，沿线还增加了四处服务站。"),
                video("红星新闻","本周起，沿江步道的公交站点陆续启用，出行更加方便。"),
                video("人民日报","沿江步道沿线的公交路线调整为每十分钟一班，票价不变。"));
        assertEquals(3,result.split("\n\n").length);
        assertTrue(result.contains("沿江步道"));
    }

    @Test public void malformedAndEmptyAreDifferentAndUrlIsBounded()throws Exception{
        assertEquals("",Toutiao.parse(TITLE,response()));
        assertThrows(IOException.class,()->Toutiao.parse(TITLE,"{}"));
        assertThrows(IOException.class,()->Toutiao.parse(TITLE,"{\"errno\":500,\"data\":[]}"));
        assertThrows(IOException.class,()->Toutiao.body(new Story(TITLE,"头条热榜","","https://example.org/trending/123456/")));
        assertThrows(IOException.class,()->Toutiao.body(new Story(TITLE,"头条热榜","","https://www.toutiao.com/trending/12345/?other=1")));
    }

    // Synthetic, non-network fixtures; no real CDN access tokens in the tests.
    private static final String GROUP="123456789", URI="tos-cn-i-ezhpy3drpa/1234567890abcdef1234567890abcdef";
    private static String url(String source,String rendition) {
        return "https://p3-sign.toutiaoimg.com/"+URI+"~"+rendition+".jpeg"
            +"?_iz=3710&bid=8&from="+source+".topic_innerflow&gid="+GROUP
            +"&lk3s=01234567&x-expires=1999999999&x-signature=TESTFIXTUREONLY000000000000%3D";
    }
    private static JSONObject photo(String src)throws Exception{
        return new JSONObject().put("uri",URI).put("width",300).put("height",196).put("url",src);
    }
    private static JSONObject withCover(String content)throws Exception{
        JSONObject v=video("新华网",content);
        JSONObject r=v.getJSONObject("raw_data").put("group_id_str",GROUP);
        r.put("video",new JSONObject().put("origin_cover",new JSONObject()
                .put("uri",URI).put("url_list",new JSONArray().put(url("shortvideo","noop")))));
        r.put("share_info",new JSONObject().put("cover_image",photo(url("shortvideo","tplv-tt-cs0:720:1280"))));
        return v;
    }
    private static JSONObject withPhoto(String content, JSONObject image)throws Exception{
        return post(user("央视新闻","央视新闻"),content).put("thread_id_str",GROUP)
                .put("thumb_image_list",new JSONArray().put(image));
    }
    private static JSONObject excerpt()throws Exception {
        return new JSONObject().put("cell_type",0).put("title",TITLE).put("abstract",STORY)
                .put("user_info",user("人民日报","人民日报")).put("item_id_str",GROUP)
                .put("middle_image",photo(url("article","300x196_cs")));
    }

    @Test public void selectsOneStillOnlyAfterFilteringAndDeduplicating()throws Exception {
        String frame="沿江步道即将迎来首批游客，周末早上七点起开放，夜间九点关闭。";
        String note="沿江步道开放当天，附近两条公交线路将临时增加运营车辆。";
        String image=url("post","tplv-tt-post:400:400");
        JSONObject article=excerpt(),v=withCover(frame),micro=withPhoto(note,photo(image));
        List<String> selected=new ArrayList<>();
        String with=Toutiao.parse(TITLE,response(article,v,micro),selected::add);
        assertEquals(parse(article,v,micro),with);
        assertEquals(java.util.Collections.singletonList(image),selected);
        selected.clear();
        Toutiao.parse(TITLE,response(article,v),selected::add);
        assertEquals(java.util.Collections.singletonList(url("shortvideo","tplv-tt-cs0:720:1280")),selected);
        selected.clear();
        Toutiao.parse(TITLE,response(article),selected::add);
        assertEquals(java.util.Collections.singletonList(url("article","300x196_cs")),selected);
        selected.clear();
        v.getJSONObject("raw_data").getJSONObject("share_info").getJSONObject("cover_image")
                .put("uri","tos-cn-i-other/placeholder");
        Toutiao.parse(TITLE,response(v),selected::add);
        assertEquals(java.util.Collections.singletonList(url("shortvideo","noop")),selected);

        // The post has a valid picture but is dropped as a duplicate of the longer item.
        selected.clear();
        JSONObject longer=post(user("人民日报","人民日报"),note+EXTRA);
        String result=Toutiao.parse(TITLE,response(longer,micro),selected::add);
        assertTrue(result.contains(EXTRA));
        assertTrue(selected.isEmpty());
    }

    @Test public void neverBorrowsPhotosFromExcludedCardsOrAvatarFields()throws Exception{
        JSONObject advert=withCover(STORY).put("is_ad",1);
        JSONObject unverified=withCover(STORY);
        unverified.getJSONObject("raw_data").getJSONObject("user").getJSONObject("info")
                .put("user_verified",false);
        JSONObject plain=post(user("人民日报","人民日报").put("avatar_url",url("post","noop")),STORY);
        List<String> picked=new ArrayList<>();
        assertEquals(parse(plain),Toutiao.parse(TITLE,response(advert,unverified,plain,
                withCover("各地气象部门陆续发布大风天气预警，请注意防范。")),picked::add));
        assertTrue(picked.isEmpty());
        for(JSONObject pic:new JSONObject[]{
                photo(url("post","noop")).put("is_ad",true),
                photo(url("post","noop")).put("is_qr_code",true),
                photo(url("post","noop")).put("caption","请识别二维码"),
                photo(url("post","noop")).put("type","avatar"),
                photo(url("post","noop")).put("width",1),
                photo(url("post","noop")).put("tracking_url","https://example.org/"),
                photo(url("post","noop")).put("uri","other"),
                photo(url("article","noop")),
                photo(url("post","noop").replace("gid="+GROUP,"gid=555555"))}) {
            String text=Toutiao.parse(TITLE,response(withPhoto(STORY,pic)),picked::add);
            assertTrue(text.contains(STORY));
            assertTrue(picked.isEmpty());
        }
    }

    @Test public void acceptsOnlyProviderImageRenditionsWithExpectedParameters(){
        String ok=url("post","tplv-tt-post:400:400");
        assertTrue(Toutiao.imageUrl(ok));
        for(String bad:new String[]{null,"",ok.replace("https:","http:"),
                ok.replace(".com/",".com.evil.invalid/"),ok.replace(".com/",".com@evil.invalid/"),
                ok.replace(".com/",".com:8443/"),ok.replace("tos-cn-i-ezhpy3drpa","user-avatar"),
                ok.replace("tos-cn-i-ezhpy3drpa","tos-cn-i-qrcode"),
                ok.replace("topic_innerflow","private_chat"),ok.replace(".jpeg",".html"),
                ok+"#bad",ok+"&track_id=1",ok+"&redirect=https://example.org/",
                ok.replace("x-expires","utm_source"),ok.replace("~tplv","/../~tplv")})
            assertFalse(String.valueOf(bad),Toutiao.imageUrl(bad));
    }
}
