package cn.elder.news;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.regex.Pattern;
import org.json.*;
import cn.elder.news.Clips.Clip;

/** Public posts and videos from live topics, including people without official badges. */
final class Community {
    private Community(){}
    static final class Batch {
        final Map<Story,Article> posts=new LinkedHashMap<>();
        final List<Clip> videos=new ArrayList<>();
        final Set<String> related=new LinkedHashSet<>();
    }
    private static final Pattern UNSAFE=Pattern.compile(
        "(?i)https?[:：]|[<>]|二维码|微信号|加我|扫码|私信|全网最低|领福利|下单|带货|推广|广告合作|"
        +"点击领取|买一送|限时优惠|商品橱窗|购物车|促销|直播间|加微信|返现|好物推荐|领券|优惠券|公众号|购买链接|链接在|保健品|治疗秘方|用药建议|免费问诊|投资建议|买入信号|"
        +"包赚|荐股|稳赚|内部消息|转发扩散|赶快转发|未经证实|网传|据说|小道消息|惊天内幕|煽动仇恨|"
        +"仇[男女]|看完血压|全网炸|最后一张亮了|文末有惊喜|展开全文|点击查看全文|未完待续");
    private static final java.util.regex.Pattern STORY_URL=java.util.regex.Pattern.compile("https://www\\.toutiao\\.com/w/[1-9][0-9]{12,20}/");
    static boolean post(Story s){return s!=null&&STORY_URL.matcher(s.url).matches();}
    private static boolean safe(String s){
        return !UNSAFE.matcher(s.replaceAll("[\\s\\p{Z}\\p{Cf}]+","")).find()&&!Feeds.isAd(s);
    }
    private static String tidy(String s){
        return s.replaceAll("[\\p{Cf}\\p{Cc}&&[^\\n]]","").replaceAll("[\\p{Z}\\t]+"," ").trim();
    }
    private static boolean publisher(JSONObject u,String name,String uid){
        if(Clips.excluded(u)||u.optBoolean("is_blocked")||!uid.matches("[1-9][0-9]{3,20}")||
           name.length()<2||name.length()>28||name.contains("\n")||!safe(name)||Screening.unsuitable(name)||
           name.equals(Paper.HOT)||name.equals("头条热榜"))return false;
        String known=Headlines.DESKS.get(name);
        if(known==null)known=Clips.DESKS.get(name);
        if(known!=null)return known.equals(uid)&&name.equals(Toutiao.verified(u));
        return !name.matches(".*(官方|政府|公安局|人民日报|新华社|央视新闻|头条客服).*")||!Toutiao.verified(u).isEmpty();
    }
    private static void post(Batch b,JSONObject row,String date,String name,String uid){
        String id=row.optString("thread_id_str","");
        if(row.optInt("group_source")!=5||!id.matches("[1-9][0-9]{12,20}")||
           !id.equals(row.optString("thread_id"))||!id.equals(row.optString("id"))||row.optBoolean("has_video")||
           row.optBoolean("has_more")||row.optBoolean("is_truncated"))return;
        publish(b,id,row.optString("content",""),row.optJSONArray("large_image_list"),date,name,uid);
    }
    private static void publish(Batch b,String id,String content,JSONArray pics,String date,String name,String uid){
        String text=tidy(content).replace("#媒体原创","").replace('#',' ').trim();
        if(text.length()<38||text.length()>5000||!safe(text)||text.endsWith("…")||text.endsWith("...")||
                text.indexOf('\ufffd')>=0)return;
        String title=text.split("[。！？\\n]",2)[0].trim();
        if(title.length()<6)title=text.replace('\n',' ');
        if(title.length()>36)title=title.substring(0,title.offsetByCodePoints(0,Math.min(32,title.codePointCount(0,title.length()))))+"…";
        if(Screening.unsuitable(title)||Quality.blockArticle(title,text))return;
        List<Article.Photo> photos=new ArrayList<>();
        if(pics!=null)for(int p=0;p<Math.min(9,pics.length());p++){
            String image=Toutiao.matching(pics.optJSONObject(p),"post",id);
            if(!image.isEmpty())photos.add(new Article.Photo(text.length(),image,""));
        }
        Story s=new Story(title,name,date,"https://www.toutiao.com/w/"+id+"/",photos.isEmpty()?"":photos.get(0).url,uid);
        b.posts.put(s,new Article(text,photos));
    }
    // A public channel mixes articles with original micro-posts. Only complete,
    // visible type-32 originals qualify. Never use a teaser, repost or a web link.
    static boolean readFeedPost(JSONObject slot,JSONObject legacy,SimpleDateFormat fmt,long now,Batch posts)throws JSONException{
        JSONObject cell;
        if(legacy!=null){
            if(legacy.optInt("cell_type",-1)!=32)return false;
            if(PublicFeed.blocked(legacy)||legacy.optInt("group_source")!=5||partial(legacy)
                    ||PublicFeed.blocked(legacy.optJSONObject("optional_data"))
                    ||PublicFeed.blocked(legacy.optJSONObject("common_raw_data"))
                    ||PublicFeed.blocked(legacy.optJSONObject("style_dsp")))return true;
            cell=legacy.getJSONObject("itemCell");
        }else{
            if(slot.optInt("dataType",-1)!=1)return false;
            JSONObject container=slot.getJSONObject("assembleCell");
            if(PublicFeed.blocked(container))return true;
            cell=container.getJSONObject("itemCell");
        }
        JSONObject ctrl=cell.getJSONObject("cellCtrl");
        if(ctrl.optInt("cellType",-1)!=32)return legacy!=null;
        JSONObject base=cell.getJSONObject("articleBase"),tags=cell.getJSONObject("articleClassification");
        JSONObject user=cell.getJSONObject("userInfo"),custom=cell.optJSONObject("threadCustom");
        if(tags.optInt("groupSource")!=5||tags.optInt("bizTag")!=2||tags.optInt("bizID")!=15
                ||base.optInt("itemStatus")!=20||!ctrl.isNull("dspStyle"))return true;
        JSONObject labels=cell.optJSONObject("tagInfo");
        if(partial(slot)||labels!=null&&PublicFeed.blocked(labels.optJSONObject("feedCornerMark")))return true;
        for(JSONObject part:new JSONObject[]{cell,ctrl,base,tags,user,custom,labels,
                cell.optJSONObject("containsElements"),cell.optJSONObject("optionalData"),cell.optJSONObject("relatedInfo")}){
            if(PublicFeed.blocked(part)||partial(part))return true;
        }
        String id=base.optString("gidStr",""),name=user.optString("name",""),uid=user.optString("userID","");
        if(!id.matches("[1-9][0-9]{12,19}")||!id.equals(base.optString("groupID"))
                ||!PublicFeed.author(name,uid,user.optBoolean("userVerified")||user.optInt("userVerified")==1,
                        user.optString("verifiedContent",""))||!safe(name)||Screening.unsuitable(name))return true;
        String text;
        long published;
        JSONArray pics=null;
        if(legacy==null){
            if(base.optInt("visibilityLevel")!=69)return true;
            published=base.optLong("publishTime");
            text=base.getString("content");
        }else{
            JSONObject author=legacy.getJSONObject("user");
            text=legacy.getString("content");
            published=legacy.optLong("publish_time");
            if(!id.equals(legacy.optString("thread_id"))||!id.equals(legacy.optString("thread_id_str"))
                    ||!id.equals(legacy.optString("id",id))||!name.equals(author.optString("name"))
                    ||!uid.equals(author.optString("user_id"))||!publisher(author,name,uid)
                    ||base.optInt("visibilityLevel",69)!=69||base.optLong("publishTime",published)!=published
                    ||!text.equals(base.optString("content",text)))return true;
            pics=legacy.optJSONArray("large_image_list");
        }
        if(published<now-7L*86400||published>now+600)return true;
        int before=posts.posts.size();
        publish(posts,id,text,pics,fmt.format(new Date(published*1000L)),name,uid);
        JSONObject related=cell.optJSONObject("relatedInfo");
        if(posts.posts.size()>before&&related!=null){
            String event=related.optString("hotEventID","");
            if(event.matches("[1-9][0-9]{12,19}"))posts.related.add(event);
        }
        return true;
    }
    private static boolean partial(JSONObject obj){
        if(obj==null)return false;
        for(String key:new String[]{"has_more","hasMore","truncated","isRepost","is_repost","isForward","is_forward"}){
            if(obj.optBoolean(key)||obj.optInt(key)>0)return true;
        }
        return false;
    }

    // Interleave independently checked inputs, rather than exhausting the first
    // topic before a local author or another channel can appear.
    static Batch merge(Batch... batches){
        Batch result=new Batch();
        Recent seen=new Recent();
        List<Iterator<Map.Entry<Story,Article>>> rows=new ArrayList<>();
        for(Batch b:batches){
            rows.add(b.posts.entrySet().iterator());
            result.related.addAll(b.related);
        }
        while(!rows.isEmpty()){
            for(Iterator<Iterator<Map.Entry<Story,Article>>> it=rows.iterator();it.hasNext();){
                Iterator<Map.Entry<Story,Article>> row=it.next();
                if(!row.hasNext()){it.remove();continue;}
                Map.Entry<Story,Article> entry=row.next();
                Story s=entry.getKey();
                if(!seen.contains(s,null)){
                    seen.add(s,null);
                    result.posts.put(s,entry.getValue());
                }
            }
        }
        return result;
    }

    private static void video(Batch b,JSONObject r,String date,String name,String uid,String topic,long now){
        String id=r.optString("group_id_str","");
        if(!id.matches("[1-9][0-9]{14,19}")||!id.equals(r.optString("group_id"))||
           !id.equals(r.optString("item_id"))||!id.equals(r.optString("item_id_str"))||r.optInt("group_source")!=21)return;
        JSONObject status=r.optJSONObject("status"),app=r.optJSONObject("app_download");
        if(status==null||status.optBoolean("is_delete")||Clips.excluded(status)||
                app!=null&&app.optInt("flag")!=0||!r.optString("app_schema","").isEmpty())return;
        String title=tidy(r.optString("title","")).replace("#媒体原创","").replace("#"," ").replace('\n',' ').trim();
        if(title.length()<7||title.length()>150||!safe(title)||Clips.blocked(title)||
                Screening.unsuitable(title)||Quality.blockArticle(title,title))return;
        JSONObject v=r.optJSONObject("video");
        if(Clips.excluded(v)||!"mp4".equals(v.optString("vtype")))return;
        String vid=v.optString("video_id","");
        JSONObject address=v.optJSONObject("play_addr");
        int seconds=v.optInt("duration");
        if(seconds<6||seconds>900||address==null||!vid.matches("[a-z0-9]{18,60}")||!vid.equals(address.optString("uri")))return;
        JSONArray qualities=v.optJSONArray("play_addr_list");
        if(qualities==null)return;
        for(int n=0;n<Math.min(10,qualities.length());n++){
            JSONObject q=qualities.optJSONObject(n);
            if(Clips.excluded(q)||!"480p".equals(q.optString("definition"))||!"mp4".equals(q.optString("vtype"))||
               !"h264".equals(q.optString("codec_type"))||q.optLong("size")<1||q.optLong("size")>96L*1024*1024)continue;
            long expires=q.optLong("url_expire");
            JSONArray links=q.optJSONArray("play_url_list");
            if(links==null||expires<=now+45||expires>now+7*86400)continue;
            List<String> urls=new ArrayList<>();
            for(int i=0;i<Math.min(4,links.length())&&urls.size()<2;i++){
                String url=links.optString(i,"");
                if(Clips.videoUrl(url)&&!urls.contains(url))urls.add(url);
            }
            if(urls.isEmpty())continue;
            String image=Clips.cover(r,v,id);
            Story s=new Story(title,name,date,"https://www.toutiao.com/video/"+id+"/",image,uid);
            b.videos.add(new Clip(s,seconds,vid,"",urls,expires,"topic."+topic));
            break;
        }
    }
    static Batch parse(String raw,String topic,long now)throws IOException{
        Batch b=new Batch();
        SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
        fmt.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
        try{
            JSONObject root=new JSONObject(raw);
            if(!"success".equals(root.optString("message"))||Clips.excluded(root))throw new IOException("无法读取话题");
            JSONArray rows=root.getJSONArray("data");
            for(int i=0;i<Math.min(30,rows.length());i++)try{
                JSONObject slot=rows.optJSONObject(i);
                if(Clips.excluded(slot))continue;
                JSONObject cell=new JSONObject(slot.getString("content"));
                if(Clips.excluded(cell))continue;
                int type=cell.optInt("cell_type");
                if(type!=32&&type!=49)continue;
                JSONObject r=type==32?cell:cell.getJSONObject("raw_data");
                if(Clips.excluded(r))continue;
                JSONObject user=r.getJSONObject("user");
                JSONObject author=type==32?user:user.getJSONObject("info");
                String name=tidy(author.optString("name","")),uid=author.optString("user_id","");
                if(!publisher(author,name,uid))continue;
                long published=r.optLong("publish_time");
                if(published<now-7L*86400||published>now+600)continue;
                String date=fmt.format(new Date(published*1000L));
                if(type==32)post(b,r,date,name,uid);else video(b,r,date,name,uid,topic,now);
            }catch(JSONException ignored){/* Unsupported cards are never opened. */}
        }catch(JSONException e){throw new IOException("话题数据有误");}
        return b;
    }
    static Batch fetch(String topic)throws IOException{
        return parse(Toutiao.topicJson(topic),topic,System.currentTimeMillis()/1000L);
    }
    // Related topics come only from newly received public cards, before
    // preference ranking. They expire in memory, and use existing request slots.
    private static final LinkedHashMap<String,Long> events=new LinkedHashMap<>();
    static void offerTopics(Collection<String> related,long now){
        synchronized(events){
            for(String event:related)if(event.matches("[1-9][0-9]{12,19}")){
                events.put(event,now);
                if(events.size()>40)events.remove(events.keySet().iterator().next());
            }
        }
    }
    static String pollTopic(int round,long now){
        if(Math.floorMod(round,3)!=1)return null;
        synchronized(events){
            Iterator<Map.Entry<String,Long>> it=events.entrySet().iterator();
            while(it.hasNext()){
                Map.Entry<String,Long> first=it.next();
                it.remove();
                if(now-first.getValue()<=1800000L&&now>=first.getValue())return first.getKey();
            }
            return null;
        }
    }
    private static List<Story> topics=Collections.emptyList();
    private static long last;
    private static synchronized String next(int round)throws IOException{
        long t=System.currentTimeMillis();
        if(topics.isEmpty()||t-last>300000){
            List<Story> all=Paper.ranking();
            all.removeIf(x->Screening.unsuitable(x.title)||!safe(x.title));
            if(all.isEmpty())throw new IOException("暂无话题");
            topics=all;last=t;
        }
        String url=topics.get(Math.floorMod(round,topics.size())).url;
        return url.substring(url.lastIndexOf('/',url.length()-2)+1,url.length()-1);
    }
    static Batch load(int round)throws IOException{
        String related=pollTopic(round,System.currentTimeMillis());
        return fetch(related==null?next(round):related);
    }
}
