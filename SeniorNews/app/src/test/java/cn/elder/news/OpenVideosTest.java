package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.io.IOException;
import java.util.Arrays;
import java.util.List;

import static org.junit.Assert.*;

/** Synthetic public feed fixtures only. All CDN parameters are non-working dummy values. */
public class OpenVideosTest {
    private static final long GID=7234567890123456789L,UID=1234567890123456L;
    private static final String VID="v1234567890123456789012345678901";
    private static final String URI="tos-cn-p-0015c000-ce/abcdef0123456789abcdef0123456789";
    private static final String COVER="https://p11-sign.toutiaoimg.com/"+URI
            +"~tplv-tt-cs0-enhance720p-v2:960:540.jpg?_iz=31127&bid=16&from=ttvideo.video&gid="+GID
            +"&lk3s=example&x-expires=1893456000&x-signature=dummyExampleOnly1234%3D";
    private static final String STREAM="https://v26.toutiaovod.com/00000000000000000000000000000000/"
            +"00000000/video/tos/cn/tos-cn-ve-15c000-ce/syntheticTestFixtureWithNoValidSignature/"
            +"?a=13&ch=101&cr=0&dr=0&er=0&lr=test&net=0&cd=0%7C0&cv=1&br=100&bt=100&cs=0&ds=0"
            +"&ft=dummy&mime_type=video_mp4&qs=0&rc=example%3D&btag=demo&cdn_type=1&dy_q=123"
            +"&feature_id=dummy&l=demo&pdp=online_xy&pwid=1&req_cdn_type=r";
    private static final String BACKUP=STREAM.replace("v26.toutiaovod","v3.itoutiaovod");
    private static long now(){return System.currentTimeMillis()/1000;}

    private JSONObject sample(boolean shortForm)throws Exception{
        JSONObject base=new JSONObject().put("groupID",GID).put("gidStr",Long.toString(GID))
                .put("itemStatus",20).put("visibilityLevel",69).put("publishTime",now()-60)
                .put("title","乡村手艺人展示竹编工序 #乡间见闻").put("abstractText","手工竹编");
        JSONObject user=new JSONObject().put("name","邻家阿姨").put("userID",UID).put("userVerified",false);
        JSONObject image=new JSONObject().put("url",COVER).put("uri",URI).put("width",960).put("height",540);
        JSONObject video=new JSONObject().put("videoID",VID).put("videoDuration",42);
        if(shortForm){
            JSONObject q=new JSONObject().put("vType","mp4").put("codecType","h264")
                    .put("definition","540p").put("size",2842343).put("urlExpire",String.valueOf(now()+3600))
                    .put("playUrlList",new JSONArray().put(STREAM).put(BACKUP));
            video.put("playAddr",new JSONObject().put("uri",VID)).put("playAddrList",new JSONArray().put(q));
        }else{
            base.put("articleSource","邻家阿姨");
            JSONObject meta=new JSONObject().put("definition","480p").put("vtype","mp4")
                    .put("size",2480834).put("codec_type","h264");
            JSONObject q=new JSONObject().put("video_meta",meta).put("main_url",STREAM).put("backup_url",BACKUP);
            JSONObject player=new JSONObject().put("message","success").put("status",10).put("enable_ssl",true)
                    .put("video_id",VID).put("video_duration",42.85).put("url_expire",now()+1800)
                    .put("media_type","video").put("video_list",new JSONArray().put(q));
            video.put("directPlay",true).put("videoPlayInfo",player.toString());
        }
        return new JSONObject().put("articleBase",base).put("userInfo",user).put("videoInfo",video)
                .put("cellCtrl",new JSONObject().put("cellType",shortForm?49:0))
                .put("articleClassification",new JSONObject().put("isAD",false)
                        .put("groupSource",shortForm?21:2).put("bizTag",shortForm?6:23))
                .put("containsElements",new JSONObject().put("hasVideo",true))
                .put("imageList",new JSONObject().put("firstFrameImageList",new JSONArray().put(image)));
    }

    private List<Clips.Clip> parse(JSONObject... cells)throws Exception{
        JSONArray cards=new JSONArray();
        for(JSONObject item:cells)cards.put(new JSONObject().put("assembleCell",new JSONObject().put("itemCell",item)));
        return OpenVideos.parse("video",new JSONObject().put("message","success").put("errno",20100)
                .put("data",cards).toString());
    }
    private JSONObject video(JSONObject item)throws Exception{return item.getJSONObject("videoInfo");}
    private JSONObject quality(JSONObject item)throws Exception{
        return video(item).getJSONArray("playAddrList").getJSONObject(0);
    }
    private JSONObject image(JSONObject item)throws Exception{
        return item.getJSONObject("imageList").getJSONArray("firstFrameImageList").getJSONObject(0);
    }

    @Test public void includesOrdinaryCreatorsAndKeepsExactIdentityAcrossFormats()throws Exception{
        for(boolean format:new boolean[]{false,true}){
            JSONObject row=sample(format);
            List<Clips.Clip> clips=parse(row,row);
            assertEquals(1,clips.size());
            Clips.Clip c=clips.get(0);
            assertEquals("video",c.channel);
            assertEquals("https://www.toutiao.com/video/"+GID+"/",c.story.url);
            assertEquals(Long.toString(UID),c.story.authorId);
            assertEquals("邻家阿姨",c.story.source);
            assertEquals("乡村手艺人展示竹编工序 乡间见闻",c.story.title);
            assertEquals("手工竹编",c.description);
            assertEquals(COVER,c.story.image);
            assertEquals(VID,c.videoId);
            assertEquals(42,c.seconds);
            assertEquals(Arrays.asList(STREAM,BACKUP),c.urls);
            assertTrue(c.expires>now());
        }
    }

    @Test public void topicsRemainOpenButRejectsHypeAndAds()throws Exception{
        for(String title:new String[]{"暑假来社区看露天电影","孩子用漫画画出贾母的模样","和家人一起玩游戏",
                "大衣哥的乡村生活VLOG","老邻居们拍了个搞笑综艺","乡间音乐课堂教学活动"}){
            JSONObject row=sample(false);
            row.getJSONObject("articleBase").put("title",title);
            assertEquals(title,1,parse(row).size());
        }
        for(String title:new String[]{"一夜暴富，躺着赚钱","经典歌曲高清MV","音乐微电影《故乡》","完整版点击链接",
                "本地特产限时抢购","中老年人扫码领券","老祖宗的偏方治好高血压","全网彻底炸锅",
                "双脚出现这三个异常，是脑梗在敲门，很多人竟不当回事",
                "#民间故事 #民间故事会 #民间故事正能量"}){
            JSONObject row=sample(false);
            row.getJSONObject("articleBase").put("title",title);
            assertTrue(title,parse(row).isEmpty());
        }
        for(String flag:new String[]{"isAD","adID","isPromotion","goodsInfo","isPaid","hasTemaiProduct",
                "isCommerce","isRumor","isLive","videoThirdMonitorURL","is_ad","raw_ad_data"}){
            assertTrue(flag,parse(sample(false).put("videoCustom",new JSONObject().put(flag,true))).isEmpty());
        }
        JSONObject row=sample(true);
        row.getJSONObject("articleClassification").put("isAD",true);
        assertTrue(parse(row).isEmpty());
    }

    @Test public void protectsAuthorGroupAndVideoIdentity()throws Exception{
        JSONObject row=sample(false);
        row.getJSONObject("articleBase").put("groupID",GID+1);
        assertTrue(parse(row).isEmpty());
        row=sample(true);
        row.getJSONObject("userInfo").put("name","央视新闻");
        assertTrue(parse(row).isEmpty());
        row=sample(false);
        row.getJSONObject("articleBase").put("articleSource","其他用户");
        assertTrue(parse(row).isEmpty());
        row=sample(true);
        video(row).getJSONObject("playAddr").put("uri","unrelated");
        assertTrue(parse(row).isEmpty());
        row=sample(false);
        video(row).put("videoID",VID.replace('1','2'));
        assertTrue(parse(row).isEmpty());
        row=sample(false);
        video(row).put("videoPlayInfo","invalid");
        assertEquals(1,parse(row,sample(true)).size());
    }

    @Test public void validatesCoverHostAndSameGroup()throws Exception{
        JSONObject row=sample(true);
        image(row).put("url",COVER.replace(Long.toString(GID),Long.toString(GID+1)));
        assertEquals("",parse(row).get(0).story.image);
        image(row).put("url",COVER).put("trackingURL","test");
        assertEquals("",parse(row).get(0).story.image);
        assertTrue(Clips.imageUrl(COVER.replace("ttvideo.video","shortvideo.topic_innerflow")));
        assertFalse(Clips.imageUrl(COVER.replace(".com/",".com.example/")));
        assertFalse(Clips.imageUrl(COVER+"&redirect=1"));
    }

    @Test public void validatesRenditionsAndSkipsExpiredAlerts()throws Exception{
        for(Object[] pair:new Object[][]{{"definition","1080p"},{"codecType","hevc"},{"vType","hls"},
                {"urlExpire",now()-1},{"size",0},{"size",1024*1024*100},{"isAD",true}}){
            JSONObject row=sample(true);
            quality(row).put((String)pair[0],pair[1]);
            assertTrue(parse(row).isEmpty());
        }
        JSONObject row=sample(true);
        row.getJSONObject("articleBase").put("title","明日停水通知").put("publishTime",now()-2*86400);
        assertTrue(parse(row).isEmpty());
        row=sample(true);
        quality(row).put("playUrlList",new JSONArray().put(STREAM.replace("https://","http://")).put(BACKUP));
        assertEquals(Arrays.asList(BACKUP),parse(row).get(0).urls);
        JSONObject p=new JSONObject(quality(row).toString()).put("definition","480p")
                .put("playUrlList",new JSONArray().put(STREAM));
        video(row).getJSONArray("playAddrList").put(p);
        assertEquals(Arrays.asList(STREAM),parse(row).get(0).urls);
        assertFalse(Clips.videoUrl(STREAM.replace(".com/",".com.evil.example/")));
        assertFalse(Clips.videoUrl(STREAM+"&next=example"));
        assertFalse(Clips.videoUrl(STREAM.replace("v26.","v999.")));
    }

    @Test public void usesOnlyKnownChannels()throws Exception{
        assertTrue(OpenVideos.categories().containsAll(Arrays.asList("video","__all__","news_hot","news_sports")));
        assertThrows(IOException.class,()->OpenVideos.fetch("video&extra=evil"));
        assertThrows(IOException.class,()->OpenVideos.parse("video","{"));
        assertThrows(IOException.class,()->OpenVideos.parse("video","{\"message\":\"error\"}"));
    }

    private JSONObject legacy()throws Exception{
        JSONObject item=sample(false);
        JSONObject player=new JSONObject(video(item).getString("videoPlayInfo"));
        JSONObject q=player.getJSONArray("video_list").getJSONObject(0).getJSONObject("video_meta");
        q.put("main_url",STREAM.replace("&lr=test","")).put("backup_url_1",BACKUP)
                .put("encrypt",false).put("url_expire",now()+1800);
        player.remove("video_id");
        player.remove("url_expire");
        player.put("video_list",new JSONObject().put("video_1",q));
        JSONObject details=new JSONObject().put("video_id",VID).put("direct_play",1)
                .put("detail_video_large_image",image(item));
        item.put("articleBase",new JSONObject().put("gidStr",Long.toString(GID)).put("itemStatus",20))
                .put("videoInfo",new JSONObject());
        item.remove("imageList");
        item.remove("containsElements");
        return new JSONObject().put("cell_type",0).put("has_video",true).put("article_type",0)
                .put("group_source",2).put("itemCell",item).put("group_id",GID).put("item_id",GID)
                .put("item_id_str",String.valueOf(GID)).put("visibility_level",69)
                .put("display_url","https://toutiao.com/group/"+GID+"/").put("source","邻家阿姨")
                .put("user_info",new JSONObject().put("name","邻家阿姨").put("user_id",UID))
                .put("video_detail_info",details).put("video_id",VID).put("video_duration",42)
                .put("title","集市上老师傅在编竹篮").put("publish_time",now()-60)
                .put("video_play_info",player);
    }
    private static List<Clips.Clip> legacyParse(JSONObject row)throws Exception{
        JSONObject card=new JSONObject().put("content",row.toString());
        return OpenVideos.parse("video",new JSONObject().put("message","success")
                .put("data",new JSONArray().put(card)).toString());
    }
    @Test public void legacyObjectRenditionsMapToTheSameClipFormat()throws Exception{
        JSONObject row=legacy();
        row.put("video_play_info",row.getJSONObject("video_play_info").toString());
        Clips.Clip c=legacyParse(row).get(0);
        assertEquals("集市上老师傅在编竹篮",c.story.title);
        assertEquals(Long.toString(UID),c.story.authorId);
        assertEquals(VID,c.videoId);
        assertEquals("video",c.channel);
        assertEquals(COVER,c.story.image);
        assertEquals(Arrays.asList(STREAM.replace("&lr=test",""),BACKUP),c.urls);
        assertTrue(c.expires>now());
    }
    @Test public void refusesMismatchedLegacyMetadataAndUnsafeRenditions()throws Exception{
        assertTrue(legacyParse(legacy().put("group_id",GID+1)).isEmpty());
        assertTrue(legacyParse(legacy().put("is_ad",true)).isEmpty());
        assertTrue(legacyParse(legacy().put("title","私信领取优惠券")).isEmpty());
        JSONObject row=legacy();
        row.remove("video_play_info");
        assertTrue(legacyParse(row).isEmpty());
        row=legacy();
        row.getJSONObject("user_info").put("user_id",UID+1);
        assertTrue(legacyParse(row).isEmpty());
        row=legacy();
        row.getJSONObject("video_detail_info").put("video_id","unrelated");
        assertTrue(legacyParse(row).isEmpty());
        for(Object[] pair:new Object[][]{{"encrypt",true},{"encryption_method","protected"},
                {"url_expire",now()-1},{"codec_type","hevc"},{"is_ad",true}}){
            row=legacy();
            row.getJSONObject("video_play_info").getJSONObject("video_list")
                    .getJSONObject("video_1").put((String)pair[0],pair[1]);
            assertTrue(legacyParse(row).isEmpty());
        }
    }
    @Test public void modernMetadataAlwaysTakesPrecedenceOverLegacyContent()throws Exception{
        JSONObject card=new JSONObject().put("content",legacy().toString())
                .put("assembleCell",new JSONObject().put("itemCell",sample(false).put("isAD",true)));
        String json=new JSONObject().put("message","success").put("data",new JSONArray().put(card)).toString();
        assertTrue(OpenVideos.parse("video",json).isEmpty());
    }

    @Test public void neverUseLoginOnlyOrPreviewVideos()throws Exception{
        for(boolean shortForm:new boolean[]{false,true}){
            JSONObject open=sample(shortForm).put("needLogin",false);
            assertEquals(1,parse(open).size());
            for(String key:new String[]{"needLogin","need_login","is_trial","isPreview","paywall"}){
                JSONObject row=sample(shortForm);
                row.getJSONObject("articleBase").put(key,true);
                assertTrue(key,parse(row).isEmpty());
                row=sample(shortForm);
                video(row).put(key,1);
                assertTrue(key,parse(row).isEmpty());
                assertTrue(key,parse(sample(shortForm).put(key,1)).isEmpty());
            }
        }
    }
}
