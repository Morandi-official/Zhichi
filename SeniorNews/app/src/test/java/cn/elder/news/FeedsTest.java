package cn.elder.news;

import org.junit.Test;
import java.io.IOException;
import java.util.List;

import static org.junit.Assert.*;

public class FeedsTest {
    private static final String CCTV = "央视网", CNS = "中国新闻网", XH = "新华网";
    private static final String TITLE = "新步道开放后沿途增设了休息长椅";
    private static final String INTRO = "公园里新铺设的步道今天开放了。道路平整、沿途有树荫，走累了可以在路边的长椅上坐下来歇一歇。";
    private static final String SECOND = "图书馆也将在周末举办专题讲座，帮助居民辨别虚假广告。";
    private static final String CNS_PATH = "/sh/2026/12-04/12345678.shtml";
    private static final String XH_PATH = "/local/20261204/01234567891234567890123456789012/c.html";
    private static final String CCTV_ARTICLE = "https://news.cctv.com/2026/12/04/ARTIa1b2c3.shtml";
    private static final String CCTV_IMG = "https://p3.img.cctvpic.com/photoworkspace/2026/12/04/2026120417161590653.jpg";
    private static final String XH_IMG = "20261204/62dbbba518e44ae3a1d161438736830f/ca5f0b86084a4023b3ebfae304c1c33a.jpg";
    private static final String CNS_IMG = "//i2.chinanews.com.cn/simg/ypt/2026/261204/140180ef-b760-4c00-b1f8-f6e909375588_700x1000_zsite_sl.jpg";
    private static final String CCTV_CONTENT = CCTV_IMG.replace("photoworkspace/", "photoworkspace/contentimg/");
    private static final String CNS_CONTENT = "//i2.chinanews.com.cn/simg/cmshd/2026/12/04/6ecf82feb60f410a99c1be08509aef06.jpg";

    private static Story article(String source) {
        return new Story(TITLE,source,"2026-12-04",CCTV_ARTICLE);
    }
    private static String row(String href, String title) {
        return "<li><div class='dd_bt'><a href='" + href + "'>" + title
                + "</a></div><div class='dd_time'>12-04 09:27</div></li>";
    }

    @Test public void listsLimitOriginsRemoveDuplicatesAndSortOutSponsoredLinks() throws Exception {
        String html = "<ul>" + row("https://example.org" + CNS_PATH, "第三方外链不会被加载")
            + row("/cj/2026/12-04/121.shtml", "不在允许栏目内的稿件")
            + row("/gn/2026/12-04/123.shtml", "【广告】每日福利大放送")
            + row("/gn/2026/12-04/124.shtml", "【视频】路边趣闻合集")
            + "<div class='ad'>" + row("/gn/2026/12-04/125.shtml", "伪装成普通新闻的广告内容") + "</div>"
            + row(CNS_PATH, TITLE) + row(CNS_PATH,"这一条是相同的链接")
            + row("/sh/2026/12-04/667799.shtml", TITLE) + "</ul>";
        List<Story> list = Feeds.parseList(CNS,html);
        assertEquals(1,list.size());
        assertEquals("https://www.chinanews.com.cn"+CNS_PATH,list.get(0).url);
        assertEquals("2026-12-04 09:27",list.get(0).date);
        assertEquals(TITLE,list.get(0).title);
    }

    @Test public void xinhuaUpgradesPlainLinksButNeverFollowsQueryOrTrackingHosts() throws Exception {
        String html = "<a href='https://www.news.cn.example.net"+XH_PATH+"'>仿冒网站标题不能打开</a>"
                + "<a href='https://www.news.cn"+XH_PATH+"?ad=1'>跟踪链接不会被加载</a>"
                + "<a href='http://www.news.cn"+XH_PATH+"'>"+TITLE+"</a>";
        List<Story> list = Feeds.parseList(XH,html);
        assertEquals(1,list.size());
        assertEquals("https://www.news.cn"+XH_PATH,list.get(0).url);
        assertEquals("2026-12-04",list.get(0).date);
    }

    @Test public void cctvReadsOnlyJsonAndChecksAdFlag() throws Exception {
        String row = "\"url\":\""+CCTV_ARTICLE+"\",\"title\":\""+TITLE+"\"";
        String data = "news({\"data\":{\"list\":[{" + row + ",\"is_ad\":true},{"
                + row + ",\"focus_date\":\"2026-12-04 12:50:01\"}]}})";
        List<Story> list = Feeds.parseList(CCTV,data);
        assertEquals(1,list.size());
        assertEquals("2026-12-04 12:50",list.get(0).date);
    }

    @Test public void photosUseOnlyExactHttpsEditorialPaths() {
        String xh = "https://www.news.cn/" + XH_IMG;
        for (String valid : new String[]{CCTV_IMG, xh, "https:" + CNS_IMG})
            assertTrue(valid, Feeds.imageUrl(valid));
        for (String bad : new String[]{null, "", "data:image/png;base64,AA", "http:" + CNS_IMG,
                xh + "?utm_source=ad", xh + "#pixel", xh.replace("news.cn/", "news.cn.evil.org/"),
                xh.replace("news.cn/", "news.cn@evil.org/"), xh.replace("news.cn/", "news.cn:8443/"),
                xh.replace("20261204/", "20261204/../"), xh.replace("20261204/", "20261204/%2f"),
                xh.replace(".jpg", ".svg"), "https://www.news.cn/ad.jpg",
                CCTV_IMG.replace("p3.", "ads."), CCTV_IMG.replace("photoworkspace", "avatar"),
                CCTV_IMG.replace("20261204", "20261203"), CCTV_IMG + "?redirect=https://example.org/"})
            assertFalse(String.valueOf(bad), Feeds.imageUrl(bad));
    }

    @Test public void cctvUsesItsOwnRowAndIgnoresPromotedOrMismatchedContent() throws Exception {
        String raw = "{\"data\":{\"list\":["
                + "{\"title\":\"带推广标记的栏目不能显示\",\"url\":\""+CCTV_ARTICLE+"\",\"ad_url\":\"https://example.org\"},"
                + "{\"title\":\""+TITLE+"\",\"url\":\""+CCTV_ARTICLE+"\",\"image\":\""+CCTV_IMG+"\"}]}}";
        Story first = Feeds.parseList(CCTV,raw).get(0);
        assertEquals(TITLE, first.title);
        assertEquals(CCTV_IMG, first.image);
        for (String wrong : new String[]{"https://www.news.cn/"+XH_IMG, CCTV_IMG+"?id=1",
                CCTV_IMG.replace("/12/04/","/12/03/").replace("20261204","20261203")})
            assertEquals("", Feeds.parseList(CCTV,raw.replace(CCTV_IMG,wrong)).get(0).image);
    }

    @Test public void xinhuaJoinsOnlySameArticleEvenWhenImageIsAfterHeadline() throws Exception {
        String other = XH_PATH.replace("01234567", "ffffffff");
        String headline = "<a href='"+XH_PATH+"'>"+TITLE+"</a>";
        String image = "<a href='http://www.news.cn"+XH_PATH+"'><img class='swiper-lazy' data-src='"+XH_IMG+"'></a>";
        assertEquals("https://www.news.cn/"+XH_IMG, Feeds.parseList(XH,headline+image).get(0).image);
        for (String wrong : new String[]{image.replace(XH_PATH,other), image.replace("swiper-lazy","avatar"),
                image.replace("swiper-lazy","ad-pixel"),image.replace("<img","<img style='height:1px'"),
                image.replace("<img","<img width='1'"),image.replace("<img","<img alt='广告推广'"),
                image.replace("<a ","<a rel='sponsored' "),image.replace("<a ","<a data-track='x' "),
                "<div class='promo'>"+image+"</div>",image.replace(XH_IMG, CCTV_IMG),
                image.replace(XH_IMG, XH_IMG.replace("20261204","20261115"))})
            assertEquals(wrong,"",Feeds.parseList(XH,headline+wrong).get(0).image);
    }

    @Test public void cnsKeepsPlainRowsWithoutPicturesAndBindsOnlyExactLinks() throws Exception {
        String headline = row(CNS_PATH,TITLE);
        String image = "<a href='"+CNS_PATH+"'><img src='"+CNS_IMG+"'></a>";
        assertEquals("",Feeds.parseList(CNS,headline).get(0).image);
        assertEquals("https:"+CNS_IMG,Feeds.parseList(CNS,image+headline).get(0).image);
        String local = "/sh/2026/12-04/U123P4T8D12345678F19930DT20261204151022.png";
        assertEquals("https://www.chinanews.com.cn"+local,
                Feeds.parseList(CNS,image.replace(CNS_IMG,local)+headline).get(0).image);
        assertEquals("",Feeds.parseList(CNS,image.replace(CNS_IMG,local.replace("D123","D999"))+headline).get(0).image);
        assertEquals("",Feeds.parseList(CNS,image.replace("12345678","12345679")+headline).get(0).image);
    }

    @Test public void cctvNestedQuotedHtmlNeverEvaluatesScriptOrOutputsVideoMarkers() throws Exception {
        String html = "<script>var contentdate = '<p>[!--begin:htmlVideoCode--]视频[!--end:htmlVideoCode--]</p>"
                + "<p class=\\'lead\\'>"+INTRO+"<\\/p><p>"+SECOND+"</p>';alert('x');</script>"
                + "<div id='content_area'></div><p>页面底部推荐</p>";
        assertEquals(INTRO+"\n"+SECOND,Feeds.parseBody(article(CCTV),html));
        assertEquals(INTRO,Feeds.parseBody(article(CCTV),
                "<div id=text_area style='display:none'><p><script>var x = 1</script></p><p>"+INTRO+"</p></div>"));
        assertEquals(INTRO,Feeds.parseBody(article(CCTV),"<div id=content_area><p>"+INTRO+"</p></div>"));
    }

    @Test public void cctvReadsInlinePhotosFromQuotedContentWithUtf16Anchors() throws Exception {
        String first = INTRO+"🌅";
        String note = "图为报道中提到的新步道。";
        String html = "<script>var contentdate = '<p>"+first+"</p>"
                + "<p>广告：今日特价</p><p class=\"photo_img_20190808\"><img src=\""
                + CCTV_CONTENT.substring(6)+"\"></p><p class=\"photo_alt_20190808\">"+note+"</p>"
                + "<p>"+SECOND+"</p>';throw 'never execute';</script>";
        Article a = Feeds.parseArticle(article(CCTV), html);
        assertEquals(first+"\n"+SECOND, a.text);
        assertEquals(a.text, Feeds.parseBody(article(CCTV),html));
        assertEquals(1, a.photos.size());
        assertEquals(first.length(),a.photos.get(0).offset);
        assertEquals(CCTV_CONTENT,a.photos.get(0).url);
        assertEquals(note,a.photos.get(0).caption);
        assertFalse(a.text.contains(note));
    }

    @Test public void cnsRetainsLeadingInParagraphAndTrailingPicturesWithoutRepeatingCaptions() throws Exception {
        Story s = new Story(TITLE,CNS,"","https://www.chinanews.com.cn"+CNS_PATH);
        String middle = CNS_IMG.replace("_700x1000_zsite_sl","_zsite");
        String last = CNS_CONTENT.replace("6ecf","9ecf");
        String html = "<div class='left_zw'><div><img src='"+CNS_CONTENT+"'></div>"
                + "<div class='pictext'>公园入口的提示牌。</div>"
                + "<p><strong>"+INTRO+"</strong><img data-src='"+middle+"' src='/blank.png' alt='"+INTRO+"'>"+SECOND+"</p>"
                + "<figure><img src='"+last+"'><figcaption>俯瞰湖区。</figcaption></figure></div>";
        Article a = Feeds.parseArticle(s,html);
        assertEquals(INTRO+"\n"+SECOND,a.text);
        assertEquals(3,a.photos.size());
        assertEquals(0,a.photos.get(0).offset);
        assertEquals("公园入口的提示牌。",a.photos.get(0).caption);
        assertEquals(INTRO.length(),a.photos.get(1).offset);
        assertEquals("https:"+middle,a.photos.get(1).url);
        assertEquals("",a.photos.get(1).caption);
        assertEquals(a.text.length(),a.photos.get(2).offset);
        assertEquals("俯瞰湖区。",a.photos.get(2).caption);
    }

    @Test public void xinhuaResolvesOriginalAgainstArticleAndPreservesConsecutivePictures() throws Exception {
        Story s = new Story(TITLE,XH,"","https://www.news.cn"+XH_PATH);
        String base = s.url.substring(0,s.url.lastIndexOf('/')+1);
        String file = "2026120401234567891234567890123456789012_2755e440580446b396d8dbcab70024fa.jpg";
        String img = "<p class='image'><img src='"+file+"'></p>";
        String html = "<base href='https://example.org/'><span id=detailContent><p>"+INTRO+"</p>"
                +img+img.replace("2755","1755")+img+"<p>"+SECOND+"</p></span>";
        Article a = Feeds.parseArticle(s,html);
        assertEquals(INTRO+"\n"+SECOND,a.text);
        assertEquals(2,a.photos.size());
        assertEquals(base+file,a.photos.get(0).url);
        assertEquals(base+file.replace("2755","1755"),a.photos.get(1).url);
        for(Article.Photo p:a.photos)assertEquals(INTRO.length(),p.offset);
        assertTrue(Feeds.parseArticle(s,html.replace("20261204","20261130")).photos.isEmpty());
    }

    @Test public void ignoresSponsoredUnrelatedAndInteractiveImagesEvenOnTrustedCdn() throws Exception {
        String img = "<img src='"+CCTV_CONTENT+"'>";
        String html = img+"<div id=content_area><p>"+INTRO+"</p><div class='recommend-box'>"+img+"</div>"
                + "<table class=adInContent><tr><td>"+img+"</td></tr></table>"
                + "<a href='https://example.org/'>"+img+"</a><script>"+img+"</script><aside>"+img+"</aside>"
                + "<div onclick='openAd()'>"+img+"</div><div hidden>"+img+"</div>"
                + "<p>广告：请点此领取优惠券"+img+"</p>"
                + "<figure>"+img+"<figcaption>广告：体验优惠</figcaption></figure>"
                + "<p>"+img.replace("src=","alt='广告' src=")+img.replace(".jpg",".jpg?id=track")
                + img.replace("https://","http://")+img.replace(CCTV_CONTENT,CNS_CONTENT)+"</p>"
                + "<p>"+SECOND+"</p></div>";
        Article a = Feeds.parseArticle(article(CCTV),html);
        assertEquals(INTRO+"\n"+SECOND,a.text);
        assertTrue(a.photos.isEmpty());
    }

    @Test public void stripsAdsImagesWidgetsAndScriptsPreservesLegitimateReporting() throws Exception {
        String html = "<p>外围推荐内容</p><div class=left_zw><p>"+TITLE+"</p><p>"+INTRO+"</p>"
                + "<table class=adInContent><tr><td><p>买房立享九折</p></td></tr></table>"
                + "<p class=top_ad_box>这是一条广告</p><p data-ad>这里也有广告</p>"
                + "<div id=promo-bar><p>特惠活动</p></div><p>广告：今日特价</p>"
                + "<p>扫码<span>关注</span>我们</p><p>点击领取优惠券</p><p>前往 https://example.net 了解</p>"
                + "<p style='display: none'>隐藏内容</p><p aria-hidden=true>隐藏标签</p>"
                + "<p><a rel='sponsored'>广告链接</a></p>"
                + "<script>alert('弹窗')</script><iframe src='https://example.org/'></iframe>"
                + "<p>图为风景照片</p><p>路人在步道上休息。新华社记者张某 摄</p><p>【编辑：小李】</p>"
                + "<p>"+SECOND+"</p></div><p>更多推荐</p>";
        assertEquals(INTRO+"\n"+SECOND,Feeds.parseBody(article(CNS),html));
    }

    @Test public void xinhuaBodyAndCreditsAreSeparated() throws Exception {
        String html = "<span id='detailContent'><p>"+INTRO+"</p><p>图片来源：示例</p>"
                + "<p>新华社第一工作室出品</p><p>主笔：编辑</p><p>"+SECOND+"</p></span>";
        assertEquals(INTRO+"\n"+SECOND,Feeds.parseBody(article(XH),html));
    }

    @Test public void distinguishesAdvertisingFromReporting() {
        for (String promo : new String[]{"【广告】标题","[推广]标题","广 告：商品名称","点\u200b击领券","限时抢购",
                "长按识别二维码关注我们","立即下载App","扫码关注公众号","本文系商业推广","点击阅读原文"})
            assertTrue(promo, Feeds.isAd(promo));
        for (String news : new String[]{"市场监管局曝光虚假广告","全民推广普通话","志愿者推广阅读活动",
                "公益广告走进社区","广告法实施情况公布","道路改建项目开始招标"})
            assertFalse(news, Feeds.isAd(news));
    }

    @Test public void unknownEmptySponsoredOrMalformedPagesFailClosed() {
        assertThrows(IOException.class, () -> Feeds.parseList(CCTV,"not json"));
        assertThrows(IOException.class, () -> Feeds.parseList(XH,"<html>验证码</html>"));
        assertThrows(IOException.class, () -> Feeds.parseBody(article(CCTV),"<p>"+INTRO+"</p>"));
        assertThrows(IOException.class, () -> Feeds.parseBody(article(CNS),"<div class=left_zw><p>立即抢购商品</p></div>"));
        assertThrows(IOException.class, () -> Feeds.parseBody(article(XH),
                "<span id=detailContent><p>"+INTRO+"</p><p>本文为商业推广</p></span>"));
        assertThrows(IOException.class, () -> Feeds.parseBody(article(XH),
                "<meta name=source content='广告'><span id=detailContent><p>"+INTRO+"</p></span>"));
        assertThrows(IOException.class, () -> Feeds.body(new Story(TITLE,CCTV,"","http://127.0.0.1/test")));
        assertThrows(IOException.class, () -> Feeds.body(new Story(TITLE,CNS,"",CCTV_ARTICLE)));
        assertThrows(IOException.class, () -> Feeds.body(new Story(TITLE,"未知","",CCTV_ARTICLE)));
    }
}
