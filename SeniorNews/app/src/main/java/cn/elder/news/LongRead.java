package cn.elder.news;

import org.json.JSONException;
import org.json.JSONObject;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeVisitor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

/** Reads only the public article body. Neither links nor scripts in it are opened. */
final class LongRead {
    private LongRead() {}
    private static final int LIMIT = 2 * 1024 * 1024;
    private static final Pattern STORY = Pattern.compile("https://www\\.toutiao\\.com/article/([1-9][0-9]{14,19})/");
    private static final Pattern IMAGE = Pattern.compile(
            "https://p3-sign\\.toutiaoimg\\.com/tos-cn-i-[a-z0-9]{6,20}/[a-f0-9]{32}~tplv-tt-large\\.image"
            + "\\?_iz=30575&lk3s=[a-z0-9]{8}&x-expires=\\d{10}&x-signature=(?:[A-Za-z0-9]|%2B|%2F|%3D){16,96}");
    private static final Pattern SPACE = Pattern.compile("[\\s\\p{Z}]+");
    private static final Pattern HAN = Pattern.compile("[\\u3400-\\u9fff]");
    private static final Pattern HIDDEN = Pattern.compile("[\\p{Cf}\\p{Cc}&&[^\\t\\n\\r]]");
    private static final Pattern PROMOTION = Pattern.compile(
            "扫码(?:抢|购|加|领|关注|下载)|扫码下单|识别二维码|加微信|关注公众号|关注我们|点我购买|"
            + "领券|返现红包|限时抢|专属优惠|优惠码|点击链接|商品橱窗|购物车|马上下单|立即购买|"
            + "私信我|商务合作|商业推广|合作推广|付费推广|推广链接|广告合作|特约赞助|由.{1,24}独家冠名");
    private static final Pattern PREVIEW = Pattern.compile(
            "付费(?:后|即可|解锁|阅读|查看)|(?:订阅|开通会员|登录)(?:后|即可)?(?:阅读|查看更多|查看全文|解锁)|"
            + "仅供试读|试读(?:结束|到此)|剩余.{0,8}(?:字|%)(?:未读|需|请)|"
            + "(?:打开|下载|前往)(?:今日)?头条.{0,10}(?:阅读|查看|继续|更多)|"
            + "展开全文|继续阅读剩余|点击查看全文|未完待续|\\ufffd");
    private static final Pattern END = Pattern.compile("^(?:相关(?:阅读|推荐)|推荐阅读|延伸阅读|更多推荐|猜你喜欢)[：:]?$"
            + "|^更多精彩(?:资讯|内容).{0,18}(?:下载|关注)|^©\\d{4}.{0,20}版权所有");
    private static final Pattern CREDIT = Pattern.compile(
            "^(?:总?编辑|责编|责任编辑|校对|审核|总?策划|总?监制|统筹|剪辑|采制|制作|编导|演播室|拍摄|转载声明|原标题)[：:丨]"
            + "|^新华社.{0,25}(?:制作|出品)$|^[（(]?人民日报(?:客户端)?原创新闻作品[）)]?$");
    private static final Pattern CAPTION = Pattern.compile(
            "^(?:图为|图说[：:]|图注[：:]|资料图|图片来源[：:])|(?:供图|摄|摄影|资料图|视频截图)[。)）】]*$");
    private static final Pattern BAD_IMAGE = Pattern.compile(
            "二维码|扫码|扫一扫|头像|广告|推广|赞助|商品|图标|占位图|qrcode|qr[-_ ]?code|barcode|logo|profile|avatar|"
            + "sponsor|advert|tracking|pixel|banner|placeholder", Pattern.CASE_INSENSITIVE);
    private static final String UNREADABLE = "无法读取完整图文";
    private static final String DROP = "script,style,noscript,template,iframe,video,audio,object,embed,svg,"
            + ".tt-video-box,form,button,nav,footer,aside,[hidden],[aria-hidden=true],"
            + "[style~=(?i)display\\s*:\\s*none],[style~=(?i)visibility\\s*:\\s*hidden],"
            + "[data-ad],[data-ad-id],[data-ad-slot],[data-advertisement],a[rel~=sponsored],"
            + ".related,.recommend,.share,.pgc-card,.pgc-product,"
            + "[class~=(?i)(^|[\\s_-])(ad|ads|advert|advertisement|sponsor|sponsored|promotion|promo|banner|goods|shop|qrcode)([\\s_-]|$)],"
            + "[id~=(?i)(^|[_-])(ad|ads|advert|advertisement|sponsor|sponsored|promotion|promo|banner|goods|shop|qrcode)([_-]|$)]";

    static boolean imageUrl(String url) {
        return url != null && url.length() <= 480 && IMAGE.matcher(url).matches();
    }

    private static String clean(String s) {
        return SPACE.matcher(HIDDEN.matcher(s).replaceAll("")).replaceAll(" ").trim();
    }

    private static String id(Story item) throws IOException {
        if (item == null || item.title == null || item.source == null || item.url == null
                || item.title.trim().isEmpty() || item.source.trim().isEmpty()
                || Screening.unsuitable(item.title) || promotion(item.title)) throw new IOException(UNREADABLE);
        Matcher m = STORY.matcher(item.url);
        if (!m.matches()) throw new IOException("头条文章地址无效");
        return m.group(1);
    }

    static Article fetch(Story item) throws IOException {
        URL url = new URL("https://m.toutiao.com/i" + id(item) + "/info/");
        HttpsURLConnection c = (HttpsURLConnection) url.openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);
        c.setReadTimeout(8000);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("Accept-Encoding", "gzip");
        try {
            if (c.getResponseCode() != 200) throw new IOException(UNREADABLE);
            try (InputStream raw = c.getInputStream();
                 InputStream in = "gzip".equalsIgnoreCase(c.getContentEncoding()) ? new GZIPInputStream(raw) : raw;
                 ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int n;
                while ((n = in.read(buffer)) != -1) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("已取消");
                    if (bytes.size() + n > LIMIT) throw new IOException("文章数据过大");
                    bytes.write(buffer, 0, n);
                }
                return parse(item, bytes.toString("UTF-8"));
            }
        } finally {
            c.disconnect();
        }
    }

    private static boolean promotion(String text) {
        String s = Normalizer.normalize(text, Normalizer.Form.NFKC);
        return Feeds.isAd(s) || PROMOTION.matcher(SPACE.matcher(s).replaceAll("")).find();
    }

    private static boolean restricted(JSONObject o) {
        for (String key : new String[]{"is_ad","ad_id","ad_info","ad_data","raw_ad_data","is_promotion",
                "commerce_info","product_info","promotion_info","goods_info","shop_info","buy_url",
                "is_paid","is_pay","need_pay","pay_required","pay_info","is_pay_article","paywall",
                "is_preview","is_trial","is_truncated","is_partial","has_more","has_more_content",
                "need_login","is_rumor","in_process","is_deleted","is_private","ban_status"}) {
            if (o.isNull(key)) continue;
            String value = o.optString(key, "");
            if (!value.isEmpty() && !"0".equals(value) && !"false".equalsIgnoreCase(value)) return true;
        }
        return "ad".equalsIgnoreCase(o.optString("type"))
                || (o.has("is_full_content") && !o.optBoolean("is_full_content"));
    }

    static Article parse(Story item, String json) throws IOException {
        String gid = id(item);
        if (json == null || json.length() > LIMIT) throw new IOException(UNREADABLE);
        try {
            JSONObject root = new JSONObject(json);
            JSONObject d = root.getJSONObject("data");
            if (!root.optBoolean("success") || restricted(root) || restricted(d)
                    || !gid.equals(d.optString("gid")) || d.optInt("group_source") != 2
                    || !"图文".equals(d.optString("biz_tag")) || !d.optBoolean("is_pgc_article")
                    || !clean(item.title).equals(clean(d.optString("title", "")))) {
                throw new IOException(UNREADABLE);
            }
            JSONObject author = d.getJSONObject("media_user");
            JSONObject auth = author.optJSONObject("user_auth_info");
            String badge = auth == null ? "" : auth.optString("auth_info", "");
            String uid = author.optString("id", "");
            String expected = Headlines.DESKS.get(item.source);
            // Depending on the publisher the profile is keyed to the outlet or
            // to its creator account. Both IDs must come from this very article.
            if (restricted(author) || !uid.matches("[1-9][0-9]{3,20}")
                    || !(uid.equals(d.optString("media_id")) || uid.equals(d.optString("creator_uid")))
                    || (expected != null && !expected.equals(uid) && !expected.equals(d.optString("creator_uid")))
                    || !item.source.equals(d.optString("source"))
                    || !item.source.equals(author.optString("screen_name"))
                    || (item.authorId.isEmpty()
                        ? !Toutiao.media(item.source, badge)
                        : !item.authorId.equals(d.optString("creator_uid"))
                            || !PublicFeed.author(item.source, item.authorId, !badge.isEmpty(), badge))) {
                throw new IOException("头条文章来源不匹配");
            }
            String html = d.getString("content").trim();
            if (html.isEmpty() || (html.startsWith("<") && !html.endsWith(">"))) throw new IOException(UNREADABLE);
            Element body = Jsoup.parseBodyFragment(html).body();
            if (body.selectFirst(".paywall,.pay-content,.paid-content,.pgc-pay,.article-pay,.article-preview,"
                    + ".read-more,.show-more,[data-pay],[data-paywall],[data-truncated]") != null
                    || PREVIEW.matcher(body.text()).find()) throw new IOException(UNREADABLE);
            boolean withVideo = !d.optString("video_id", "").isEmpty()
                    || body.selectFirst("video,.tt-video-box") != null;
            body.select(DROP).remove();
            Reader reader = new Reader(clean(item.title), item.source);
            body.traverse(reader);
            reader.flush();
            String text = reader.text.toString();
            if (reader.blocked || text.length() < (withVideo ? 300 : 100)
                    || text.endsWith("…") || text.endsWith("...") || text.endsWith("，") || text.endsWith("、")
                    || !HAN.matcher(text).find()
                    || promotion(text) || Quality.blockArticle(item.title, text)) throw new IOException(UNREADABLE);
            return new Article(text, reader.photos);
        } catch (JSONException e) {
            throw new IOException(UNREADABLE, e);
        }
    }

    /** Walk text and images in one pass. Offsets are measured after cleanup in
     * UTF-16 units, including blank-free paragraph separators and surrogate pairs. */
    private static final class Reader implements NodeVisitor {
        final String title, source;
        final StringBuilder text = new StringBuilder(), line = new StringBuilder();
        final List<Article.Photo> photos = new ArrayList<>();
        boolean blocked, end, afterPhoto;
        int captionDepth = -1;

        Reader(String title, String source) { this.title = title; this.source = source; }

        @Override public void head(Node n, int depth) {
            if (blocked || end || captionDepth >= 0) return;
            if (n instanceof TextNode) {
                line.append(((TextNode)n).getWholeText());
            } else if (n instanceof Element) {
                Element e = (Element)n;
                String tag = e.normalName();
                if (e.isBlock() || "br".equals(tag) || "img".equals(tag)) flush();
                if ("figcaption".equals(tag) || e.hasClass("pgc-img-caption")) {
                    captionDepth = depth;
                    caption(clean(e.text()));
                } else if ("img".equals(tag) && !end) photo(e);
            }
        }

        @Override public void tail(Node n, int depth) {
            if (captionDepth == depth) captionDepth = -1;
            if (captionDepth < 0 && n instanceof Element && ((Element)n).isBlock()) flush();
        }

        void flush() {
            if (line.length() == 0) return;
            String s = clean(line.toString());
            line.setLength(0);
            if (end || blocked || s.isEmpty()) return;
            if (END.matcher(s).find()) { end = true; return; }
            if (promotion(s)) { blocked = true; return; }
            if (afterPhoto && s.length() <= 160 && CAPTION.matcher(s).find()) { caption(s); return; }
            afterPhoto = false;
            // Preserve bylines and credits to other sources. Drop duplicate
            // boilerplate and production roles that would interrupt narration.
            if (CREDIT.matcher(s).find() || (text.length() == 0 && s.equals(title))
                    || s.startsWith(source + "编辑：") || s.equals("来源：" + source)
                    || s.equals("(来源:" + source + ")") || s.equals("(来源:" + source + "客户端)")) return;
            if (text.length() > 0) text.append('\n');
            text.append(s);
        }

        void caption(String s) {
            if (!afterPhoto || s.isEmpty()) return;
            afterPhoto = false;
            int i = photos.size() - 1;
            Article.Photo old = photos.get(i);
            if (promotion(s) || BAD_IMAGE.matcher(s).find() || Quality.blockArticle(title, s)) photos.remove(i);
            else if (s.length() <= 200 && !s.equals(title)) photos.set(i, new Article.Photo(old.offset, old.url, s));
        }

        void photo(Element e) {
            afterPhoto = false;
            String url = e.attr("src");
            if (!imageUrl(url) || e.closest("a,[data-href],[data-url],[onclick]") != null) return;
            String desc = e.attr("alt") + " " + e.attr("title") + " " + e.className() + " " + e.id();
            if (BAD_IMAGE.matcher(desc).find() || promotion(desc)) return;
            int width = dimension(e, "width"), height = dimension(e, "height");
            if (width < 120 || height < 100 || width > 6144 || height > 6144
                    || width * 2 > height * 5 || height > width * 3) return;
            photos.add(new Article.Photo(text.length(), url, ""));
            afterPhoto = true;
        }

        int dimension(Element e, String name) {
            String v = e.attr(e.hasAttr("img_" + name) ? "img_" + name : name);
            return v.matches("[0-9]{1,4}") ? Integer.parseInt(v) : 0;
        }
    }
}
