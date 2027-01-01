package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.*;
import java.net.URL;
import java.text.Normalizer;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HttpsURLConnection;

/** Public recommendations. No login, tracking ID or local preferences go into these requests. */
final class PublicFeed {
    private PublicFeed(){}
    private static final int LIMIT=2*1024*1024;
    private static final List<String> CATEGORIES=Collections.unmodifiableList(Arrays.asList(
            "recommend","news_hot","news_sports","news_car","news_world","news_finance","news_military","dynamic"));
    private static final Pattern GID=Pattern.compile("[1-9][0-9]{14,19}");
    private static final Pattern UID=Pattern.compile("[1-9][0-9]{3,18}");
    private static final Pattern SPACE=Pattern.compile("[\\s\\p{Z}]+");
    private static final Pattern HIDDEN=Pattern.compile("[\\p{Cf}\\p{Cc}]");
    private static final Pattern MARKS=Pattern.compile("[\\p{Z}\\p{P}\\p{S}\\p{Cf}\\s]+");
    private static final Pattern OFFICIAL=Pattern.compile(
            "新华社|中央电视台|央视网|中国新闻网|中国新闻社|官方(?:发布|账号|认证)|人民政府|"
            +"国务院|社保局|医保局|公安[部局]|人民法院|人民检察院|卫健委|国家.{0,7}(?:总局|管理局|委员会)");
    private static final Pattern BAIT=Pattern.compile(
            "彻底(?:慌了|变天|傻眼|崩了)|傻眼了?|国破家亡|惨不忍睹|悔不当初|破防了|惊掉下巴|"
            +"不看就亏|这下惨了|自掘坟墓|这下.{0,8}坐不住|内幕曝光|天塌了|跪着看完|未删减版|"
            +"惊天反转|全网都在传|号角已吹响|不敢相信|一看.{0,8}就(?:懂了|明白了)|"
            +"美军悬了|全民极致高收入|板上钉钉|一夜之间.{0,8}(?:翻身|暴富|崩盘)|谁敢抗衡|风向变了|"
            +"担心的(?:事|情况)(?:来了|出现|发生)|太意外|好家伙|揭露.{0,8}真相|又曝.{0,8}黑科技|"
            +"(?:传来|迎来)噩耗|政坛大地震|美女最多|美女如云|终于发现|大势已定|大局基本定了|"
            +"可怕的共识|网友炸裂|谁能想到|没料到|果然都被.{1,8}说中了|来势汹汹.{0,12}只需|"
            +"高位接盘|追涨杀跌|涨停板|千军万马来相见|推荐个股|抄底|必涨|暴富|下行空间已很小|"
            +"请加微信|免费荐股|私信领取|点击下方|加入粉丝群|内部渠道|领取红包|官方客服|"
            +"(?:医生|专家)不会告诉你|(?:补贴|养老金|社保|医保).{0,8}速领|"
            +"(?:福彩|体彩|彩票|双色球|大乐透|排列三).{0,28}(?:本期看好|走势分析|预测|选号|胆码|码精选)|"
            +"(?:退休|老人|养老).{0,20}(?:提前备好|必须闯过|一定要熬过).{0,6}(?:道关|道坎|大劫)");
    private static final Pattern HIGH_RISK=Pattern.compile(
            "(?:新规|通知|刚刚宣布).{0,20}(?:退休金|养老金|社保|医保|补贴|事业单位)|"
            +"(?:医保卡|养老金|退休金|社保金|补贴).{0,25}(?:永久|永远|人人有份|新规|每人|即日起|日起|提前发)|"
            +"(?:吃|喝|饮|睡|坚持).{0,14}(?:抗癌|防癌|血栓|前列腺|糖尿病|降压|降糖|高血压)|"
            +"(?:癌症|前列腺|高血压|糖尿病|心脏病|血栓|甲流).{0,14}(?:常吃|病人吃|一定要|千万别|只需|建议吃)|"
            +"(?:病|癌|心梗|血栓|高血压|糖尿病).{0,8}(?:吃它|有救|特效|秘方|克星|偏方)|"
            +"(?:投资|股票|基金|白银|黄金).{0,14}(?:走势预测|翻倍|稳赚|买入|最后机会|买点|卖点|止盈|补仓)");
    private static final String[] BLOCKED_FIELDS={
            "isAD","isAd","is_ad","adID","adId","ad_id","adInfo","ad_info","adData","ad_data","rawAdData","adCell",
            "adCreative","creativeId","adLabel","isPromotion","is_promotion","promotionInfo","promotion_info",
            "commerceInfo","commerce_info","productInfo","product_info","goodsInfo","shopInfo","buyURL",
            "isPay","isPaid","needPay","payInfo","paywall","isPayArticle","isTrial","isPreview","needLogin",
            "is_paid","is_pay","need_pay","pay_info","is_pay_article","is_trial","is_preview","need_login",
            "hasVideo","has_video","isLive","is_live","isRumor","is_rumor","isDeleted","isPrivate",
            "isBanned","banStatus","ban_status","isBlocked","isTruncated","isSponsored",
            "isAdvertisement","ad","hasAd","ad_id_str","sponsored","isCommercial","isPaidContent",
            "hasPaywall","needPurchase","is_partial","isPartial","is_risk","isRisk",
            "is_deleted","is_private","is_banned","is_blocked","is_truncated","is_sponsored",
            "has_ad","is_commercial","has_paywall","need_purchase","is_paid_content","is_advertisement",
            "has_mp4_video","has_m3u8_video","video_id","video_play_info","video_duration"
    };
    static List<String> categories(){return CATEGORIES;}

    static List<Story> fetch(String category)throws IOException{
        return fetch(category,new FeedPages());
    }

    static List<Story> fetch(String category,FeedPages pages)throws IOException{
        return fetch(category,pages,null);
    }

    static List<Story> fetch(String category,FeedPages pages,Community.Batch posts)throws IOException{
        if(!CATEGORIES.contains(category))throw new IOException("无效的推荐栏目");
        FeedPages.Page page=pages.begin(category);
        String base="https://api.toutiaoapi.com/api/";
        String path=category.equals("dynamic")?"feed/dongtai/v1/?":"news/feed/v88/?category="
                +(category.equals("recommend")?"__all__":category)+"&";
        HttpsURLConnection c=(HttpsURLConnection)new URL(base+path+"count=20&aid=13"+page.query()).openConnection();
        c.setConnectTimeout(5500);c.setReadTimeout(7500);c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent",Clips.FEED_AGENT);
        c.setRequestProperty("Accept","application/json");c.setRequestProperty("Accept-Encoding","gzip");
        try{
            if(c.getResponseCode()!=200)throw new IOException("推荐暂时不可用");
            try(InputStream raw=c.getInputStream();
                InputStream in="gzip".equalsIgnoreCase(c.getContentEncoding())?new GZIPInputStream(raw):raw;
                ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException("已取消");
                    if(out.size()+n>LIMIT)throw new IOException("列表过大");
                    out.write(buf,0,n);
                }
                return parse(category,out.toString("UTF-8"),System.currentTimeMillis()/1000L,page,posts);
            }
        }finally{c.disconnect();}
    }

    static boolean blocked(JSONObject o){
        if(o==null)return false;
        for(String key:BLOCKED_FIELDS){
            if(o.isNull(key))continue;
            String v=o.optString(key,"");
            if(!v.isEmpty()&&!"0".equals(v)&&!"false".equalsIgnoreCase(v))return true;
        }
        String label=o.optString("label","")+o.optString("tag","")+o.optString("richContent","");
        return label.matches(".*(?:广告|推广|赞助|付费|专栏|直播).*")
                ||"ad".equalsIgnoreCase(o.optString("type"))||Toutiao.promotional(o);
    }
    private static String compact(String text){
        return MARKS.matcher(Normalizer.normalize(text,Normalizer.Form.NFKC)).replaceAll("");
    }

    // An ordinary byline needs no badge. The names and IDs of known newsrooms
    // are identity checks, never a requirement that an author be in that set.
    static boolean author(String name,String uid,boolean verified,String auth){
        if(name.isEmpty()||name.length()>40||!UID.matcher(uid).matches()
                ||HIDDEN.matcher(name).find()||name.matches(".*[<>/@\\\\].*")||Feeds.isAd(name))return false;
        String normalized=compact(name);
        if(normalized.isEmpty()||BAIT.matcher(normalized).find())return false;
        for(Map.Entry<String,String> desk:Headlines.DESKS.entrySet()){
            if(normalized.equals(compact(desk.getKey()))||uid.equals(desk.getValue())){
                return name.equals(desk.getKey())&&uid.equals(desk.getValue())&&verified&&Toutiao.media(name,auth);
            }
        }
        if(normalized.matches(".*(?:央视新闻|人民日报|人民网|新华网|央广网|头条辟谣)(?:官方|本部|总部|认证|发布|客服|快讯).*"))return false;
        if(normalized.matches(".*(?:央视新闻|人民日报|人民网|新华网|央广网|头条辟谣).*")
                ||OFFICIAL.matcher(normalized).find()){
            String agency=compact(auth);
            return verified&&agency.contains(normalized)&&agency.endsWith("账号");
        }
        return true;
    }

    // This is a rotating sample of the public feed, not a request for a viewer's
    // preferred author. Never allow the supplemental desk path to lose its checks.
    static boolean independent(Story owner){
        return owner!=null&&author(owner.source,owner.authorId,false,"")
                &&!Clips.DESKS.containsKey(owner.source)&&!Clips.DESKS.containsValue(owner.authorId)
                &&!owner.source.matches(".*(?:政府|官方|头条客服|报社|日报|电视台|新闻客户端|融媒|新闻网|发布厅).*")
                &&!owner.source.equals(Paper.HOT)&&!owner.source.equals("头条热榜")
                &&!Clips.blocked(owner.source)&&!Screening.unsuitable(owner.source);
    }
    static Story pickCreator(List<Story> open,int round){
        Map<String,Story> choices=new LinkedHashMap<>();
        for(Story s:open)if(independent(s))choices.putIfAbsent(s.authorId,s);
        return choices.isEmpty()?null:new ArrayList<>(choices.values()).get(Math.floorMod(round,choices.size()));
    }
    static List<Story> creatorArticles(Story seed,String json,long now)throws IOException{
        if(!independent(seed))throw new IOException("无效的作者");
        List<Story> result=new ArrayList<>();
        for(Story s:parse("recommend",json,now)){
            if(seed.authorId.equals(s.authorId)&&seed.source.equals(s.source)&&!seed.url.equals(s.url)){
                result.add(s);
                if(result.size()==3)break;
            }
        }
        return result;
    }
    static List<Story> creatorArticles(Story seed)throws IOException{
        if(!independent(seed))throw new IOException("无效的作者");
        String json=Clips.download("feed/dongtai/v1/?category=profile_article&visited_uid="+seed.authorId);
        return creatorArticles(seed,json,System.currentTimeMillis()/1000L);
    }

    static List<Story> parse(String category,String json,long now)throws IOException{
        return parse(category,json,now,null,null);
    }
    static List<Story> parse(String category,String json,long now,FeedPages.Page page,Community.Batch posts)throws IOException{
        if(!CATEGORIES.contains(category)||json==null||json.length()>LIMIT)throw new IOException("推荐数据无效");
        SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
        fmt.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
        Set<String> seen=new HashSet<>();
        List<Story> out=new ArrayList<>();
        try{
            JSONObject root=new JSONObject(json);
            int status=root.optInt("errno",0);
            if(!"success".equals(root.optString("message"))||(status!=0&&status!=20100)||blocked(root))
                throw new IOException("推荐暂时不可用");
            JSONArray data=root.getJSONArray("data");
            for(int i=0;i<Math.min(data.length(),32);i++){
                JSONObject item=data.optJSONObject(i);
                if(item==null||blocked(item))continue;
                try{
                    // Either response format can be sent for the same category.
                    // Never retry a rejected modern card as an older, less detailed one.
                    if(!item.isNull("assembleCell")&&!item.isNull("content"))continue;
                    JSONObject raw=item.isNull("content")?null:new JSONObject(item.getString("content"));
                    if(posts!=null&&Community.readFeedPost(item,raw,fmt,now,posts))continue;
                    Story s=raw==null?card(item,fmt,now):legacy(item,raw,fmt,now);
                    if(s!=null&&seen.add(s.url))out.add(s);
                }catch(JSONException ignored){/* A malformed slot cannot invalidate its neighbors. */}
            }
            if(page!=null)page.accept(root);
        }catch(JSONException e){throw new IOException("推荐格式异常",e);}
        return out;
    }
    private static Story card(JSONObject row,SimpleDateFormat fmt,long now)throws JSONException{
        if(row.optInt("dataType",-1)!=1)return null;
        JSONObject slot=row.getJSONObject("assembleCell"),c=slot.getJSONObject("itemCell");
        JSONObject base=c.getJSONObject("articleBase"),a=c.getJSONObject("userInfo");
        JSONObject ctrl=c.getJSONObject("cellCtrl"),type=c.getJSONObject("articleClassification");
        JSONObject tags=c.optJSONObject("tagInfo");
        if(ctrl.optInt("cellType",-1)!=0||type.optInt("groupSource")!=2||type.optInt("bizTag")!=22
                ||type.optInt("bizID")!=10||base.optInt("itemStatus")!=20||!ctrl.isNull("dspStyle")
                ||blocked(slot)||blocked(c)||blocked(base)||blocked(a)||blocked(ctrl)||blocked(type)
                ||blocked(c.optJSONObject("containsElements"))||blocked(c.optJSONObject("optionalData"))
                ||blocked(tags)||(tags!=null&&blocked(tags.optJSONObject("feedCornerMark"))))return null;
        String gid=base.optString("gidStr"),name=base.optString("articleSource");
        if(!gid.equals(base.optString("groupID"))||!name.equals(a.optString("name")))return null;
        return story(gid,name,a.optString("userID"),a.optBoolean("userVerified")||a.optInt("userVerified")==1,
                a.optString("verifiedContent"),base.optString("title"),base.optString("abstractText"),
                base.optLong("publishTime"),fmt,now);
    }
    private static boolean matches(JSONObject o,String field,String expected){
        return o.isNull(field)||expected.equals(o.optString(field));
    }
    private static boolean legacyIdentity(JSONObject r,String gid,String name,String uid)throws JSONException{
        if(!gid.equals(r.optString("group_id"))||!gid.equals(r.optString("item_id"))
                ||!matches(r,"item_id_str",gid)||!matches(r,"gid",gid)||!matches(r,"id",gid)
                ||!matches(r,"media_name",name)||!matches(r,"user_id",uid))return false;
        if(!r.isNull("media_info")){
            JSONObject m=r.getJSONObject("media_info");
            if(blocked(m)||!matches(m,"name",name)||!matches(m,"user_id",uid))return false;
        }
        // Newer legacy envelopes also carry a partial mirrored itemCell.
        if(r.isNull("itemCell"))return true;
        JSONObject c=r.getJSONObject("itemCell"),base=c.getJSONObject("articleBase");
        JSONObject author=c.getJSONObject("userInfo"),type=c.getJSONObject("articleClassification");
        JSONObject ctrl=c.getJSONObject("cellCtrl"),tags=c.optJSONObject("tagInfo");
        int biz=type.optInt("bizID");
        return gid.equals(base.optString("gidStr"))&&matches(base,"groupID",gid)
                &&base.optInt("itemStatus")==20&&matches(base,"articleSource",name)
                &&uid.equals(author.optString("userID"))&&name.equals(author.optString("name"))
                &&type.optInt("groupSource")==2&&type.optInt("bizTag")==22&&(biz==10||biz==11)
                &&ctrl.optInt("cellType",-1)==0&&!blocked(c)&&!blocked(base)&&!blocked(author)
                &&!blocked(type)&&!blocked(ctrl)&&!blocked(c.optJSONObject("containsElements"))
                &&!blocked(c.optJSONObject("optionalData"))&&!blocked(tags)
                &&(tags==null||!blocked(tags.optJSONObject("feedCornerMark")));
    }
    private static Story legacy(JSONObject slot,JSONObject r,SimpleDateFormat fmt,long now)throws JSONException{
        if(!matches(slot,"dataType","1")||!matches(slot,"cell_type","0"))return null;
        JSONObject a=r.getJSONObject("user_info");
        if(blocked(r)||blocked(a)||r.optInt("cell_type",-1)!=0||r.optInt("group_source")!=2
                ||blocked(r.optJSONObject("optional_data"))||blocked(r.optJSONObject("common_raw_data"))
                ||blocked(r.optJSONObject("style_dsp")))return null;
        String gid=r.isNull("group_id_str")?r.optString("item_id_str"):r.optString("group_id_str");
        String name=r.optString("source"),uid=a.optString("user_id");
        if(!name.equals(a.optString("name"))||!legacyIdentity(r,gid,name,uid))return null;
        return story(gid,name,uid,a.optBoolean("user_verified")||a.optInt("user_verified")==1,
                a.optString("verified_content"),r.optString("title"),r.optString("abstract"),
                r.optLong("publish_time"),fmt,now);
    }
    private static Story story(String gid,String name,String uid,boolean verified,String auth,
                               String raw,String brief,long published,SimpleDateFormat fmt,long now){
        if(!GID.matcher(gid).matches()||published<now-7*86400L||published>now+600L
                ||!author(name,uid,verified,auth)||raw.length()>150||brief.length()>2048)return null;
        String title=SPACE.matcher(raw).replaceAll(" ").trim();
        String simple=compact(title);
        if(title.length()<5||title.length()>120||HIDDEN.matcher(title).find()
                ||title.contains("<")||title.contains(">")||title.matches("^(?:直播|视频|短视频|视频回放|图集|海报)[丨 |：:].*")
                ||Screening.unsuitable(title)||Quality.blockArticle(title,brief)
                ||Feeds.isAd(title)||Feeds.isAd(brief)||BAIT.matcher(simple).find()
                ||(HIGH_RISK.matcher(simple).find()&&!Toutiao.media(name,auth)))return null;
        return new Story(title,name,fmt.format(new Date(published*1000)),"https://www.toutiao.com/article/"+gid+"/","",uid);
    }
}
