package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.jsoup.Jsoup;
import org.jsoup.nodes.Document;
import org.jsoup.nodes.Element;
import org.jsoup.nodes.Node;
import org.jsoup.nodes.TextNode;
import org.jsoup.select.NodeVisitor;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

/**
 * Three independent public feeds. jsoup parses strings offline, never loading
 * subresources. Lists and articles give the reader validated image metadata only.
 */
public final class Feeds {
    private Feeds() {}
    private static final String CCTV = "央视网", CNS = "中国新闻网", XH = "新华网";
    private static final int MAX_ITEMS = 40, MAX_BYTES = 2 * 1024 * 1024;
    private static final String CCTV_INDEX = "https://news.cctv.com/2019/07/gaiban/cmsdatainterface/page/news_1.jsonp";
    private static final String CNS_INDEX = "https://www.chinanews.com.cn/scroll-news/news1.html";
    private static final String XH_INDEX = "https://www.news.cn/";

    // Bound both authority and path. In particular no partner, tracking, video,
    // redirect, shopping or general-purpose URLs can come from a feed or cache.
    private static final Pattern CCTV_URL = Pattern.compile(
            "https://news\\.cctv\\.com/(20\\d\\d)/(\\d\\d)/(\\d\\d)/ARTI[a-zA-Z0-9]+\\.shtml");
    private static final Pattern CNS_URL = Pattern.compile(
            "https://www\\.chinanews\\.com\\.cn/(?:gn|sh|gj|ty|cul|jk|edu|fz|dwq|ga|tw)/(20\\d\\d)/(\\d\\d)-(\\d\\d)/\\d+\\.shtml");
    private static final String XH_DIR =
            "https://www\\.news\\.cn/(?:politics|world|tech|legal|local|sports|culture|sci-tech|government|edu|health|gangao|tw)/(?:leaders/)?(20\\d\\d)(\\d\\d)(\\d\\d)/([a-f0-9]{32})/";
    private static final Pattern XH_URL = Pattern.compile(XH_DIR + "c\\.html");

    // Permit exact editorial photo paths only. No queries, fragments, arbitrary
    // host suffixes, custom ports, user information or URL-encoded path segments.
    private static final String PHOTO_EXT = "\\.(?i:jpe?g|png|jfif|webp)";
    private static final Pattern CCTV_IMAGE = Pattern.compile(
            "https://p[1-5]\\.img\\.cctvpic\\.com/photoworkspace/(?:contentimg/)?(20[0-9]{2})/([0-9]{2})/([0-9]{2})/"
            + "\\1\\2\\3[0-9]{11}" + PHOTO_EXT);
    private static final Pattern XH_IMAGE = Pattern.compile(
            "https://www\\.news\\.cn/20[0-9]{6}/[a-f0-9]{32}/[a-f0-9]{32}" + PHOTO_EXT);
    private static final Pattern XH_INLINE = Pattern.compile(XH_DIR +
            "(?:\\1\\2\\3\\4_)?(?:(?:20[0-9]{6})?[a-f0-9]{32}|Xx[a-z]{4}C[0-9]{6}_[0-9]{8}_[A-Z0-9]{8,13})"
            + PHOTO_EXT);
    private static final Pattern CNS_IMAGE = Pattern.compile(
            "https://i2\\.chinanews\\.com\\.cn/simg/ypt/20([0-9]{2})/\\1[0-9]{4}/"
            + "[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}(?:_[0-9]{3,4}x[0-9]{3,4}_zsite_sl|_zsite)" + PHOTO_EXT);
    private static final Pattern CNS_INLINE = Pattern.compile(
            "https://i2\\.chinanews\\.com\\.cn/simg/cmshd/20[0-9]{2}/[0-9]{2}/[0-9]{2}/[a-f0-9]{32}" + PHOTO_EXT);
    private static final Pattern CNS_LOCAL_IMAGE = Pattern.compile(
            "https://www\\.chinanews\\.com\\.cn/(?:gn|sh|gj|ty|cul|jk|edu|fz|dwq|ga|tw)/20[0-9]{2}/[0-9]{2}-[0-9]{2}/"
            + "U[0-9]{1,6}P4T8D([0-9]{5,12})F[0-9]{1,8}DT[0-9]{14}" + PHOTO_EXT);

    static boolean imageUrl(String url) {
        return url != null && url.length() <= 200 && (CCTV_IMAGE.matcher(url).matches()
                || XH_IMAGE.matcher(url).matches() || CNS_IMAGE.matcher(url).matches()
                || XH_INLINE.matcher(url).matches() || CNS_INLINE.matcher(url).matches()
                || CNS_LOCAL_IMAGE.matcher(url).matches());
    }

    private static final Pattern NOT_COVER = Pattern.compile(
            "(?i)avatar|profile|icon|logo|banner|sponsor|promo|advert|beacon|pixel|track|qrcode|二维码|广告|推广|头像|赞助");
    private static final Pattern TINY = Pattern.compile("(?i)(?:[0-9]|[1-3][0-9])(?:px)?");
    private static final Pattern TINY_STYLE = Pattern.compile(
            "(?i)(?:width|height)\\s*:\\s*(?:[0-9]|[1-3][0-9])px\\b|opacity\\s*:\\s*0(?:;|$)");

    private static boolean decorative(Element img) {
        if (TINY.matcher(img.attr("width")).matches() || TINY.matcher(img.attr("height")).matches()
                || TINY_STYLE.matcher(img.attr("style")).find() || isAd(img.attr("alt"))) return true;
        for (Element el = img; el != null; el = el.parent()) {
            if (el.hasAttr("data-track") || el.hasAttr("data-sponsor")
                    || NOT_COVER.matcher(el.className() + " " + el.id() + " " + el.attr("alt")
                            + " " + el.attr("title")).find()) return true;
        }
        return false;
    }

    // Xinhua often uses two anchors: a photo and a separate title. Join them
    // only by the complete canonical article URL, never by their positions.
    private static Map<String,String> covers(Document doc, String source) {
        Map<String,String> found = new HashMap<>();
        for (Element img : doc.select("a[href] img[src], a[href] img[data-src]")) {
            Element link = img.closest("a[href]");
            if (link == null) continue;
            String key = httpsArticle(link.absUrl("href"));
            Matcher article = article(source).matcher(key);
            if (!article.matches() || found.containsKey(key) || decorative(img) || isAd(link.text())) continue;
            String field = img.hasAttr("data-src") ? "data-src" : "src";
            String raw = img.attr(field);
            if (raw.contains("..") || raw.contains("\\") || raw.contains("%")) continue;
            String photo = img.absUrl(field);
            String day = article.group(1) + article.group(2) + article.group(3);
            if (XH.equals(source)) {
                if (!XH_IMAGE.matcher(photo).matches() || !photo.contains("/" + day + "/")) continue;
            } else if (CNS_IMAGE.matcher(photo).matches()) {
                if (!photo.contains("/" + article.group(1) + "/" + day.substring(2) + "/")) continue;
            } else {
                Matcher local = CNS_LOCAL_IMAGE.matcher(photo);
                if (!local.matches() || !key.endsWith("/" + local.group(1) + ".shtml")
                        || !photo.startsWith(key.substring(0,key.lastIndexOf('/')+1))) continue;
            }
            found.put(key,photo);
        }
        return found;
    }

    private static String httpsArticle(String url) {
        return url.startsWith("http://") ? "https://" + url.substring(7) : url;
    }

    public static String[] sources() { return new String[] {CCTV, CNS, XH}; }

    private static String index(String source) throws IOException {
        if (CCTV.equals(source)) return CCTV_INDEX;
        if (CNS.equals(source)) return CNS_INDEX;
        if (XH.equals(source)) return XH_INDEX;
        throw new IOException("未知新闻来源");
    }

    private static Pattern article(String source) {
        return CCTV.equals(source) ? CCTV_URL : CNS.equals(source) ? CNS_URL : XH_URL;
    }

    private static String fetch(String url) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(url).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(6000);
        connection.setReadTimeout(8000);
        connection.setRequestProperty("User-Agent", "Mozilla/5.0 (Android) SeniorNews/1.0");
        connection.setRequestProperty("Accept-Language", "zh-CN");
        connection.setRequestProperty("Accept-Encoding", "gzip");
        try {
            int status = connection.getResponseCode();
            if (status != 200) throw new IOException("新闻来源暂不可用 (" + status + ")");
            try (InputStream raw = connection.getInputStream();
                 InputStream in = "gzip".equalsIgnoreCase(connection.getContentEncoding())
                         ? new GZIPInputStream(raw) : raw) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("已取消");
                    if (out.size() + n > MAX_BYTES) throw new IOException("新闻页面过大");
                    out.write(buf, 0, n);
                }
                return out.toString(StandardCharsets.UTF_8.name());
            }
        } finally {
            connection.disconnect();
        }
    }

    public static List<Story> list(String source) throws IOException {
        return parseList(source, fetch(index(source)));
    }

    private static final Pattern TIME = Pattern.compile("\\b([01]\\d|2[0-3]):[0-5]\\d\\b");
    private static final Pattern NON_ARTICLE = Pattern.compile(
            "^(?:图集|图解|视频|短视频|直播|回放|海报|组图|摄影|图片集|专题|图说|一图读懂|点击进入|高清图|大图|微视频)(?:[丨|：:·｜！ ]|$)"
                    + "|[\\[【](?:视频|直播|图集|组图|高清图|图片)[】\\]]|[（(](?:视频|直播|图集|组图|高清图|图片)[)）]$");

    static List<Story> parseList(String source, String data) throws IOException {
        String base = index(source);
        List<Story> result = new ArrayList<>();
        Set<String> urls = new HashSet<>(), titles = new HashSet<>();
        if (CCTV.equals(source)) {
            // JSONP is treated as data, never evaluated.
            int start = data.indexOf('{'), end = data.lastIndexOf('}');
            if (start < 0 || end <= start) throw new IOException("列表内容无效");
            try {
                JSONArray items = new JSONObject(data.substring(start, end+1))
                        .getJSONObject("data").getJSONArray("list");
                for (int i = 0; i < items.length() && result.size() < MAX_ITEMS; i++) {
                    JSONObject row = items.optJSONObject(i);
                    if (row == null || row.optInt("is_ad", 0) != 0 || row.optBoolean("is_ad")
                            || row.has("ad_id") || row.has("ad_url") || row.optBoolean("sponsored")
                            || "ad".equalsIgnoreCase(row.optString("type")) || isAd(row.optString("brief"))) continue;
                    add(result, urls, titles, source, httpsArticle(row.optString("url")), row.optString("title"),
                            row.optString("focus_date"), row.optString("image"));
                }
            } catch (JSONException e) {
                throw new IOException("列表格式已改变", e);
            }
        } else {
            Document doc = Jsoup.parse(data, base);
            doc.select(BLOCKED).remove();
            Map<String,String> covers = covers(doc,source);
            boolean cns = CNS.equals(source);
            for (Element link : doc.select(cns ? ".dd_bt a[href]" : "a[href]")) {
                String time = "";
                if (cns) {
                    Element row = link.closest("li");
                    Element stamp = row == null ? null : row.selectFirst(".dd_time");
                    if (stamp != null) time = stamp.text();
                }
                String url = httpsArticle(link.absUrl("href"));
                add(result, urls, titles, source, url, link.text(), time, covers.get(url));
                if (result.size() >= MAX_ITEMS) break;
            }
        }
        if (result.isEmpty()) throw new IOException("暂无可读新闻");
        return result;
    }

    private static void add(List<Story> out, Set<String> urls, Set<String> titles,
                            String source, String url, String title, String stamp, String photo) {
        Matcher date = article(source).matcher(url);
        if (!date.matches() || urls.contains(url)) return;
        title = clean(title);
        if (title.length() < 8 || title.length() > 88 || title.contains("<")
                || isAd(title) || NON_ARTICLE.matcher(title).find() || !titles.add(title)) return;
        String published = date.group(1) + "-" + date.group(2) + "-" + date.group(3);
        if (CCTV.equals(source) && (!CCTV_IMAGE.matcher(photo).matches()
                || !photo.contains("/" + published.replace('-', '/') + "/"))) photo = "";
        Matcher time = TIME.matcher(stamp);
        if (time.find()) published += " " + time.group();
        urls.add(url);
        out.add(new Story(title, source, published, url, photo == null ? "" : photo));
    }

    private static final Pattern SPACES = Pattern.compile("[\\s\\p{Z}]+");
    private static final Pattern INVISIBLE = Pattern.compile("[\\u200b-\\u200f\\ufeff\\u2060\\u00ad]");
    private static String clean(String s) {
        return SPACES.matcher(INVISIBLE.matcher(s).replaceAll("")).replaceAll(" ").trim();
    }

    // Distinguish a sponsorship label from reporting about advertising,
    // public-interest campaigns or "推广普通话".
    private static final Pattern PROMO = Pattern.compile(
            "^(?:广告|推广|赞助|付费推广|商业推广|品牌推广|商业合作|赞助商|广告位|合作推广|合作稿件|广告链接|商务合作)(?:$|[:：丨｜|·])"
            + "|[【\\[(（](?:广告|推广|赞助|商业推广|商业合作|付费推广|品牌推广|合作稿件|广告位|赞助商)[】\\])）]"
            + "|(?:本文|本篇|本内容|本栏目|本平台|本活动)(?:系|为|属于)(?:广告|商业推广|商业合作|付费推广|品牌宣传|品牌推广|推广内容|合作稿件)"
            + "|(?:本文|本篇|本内容|本栏目|本活动)由.{1,26}(?:赞助|冠名|特约播出|提供推广)"
            + "|(?:点击|扫码|扫描二维码|长按识别|立即|限时|戳这里|点此|识别二维码|长按二维码)(?:下方|左下方|链接|图片|即可|免费|马上){0,3}(?:关注|订阅|下载|领取|参与抽奖|抢购|咨询|购买|加群|领券|下单|查看原文|阅读原文)"
            + "|(?:关注|订阅)(?:我们|本公众号|官方微信公众号)|点击阅读更多|打开.{0,8}(?:客户端|APP)(?:阅读|查看|了解)|下载.{0,8}(?:客户端|APP)(?:阅读|查看|了解)"
            + "|广告投放(?:热线|电话|合作)|优惠券码|专属折扣码|购买链接[:：]|限时秒杀|加微信(?:咨询|领取)|^更多精彩(?:内容|资讯)"
            + "|https?://|www\\.[a-zA-Z0-9-]+\\.", Pattern.CASE_INSENSITIVE);

    public static boolean isAd(String text) {
        if (text == null || text.isEmpty()) return false;
        return PROMO.matcher(SPACES.matcher(INVISIBLE.matcher(text).replaceAll("")).replaceAll("")).find();
    }

    // Restrict extraction to article paragraphs, and strip ad slots even when
    // they contain article-shaped markup, e.g. CNS table.adInContent.
    private static final String UNSAFE = "script,style,noscript,template,iframe,video,audio,object,embed,"
            + "form,button,nav,footer,aside,table,[hidden],[aria-hidden=true],"
            + "[style~=(?i)display\\s*:\\s*none],[style~=(?i)visibility\\s*:\\s*hidden],"
            + "[data-ad],[data-ad-id],[data-ad-slot],[data-advertisement],a[rel~=sponsored],"
            + ".adInContent,.adEditor,.editor,.share,.related,.recommend,.copyright,"
            + "[class~=(?i)(^|[\\s_-])(ad|ads|advert|advertisement|sponsor|sponsored|promoted|promotion|promo|banner|gg)([\\s_-]|$)],"
            + "[id~=(?i)(^|[_-])(ad|ads|advert|advertisement|sponsor|sponsored|promoted|promotion|promo|banner|gg)([_-]|$)]";
    private static final String MEDIA = "figure,figcaption,.image,.caption,.photo,.pictext,[class*=photo_alt]";
    private static final String BLOCKED = UNSAFE + "," + MEDIA;
    private static final Pattern DECORATION = Pattern.compile(
            "^([【\\[(（]?(?:来源|图片来源|图源|视频来源|编辑|责编|责任编辑|校对|策划|统筹|监制|制作|制图|剪辑|审核|摄影|配图|海报|设计|出品|供图|记者|作者|主笔|栏目主持|视觉|图文|海报制作|部分画面来源|画面来源|拍摄|资料来源|文|图|摄) *[：:丨|｜])"
            + "|^(?:[▲△▼▽]|图为|图说|资料图|图片说明|原标题[:：]|相关阅读|相关推荐|延伸阅读|版权声明|免责声明|上一页|下一页|返回首页|点击查看|扫码观看)"
            + "|(?:供图|摄制|摄影|摄|摄于现场|资料图|视频截图|图片来源[^。]{0,35})[。\\s）)】]*$"
            + "|^新华社.{0,30}(?:部|分社|制作|出品)$|^综合新华社记者报道$|^编辑[：:]|\\[!--|htmlVideoCode|newPlayer|@|\\uFFFD");
    private static final Pattern SPONSORED = Pattern.compile(
            "^(?:本文|此文|本篇|此篇|本内容|上述内容|本文内容|以上内容|本文系|本稿件|本栏目|本活动)(?:系|为|属于|是)?(?:广告|商业推广|商业合作|付费推广|品牌宣传|品牌推广|推广内容|合作稿件)"
            + "|^(?:本文|本篇|本内容|本栏目|本活动)由.{1,26}(?:赞助|冠名|特约播出|提供推广)");
    private static final Pattern HAS_HAN = Pattern.compile("[\\u3400-\\u9fff]");
    private static final Pattern ASSIGN = Pattern.compile("\\b(?:var|let|const)\\s+contentdate\\s*=\\s*(['\"])");

    public static String body(Story story) throws IOException {
        return article(story).text;
    }

    static Article article(Story story) throws IOException {
        index(story.source);
        if (!article(story.source).matcher(story.url).matches() || isAd(story.title))
            throw new IOException("此条新闻不可读");
        return parseArticle(story, fetch(story.url));
    }

    static String parseBody(Story story, String html) throws IOException {
        return parseArticle(story,html).text;
    }

    static Article parseArticle(Story story, String html) throws IOException {
        Document doc = Jsoup.parse(html);
        Element main;
        if (CCTV.equals(story.source)) {
            main = doc.selectFirst("#content_area, #content_body, #text_area");
            if (main == null || main.selectFirst("p") == null) {
                for (Element script : doc.select("script:not([src])")) {
                    String value = inlineText(script.data());
                    if (value != null) {
                        main = Jsoup.parseBodyFragment(value).body();
                        break;
                    }
                }
            }
        } else if (CNS.equals(story.source)) {
            main = doc.selectFirst(".left_zw");
        } else if (XH.equals(story.source)) {
            main = doc.selectFirst("#detailContent");
        } else throw new IOException("未知新闻来源");
        if (main == null) throw new IOException("未找到新闻正文");
        for (Element source : doc.select("meta[name=source]")) {
            if (isAd(source.attr("content"))) throw new IOException("推广内容已跳过");
        }
        main.select(UNSAFE + ",[class~=(?i)recommend|related|more-news|hot-news|guess-you|adbox],"
                + "[id~=(?i)recommend|related|more-news|hot-news|guess-you|adbox]").remove();
        Layout layout = new Layout(story,main);
        for (Element p : main.select("p,img")) {
            if (p.normalName().equals("img")) {
                // A picture embedded in a paragraph is handled with its text below.
                if (p.closest("p") == null || p.closest(MEDIA) != null) layout.photo(p,null);
                continue;
            }
            if (layout.captions.contains(p) || p.closest(MEDIA) != null) continue;
            String paragraph = clean(p.text());
            if (SPONSORED.matcher(paragraph.replace(" ", "")).find())
                throw new IOException("推广内容已跳过");
            if (isAd(paragraph) || DECORATION.matcher(paragraph).find()) continue;
            if (p.selectFirst("img") == null) layout.append(paragraph);
            else layout.inline(p);
        }
        if (layout.text.length() < 35) throw new IOException("暂无可朗读正文");
        return layout.finish();
    }

    // Resolve relative filenames against the validated article, never an HTML
    // <base> or an advertising link. Xinhua originals live in one story directory.
    private static String original(Story story, Element img) {
        if (decorative(img) || img.closest("a,[onclick],[data-href],figcaption,.caption,.pictext") != null) return "";
        String raw = img.attr(img.hasAttr("data-src") ? "data-src" : "src").trim();
        if (raw.isEmpty() || raw.length() > 200 || raw.contains("..") || raw.contains("\\")
                || raw.contains("%") || raw.contains("?") || raw.contains("#")) return "";
        String url;
        try {
            url = new URL(new URL(story.url),raw).toString();
        } catch (IOException invalid) {return "";}
        if (!imageUrl(url)) return "";
        if (CCTV.equals(story.source)) return CCTV_IMAGE.matcher(url).matches() ? url : "";
        String directory = story.url.substring(0,story.url.lastIndexOf('/') + 1);
        if (XH.equals(story.source)) return XH_INLINE.matcher(url).matches() && url.startsWith(directory) ? url : "";
        if (CNS_IMAGE.matcher(url).matches() || CNS_INLINE.matcher(url).matches()) return url;
        Matcher local = CNS_LOCAL_IMAGE.matcher(url);
        return local.matches() && url.startsWith(directory) && story.url.endsWith("/"+local.group(1)+".shtml") ? url : "";
    }

    private static final Pattern PHOTO_NOTE = Pattern.compile(
            "^(?:图为|图说|资料图|图片说明|图片来源|▲|△)|(?:供图|记者.{1,14}摄|资料照片)[。\\s）)]*$");

    private static final class Layout {
        final Story story;
        final Element main;
        final StringBuilder text = new StringBuilder();
        final List<Article.Photo> photos = new ArrayList<>();
        final Set<Element> captions = new HashSet<>();
        Layout(Story story, Element main) { this.story = story; this.main = main; }

        Article finish() {
            String body = text.toString();
            for (int i = 0; i < photos.size(); ++i) {
                Article.Photo p = photos.get(i);
                // Some pages use the first sentence of a paragraph as image alt text.
                if (!p.caption.isEmpty() && body.contains(p.caption))
                    photos.set(i,new Article.Photo(p.offset,p.url,""));
            }
            return new Article(body,photos);
        }

        void append(String s) {
            if (s.isEmpty() || s.equals(story.title) || !HAS_HAN.matcher(s).find()
                    || DECORATION.matcher(s).find() || isAd(s)) return;
            if (text.length() > 0) text.append('\n');
            text.append(s);
        }

        // Keep both sides of mixed paragraphs in source order. A rejected
        // image does not add a line break or shift a subsequent anchor.
        void inline(Element paragraph) {
            StringBuilder part = new StringBuilder();
            paragraph.traverse(new NodeVisitor() {
                @Override public void head(Node n,int depth) {
                    if (n instanceof TextNode) part.append(((TextNode)n).getWholeText());
                    else if ("br".equals(n.nodeName())) part.append(' ');
                    else if ("img".equals(n.nodeName())) photo((Element)n,part);
                }
                @Override public void tail(Node n,int depth) {}
            });
            append(clean(part.toString()));
        }

        private Element note(Element img) {
            Element figure = img.closest("figure");
            if (figure != null) return figure.selectFirst("figcaption");
            Element wrapper = img.closest("p,div");
            Element next = (wrapper == null || wrapper == main ? img : wrapper).nextElementSibling();
            if (next == null || next.selectFirst("img") != null) return null;
            if (next.is(".pictext,.caption,figcaption,[class*=photo_alt]")) return next;
            if (!next.normalName().equals("p")) return null;
            String value = clean(next.text());
            if (value.length() > 180) return null;
            return PHOTO_NOTE.matcher(value).find() || (next.selectFirst("[style*=楷体]") != null
                    && (value.contains("摄") || value.contains("@"))) ? next : null;
        }

        void photo(Element img,StringBuilder before) {
            String url = original(story,img);
            if (url.isEmpty()) return;
            Element note = note(img);
            String caption = clean(note != null ? note.text() : img.attr("alt"));
            if (isAd(caption) || SPONSORED.matcher(caption).find()) return;
            if (note != null && !captions.add(note)) caption = "";
            if (caption.length() > 180 || caption.equals(story.title) || caption.equals("图片")
                    || !HAS_HAN.matcher(caption).find()) caption = "";
            if (before != null) {
                append(clean(before.toString()));
                before.setLength(0);
            }
            photos.add(new Article.Photo(text.length(),url,caption));
        }
    }

    /** Read one quoted HTML literal in CCTV's template, never execute JS. */
    private static String inlineText(String script) {
        Matcher m = ASSIGN.matcher(script);
        if (!m.find()) return null;
        char quote = m.group(1).charAt(0);
        StringBuilder out = new StringBuilder();
        for (int i = m.end(); i < script.length(); i++) {
            char c = script.charAt(i);
            if (c == quote) return out.toString();
            if (c == '\\' && i+1 < script.length()) {
                c = script.charAt(++i);
                if (c == 'r' || c == 'n' || c == 't') c = ' ';
                if (c == 'u' || c == 'x') {
                    int count = c == 'u' ? 4 : 2;
                    if (i + count >= script.length()) return null;
                    try { c = (char) Integer.parseInt(script.substring(i+1, i+1+count), 16); }
                    catch (NumberFormatException invalid) { return null; }
                    i += count;
                }
            }
            out.append(c);
        }
        return null;
    }
}
