package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.text.Normalizer;
import java.util.Arrays;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

/** Public topic stream. Only approved text and at most one matching CDN
 * still image are returned. This parser never opens links from the stream. */
final class Toutiao {
    private Toutiao() {}
    private static final Pattern TOPIC = Pattern.compile(
            "https://www\\.toutiao\\.com/trending/([0-9]{5,24})/");
    private static final int LIMIT = 2 * 1024 * 1024;

    static String body(Story s) throws IOException {
        return body(s,null);
    }

    static String body(Story s, Consumer<String> image) throws IOException {
        Matcher topic = TOPIC.matcher(s.url);
        if (!topic.matches()) throw new IOException("话题地址无效");
        if (Feeds.isAd(s.title) || Screening.unsuitable(s.title)) return "";
        return parse(s.title,topicJson(topic.group(1)),image);
    }

    static String topicJson(String id)throws IOException{
        if(!id.matches("[1-9][0-9]{4,23}"))throw new IOException("话题编号无效");
        String address = "https://api.toutiaoapi.com/api/feed/topic_innerflow/v1/?query_id="
                + id + "&offset=0&count=20&aid=13&category=topic_innerflow";
        HttpsURLConnection c = (HttpsURLConnection) new URL(address).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);
        c.setReadTimeout(8000);
        c.setRequestProperty("Accept", "application/json");
        c.setRequestProperty("Accept-Encoding", "gzip");
        try {
            if (c.getResponseCode() != 200) throw new IOException("话题暂不可用");
            try (InputStream raw = c.getInputStream();
                 InputStream in = "gzip".equalsIgnoreCase(c.getContentEncoding())
                         ? new GZIPInputStream(raw) : raw;
                 ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = in.read(buf)) != -1) {
                    if (Thread.currentThread().isInterrupted()) throw new IOException("已取消");
                    if (out.size()+n > LIMIT) throw new IOException("话题数据过大");
                    out.write(buf,0,n);
                }
                return out.toString("UTF-8");
            }
        } finally {
            c.disconnect();
        }
    }

    // Match the verified institution, not the display name. A verified
    // individual, enterprise or creator badge alone is never sufficient.
    private static final Set<String> MEDIA = new HashSet<>(Arrays.asList((
            "新华社 新华网 新华社客户端 人民日报 人民日报客户端 人民网 人民日报海外版 海外网 人民日报评论"
            + " 央视新闻 央视网 央视财经 央视新闻客户端 央广网 央视社会与法 中央广播电视总台 中国之声"
            + " 中国新闻网 中新网 中国新闻社 中新社 中国日报 中国日报网 光明日报 光明网 经济日报 中国经济网"
            + " 中国青年报 中国青年网 中青网旗下青蜂侠 工人日报 中国妇女报 科技日报 法治日报 健康报"
            + " 中国气象局 中国气象报 中国天气网 国家应急广播 国际在线 环球时报 环球网 中国军网"
            + " 中国互联网联合辟谣平台 中国应急管理报 澎湃新闻 新京报 北京日报 北京晚报 北京青年报"
            + " 新民晚报 解放日报 上观新闻 文汇报 南方日报 南方都市报 羊城晚报 广州日报 深圳特区报"
            + " 南方网 湖北日报 楚天都市报 楚天都市报视频 极目新闻 九派新闻 封面新闻 四川日报"
            + " 四川日报川观新闻SCOL 红星新闻 成都商报 重庆日报 华龙网 大众日报 大众网 半岛网 齐鲁晚报"
            + " 陕西日报 西安日报 华商报 山西日报 江西日报 浙江日报 钱江晚报 潮新闻 河南日报 大河报"
            + " 云南日报 昆明日报掌上春城 洛阳日报社 济南日报报业集团爱济南新闻客户端 现代快报 扬子晚报"
            + " 经济参考报 经济参考报社有限责任公司 中国证券报 证券时报 上海证券报 每日经济新闻"
            + " 21世纪经济报道 中国基金报 长城新媒体（河北）股份有限公司长城财经"
            + " 凤凰卫视 三沙卫视 天津广播电视台 北京广播电视台 上海广播电视台 济南交通广播"
            + " 湖北省气象局 湖北广播电视台 日照广播电视台 江西广播电视台 江西广播电视台江西新闻联播"
            + " 江西新闻广播 江西旅游广播热度新闻栏目 江西广播电视网络传媒有限公司 南昌广播电视台"
            + " 广东广播电视台 广东广播电视台珠江新闻眼 河南广播电视台 湖南广播电视台 山东广播电视台"
            + " 山东广播电视台电视齐鲁频道 青岛市广播电视台 山西广播电视台 山西新闻联播 山西交通广播"
            + " 北京市政府新闻办公室 今日头条官方辟谣 央广网文化传媒有限公司 中央广播电视总台央视新闻 滨州传媒集团 九派新闻旗下快资讯 新华财经 燕赵都市报 海报新闻 河北广播电视台").split(" ")));
    private static final Pattern HANDLE = Pattern.compile("[\\u3400-\\u9fffA-Za-z0-9·.（）()\\-]{2,25}");

    static String verified(JSONObject u) {
        if (u==null || !(u.optBoolean("user_verified") || u.optInt("user_verified")==1)
                || u.optBoolean("ban_status")) return "";
        String name = u.optString("name","").trim();
        return media(name,u.optString("verified_content",""))?name:"";
    }
    static boolean media(String name,String verifiedContent) {
        String info = verifiedContent.trim().replace("《","").replace("》","").replaceFirst(" 头条精选作者$","");
        if (!HANDLE.matcher(name).matches() || !info.endsWith("账号")) return false;
        return MEDIA.contains(info.replaceFirst("(?:官方|旗下)?账号$",""));
    }

    static boolean promotional(JSONObject v) {
        if (v==null || v.optBoolean("is_ad") || v.optInt("is_ad",0)!=0 || v.optBoolean("is_promotion")
                || v.optInt("is_promotion",0)!=0 || "ad".equalsIgnoreCase(v.optString("type"))) return true;
        for (String key : new String[]{"ad_id","ad_info","raw_ad_data","ad_data","commerce_info",
                "product_info","shop_info","buy_url","promotion_info","ecom_info","goods_info"}) {
            if (!v.isNull(key) && !v.optString(key).isEmpty() && !"0".equals(v.optString(key))) return true;
        }
        return false;
    }

    private static final Pattern SALES = Pattern.compile(
            "点赞.{0,3}关注|评论区.{0,8}(?:留言|抽奖|链接|下单|见)|薅羊毛|免费送|送好礼|加粉丝团|直播带货"
            + "|好物推荐|商品橱窗|购物车|点我购买|抢先购|扫码|点击链接|领券|下单|返现|折扣码|福利群|优惠码|免费领|领红包|领补贴|折扣|专属优惠|链接在|爆款|限量抢|限时抢|买一送|同款在|团购价|直播间|扫码购|送福利"
            + "|限时优惠|专属福利|私信|[V微]信号|加微信|付费内容|点击头像|带货|合作推广|商业合作|商务合作"
            + "|[<>]|(?:https?|ftp)[:：]|[a-z0-9-]+\\.(?:cn|com|net|org)\\b",Pattern.CASE_INSENSITIVE);
    private static final Pattern SUFFIX = Pattern.compile(
            "#[\\p{L}\\p{N}_·]{1,14}$");

    private static String clean(String raw) {
        String s = raw.replaceAll("[\\p{Cf}]+","").replaceAll("[\\p{Z}\\t]+"," ")
                .replaceAll("\\s*\\n\\s*","\n").trim();
        s = s.replace("#媒体原创","").trim();
        // Remove trailing discovery tags, preserving in-sentence words, quoted
        // context, source attribution and line breaks. Never truncate a post.
        for(int i=0;i<8;i++) {
            Matcher m=SUFFIX.matcher(s);
            if (!m.find() || m.start()<18) break;
            s=s.substring(0,m.start()).trim();
        }
        return s.replace('#',' ').replaceAll(" +"," ").trim();
    }

    private static String compact(String s) {
        return s.replaceAll("[^\\u3400-\\u9fffA-Za-z0-9]","");
    }

    // A platform topic can include adjacent stories. Avoid entries which only
    // share a short leading attribution ("外交部：", "专家：") or a date.
    private static int overlap(String topic, String text) {
        String key = compact(topic.replaceFirst("^.{1,5}[:：]",""));
        Set<String> overlap = new HashSet<>();
        for(int i=1;i<key.length();i++){
            char a=key.charAt(i-1), b=key.charAt(i);
            if(Character.isDigit(a)&&Character.isDigit(b)) continue;
            String pair=key.substring(i-1,i+1);
            if(text.contains(pair)) overlap.add(pair);
        }
        return overlap.size();
    }

    // Accept exactly the public CDN formats and rendition parameters observed
    // on the topic stream. Never edit the supplied URL or follow an author link.
    private static final Pattern IMAGE = Pattern.compile(
            "https://p3-sign\\.toutiaoimg\\.com/(tos-cn-[ip]-[a-z0-9-]{2,24}/[a-zA-Z0-9_-]{28,80})~"
            + "(?:noop|tplv-(?:tt-cs0|tt-post|shrink|tt-shrinkv2):[1-9]\\d{2,3}:[1-9]\\d{2,3}|[1-9]\\d{2,3}x[1-9]\\d{2,3}_cs)"
            + "\\.(?:jpeg|webp)\\?_iz=\\d{1,8}&bid=\\d{1,8}&from=(post|shortvideo|article)\\.topic_innerflow"
            + "&gid=(\\d{5,24})&lk3s=[a-z0-9]{1,20}&x-expires=\\d{10}&x-signature=(?:[A-Za-z0-9]|%2B|%2F|%3D){16,96}");
    private static final Pattern BAD_IMAGE = Pattern.compile(
            "二维码|条形码|扫一扫|头像|广告|扫码|赞助|推广|水印|占位图|商品|用户图标"
            + "|qrcode|qr[_ -]?code|barcode|avatar|profile|logo|placeholder|banner|sponsor|advert|tracking|pixel",
            Pattern.CASE_INSENSITIVE);

    static boolean imageUrl(String url) {
        return url!=null && url.length()<=640 && IMAGE.matcher(url).matches()
                && !BAD_IMAGE.matcher(url.substring(0,url.indexOf('?'))).find();
    }

    static String matching(JSONObject picture, String source, String id) {
        if (promotional(picture) || id.isEmpty()) return "";
        for(String k:new String[]{"qr_code","qrcode","is_qr_code","is_avatar","tracking_url","click_url",
                "landing_url","redirect_url","action_url","monitor_url"}) {
            if (!picture.isNull(k)) return "";
        }
        for(String k:new String[]{"title","caption","alt","desc","description","image_type","type","label","tag"}) {
            String info=picture.optString(k,"");
            if (BAD_IMAGE.matcher(info).find() || Feeds.isAd(info) || SALES.matcher(info).find()) return "";
        }
        int width=picture.optInt("width",0),height=picture.optInt("height",0);
        if ((width!=0 && width<120) || (height!=0 && height<100)
                || (width>0 && height>0 && (width>height*3L || height>width*3L))) return "";
        String uri=picture.optString("uri","");
        JSONArray alternatives=picture.optJSONArray("url_list");
        int count=alternatives==null?0:Math.min(4,alternatives.length());
        for(int i=-1;i<count;i++) {
            Object value=i<0 ? picture.opt("url") : alternatives.opt(i);
            if (value instanceof JSONObject) value=((JSONObject)value).opt("url");
            if (!(value instanceof String) || !imageUrl((String)value)) continue;
            Matcher match=IMAGE.matcher((String)value);
            if (match.matches() && uri.equals(match.group(1)) && source.equals(match.group(2))
                    && id.equals(match.group(3))) return (String)value;
        }
        return "";
    }

    private static String cover(JSONObject row,int type) {
        if (type==49) {
            JSONObject raw=row.optJSONObject("raw_data");
            JSONObject video=raw.optJSONObject("video");
            if (promotional(video)) return "";
            String id=raw.optString("group_id_str","");
            JSONObject original=video.optJSONObject("origin_cover");
            String full=matching(original,"shortvideo",id);
            if (full.isEmpty()) return "";
            // Some media accounts supply an identical placeholder in their
            // share card. Only accept a rendition of this video's actual frame.
            JSONObject share=raw.optJSONObject("share_info");
            JSONObject small=share==null?null:share.optJSONObject("cover_image");
            if(small!=null && !promotional(share)
                    && original.optString("uri").equals(small.optString("uri"))) {
                String thumb=matching(small,"shortvideo",id);
                if(!thumb.isEmpty()) return thumb;
            }
            return full;
        }
        boolean post=type==32;
        String source=post?"post":"article";
        String id=row.optString(post?"thread_id_str":"item_id_str","");
        if (!post) {
            String middle=matching(row.optJSONObject("middle_image"),source,id);
            if(!middle.isEmpty())return middle;
        }
        String[] fields=post ? new String[]{"thumb_image_list","detail_cover_list","large_image_list"}
                : new String[]{"image_list","large_image_list"};
        for(String key:fields) {
            JSONArray list=row.optJSONArray(key);
            if(list==null)continue;
            for(int i=0;i<Math.min(3,list.length());i++) {
                String url=matching(list.optJSONObject(i),source,id);
                if(!url.isEmpty()) return url;
            }
        }
        return "";
    }

    private static final class Entry {
        final String author,text,label,key,cover;
        final int score,imagePriority;
        Entry(String author,String label,String text,String key,int score,String cover,int imagePriority){
            this.author=author; this.label=label; this.text=text; this.key=key; this.score=score;
            this.cover=cover; this.imagePriority=imagePriority;
        }
    }

    private static Entry read(String topic, JSONObject item, boolean withImage) throws JSONException {
        if(promotional(item)) return null;
        JSONObject row = item.optJSONObject("content");
        if(row==null) row=new JSONObject(item.getString("content"));
        if(promotional(row)) return null;
        String text, media, label;
        int type = row.optInt("cell_type",-1);
        if(type==32) {
            media=verified(row.optJSONObject("user"));
            label="微头条";
            text=row.optString("content","");
        } else if(type==49) {
            JSONObject raw=row.optJSONObject("raw_data");
            if(promotional(raw)) return null;
            JSONObject user=raw.optJSONObject("user");
            media=verified(user==null ? null : user.optJSONObject("info"));
            label="视频配文";
            text=raw.optString("title","");
        } else if(type==0) {
            media=verified(row.optJSONObject("user_info"));
            String title=row.optString("title","");
            if(Feeds.isAd(title)||SALES.matcher(title).find()||Quality.blockTitle(title))return null;
            text=row.optString("abstract","");
            label="文章摘要";
        } else return null;
        if(media.isEmpty() || text.length()<18 || text.length()>4000) return null;
        String normalized=Normalizer.normalize(text,Normalizer.Form.NFKC);
        String plain=normalized.replaceAll("[\\s\\p{Z}\\p{Cf}]","");
        if (Feeds.isAd(normalized) || SALES.matcher(plain).find() || Screening.unsuitable(text)
                || Quality.blockArticle(topic,text)) return null;
        text=clean(text);
        String key=compact(text);
        if(key.length()<18 || key.equals(compact(topic)) || text.endsWith("…") || text.endsWith("...")) return null;
        int match=overlap(topic,key);
        if (match<2) return null;
        int score=(type==49?0:50)+Math.min(match,12)*5+Math.min(key.length(),180)/6;
        String photo=withImage && !BAD_IMAGE.matcher(plain).find() ? cover(row,type) : "";
        return new Entry(media,label,text,key,score,photo,type==32?3:type==49?2:1);
    }

    static String parse(String title,String json) throws IOException {
        return parse(title,json,null);
    }

    static String parse(String title,String json,Consumer<String> image) throws IOException {
        if(Feeds.isAd(title) || Screening.unsuitable(title)) return "";
        List<Entry> entries=new ArrayList<>();
        try{
            JSONObject root=new JSONObject(json);
            int status = root.optInt("errno",0);
            if ((status!=0 && status!=20100) || !"success".equals(root.optString("message","success"))) throw new IOException("话题暂时无法读取");
            JSONArray data=root.getJSONArray("data");
            for(int i=0;i<Math.min(32,data.length());i++){
                try{
                    Entry e=read(title,data.optJSONObject(i),image!=null);
                    if(e!=null)entries.add(e);
                }catch(JSONException ignored){ /* malformed individual card */ }
            }
        }catch(JSONException malformed){
            throw new IOException("话题格式已变化",malformed);
        }
        Collections.sort(entries,(a,b)->Integer.compare(b.score,a.score));
        StringBuilder result=new StringBuilder();
        Set<String> authors=new HashSet<>(),texts=new HashSet<>();
        Entry illustrated=null;
        for(Entry e:entries){
            boolean duplicate=false;
            for(String known:texts) if(known.contains(e.key)||e.key.contains(known)){duplicate=true;break;}
            if(duplicate || !authors.add(e.author))continue;
            texts.add(e.key);
            if(!e.cover.isEmpty() && (illustrated==null || e.imagePriority>illustrated.imagePriority))
                illustrated=e;
            if(result.length()>0)result.append("\n\n");
            result.append(e.author).append("  ·  ").append(e.label).append('\n').append(e.text);
            if(authors.size()>=3)break;
        }
        if(image!=null && illustrated!=null) image.accept(illustrated.cover);
        return result.toString();
    }
}
