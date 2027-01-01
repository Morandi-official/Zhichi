package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.*;

/** Public recommendation cards. Author IDs come from each item, independent of profile timelines. */
final class OpenVideos {
    private OpenVideos() {}

    private static final long DAY=86400L;
    private static final List<String> CHANNELS=Collections.unmodifiableList(Arrays.asList(
            "video","__all__","news_hot","news_sports","news_world","news_car","news_military","news_finance"));
    private static final List<String> QUALITIES=Arrays.asList("480p","540p","360p","720p");

    static List<String> categories(){return CHANNELS;}

    static List<Clips.Clip> fetch(String category)throws IOException{
        return fetch(category,new FeedPages());
    }
    static List<Clips.Clip> fetch(String category,FeedPages pages)throws IOException{
        if(!CHANNELS.contains(category))throw new IOException("未知视频频道");
        FeedPages.Page page=pages.begin(category);
        return parse(category,Clips.download("news/feed/v88/?category="+category+page.query()),page);
    }

    static List<Clips.Clip> parse(String category,String json)throws IOException{
        return parse(category,json,null);
    }
    private static List<Clips.Clip> parse(String category,String json,FeedPages.Page page)throws IOException{
        if(!CHANNELS.contains(category)||json==null||json.length()>2*1024*1024)
            throw new IOException("视频频道不可用");
        try{
            JSONObject root=new JSONObject(json);
            if(!"success".equals(root.optString("message"))||Clips.excluded(root)||(root.optInt("errno")!=0&&root.optInt("errno")!=20100))
                throw new IOException("视频推荐暂不可用");
            JSONArray cards=root.getJSONArray("data");
            SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
            fmt.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
            List<Clips.Clip> result=new ArrayList<>();
            Set<String> groups=new HashSet<>(),videos=new HashSet<>(),titles=new HashSet<>();
            long now=System.currentTimeMillis()/1000;
            for(int i=0;i<Math.min(30,cards.length());i++){
                JSONObject card=cards.optJSONObject(i);
                if(Clips.excluded(card))continue;
                try{
                    JSONObject item;
                    if(card.has("assembleCell")){
                        JSONObject container=card.optJSONObject("assembleCell");
                        if(Clips.excluded(container))continue;
                        item=container.optJSONObject("itemCell");
                    }else{
                        JSONObject row=card.optJSONObject("content");
                        if(row==null)row=new JSONObject(card.getString("content"));
                        item=legacy(row);
                    }
                    Clips.Clip clip=read(category,item,now,fmt);
                    if(clip!=null&&page!=null&&!page.origin().isEmpty()){
                        clip=new Clips.Clip(clip.story,clip.seconds,clip.videoId,clip.description,
                                clip.urls,clip.expires,clip.channel,page.origin());
                    }
                    if(clip!=null&&groups.add(clip.story.url)&&videos.add(clip.videoId)
                            &&titles.add(Recent.normalizedTitle(clip.story)))result.add(clip);
                }catch(JSONException ignored){/* A malformed embedded player affects one card. */}
            }
            if(page!=null)page.accept(root);
            return result;
        }catch(JSONException e){throw new IOException("视频推荐格式异常");}
    }

    // Older feeds carry the signed renditions alongside (not in) itemCell.
    // Cross-check the two copies before normalizing the fields for read().
    private static JSONObject legacy(JSONObject row)throws JSONException{
        if(Clips.excluded(row)||row.optInt("cell_type",-1)!=0||!row.optBoolean("has_video")
                ||row.optInt("article_type",-1)!=0||row.optInt("article_sub_type")!=0
                ||row.isNull("video_play_info"))return null;
        JSONObject cell=row.optJSONObject("itemCell"),author=row.optJSONObject("user_info");
        JSONObject detail=row.optJSONObject("video_detail_info");
        if(Clips.excluded(cell)||Clips.excluded(author)||author.optBoolean("is_blocked")
                ||Clips.excluded(detail)||detail.optInt("direct_play")!=1
                ||!row.optString("video_third_monitor_url","").isEmpty())return null;
        JSONObject flags=cell.optJSONObject("containsElements");
        if(flags!=null&&(Clips.excluded(flags)||!flags.optBoolean("hasVideo")))return null;
        JSONObject base=cell.optJSONObject("articleBase"),user=cell.optJSONObject("userInfo");
        JSONObject tags=cell.optJSONObject("articleClassification"),ctrl=cell.optJSONObject("cellCtrl");
        if(Clips.excluded(base)||Clips.excluded(user)||Clips.excluded(tags)||Clips.excluded(ctrl)
                ||ctrl.optInt("cellType",-1)!=0||tags.optInt("groupSource")!=row.optInt("group_source")
                ||!user.optString("name").equals(author.optString("name"))
                ||!user.optString("userID").equals(author.optString("user_id")))return null;
        String gid=base.optString("gidStr","");
        if(!gid.equals(row.optString("group_id"))||!gid.equals(row.optString("item_id"))
                ||!gid.equals(row.optString("item_id_str",gid))||!gid.equals(row.optString("id",gid))
                ||!gid.equals(row.optString("gid",gid))||!gid.equals(row.optString("group_id_str",gid))
                ||!gid.equals(base.optString("groupID",gid))
                ||base.optInt("visibilityLevel",69)!=69)return null;
        String vid=row.optString("video_id","");
        JSONObject player=row.optJSONObject("video_play_info");
        if(player==null)player=new JSONObject(row.getString("video_play_info"));
        if(Clips.excluded(player)||!vid.equals(detail.optString("video_id"))
                ||!vid.equals(player.optString("video_id",vid)))return null;
        JSONObject video=cell.optJSONObject("videoInfo");
        if(Clips.excluded(video)||!vid.equals(video.optString("videoID",vid))
                ||video.optInt("videoDuration",row.optInt("video_duration"))!=row.optInt("video_duration"))return null;
        // A legacy object holds per-quality expiry, not a global expiry.
        // Reject cards with only IDs or tokens. Never request a secondary playback API.
        JSONObject map=player.optJSONObject("video_list");
        if(map==null||map.length()>8)return null;
        JSONArray choices=new JSONArray();
        for(int i=1;i<=8;i++){
            JSONObject q=map.optJSONObject("video_"+i);
            if(Clips.excluded(q)||q.optBoolean("encrypt")||q.optInt("encrypt")!=0
                    ||!q.optString("encryption_method","").isEmpty()||!vid.equals(q.optString("video_id",vid)))continue;
            choices.put(new JSONObject().put("video_meta",q).put("main_url",q.optString("main_url",""))
                    .put("backup_url",q.optString("backup_url_1","")));
        }
        if(choices.length()==0)return null;
        base.put("groupID",row.get("group_id")).put("visibilityLevel",row.optInt("visibility_level"))
                .put("displayURL",row.getString("display_url")).put("articleSource",row.getString("source"))
                .put("title",row.getString("title")).put("abstractText",row.optString("abstract",""))
                .put("publishTime",row.optLong("publish_time"));
        video.put("videoID",vid).put("videoDuration",row.optInt("video_duration"))
                .put("directPlay",detail.optInt("direct_play")==1)
                .put("detailVideoLargeImage",detail.optJSONObject("detail_video_large_image"))
                .put("videoPlayInfo",player.put("video_id",vid).put("video_list",choices));
        cell.put("containsElements",new JSONObject().put("hasVideo",row.optBoolean("has_video")));
        return cell;
    }

    private static Clips.Clip read(String category,JSONObject item,long now,SimpleDateFormat fmt)throws JSONException {
        if(Clips.excluded(item))return null;
        JSONObject ctrl=item.optJSONObject("cellCtrl"), tags=item.optJSONObject("articleClassification");
        JSONObject elements=item.optJSONObject("containsElements"), base=item.optJSONObject("articleBase");
        JSONObject user=item.optJSONObject("userInfo"), video=item.optJSONObject("videoInfo");
        if(Clips.excluded(ctrl)||Clips.excluded(tags)||Clips.excluded(elements)||!elements.optBoolean("hasVideo")
                ||Clips.excluded(base)||Clips.excluded(user)||Clips.excluded(video))return null;
        int kind=ctrl.optInt("cellType",-1),source=tags.optInt("groupSource",-1);
        boolean shortForm=kind==49;
        if(shortForm){
            if(tags.optInt("bizTag")!=6||(source!=19&&source!=21&&source!=661))return null;
        }else if(kind!=0||tags.optInt("bizTag")!=23||(source!=2&&source!=15)
                ||tags.optInt("articleSubType")!=0||!video.optBoolean("directPlay"))return null;
        JSONObject extra=item.optJSONObject(shortForm?"shortVideoCustom":"videoCustom");
        if(extra!=null&&(Clips.excluded(extra)||Clips.blocked(extra.optString("videoContent",""))))return null;
        String gid=base.optString("gidStr","");
        String display="https://toutiao.com/group/"+gid+"/";
        if(!gid.matches("[1-9][0-9]{14,19}")||!gid.equals(base.optString("groupID"))
                ||base.optInt("itemStatus")!=20||base.optInt("visibilityLevel")!=69
                ||!display.equals(base.optString("displayURL",display)))return null;
        String name=Clips.clean(user.optString("name","")),uid=user.optString("userID","");
        String known=Clips.DESKS.get(name);
        boolean verified=user.optBoolean("userVerified")||user.optInt("userVerified")==1;
        if(name.isEmpty()||name.length()>48||Clips.blocked(name)||!uid.matches("[1-9][0-9]{4,18}")
                ||(known!=null&&(!known.equals(uid)||!verified))
                ||(!verified&&name.matches(".*(?:官方|政府|公安局|人民日报|新华社|央视新闻|头条客服).*"))
                ||!name.equals(Clips.clean(base.optString("articleSource",shortForm?name:""))))return null;
        String raw=Clips.clean(base.optString("title","")),desc=Clips.clean(base.optString("abstractText",""));
        if(raw.length()>180||Clips.blocked(raw)||Clips.blocked(desc))return null;
        // Reject tag clouds with no descriptive title, keeping ordinary topical posts.
        if(raw.matches("(?:#[^# ]{1,12} *){3,}"))return null;
        String title=Clips.clean(raw.replace("#媒体原创","").replace("#媒体精选","").replace('#',' '));
        if(title.length()<5||Clips.blocked(title)||Screening.unsuitable(title)||Quality.blockArticle(title,desc))return null;
        long published=base.optLong("publishTime");
        if(published<now-90*DAY||published>now+300
                ||(Clips.TIMELY.matcher(title).find()&&(now+28800)/DAY!=(published+28800)/DAY))return null;
        String vid=video.optString("videoID","");
        int seconds=video.optInt("videoDuration");
        if(!vid.matches("v[a-z0-9]{31}")||seconds<6||seconds>900)return null;
        Story story=new Story(title,name,fmt.format(new Date(published*1000L)),
                "https://www.toutiao.com/video/"+gid+"/",cover(item,video,gid),uid);
        JSONArray choices;
        long expiry=0;
        if(shortForm){
            JSONObject addr=video.optJSONObject("playAddr");
            if(Clips.excluded(addr)||!vid.equals(addr.optString("uri")))return null;
            choices=video.optJSONArray("playAddrList");
        }else{
            JSONObject player=video.optJSONObject("videoPlayInfo");
            if(player==null)player=new JSONObject(video.getString("videoPlayInfo"));
            double duration=player.optDouble("video_duration",-1);
            if(Clips.excluded(player)||player.optInt("status")!=10||!"success".equals(player.optString("message"))
                    ||!player.optBoolean("enable_ssl")||!"video".equals(player.optString("media_type"))
                    ||!vid.equals(player.optString("video_id"))||!(Math.abs(duration-seconds)<1.01))return null;
            choices=player.optJSONArray("video_list");
            expiry=player.optLong("url_expire");
        }
        if(choices==null)return null;
        int best=QUALITIES.size();
        Clips.Clip selected=null;
        for(int i=0;i<Math.min(8,choices.length())&&best>0;i++){
            JSONObject option=choices.optJSONObject(i);
            if(Clips.excluded(option))continue;
            JSONObject meta=shortForm?option:option.optJSONObject("video_meta");
            if(Clips.excluded(meta)||!vid.equals(option.optString(shortForm?"videoID":"video_id",vid))
                    ||!"mp4".equals(meta.optString(shortForm?"vType":"vtype"))
                    ||!"h264".equals(meta.optString(shortForm?"codecType":"codec_type")))continue;
            int rank=QUALITIES.indexOf(meta.optString("definition",""));
            long expires=shortForm?option.optLong("urlExpire"):meta.optLong("url_expire",expiry);
            if(!shortForm&&expiry>0)expires=Math.min(expires,expiry);
            long size=meta.optLong("size");
            if(rank<0||rank>=best||size<=0||size>96L*1024*1024||expires<=now+45||expires>now+7*DAY)continue;
            JSONArray links=shortForm?option.optJSONArray("playUrlList")
                    :new JSONArray().put(option.optString("main_url","")).put(option.optString("backup_url",""));
            if(links==null)continue;
            List<String> urls=new ArrayList<>();
            for(int j=0;j<Math.min(4,links.length())&&urls.size()<2;j++){
                String url=links.optString(j,"");
                if(Clips.videoUrl(url)&&!urls.contains(url))urls.add(url);
            }
            if(urls.isEmpty())continue;
            best=rank;
            selected=new Clips.Clip(story,seconds,vid,desc,urls,expires,category);
        }
        return selected;
    }

    private static String cover(JSONObject item,JSONObject video,String gid){
        String url=Clips.coverImage(video.optJSONObject("detailVideoLargeImage"),gid,null);
        if(!url.isEmpty())return url;
        JSONObject images=item.optJSONObject("imageList");
        if(Clips.excluded(images))return "";
        for(String key:new String[]{"firstFrameImageList","largeImageList"}){
            JSONArray list=images.optJSONArray(key);
            if(list==null)continue;
            for(int i=0;i<Math.min(3,list.length());i++){
                url=Clips.coverImage(list.optJSONObject(i),gid,null);
                if(!url.isEmpty())return url;
            }
        }
        return "";
    }
}
