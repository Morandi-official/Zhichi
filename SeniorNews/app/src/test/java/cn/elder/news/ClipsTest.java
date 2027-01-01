package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.IOException;
import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.*;

/** Synthetic fixtures. No address used here is requested or a usable CDN signature. */
public class ClipsTest {
    private static final String SOURCE="央视新闻", GID="7234567890123456789";
    private static final String VID="v1234567890123456789012345678901";
    private static final String URI="tos-cn-i-dy/abcdef0123456789abcdef0123456789";
    private static final String COVER="https://p3-sign.toutiaoimg.com/"+URI
            +"~tplv-tt-svzoom-v3:1280:720.jpeg?_iz=3710&bid=16&from=shortvideo.profile_video&gid="+GID
            +"&lk3s=example&x-expires=1893456000&x-signature=dummyExampleOnly1234%3D";
    private static final String STREAM="https://v26-cha.toutiaovod.com/00000000000000000000000000000000/"
            +"00000000/video/tos/cn/tos-cn-ve-31/syntheticTestFixtureWithNoValidSignature/"
            +"?a=13&ch=101&cr=0&dr=0&lr=test&net=0&cd=0%7C0&cv=1&br=100&bt=100&cs=0&ds=0"
            +"&ft=dummy&mime_type=video_mp4&qs=0&rc=example%3D&btag=demo&dy_q=123&feature_id=dummy&l=demo";
    private static final String BACKUP=STREAM.replace("v26-cha","v3-cha");
    private static long now(){return System.currentTimeMillis()/1000;}

    private JSONObject sample() throws Exception {
        JSONObject author=new JSONObject().put("name",SOURCE).put("user_id",4492956276L)
                .put("user_verified",true).put("verified_content","中央广播电视总台央视新闻官方账号");
        JSONObject quality=new JSONObject().put("definition","480p").put("codec_type","h264")
                .put("vtype","mp4").put("size",2345678).put("url_expire",now()+3600)
                .put("play_url_list",new JSONArray().put(STREAM).put(BACKUP));
        JSONObject video=new JSONObject().put("duration",45).put("video_id",VID)
                .put("origin_cover",new JSONObject().put("uri",URI))
                .put("play_addr",new JSONObject().put("uri",VID))
                .put("play_addr_list",new JSONArray().put(quality));
        JSONObject cover=new JSONObject().put("url",COVER).put("uri",URI).put("width",660).put("height",373);
        return new JSONObject().put("cell_type",0).put("has_video",true).put("article_type",2)
                .put("video_source","ugc_video").put("source",SOURCE).put("user_info",author)
                .put("title","地铁新线开通，社区出行更便利 #媒体原创").put("publish_time",now()-60)
                .put("group_id",Long.parseLong(GID)).put("item_id",Long.parseLong(GID))
                .put("video_duration",45).put("video_id",VID).put("video",video)
                .put("large_image_list",new JSONArray().put(cover));
    }

    private static JSONObject quality(JSONObject row)throws Exception{
        return row.getJSONObject("video").getJSONArray("play_addr_list").getJSONObject(0);
    }
    private static JSONObject cover(JSONObject row)throws Exception{
        return row.getJSONArray("large_image_list").getJSONObject(0);
    }
    private static String wrap(JSONArray cards)throws Exception{
        return new JSONObject().put("message","success").put("data",cards).toString();
    }
    private static List<Clips.Clip> parse(JSONObject row)throws Exception{
        return Clips.parse(SOURCE,wrap(new JSONArray().put(new JSONObject().put("content",row.toString()))));
    }

    @Test public void preservesLargeIdsSelectsOnly480pAndKeepsAddressesSeparate() throws Exception {
        JSONObject row=sample().put("abstract","车站新增无障碍电梯。");
        Clips.Clip clip=parse(row).get(0);
        assertTrue(Clips.DESKS.size()>20);
        assertEquals("https://www.toutiao.com/video/"+GID+"/",clip.story.url);
        assertTrue(Clips.video(clip.story));
        assertEquals(SOURCE,clip.story.source);
        assertEquals("地铁新线开通，社区出行更便利",clip.story.title);
        assertEquals("车站新增无障碍电梯。",clip.description);
        assertEquals(COVER,clip.story.image);
        assertEquals(VID,clip.videoId);
        assertEquals(45,clip.seconds);
        assertEquals(Arrays.asList(STREAM,BACKUP),clip.urls);
        assertEquals(quality(row).getLong("url_expire"),clip.expires);
        assertThrows(UnsupportedOperationException.class,()->clip.urls.clear());
        assertEquals("",parse(sample()).get(0).description);
        assertFalse(Clips.video(new Story("标题",SOURCE,"",clip.story.url+"?next=x")));
    }

    @Test public void rejectsSpoofedAccountsAndCrossCardIds() throws Exception {
        JSONObject row=sample();
        row.getJSONObject("user_info").put("user_verified",false);
        assertTrue(parse(row).isEmpty());
        row=sample();
        row.getJSONObject("user_info").put("user_id",66666666);
        assertTrue(parse(row).isEmpty());
        row=sample();
        row.getJSONObject("user_info").put("verified_content","某企业官方账号");
        assertTrue(parse(row).isEmpty());
        assertTrue(parse(sample().put("source","其他账号")).isEmpty());
        assertTrue(parse(sample().put("item_id",7234567890123456790L)).isEmpty());
        assertTrue(parse(sample().put("cell_type",32)).isEmpty());
        assertTrue(parse(sample().put("has_video",false)).isEmpty());
        assertTrue(parse(sample().put("video_id",VID.replace('1','5'))).isEmpty());
        row=sample();
        row.getJSONObject("video").getJSONObject("play_addr").put("uri","other");
        assertTrue(parse(row).isEmpty());
        assertThrows(IOException.class,()->Clips.fetch("未认证个人"));
    }

    @Test public void rejectsPromotionsEvenWithoutAnAdFlag() throws Exception {
        for(String title:new String[]{"五粮液丁未羊年生肖酒，敬一路同行人","23年科研沉淀，国货去屑科研新成果",
                "脱发的原因终于揭开，国货科研实力派！#韩束防脱洗发水","湖北移动，连接每一份牵挂",
                "保健品推荐，扫 码领券","音乐微电影《好日子》","扫码二维码参与抽奖","养老金暴涨在即",
                "全网彻底炸锅","某产品，点击链接购买","限 时 秒 杀抢购","点击头像看直播带货"}){
            assertTrue(title,parse(sample().put("title",title)).isEmpty());
        }
        for(String key:new String[]{"is_ad","raw_ad_data","ad_id","is_paid","need_pay","is_rumor",
                "is_promotion","product_info","is_live","is_sponsored","commerce_info"}){
            assertTrue(key,parse(sample().put(key,1)).isEmpty());
        }
        assertTrue(parse(sample().put("abstract","转发私信领取优惠券")).isEmpty());
        JSONObject row=sample();
        quality(row).put("is_ad",1);
        assertTrue(parse(row).isEmpty());
        assertTrue(Clips.parse(SOURCE,wrap(new JSONArray().put(
                new JSONObject().put("is_ad",1).put("content",sample())))).isEmpty());
    }

    @Test public void boundsTimeSizeAndCodecAndSkipsExpiredAlerts() throws Exception {
        for(int length:new int[]{0,5,901,3600}){
            JSONObject row=sample().put("video_duration",length);
            row.getJSONObject("video").put("duration",length);
            assertTrue(parse(row).isEmpty());
        }
        assertTrue(parse(sample().put("publish_time",now()-9*86400L)).isEmpty());
        assertTrue(parse(sample().put("title","明日寒潮降温预警").put("publish_time",now()-2*86400L)).isEmpty());
        for(Object[] change:new Object[][]{{"definition","720p"},{"vtype","m3u8"},{"codec_type","hevc"},
                {"size",100*1024*1024},{"url_expire",now()-1},{"size",0}}){
            JSONObject row=sample();
            quality(row).put((String)change[0],change[1]);
            assertTrue(parse(row).isEmpty());
        }
    }

    @Test public void requiresSameCoverAndBlocksTrackingOrUntrustedHosts() throws Exception {
        assertTrue(Clips.videoUrl(STREAM));
        assertTrue(Clips.videoUrl(BACKUP));
        assertFalse(Clips.videoUrl(null));
        for(String url:new String[]{STREAM.replace("https","http"),STREAM.replace(".com/",".com.evil.example/"),
                STREAM.replace("video_mp4","video_m3u8"),STREAM+"&redirect=123",STREAM+"#other",
                STREAM.replace("v26-cha","user@v26-cha"),STREAM.replace("/tos/","/../")}){
            assertFalse(Clips.videoUrl(url));
        }
        JSONObject row=sample();
        quality(row).put("play_url_list",new JSONArray().put("http://example.org").put(BACKUP));
        assertEquals(Arrays.asList(BACKUP),parse(row).get(0).urls);
        assertTrue(Clips.imageUrl(COVER));
        assertFalse(Clips.imageUrl(COVER+"&tracking=1"));
        assertFalse(Clips.imageUrl(COVER.replace("p3-sign.","external.")));
        for(Object[] change:new Object[][]{{"url",COVER.replace(GID,"7234567890123456799")},
                {"uri","unrelated"},{"width",1},{"alt","关注二维码"},{"is_ad",true},{"tracking_url","test"}}){
            row=sample();
            cover(row).put((String)change[0],change[1]);
            assertEquals("",parse(row).get(0).story.image);
        }
    }

    @Test public void malformedCardsAndDuplicatesDoNotBreakTheFeed() throws Exception {
        JSONObject card=new JSONObject().put("content",sample().toString());
        String data=wrap(new JSONArray().put("junk").put(new JSONObject().put("content","invalid")).put(card).put(card));
        assertEquals(1,Clips.parse(SOURCE,data).size());
        assertThrows(IOException.class,()->Clips.parse(SOURCE,"malformed"));
        assertThrows(IOException.class,()->Clips.parse(SOURCE,"{\"message\":\"error\"}"));
    }

    @Test public void contributorTimelineIsBoundToBothIdAndName()throws Exception{
        Story owner=new Story("村里的竹编师傅","东村小满","","other","","123456789");
        JSONObject author=new JSONObject().put("name",owner.source).put("user_id",owner.authorId);
        JSONObject row=sample().put("source",owner.source).put("user_info",author);
        JSONArray cards=new JSONArray().put(new JSONObject().put("content",row));
        Clips.Clip clip=Clips.parseCreator(owner,wrap(cards)).get(0);
        assertEquals("creator",clip.channel);
        assertEquals(owner.authorId,clip.story.authorId);
        assertTrue(VideoFeed.eligible(clip,new Screening("")));
        assertTrue(Clips.parse(SOURCE,wrap(cards)).isEmpty());
        author.put("user_id","999999999");
        assertTrue(Clips.parseCreator(owner,wrap(cards)).isEmpty());
        author.put("user_id",owner.authorId).put("name","另一个作者");
        assertTrue(Clips.parseCreator(owner,wrap(cards)).isEmpty());
        author.put("name",owner.source);
        row.getJSONObject("video").put("need_login",true);
        assertTrue(Clips.parseCreator(owner,wrap(cards)).isEmpty());
        Story desk=new Story("新闻",SOURCE,"","","",Clips.DESKS.get(SOURCE));
        assertThrows(IOException.class,()->Clips.parseCreator(desk,wrap(cards)));
    }
}
