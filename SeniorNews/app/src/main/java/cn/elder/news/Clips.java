package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;

/** Public video timelines. Keep expiring playback addresses out of Story metadata. */
final class Clips {
    private Clips() {}
    static final String FEED_AGENT="SeniorNews/1.0 (Java)";

    static final class Clip {
        final Story story;
        final int seconds;
        final String videoId, description, channel, origin;
        final List<String> urls;
        final long expires; // epoch seconds, as supplied by the selected rendition

        Clip(Story story, int seconds, String videoId, String description, List<String> urls, long expires) {
            this(story,seconds,videoId,description,urls,expires,"");
        }

        Clip(Story story, int seconds, String videoId, String description, List<String> urls, long expires, String channel) {
            this(story,seconds,videoId,description,urls,expires,channel,"");
        }
        Clip(Story story,int seconds,String videoId,String description,List<String> urls,long expires,String channel,String origin){
            this.origin=origin;
            this.channel=channel==null?"":channel;
            this.story=story;
            this.seconds=seconds;
            this.videoId=videoId;
            this.description=description==null?"":description;
            this.urls=Collections.unmodifiableList(new ArrayList<>(urls));
            this.expires=expires;
        }
    }

    static final Map<String,String> DESKS;
    static {
        Map<String,String> ids = new LinkedHashMap<>();
        ids.put("央视新闻","4492956276");
        ids.put("山西新闻","59686548246");
        ids.put("新华网","4377795668");
        ids.put("齐鲁频道","4194259846");
        ids.put("冀时新闻","3744343345");
        ids.put("极目视频","58908640776");
        ids.put("国际在线","3528285997");
        ids.put("人民日报","104246645773");
        ids.put("北京发布","4052745437");
        ids.put("5号视频","4498814146190012");
        ids.put("纵览新闻","3350785304");
        ids.put("山西日报","3848144516");
        ids.put("湖北日报","51203239760");
        ids.put("凤凰卫视","5488664557");
        ids.put("三沙卫视","52231056096");
        ids.put("爱济南新闻客户端","56749046149");
        ids.put("蓝睛","52695938217");
        ids.put("青蜂侠","61310111598");
        ids.put("九派新闻","69976397723147");
        ids.put("大众新闻-大众日报","3340580883");
        ids.put("经济参考报","1063952956530824");
        ids.put("FM103.1济南交通广播","4668943591");
        ids.put("头条辟谣","62596297771");
        DESKS=Collections.unmodifiableMap(ids);
    }

    private static final int MAX_BYTES=2*1024*1024;
    private static final long DAY=86400L;
    private static final Pattern PAGE=Pattern.compile("https://www\\.toutiao\\.com/video/[1-9][0-9]{14,19}/");
    // Only unmodified HTTPS renditions from the public playback field. The
    // query grammar excludes redirects, arbitrary keys and encoded separators.
    private static final Pattern STREAM=Pattern.compile(
            "https://(?:v(?:(?:26|3)-cha|(?:26|11|9|3)-x|26|11|9|6)\\.toutiaovod\\.com|v3\\.itoutiaovod\\.com)/[a-f0-9]{32}/[a-f0-9]{8}/video/tos/cn/"
            + "tos-cn-ve?-[a-z0-9]{2,12}(?:-ce)?/[A-Za-z0-9_-]{30,60}/\\?a=13&ch=[0-9]{1,18}"
            + "&cr=[0-9]{1,4}&dr=[0-9]{1,4}(?:&er=[0-9]{1,4})?(?:&lr=[a-zA-Z0-9_]{1,20})?&net=[0-9]{1,4}"
            + "&cd=(?:[0-9a-zA-Z]|%7C){1,36}(?:&cv=[0-9]{1,4})?&br=[0-9]{1,6}&bt=[0-9]{1,6}"
            + "&cs=[0-9]{1,4}&ds=[0-9]{1,4}&ft=[a-zA-Z0-9._~-]{1,120}&mime_type=video_mp4"
            + "&qs=[0-9]{1,4}&rc=(?:[a-zA-Z0-9_-]|%3D){1,180}&btag=[a-zA-Z0-9]{1,40}"
            + "(?:&cdn_type=[0-9]{1,4})?&dy_q=[0-9]{1,20}&feature_id=[a-zA-Z0-9]{1,64}&l=[a-zA-Z0-9]{1,64}"
            + "(?:&pdp=online_xy)?(?:&pwid=[0-9]{1,6}&req_cdn_type=r)?");
    private static final Pattern IMAGE=Pattern.compile(
            "https://p(?:3|9|11)-sign\\.toutiaoimg\\.com/(tos-cn-[ip]-[a-z0-9]{2,20}(?:-ce)?/[a-zA-Z0-9_-]{28,64})"
            + "~(?:(?:noop|tplv-tt-svzoom-v3:(?:1280:720|720:1280)|tplv-pk90l89vgd-crop-center-v3:580:326)\\.jpeg"
            + "|tplv-tt-cs0-enhance720p-v2:960:540\\.jpg)"
            + "\\?_iz=(?:3710|31127)&bid=(?:8|16|18|661|674|676)&from=(?:shortvideo|ttvideo)\\."
            + "(?:profile_video|topic_innerflow|video|headline|__all__|news_[a-z]{2,18})&gid=([1-9][0-9]{14,19})"
            + "&lk3s=[a-z0-9]{1,16}&x-expires=[0-9]{10}&x-signature=(?:[a-zA-Z0-9]|%2B|%2F|%3D){16,96}");
    private static final Pattern BAD_IMAGE=Pattern.compile(
            "二维码|扫码|头像|广告|推广|赞助|商品|qrcode|barcode|logo|avatar|advert|sponsor|tracking|pixel|banner",
            Pattern.CASE_INSENSITIVE);

    static boolean video(Story s) {
        return s!=null && s.url!=null && PAGE.matcher(s.url).matches();
    }
    static boolean videoUrl(String url) {
        return url!=null && url.length()<=900 && STREAM.matcher(url).matches();
    }
    static boolean imageUrl(String url) {
        return url!=null && url.length()<=480 && IMAGE.matcher(url).matches()
                && !BAD_IMAGE.matcher(url.substring(0,url.indexOf('?'))).find();
    }

    private static final Pattern SPACE=Pattern.compile("[\\s\\p{Z}\\p{Cf}\\p{Cc}]+");
    private static final Pattern SALES=Pattern.compile(
            "广告|赞助|推广|带货|导购|招商|商业合作|品牌合作|商务合作|冠名|宣传片|代言|联合出品"
            + "|直播间|好物|同款|热销|领券|抢购|促销|返现|福利|限时|团购|折扣|低价|下单|秒杀|优惠|"
            + "大促|直降|领红包|买一送|扫码|二维码|购物车|橱窗|点击链接|免费领|私信|加微信|加群|"
            + "点赞关注|关注我们|抽奖|点击头像|付费|专属|购车|买房|大平层|尾盘|捡漏|新车上市|"
            + "独家合作|新品|爆款|品牌力|国货|种草|匠心品质|实力派|大药房|牙膏|洗发|防脱|去屑|洗护|"
            + "护肤|医美|代餐|保健品|白酒|生肖酒|五粮液|茅台|韩束|俊小白|爱尔眼科|东阿阿胶|"
            + "好品山东|民企先锋|创始人|董事长|企业家|投资秘籍|ETF|荐股|股价|涨停|稳赚|上涨.{0,5}倍|涨了.{1,8}倍|"
            + "品牌|联名款|获赠|礼盒|爆卖|抢鲜|首发价|新车|智驾|湖北移动|绝版酒|品鉴|锁定.{0,8}卫视|敬请期待|"
            + "[<>×]|(?:https?|ftp)[:：]|[a-z0-9-]+\\.(?:cn|com|net|org)\\b",Pattern.CASE_INSENSITIVE);
    private static final Pattern OTHER=Pattern.compile(
            "音乐微电影|音乐视频|主题曲|翻唱|一首歌|一支歌|新歌首发|歌声激昂|歌曲串烧|好听的歌曲|歌词句句|"
            + "纯音乐|经典红歌|[Mm][Vv]|金曲联唱|歌曲欣赏|"
            + "粉丝团|看完这个|猎奇|婚外|情色|出轨|离婚内幕|开撕|打脸|彻底慌|"
            + "终于揭开|看傻|快转|速看|血腥|遗体照|尸体|惨死|毒气实验|正在直播|"
            + "千万流量|黑粉|全程高能|这身材|养不起|变天了|就问你绝不|看得人热血沸腾|"
            + "不看后悔|全网传疯|必看神作|惊天内幕|欲罢不能|公布惊人|火速围观|"
            + "收徒|一对一辅导|投资建议|买入信号|内部推荐|加我|联系本人|客服热线|战神归来|"
            + "看完你(?:就|会)|有大的好事|令[人你]震惊|网友都震撼|耍流氓|太离谱了|小婊|头牌女|"
            + "大美女|太性感|看光了|为了流量|最后揭露|[!！?？]{3,}|"
            + "(?:异常|症状|表现|预兆|信号).{0,14}(?:在敲门|来敲门|悄悄来|在求救|不当回事|来索命)|"
            + "(?:脑梗|心梗|癌症?|肿瘤|血栓|猝死).{0,8}(?:在敲门|盯上|找上门|就怕它|绕着走)|"
            + "不花钱.{0,8}(?:治好|治愈|降糖|治病)|祖传偏方|偏方奇效|神奇疗效|稳赚翻倍|"
            + "彻底说破|下场狼狈|当场傻眼|干懵|太抓马|相当炸裂|硬核回怼|内行人说出实情|"
            + "世界末日.{0,5}震撼|屠宰场.{0,12}惊人|(?:就怕|就靠|全靠)这[一几]招");
    static final Pattern TIMELY=Pattern.compile(
            "今天|今日|明天|明日|今夜|今起|今晨|今晚|刚刚|预警|通知|通告|公告|路况|封路|停运|暂停|"
            + "请绕行|倒计时|本周|即将|早参|预报|降温|气温|暴雨|寒潮|台风|停机|停水|停电|未来[一二三四五六七0-9]天");

    static String clean(String s) {return SPACE.matcher(s).replaceAll(" ").trim();}

    static boolean blocked(String text) {
        if(text==null||text.length()>2048)return true;
        if(text.isEmpty())return false;
        String s=Normalizer.normalize(text,Normalizer.Form.NFKC);
        String compact=SPACE.matcher(s).replaceAll("");
        return Feeds.isAd(s)||SALES.matcher(compact).find()||OTHER.matcher(compact).find();
    }

    // Legacy timelines use snake_case, the public feed uses camelCase.
    private static final String[] UNSAFE = {
                "is_paid","is_pay","need_pay","pay_info","ad_label","ad_creative","need_login","needLogin",
                "is_pay_article","isPayArticle","is_trial","isTrial","is_preview","isPreview","hasPaywall","paywall",
                "is_live","is_rumor","is_private","is_deleted","ban_status","ban_play","is_sponsored",
                "is_commerce","commerce_data","product_list","shopping_info","qrcode","is_qr_code",
                "isAD","isAd","adID","adId","adInfo","adData","adLabel","adCreative","rawAdData",
                "isPromotion","promotionInfo","isSponsored","isCommerce","commerceInfo","commerceData",
                "productInfo","productList","shoppingInfo","shopInfo","buyURL","ecomInfo","goodsInfo",
                "isPaid","isPay","needPay","payInfo","isLive","isRumor","isPrivate","isDeleted",
                "banStatus","banPlay","hasTemaiProduct","isQRCode","videoThirdMonitorURL"
    };
    static boolean excluded(JSONObject o) {
        if(Toutiao.promotional(o))return true;
        for(String key:UNSAFE){
            if(o.isNull(key))continue;
            String value=o.optString(key,"");
            if(!value.isEmpty() && !"0".equals(value) && !"false".equalsIgnoreCase(value))return true;
        }
        return blocked(o.optString("label","")) || blocked(o.optString("label_for_list",""))
                || blocked(o.optString("labelForList",""));
    }

    static String cover(JSONObject row, JSONObject video, String gid) {
        JSONObject original=video.optJSONObject("origin_cover");
        JSONArray list=row.optJSONArray("large_image_list");
        if(excluded(original)||list==null)return "";
        for(int i=0;i<Math.min(3,list.length());i++){
            String url=coverImage(list.optJSONObject(i),gid,original.optString("uri"));
            if(!url.isEmpty())return url;
        }
        return "";
    }

    static String coverImage(JSONObject p, String gid, String expectedUri) {
        if(excluded(p)||p.has("click_url")||p.has("tracking_url")||p.has("landing_url")
                ||p.has("clickURL")||p.has("trackingURL")||p.has("landingURL"))return "";
        String desc=p.optString("alt","")+" "+p.optString("title","")+" "+p.optString("desc","");
        if(blocked(desc)||BAD_IMAGE.matcher(desc).find())return "";
        int width=p.optInt("width"),height=p.optInt("height");
        if(width<120||height<100||width>height*3L||height>width*3L)return "";
        String url=p.optString("url","");
        if(!imageUrl(url))return "";
        Matcher m=IMAGE.matcher(url);
        return m.matches() && gid.equals(m.group(2)) && m.group(1).equals(p.optString("uri"))
                && (expectedUri==null||m.group(1).equals(expectedUri)) ? url : "";
    }

    private static boolean matchesPublisher(JSONObject user,String name,String uid,boolean creator){
        if(excluded(user)||!uid.equals(user.optString("user_id")))return false;
        return creator?name.equals(user.optString("name"))&&!user.optBoolean("is_blocked")&&user.optInt("is_blocked")==0
                :name.equals(Toutiao.verified(user));
    }
    private static Clip read(String name,String uid,JSONObject row,long now,SimpleDateFormat fmt,boolean creator){
        // Video cards do not supply the group_source or item_id_str fields
        // required by the text feed. Keep the original 64-bit group IDs intact.
        if(excluded(row)||row.optInt("cell_type",-1)!=0||row.optInt("article_type",-1)!=2
                ||!row.isNull("group_source")||row.optInt("article_sub_type")!=0
                ||!row.optBoolean("has_video")||!"ugc_video".equals(row.optString("video_source")))return null;
        JSONObject author=row.optJSONObject("user_info");
        if(!name.equals(row.optString("source"))||!matchesPublisher(author,name,uid,creator))return null;
        JSONObject user=row.optJSONObject("user");
        if(user!=null){
            JSONObject info=user.optJSONObject("info");
            if(!matchesPublisher(info,name,uid,creator))return null;
        }
        String gid=row.optString("group_id","");
        if(!gid.matches("[1-9][0-9]{14,19}")||!gid.equals(row.optString("item_id"))
                ||!gid.equals(row.optString("item_id_str",gid)))return null;
        String raw=clean(row.optString("title",""));
        String description=clean(row.optString("abstract",""));
        if(raw.length()>120||blocked(raw)||blocked(description))return null;
        String title=clean(raw.replace("#媒体原创","").replace("#媒体精选","").replace("#",""));
        if(title.length()<5||blocked(title)||Screening.unsuitable(title)||Quality.blockArticle(title,description))return null;
        long published=row.optLong("publish_time");
        long maxAge="头条辟谣".equals(name)?30*DAY:7*DAY;
        if(published<now-maxAge||published>now+300
                ||(TIMELY.matcher(title).find() && (now+28800)/DAY!=(published+28800)/DAY))return null;

        JSONObject video=row.optJSONObject("video");
        if(excluded(video))return null;
        String vid=row.optString("video_id","");
        int seconds=row.optInt("video_duration");
        JSONObject addr=video.optJSONObject("play_addr");
        if(!vid.matches("v[a-z0-9]{31}")||!vid.equals(video.optString("video_id"))||excluded(addr)
                ||!vid.equals(addr.optString("uri"))||seconds<6||seconds>900||seconds!=video.optInt("duration"))return null;
        JSONArray choices=video.optJSONArray("play_addr_list");
        if(choices==null)return null;
        for(int i=0;i<Math.min(8,choices.length());i++){
            JSONObject quality=choices.optJSONObject(i);
            if(excluded(quality)||!vid.equals(quality.optString("video_id",vid))||!"480p".equals(quality.optString("definition"))
                    ||!"mp4".equals(quality.optString("vtype"))||!"h264".equals(quality.optString("codec_type")))continue;
            long size=quality.optLong("size"),expires=quality.optLong("url_expire");
            if(size<=0||size>96L*1024*1024||expires<=now||expires>now+7*DAY)continue;
            JSONArray links=quality.optJSONArray("play_url_list");
            if(links==null)continue;
            List<String> urls=new ArrayList<>();
            for(int j=0;j<Math.min(4,links.length())&&urls.size()<2;j++){
                String url=links.optString(j,"");
                if(videoUrl(url)&&!urls.contains(url))urls.add(url);
            }
            if(urls.isEmpty())continue;
            Story story=new Story(title,name,fmt.format(new Date(published*1000L)),
                    "https://www.toutiao.com/video/"+gid+"/",cover(row,video,gid),uid);
            return new Clip(story,seconds,vid,description,urls,expires,creator?"creator":"");
        }
        return null;
    }

    static List<Clip> parse(String name,String json) throws IOException {
        return parse(name,DESKS.get(name),json,false);
    }
    static List<Clip> parseCreator(Story seed,String json)throws IOException{
        if(!PublicFeed.independent(seed))throw new IOException("无效的视频作者");
        return parse(seed.source,seed.authorId,json,true);
    }
    static List<Clip> creatorVideos(Story seed)throws IOException{
        if(!PublicFeed.independent(seed))throw new IOException("无效的视频作者");
        return parseCreator(seed,download("feed/dongtai/v1/?category=profile_video&visited_uid="+seed.authorId));
    }
    private static List<Clip> parse(String name,String uid,String json,boolean creator)throws IOException{
        if(uid==null||json==null||json.length()>MAX_BYTES)throw new IOException("视频列表不可用");
        try {
            JSONObject root=new JSONObject(json);
            if(!"success".equals(root.optString("message"))||excluded(root))throw new IOException("视频列表暂不可用");
            JSONArray cards=root.getJSONArray("data");
            SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
            fmt.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
            List<Clip> result=new ArrayList<>();
            Set<String> ids=new HashSet<>(),videos=new HashSet<>(),titles=new HashSet<>();
            long now=System.currentTimeMillis()/1000;
            for(int i=0;i<Math.min(30,cards.length());i++){
                JSONObject card=cards.optJSONObject(i);
                if(excluded(card))continue;
                try {
                    JSONObject row=card.optJSONObject("content");
                    if(row==null)row=new JSONObject(card.getString("content"));
                    Clip c=read(name,uid,row,now,fmt,creator);
                    if(c!=null&&ids.add(c.story.url)&&videos.add(c.videoId)
                            &&titles.add(Recent.normalizedTitle(c.story)))result.add(c);
                }catch(JSONException ignored){/* A malformed card need not hide other stories. */}
            }
            return result;
        }catch(JSONException e){throw new IOException("视频列表格式异常");}
    }

    static List<Clip> fetch(String name)throws IOException{
        String uid=DESKS.get(name);
        if(uid==null)throw new IOException("未知视频来源");
        return parse(name,download("feed/dongtai/v1/?category=profile_video&visited_uid="+uid));
    }

    static String download(String route)throws IOException{
        HttpsURLConnection c=(HttpsURLConnection)new URL(
                "https://api.toutiaoapi.com/api/"+route+"&count=20&aid=13").openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(5500);
        c.setReadTimeout(7500);
        if(route.startsWith("news/feed/v88/"))c.setRequestProperty("User-Agent",FEED_AGENT);
        c.setRequestProperty("Accept","application/json");
        c.setRequestProperty("Accept-Encoding","gzip");
        try{
            if(c.getResponseCode()!=200)throw new IOException("获取视频列表失败");
            try(InputStream raw=c.getInputStream();
                InputStream in="gzip".equalsIgnoreCase(c.getContentEncoding())?new GZIPInputStream(raw):raw;
                ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(Thread.currentThread().isInterrupted())throw new IOException("已取消");
                    if(out.size()+n>MAX_BYTES)throw new IOException("视频列表过大");
                    out.write(buf,0,n);
                }
                return out.toString("UTF-8");
            }
        }finally{c.disconnect();}
    }
}
