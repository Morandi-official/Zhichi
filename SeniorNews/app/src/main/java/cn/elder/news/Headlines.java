package cn.elder.news;

import org.json.*;
import java.io.*;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.zip.GZIPInputStream;
import javax.net.ssl.HttpsURLConnection;

/** Open recommendations, rotating topical channels and supplemental newsroom timelines. */
final class Headlines {
    private Headlines(){}
    // Supplemental sources rotate independently of recommendations.
    static final Map<String,String> DESKS;
    private static final AtomicInteger nextRound=new AtomicInteger((int)(System.currentTimeMillis()/1800000L));
    static{
        Map<String,String> ids=new LinkedHashMap<>();
        ids.put("央视新闻","4492956276");
        ids.put("新华网","4377795668");
        ids.put("人民日报","104246645773");

        ids.put("央广网","4384298192");
        ids.put("广州日报","60783525276");
        ids.put("湖北日报","51203239760");
        ids.put("头条辟谣","62596297771");
        ids.put("掌上洛阳","54066182068");

        ids.put("人民网","50502346173");
        ids.put("川观新闻","5504394012");
        ids.put("江西新闻联播","50516157343");
        ids.put("齐鲁频道","4194259846");
        ids.put("纵览新闻","3350785304");

        ids.put("国际在线","3528285997");
        ids.put("大众新闻-大众日报","3340580883");
        ids.put("封面新闻","52029171784");
        ids.put("FM880山西交通广播","6309421982");
        ids.put("爱济南新闻客户端","56749046149");

        ids.put("新华财经","3337110119");
        ids.put("海报新闻","107958836060");
        ids.put("冀时新闻","3744343345");
        ids.put("蓝睛","52695938217");
        ids.put("半岛网","52411812711");
        DESKS=Collections.unmodifiableMap(ids);
    }

    static List<String> edition(int round,int count){
        List<String> names=new ArrayList<>(DESKS.keySet());
        Collections.rotate(names,-(int)Math.floorMod((long)round*2,(long)names.size()));
        return names.subList(0,Math.min(count,names.size()));
    }
    private static final java.util.regex.Pattern STORY_URL=java.util.regex.Pattern.compile("https://www\\.toutiao\\.com/article/[1-9][0-9]{14,19}/");
    static boolean full(Story s){
        return s!=null&&STORY_URL.matcher(s.url).matches();
    }
    private static boolean excluded(JSONObject r){
        for(String field:new String[]{"is_ad","is_paid","is_pay","is_promotion","has_video","is_live","ban_status","is_rumor","is_private","needLogin","need_login"})
            if(r.optBoolean(field)||r.optInt(field)>0)return true;
        return Toutiao.promotional(r)||r.optString("label").matches(".*(?:广告|赞助|推广|付费|专栏|直播).*");
    }
    static List<Story> parse(String name,String json)throws IOException{
        return parse(name,json,0L);
    }
    // Expire old notices only while refreshing. Saved articles and history keep their dates.
    static List<Story> parse(String name,String json,long nowSeconds)throws IOException{
        return parse(name,json,nowSeconds,null);
    }
    private static List<Story> parse(String name,String json,long nowSeconds,FeedPages.Page page)throws IOException{
        List<Story> photos=new ArrayList<>(),plain=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        String expected=DESKS.get(name);
        if(expected==null)throw new IOException("未知头条号");
        SimpleDateFormat fmt=new SimpleDateFormat("yyyy-MM-dd HH:mm",Locale.CHINA);
        fmt.setTimeZone(TimeZone.getTimeZone("Asia/Shanghai"));
        try{
            JSONObject root=new JSONObject(json);
            if(!"success".equals(root.optString("message"))||excluded(root))throw new IOException("头条号暂时不可用");
            JSONArray rows=root.getJSONArray("data");
            for(int i=0;i<Math.min(rows.length(),30);i++){
                JSONObject slot=rows.optJSONObject(i);
                if(slot==null||excluded(slot))continue;
                JSONObject r;
                try{r=new JSONObject(slot.getString("content"));}catch(JSONException malformed){continue;}
                if(r.optInt("cell_type",-1)!=0||r.optInt("group_source")!=2||excluded(r))continue;
                JSONObject author=r.optJSONObject("user_info");
                if(author==null||!expected.equals(author.optString("user_id"))||!name.equals(author.optString("name"))
                        ||!name.equals(r.optString("source"))||!name.equals(Toutiao.verified(author)))continue;
                String id=r.optString("item_id_str","");
                String title=r.optString("title","").replaceAll("[\\s\\p{Z}\\p{Cf}]+"," ").trim();
                long date=r.optLong("publish_time");
                if(nowSeconds>0&&(date<nowSeconds-7*86400L||date>nowSeconds+600L))continue;
                if(!id.matches("[1-9][0-9]{14,19}")||!id.equals(r.optString("group_id"))
                        ||date<1000000000L||date>4102444800L||title.length()<5||title.length()>120
                        ||title.matches("^(?:直播|视频|短视频|视频回放|图集|海报)[丨 |：:].*")||title.contains("<")||title.contains(">")
                        ||Feeds.isAd(title)||Feeds.isAd(r.optString("abstract",""))||Screening.unsuitable(title)||!seen.add(id))continue;
                Story s=new Story(title,name,fmt.format(new Date(date*1000L)),"https://www.toutiao.com/article/"+id+"/");
                (r.optBoolean("has_image")?photos:plain).add(s);
            }
            if(page!=null)page.accept(root);
        }catch(JSONException e){throw new IOException("头条号列表格式异常",e);}
        // Favor recent illustrated stories without mixing in videos or post excerpts.
        List<Story> result=new ArrayList<>();
        for(int i=0;i<Math.max(photos.size(),plain.size());i++){
            if(i<photos.size())result.add(photos.get(i));
            if(i<plain.size())result.add(plain.get(i));
        }
        return result;
    }
    static List<Story> fetch(String name)throws IOException{
        return fetch(name,new FeedPages());
    }
    static List<Story> fetch(String name,FeedPages pages)throws IOException{
        String id=DESKS.get(name);
        if(id==null)throw new IOException("未知头条号");
        FeedPages.Page page=pages.begin("desk."+id);
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://api.toutiaoapi.com/api/feed/dongtai/v1/?category=profile_article&visited_uid="
                +id+"&count=20&aid=13"+page.query()).openConnection();
        c.setConnectTimeout(5500);c.setReadTimeout(7500);c.setInstanceFollowRedirects(false);
        c.setRequestProperty("Accept","application/json");c.setRequestProperty("Accept-Encoding","gzip");
        try{
            if(c.getResponseCode()!=200)throw new IOException("获取头条号失败");
            try(InputStream raw=c.getInputStream();
                InputStream in="gzip".equalsIgnoreCase(c.getContentEncoding())?new GZIPInputStream(raw):raw;
                ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[8192];int n;
                while((n=in.read(buf))!=-1){
                    if(out.size()+n>2*1024*1024)throw new IOException("列表过大");
                    out.write(buf,0,n);
                }
                return parse(name,out.toString("UTF-8"),System.currentTimeMillis()/1000L,page);
            }
        }finally{c.disconnect();}
    }
    static List<Story> candidates(ExecutorService pool)throws IOException{
        return candidates(pool,new FeedPages());
    }
    static List<Story> candidates(ExecutorService pool,FeedPages pages)throws IOException{
        return candidates(pool,pages,new Community.Batch());
    }
    static List<Story> candidates(ExecutorService pool,FeedPages pages,Community.Batch stream)throws IOException{
        int round=nextRound.getAndIncrement();
        List<String> channels=new ArrayList<>(PublicFeed.categories());
        channels.remove("recommend");channels.remove("dynamic");
        Collections.rotate(channels,-Math.floorMod(round,channels.size()));
        List<Future<List<Story>>> publicTasks=new ArrayList<>();
        List<Community.Batch> batches=new ArrayList<>();
        channels.add(0,"dynamic");
        channels.add(0,"recommend");
        for(String channel:channels.subList(0,Math.min(6,channels.size()))){
            Community.Batch batch=new Community.Batch();
            batches.add(batch);
            publicTasks.add(pool.submit(()->PublicFeed.fetch(channel,pages,batch)));
        }
        List<Story> open=Paper.combine(collect(publicTasks));
        Community.Batch combined=Community.merge(batches.toArray(new Community.Batch[0]));
        stream.posts.putAll(combined.posts);
        stream.related.addAll(combined.related);
        Community.offerTopics(stream.related,System.currentTimeMillis());
        // Ordinary authors and media are in the same candidate pool. When the
        // open channels are sparse, fill gaps without blocking on every desk.
        List<Future<List<Story>>> backups=new ArrayList<>();
        int count=open.size()<7?5:2;
        Story author=PublicFeed.pickCreator(open,round);
        // Trade one optional newsroom request for up to three additional
        // articles by one independent contributor, within the existing budget.
        if(author!=null){
            backups.add(pool.submit(()->PublicFeed.creatorArticles(author)));
            count--;
        }
        for(String name:edition(round,count))backups.add(pool.submit(()->fetch(name,pages)));
        return blend(open,Paper.combine(collect(backups)));
    }
    static List<Story> blend(List<Story> open,List<Story> more){
        List<Story> result=new ArrayList<>();
        int a=0,b=0;
        while(a<open.size()||b<more.size()){
            for(int n=0;n<4&&a<open.size();n++)result.add(open.get(a++));
            if(b<more.size())result.add(more.get(b++));
        }
        return Paper.combine(Collections.singletonList(result));
    }
    private static List<List<Story>> collect(List<Future<List<Story>>> tasks)throws IOException{
        List<List<Story>> groups=new ArrayList<>();
        for(Future<List<Story>> task:tasks){
            try{groups.add(task.get());}
            catch(ExecutionException unavailable){/* Each channel can fail independently. */}
            catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}
        }
        return groups;
    }
}
