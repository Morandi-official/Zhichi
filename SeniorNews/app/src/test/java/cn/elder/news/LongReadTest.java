package cn.elder.news;

import org.json.JSONObject;
import org.junit.Test;
import java.io.IOException;

import static org.junit.Assert.*;

public class LongReadTest {
    private static final String GID = "7234567890123456789";
    private static final String URL = "https://www.toutiao.com/article/" + GID + "/";
    private static final String NAME = "人民日报";
    private static final String TITLE = "多地推出适老服务";
    private static final Story ITEM = new Story(TITLE, NAME, "", URL);
    private static final String PIC = "https://p3-sign.toutiaoimg.com/tos-cn-i-axegupay5k/"
            + "abcdef0123456789abcdef0123456789~tplv-tt-large.image?_iz=30575&lk3s=06827d14"
            + "&x-expires=1893456000&x-signature=exampleABC123xyzTEST123%2F%3D";
    private static final String PIC2 = PIC.replace("abcdef01", "bcdef012");
    private static final String BEGIN = "春日里🌱，居民在社区图书室一起挑选适合的书。";
    private static final String BODY = "各地社区增设图书阅读区，安排志愿者协助老年人查询书籍和办理借阅手续。"
            + "阅读区设有大字读物、放大镜和可调节照明设备，工作人员介绍，读者还可以预约送书上门。"
            + "社区图书室每周二至周日开放，保留线下服务窗口，并为行动不便的读者提供帮助。";
    private static final String PARA = "<p>" + BODY + "</p>";

    private static String image(String url) {
        return "<img src='" + url + "' img_width='640' img_height='400' onerror='test()'>";
    }
    private static JSONObject data(String html) throws Exception {
        JSONObject author = new JSONObject().put("screen_name", NAME).put("id", 1610946690248711L)
                .put("user_auth_info", new JSONObject().put("auth_type","5").put("auth_info", NAME+"官方账号"));
        return new JSONObject().put("gid", GID).put("source", NAME).put("title", TITLE)
                .put("creator_uid",104246645773L).put("media_id","1610946690248711").put("media_user", author)
                .put("group_source",2).put("biz_tag","图文").put("is_rumor",false).put("is_pgc_article",true)
                .put("content",html);
    }
    private static String response(JSONObject d) throws Exception {
        return new JSONObject().put("success",true).put("data",d).toString();
    }
    private static Article parse(String html) throws Exception {
        return LongRead.parse(ITEM,response(data(html)));
    }
    private static void reject(JSONObject d) throws Exception {
        String json = response(d);
        assertThrows(IOException.class, () -> LongRead.parse(ITEM,json));
    }

    @Test public void preservesFullTextBylinesAndPhotoPositions() throws Exception {
        String html = "<p>"+BEGIN+"</p><div class='pgc-img'>"+image(PIC)
                +"<p class='pgc-img-caption'>图书室一角</p></div><h3>新书上架</h3>"
                +PARA+image(PIC2)+"<p>社区活动现场（本报记者 武文 摄）</p><p>本报记者 武文</p>"
                +"<p>责任编辑：后台编辑</p><p>更多精彩资讯请在应用市场下载客户端。</p>";
        Article a = parse(html);
        String beforeLast = BEGIN+"\n新书上架\n"+BODY;
        assertEquals(beforeLast+"\n本报记者 武文",a.text);
        assertEquals(2,a.photos.size());
        assertEquals(BEGIN.length(),a.photos.get(0).offset);
        assertEquals("图书室一角",a.photos.get(0).caption);
        assertEquals(beforeLast.length(),a.photos.get(1).offset);
        assertTrue(a.photos.get(1).caption.contains("武文 摄"));
        assertFalse(a.spoken().contains("https"));
        assertTrue(a.spoken().indexOf("图书室一角")<a.spoken().indexOf("新书上架"));
    }

    @Test public void keepsLongBodyMultipleLeadPhotosAndFinalParagraph() throws Exception {
        StringBuilder html = new StringBuilder(image(PIC)+image(PIC2));
        for(int i=0;i<60;i++) html.append(PARA);
        html.append("<p>报道结尾。</p><p>相关阅读</p><p>另一篇稿件</p>");
        Article a=parse(html.toString());
        assertEquals((BODY.length()+1)*60+"报道结尾。".length(),a.text.length());
        assertTrue(a.text.endsWith("报道结尾。"));
        assertEquals(2,a.photos.size());
        assertEquals(0,a.photos.get(1).offset);
    }

    @Test public void rejectsMismatchedArticleOrUnverifiedMedia() throws Exception {
        reject(data(PARA).put("gid","7234567890123456790"));
        reject(data(PARA).put("source","新华社"));
        reject(data(PARA).put("title","不同新闻"));
        reject(data(PARA).put("creator_uid",555555555L));
        JSONObject d=data(PARA);
        d.getJSONObject("media_user").put("id",104246645773L);
        assertEquals(BODY,LongRead.parse(ITEM,response(d)).text);
        d.getJSONObject("media_user").put("id",1234567L);
        reject(d);
        d=data(PARA);
        d.getJSONObject("media_user").getJSONObject("user_auth_info").put("auth_info","某公司官方账号");
        reject(d);
        d=data(PARA);
        d.getJSONObject("media_user").put("screen_name","某个人");
        reject(d);
    }

    @Test public void rejectsUnsafeAddressesBeforeAnyRequest() {
        for(String url:new String[]{URL+"?from=track",URL.replace("www.",""),
                URL.replace("https:","http:"),URL.replace("article","trending"),URL.replace(".com",".com.evil.example")}) {
            Story item=new Story(TITLE,NAME,"",url);
            assertThrows(IOException.class,()->LongRead.fetch(item));
        }
    }

    @Test public void rejectsPartialPaidRumorAndAdResponses() throws Exception {
        for(String key:new String[]{"is_paid","need_pay","is_preview","is_truncated","is_rumor","is_ad",
                "in_process","has_more","is_private","is_promotion","ad_data","pay_info","product_info"}) {
            reject(data(PARA).put(key,1));
        }
        reject(data(PARA).put("group_source",5));
        reject(data(PARA).put("biz_tag","视频"));
        reject(data(PARA).put("is_pgc_article",false));
        reject(data(PARA).put("video_id","short"));
        reject(data(PARA+"<p>点击查看全文</p>"));
        reject(data(PARA+"<p>付费后继续阅读</p>"));
        reject(data(PARA+"<p>报道未结束…</p>"));
        reject(data(PARA+"<p>还有未下载"));
        reject(data(PARA+"<p>本文由某公司赞助。</p>"));
        reject(data(PARA+"<p>扫码领券</p>"));
        assertThrows(IOException.class,()->LongRead.parse(ITEM,"not json"));
    }

    @Test public void skipsHiddenNavigationAdsAndScripts() throws Exception {
        Article a=parse("<script>bad()</script><div class='ad'>"+image(PIC)+"广告</div>"
                +"<aside>旁栏</aside><p style='display:none'>隐藏</p>"+PARA
                +"<p>来源：新华社</p><p>责任编辑：某人</p>");
        assertEquals(BODY+"\n来源：新华社",a.text);
        assertTrue(a.photos.isEmpty());
    }

    @Test public void allowsOnlyEditorialPhotosFromCurrentBody() throws Exception {
        assertTrue(LongRead.imageUrl(PIC));
        assertFalse(LongRead.imageUrl(null));
        for(String s:new String[]{PIC+"&campaign=x",PIC.replace("https","http"),
                PIC.replace(".com/",".com.invalid/"),PIC.replace("/tos-cn-i-","/user-avatar/"),
                PIC+"#redirect",PIC.replace("tt-large","tt-thumb")}) assertFalse(LongRead.imageUrl(s));
        Article a=parse(image(PIC).replace("640","1")+image(PIC).replace("<img","<img alt='二维码'")
                +"<a href='#'>"+image(PIC)+"</a><figure>"+image(PIC)+"<figcaption>扫码领取</figcaption></figure>"
                +PARA+image(PIC2)+image(PIC2));
        assertEquals(1,a.photos.size());
        assertEquals(PIC2,a.photos.get(0).url);
        assertEquals(BODY.length(),a.photos.get(0).offset);
        assertEquals(BODY,a.text);
    }
}
