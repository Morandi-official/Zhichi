package cn.elder.news;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AtomicFile;
import android.util.Log;

import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** No HTML, redirect targets or third-party scripts enter the reader. */
final class Paper {
    static final String HOT="头条简讯", FRONT="头条全文";
    private static final ExecutorService BRIEFS=Executors.newFixedThreadPool(3);
    private final Object batchLock=new Object();
    private volatile Screening filter;
    private final Map<String,Boolean> titleChecks=new LinkedHashMap<String,Boolean>(256,.75f,true){
        protected boolean removeEldestEntry(Map.Entry<String,Boolean> e){return size()>512;}
    };
    static final class Filtered extends IOException {}
    static final String HOME="要闻", SAVED="收藏", HISTORY="足迹";
    static final ExecutorService IO=Executors.newFixedThreadPool(5);
    final SharedPreferences prefs;
    private final File files;
    private final Map<String,FutureTask<Article>> loading=new HashMap<>();
    private static Paper instance;
    static synchronized Paper get(Context c){
        if(instance==null)instance=new Paper(c.getApplicationContext());
        return instance;
    }
    private static final String PREFERENCES="personal.signals", ENABLED="personal.enabled";
    private static final String SEEN="personal.seen";
    private final Recent frontSeen=new Recent();
    boolean personal(){return prefs.getBoolean(ENABLED,true);}
    synchronized void personal(boolean on){
        prefs.edit().putBoolean(ENABLED,on).apply();
    }
    synchronized void forgetInterests(){
        // Keep an explicit empty snapshot so the one-time migration never reimports history.
        prefs.edit().putString(PREFERENCES,"[]").remove(SEEN).apply();
    }
    private Interests interests(){
        return new Interests(prefs.getString(PREFERENCES,"[]"),System.currentTimeMillis());
    }
    synchronized void learned(Story s,int strength){
        if(!personal()||!allowed(s))return;
        Interests model=interests();
        model.add(s,strength);
        SharedPreferences.Editor editor=prefs.edit().putString(PREFERENCES,model.encode());
        mark(editor,s,null);
        editor.apply();
    }
    private SeenItems recentViews(){
        return new SeenItems(prefs.getString(SEEN,"[]"),System.currentTimeMillis());
    }
    private boolean mark(SharedPreferences.Editor editor,Story s,String id){
        SeenItems recent=recentViews();
        if(!recent.remember(s,id))return false;
        editor.putString(SEEN,recent.encode());
        return true;
    }
    synchronized void exposed(Story s,String videoId){
        if(!personal()||!allowed(s))return;
        SharedPreferences.Editor editor=prefs.edit();
        if(mark(editor,s,videoId))editor.apply();
    }
    private <T> List<T> ordered(List<T> candidates,java.util.function.Function<T,Story> story,
                                java.util.function.Function<T,String> id,Recent previous){
        if(!personal())return new ArrayList<>(candidates);
        List<T> ranked=interests().rank(candidates,story);
        return recentViews().freshFirst(ranked,story,id,previous);
    }
    <T> List<T> order(List<T> candidates,java.util.function.Function<T,Story> story){
        return ordered(candidates,story,it->null,null);
    }
    List<Clips.Clip> orderVideos(List<Clips.Clip> clips,Recent previous){
        return ordered(clips,c->c.story,c->c.videoId,previous);
    }
    private synchronized void migrate(){
        if(prefs.contains(SEEN)){
            String valid=recentViews().encode();
            if(!valid.equals(prefs.getString(SEEN,"[]")))prefs.edit().putString(SEEN,valid).apply();
        }
        Interests model=interests();
        if(prefs.contains(PREFERENCES)){
            String valid=model.encode();
            if(!valid.equals(prefs.getString(PREFERENCES,"[]")))prefs.edit().putString(PREFERENCES,valid).apply();
            return;
        }
        if(personal())for(String name:new String[]{HISTORY,SAVED}){
            List<Story> prior=stored(name);
            for(int i=Math.min(prior.size(),20)-1;i>=0;i--){
                Story s=prior.get(i);
                if(allowed(s))model.add(s,SAVED.equals(name)?Interests.ENGAGED:Interests.PREVIOUS);
            }
        }
        prefs.edit().putString(PREFERENCES,model.encode()).apply();
    }
    private Paper(Context c){
        prefs=c.getSharedPreferences("paper",0);
        files=new File(c.getFilesDir(),"articles");
        files.mkdirs();
        filter=new Screening(words());
        migrate();
    }
    static boolean hot(Story s){return s!=null&&s.url.startsWith("https://www.toutiao.com/trending/")&&(HOT.equals(s.source)||"头条热榜".equals(s.source));}
    static String key(Story s){
        return UUID.nameUUIDFromBytes(s.url.getBytes(StandardCharsets.UTF_8)).toString();
    }
    static List<Story> decode(String raw) {
        List<Story> result=new ArrayList<>();
        try{
            JSONArray a=new JSONArray(raw);
            for(int i=0;i<a.length();i++){
                JSONArray t=a.getJSONArray(i);
                result.add(new Story(t.getString(0),t.getString(1),t.getString(2),t.getString(3),t.optString(4,""),t.optString(5,"")));
            }
        }catch(JSONException ignored){}
        return result;
    }
    static String encode(List<Story> list) {
        JSONArray a=new JSONArray();
        for(Story s:list)a.put(new JSONArray().put(s.title).put(s.source).put(s.date).put(s.url).put(s.image).put(s.authorId));
        return a.toString();
    }
    String words(){return prefs.getString("exclude","");}
    synchronized void setWords(String value){
        filter=new Screening(value);
        prefs.edit().putString("exclude",value).remove("hidden").apply();
    }
    void recheck(){
        // Reapply changed personal exclusions to downloaded text off the UI thread.
        Set<String> checked=new HashSet<>();
        List<String> keys=new ArrayList<>(Arrays.asList(FRONT,HOT,SAVED,HISTORY));
        Collections.addAll(keys,Feeds.sources());
        for(String name:keys)for(Story s:stored(name)){
            if(!checked.add(s.url)||!allowed(s))continue;
            if(new File(files,key(s)).isFile())try{body(s);}catch(Exception ignored){}
        }
    }
    private List<Story> stored(String name){return decode(prefs.getString("list."+name,"[]"));}
    boolean hasStored(String name){return !stored(name).isEmpty();}
    List<Story> feed(String name){return visible(stored(name));}
    List<Story> visible(List<Story> input){
        List<Story> out=new ArrayList<>();
        for(Story s:input)if(allowed(s))out.add(s);
        return out;
    }
    synchronized boolean allowed(Story s){
        if(s==null||s.title.trim().isEmpty())return false;
        Boolean ok=titleChecks.get(s.title);
        if(ok==null){
            ok=!Screening.unsuitable(s.title)&&!Feeds.isAd(s.title);
            titleChecks.put(s.title,ok);
        }
        return ok&&!filter.excludes(s.title)&&!prefs.getStringSet("hidden",Collections.emptySet()).contains(s.url)
                &&!prefs.getStringSet("risk",Collections.emptySet()).contains(s.url);
    }
    private void check(Story s,String text)throws Filtered{
        boolean blocked=Quality.blockArticle(s.title,text);
        synchronized(this){
            if(!blocked&&!filter.excludes(text)&&allowed(s))return;
            String name=blocked?"risk":"hidden";
            Set<String> hidden=new LinkedHashSet<>(prefs.getStringSet(name,Collections.emptySet()));
            if(hidden.size()>=512)hidden.remove(hidden.iterator().next());
            hidden.add(s.url);
            prefs.edit().putStringSet(name,hidden).apply();
        }
        throw new Filtered();
    }
    long time(String name){return prefs.getLong("time."+name,0);}
    static int find(List<Story> list,Story s){
        if(s!=null)for(int i=0;i<list.size();i++)if(s.url.equals(list.get(i).url))return i;
        return -1;
    }
    boolean saved(Story s){return find(feed(SAVED),s)>=0;}
    synchronized void remember(String name,Story s,boolean add){
        List<Story> a=stored(name);
        int i=find(a,s); if(i>=0)a.remove(i);
        if(add)a.add(0,s);
        if(name.equals(HISTORY)&&a.size()>80)a.remove(a.size()-1);
        prefs.edit().putString("list."+name,encode(a)).apply();
        if(add&&SAVED.equals(name))learned(s,Interests.SAVED);
    }
    List<Story> load(String name) throws IOException{
        if(FRONT.equals(name))return loadFront(false,null);
        if(HOT.equals(name))return loadTopics(false,null);
        List<Story> list=Feeds.list(name);
        if(list.isEmpty())throw new IOException("无有效新闻");
        prefs.edit().putString("list."+name,encode(list)).putLong("time."+name,System.currentTimeMillis()).apply();
        Log.i("Paper","loaded "+name+" "+list.size());
        return visible(list);
    }
    private final Object frontLock=new Object();
    private List<Story> candidates(FeedPages pages)throws IOException{
        int turn=prefs.getInt("discovery.round",0);
        prefs.edit().putInt("discovery.round",(turn+1)%10000).apply();
        Future<Community.Batch> topic=BRIEFS.submit(()->Community.load(turn));
        Community.Batch stream=new Community.Batch();
        List<Story> pool=Headlines.candidates(BRIEFS,pages,stream);
        Community.Batch batch=stream;
        try{batch=Community.merge(topic.get(),stream);}
        catch(ExecutionException unavailable){/* The dynamic channel can still supply posts. */}
        catch(InterruptedException ex){Thread.currentThread().interrupt();throw new IOException(ex);}
        int inserted=0;
        Set<String> authors=new HashSet<>();
        for(Map.Entry<Story,Article> entry:batch.posts.entrySet()){
            Story story=entry.getKey();
            if(!allowed(story)||!authors.add(story.authorId))continue;
            Article article=entry.getValue();
            try{check(story,article.spoken());}catch(Filtered e){continue;}
            synchronized(loading){
                if(loading.containsKey(story.url)||!write(new AtomicFile(new File(files,key(story))),article.encode()))continue;
            }
            pool.add(Math.min(2+inserted*6,pool.size()),story);
            if(++inserted>=5)break;
        }
        return pool;
    }
    // Speech and manual scrolling share the same cursor. A second caller that
    // waited on the lock reuses the first caller's page instead of fetching again.
    volatile long frontVersion;
    List<Story> moreFront(Story tail)throws IOException{
        synchronized(frontLock){
            List<Story> available=feed(FRONT);
            if(tail!=null&&!available.isEmpty()&&!tail.url.equals(available.get(available.size()-1).url))
                return available;
            return loadFront(true,null);
        }
    }
    List<Story> continueFront(Story tail,Recent seen)throws IOException{
        synchronized(frontLock){
            if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
            List<Story> extra=unseenAfter(feed(FRONT),tail,seen);
            if(!extra.isEmpty())return extra;
            return unseenAfter(loadFront(true,null),tail,seen);
        }
    }
    static boolean belongs(String source,Story s){
        if(FRONT.equals(source))return Headlines.full(s)||Community.post(s);
        if(HOT.equals(source))return hot(s);
        return (HOME.equals(source)||s.source.equals(source))&&Arrays.asList(Feeds.sources()).contains(s.source);
    }
    List<Story> continueNews(String source,Story tail,Recent seen)throws IOException{
        if(FRONT.equals(source))return continueFront(tail,seen);
        if(HOT.equals(source)){
            synchronized(batchLock){
                List<Story> extra=unseenAfter(feed(HOT),null,seen);
                if(!extra.isEmpty())return extra;
                // Limit the work even if an entire section is filtered.
                for(int i=0;i<2;i++){
                    if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                    boolean append=more();
                    extra=unseenAfter(loadTopics(append,null),null,seen);
                    if(!extra.isEmpty()||!append||!more())break;
                }
                return extra;
            }
        }
        if(!HOME.equals(source)&&!Arrays.asList(Feeds.sources()).contains(source))return Collections.emptyList();
        String[] names=HOME.equals(source)?Feeds.sources():new String[]{source};
        // These providers publish a rolling index, without a common page cursor.
        // Use unseen cached entries first, then check once for new publications.
        for(int pass=0;pass<2;pass++){
            int unavailable=0;
            List<List<Story>> groups=new ArrayList<>();
            for(String name:names){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                try{
                    List<Story> list=pass==0?feed(name):load(name);
                    groups.add(unseenAfter(list,null,seen));
                }catch(IOException e){unavailable++;}
            }
            if(unavailable==names.length)throw new IOException("新闻来源暂不可用");
            List<Story> extra=unseenAfter(combine(groups),null,seen);
            if(!extra.isEmpty())return extra;
        }
        return Collections.emptyList();
    }
    static List<Story> unseenAfter(List<Story> rows,Story tail,Recent seen){
        // A refresh or cache rollover may remove the previous tail entirely.
        List<Story> next=new ArrayList<>();
        for(int i=find(rows,tail)+1;i<rows.size()&&next.size()<9;i++){
            Story s=rows.get(i);
            if(!seen.contains(s,null))next.add(s);
        }
        return next;
    }
    // Verify bodies before publication. Only unconsumed candidates are ranked.
    // Keep their provider order on disk in case the preference is later disabled.
    List<Story> loadFront(boolean append,java.util.function.Consumer<List<Story>> progress)throws IOException{
        synchronized(frontLock){
            // Keep hidden rows so removing a personal exclusion can reveal them again.
            List<Story> out=append?stored(FRONT):new ArrayList<>();
            int initial=out.size();
            Recent seen=append?frontSeen:new Recent();
            for(Story old:out)seen.add(old,null);
            if(!append)for(Story old:stored(FRONT))frontSeen.add(old,null);
            FeedPages pages=append?new FeedPages(prefs.getString("full.pages","")):new FeedPages();
            List<Story> pool=append?stored("full.pool"):new ArrayList<>();
            // beta4 saved both consumed and pending rows in the pool.
            int offset=append?prefs.getInt("full.at",0):0;
            pool.subList(0,Math.min(pool.size(),Math.max(0,offset))).clear();
            int batches=append?prefs.getInt("full.batches",0):0;
            int checked=0;
            for(int attempt=0;attempt<2&&out.size()==initial;attempt++){
                pool.removeIf(s->!allowed(s)||seen.contains(s,null));
                if(attempt>0||pool.size()<10||batches>=2){
                    List<Story> incoming=candidates(pages);
                    incoming.removeIf(s->!allowed(s)||seen.contains(s,null));
                    pool=combine(Arrays.asList(incoming,pool));
                    batches=0;
                }
                List<Story> ranked=ordered(pool,s->s,s->null,append?null:frontSeen);
                Set<String> tried=new HashSet<>();
                int at=0,limit=Math.min(ranked.size(),15);
                while(at<limit&&out.size()-initial<7){
                    List<Future<Story>> jobs=new ArrayList<>();
                    for(int n=0;n<3&&at<limit;n++){
                        Story s=ranked.get(at++);
                        if(!tried.add(s.url)||!allowed(s)||seen.contains(s,null))continue;
                        jobs.add(BRIEFS.submit(()->{
                            Article a=article(s);
                            if(a.text.trim().isEmpty()||!allowed(s))return null;
                            String image=a.photos.isEmpty()?"":a.photos.get(0).url;
                            return new Story(s.title,s.source,s.date,s.url,image,s.authorId);
                        }));
                    }
                    int before=out.size();
                    for(Future<Story> job:jobs){
                        try{
                            Story s=job.get();
                            if(s!=null&&allowed(s)&&!seen.contains(s,null)){
                                seen.add(s,null);out.add(s);
                            }
                        }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}
                        catch(ExecutionException skipped){/* Never substitute the list's abstract. */}
                    }
                    if(!append&&progress!=null&&out.size()>before)progress.accept(new ArrayList<>(out));
                }
                checked+=tried.size();
                pool.removeIf(s->tried.contains(s.url));
                batches++;
            }
            if(out.isEmpty())throw new IOException("暂时没有通过筛选的头条全文");
            if(!append){
                frontSeen.clear();
                for(Story s:out)frontSeen.add(s,null);
            }
            int added=out.size()-initial;
            if(out.size()>120)out.subList(0,out.size()-120).clear();
            SharedPreferences.Editor e=prefs.edit().putString("list."+FRONT,encode(out))
                    .putString("list.full.pool",encode(pool)).remove("full.at").remove("full.total")
                    .putInt("full.batches",batches).putString("full.pages",pages.encode());
            if(!append)e.putLong("time."+FRONT,System.currentTimeMillis());
            e.apply();
            Log.i("Paper","full stories="+out.size()+" added="+added+" checked="+checked+" available="+pool.size());
            if(added==0)throw new IOException("暂时没有更多通过筛选的新闻");
            frontVersion++;
            if(append)trim();
            return visible(out);
        }
    }
    boolean previewReady(){return prefs.getBoolean("thumbnails",false);}
    boolean more(){return prefs.getInt("cursor",0)<prefs.getInt("total",0);}
    // Only verified text can become a row. Persist neither unchecked rankings
    // nor provider JSON as a readable feed. Limit traffic and publish progressively.
    List<Story> loadTopics(boolean append,java.util.function.Consumer<List<Story>> progress)throws IOException{
        synchronized(batchLock){
            List<Story> topics=append?stored("candidates"):ranking();
            if(topics.isEmpty())throw new IOException("头条暂时不可用");
            if(!append){
                topics.removeIf(s->!allowed(s));
                topics.sort(Comparator.comparingInt(Screening::rank));
            }
            int at=append?prefs.getInt("cursor",0):0;
            List<Story> recent=feed(HOT);
            List<Story> out=append?new ArrayList<>(recent):new ArrayList<>();
            int initial=out.size(),limit=Math.min(at+9,topics.size());
            Set<String> used=new HashSet<>();
            for(Story s:out)used.add(s.url);
            int errors=0;
            while(at<limit&&out.size()-initial<5){
                List<Future<Story>> jobs=new ArrayList<>();
                for(int count=0;count<3&&at<limit;count++){
                    Story s=topics.get(at++);
                    if(allowed(s)&&used.add(s.url))jobs.add(BRIEFS.submit(()->brief(s,recent)));
                }
                int n=out.size();
                for(Future<Story> job:jobs){
                    try{
                        Story ready=job.get();
                        if(ready!=null&&allowed(ready))out.add(ready);
                    }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}
                    catch(ExecutionException e){if(!(e.getCause() instanceof Filtered))errors++;}
                }
                if(progress!=null&&out.size()>n)progress.accept(new ArrayList<>(out));
                if(errors>=3&&out.size()==initial)break;
            }
            if(out.isEmpty())throw new IOException("没有可供阅读的头条简讯");
            SharedPreferences.Editor editor=prefs.edit().putString("list."+HOT,encode(out))
                    .putBoolean("thumbnails",true).putString("list.candidates",encode(topics)).putInt("cursor",at).putInt("total",topics.size());
            if(!append)editor.putLong("time."+HOT,System.currentTimeMillis());
            editor.apply();
            Log.i("Paper","loaded "+HOT+" "+out.size()+" candidates="+at+" failed="+errors);
            return visible(out);
        }
    }
    // Use images only from the same accepted text. Refresh text and cover together.
    private Story brief(Story topic,List<Story> recent)throws Exception{
        int index=find(recent,topic);
        File file=new File(files,key(topic));
        if(index>=0&&file.isFile()&&System.currentTimeMillis()-file.lastModified()<600000){
            Story old=recent.get(index);
            if(old.title.equals(topic.title)&&!old.image.isEmpty()&&!body(old).isEmpty())return old;
        }
        String[] image={""};
        String text=Toutiao.body(topic,url->image[0]=url);
        if(text.isEmpty())return null;
        check(topic,text);
        synchronized(loading){
            // Avoid presenting a new photo with an older, concurrently requested text.
            if(loading.containsKey(topic.url)||!write(new AtomicFile(file),text))return null;
        }
        return new Story(topic.title,topic.source,topic.date,topic.url,image[0]);
    }
    private boolean write(AtomicFile f,String text){
        FileOutputStream output=null;
        try{
            output=f.startWrite();output.write(text.getBytes(StandardCharsets.UTF_8));f.finishWrite(output);
            return true;
        }catch(IOException e){if(output!=null)f.failWrite(output);return false;}
    }
    /** Treat rankings only as topic identifiers. Never open their web pages. */
    static List<Story> parseHot(String raw,String date)throws JSONException{
        List<Story> out=new ArrayList<>();
        JSONArray data=new JSONObject(raw).getJSONArray("data");
        Set<String> seen=new HashSet<>();
        for(int i=0;i<data.length()&&out.size()<50;i++){
            JSONObject r=data.optJSONObject(i); if(r==null)continue;
            String t=r.optString("Title","").replaceAll("[\\s　]+"," ").trim();
            String id=r.optString("ClusterIdStr",r.optString("ClusterId",""));
            String label=r.optString("Label")+" "+r.optString("LabelDesc");
            if(!id.matches("[0-9]{5,24}")||t.length()<3||t.length()>96||!seen.add(t)
                || label.toLowerCase(Locale.ROOT).matches(".*(广告|品牌|商业|推广|赞助|marketing|sponsor|promot|\\bad\\b).*")
                ||r.optBoolean("is_ad")||r.optInt("is_ad")>0||r.optBoolean("IsAd")||r.optInt("IsAd")>0
                ||r.has("AdInfo")||r.has("ad_id")||t.matches(".*[<>].*")||Feeds.isAd(t))continue;
            out.add(new Story(t,HOT,date,"https://www.toutiao.com/trending/"+id+"/"));
        }
        return out;
    }
    static List<Story> ranking()throws IOException{
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://www.toutiao.com/hot-event/hot-board/?origin=toutiao_pc").openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);c.setReadTimeout(8000);
        c.setRequestProperty("Accept","application/json");
        try{
            if(c.getResponseCode()!=200)throw new IOException("热榜暂不可用");
            try(InputStream in=c.getInputStream(); ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] b=new byte[8192];int n;
                while((n=in.read(b))!=-1){
                    if(out.size()+n>1024*1024)throw new IOException("内容异常");
                    out.write(b,0,n);
                }
                return parseHot(out.toString("UTF-8"),new SimpleDateFormat("MM-dd HH:mm",Locale.CHINA).format(new Date()));
            }
        } catch(JSONException e){throw new IOException(e);}
        finally{c.disconnect();}
    }
    static List<Story> combine(List<List<Story>> lists){
        List<Story> result=new ArrayList<>();
        Recent distinct=new Recent();
        for(int i=0;result.size()<75;i++){
            boolean any=false;
            for(List<Story> l:lists){
                if(i>=l.size())continue;
                any=true;
                Story s=l.get(i);
                if(!distinct.contains(s,null)){distinct.add(s,null);result.add(s);}
            }
            if(!any)break;
        }
        return result;
    }
    // Share in-flight requests between the reader and narration. Keep at most
    // 120 unpinned articles on disk, plus those explicitly saved.
    String body(Story s)throws Exception{return article(s).text;}
    Article article(Story s)throws Exception{
        if(!allowed(s))throw new Filtered();
        FutureTask<Article> task;
        synchronized(loading){
            task=loading.get(s.url);
            if(task==null){
                task=new FutureTask<>(()->{
                    AtomicFile f=new AtomicFile(new File(files,key(s)));
                    Article cached=null;
                    try{cached=Article.decode(new String(f.readFully(),StandardCharsets.UTF_8));}catch(IOException ignored){}
                    if(cached!=null&&!cached.text.trim().isEmpty()){
                        check(s,cached.spoken());
                        return cached;
                    }
                    if(Community.post(s))throw new IOException("动态已不在本机，请刷新");
                    Article a=Headlines.full(s)?LongRead.fetch(s):hot(s)?new Article(Toutiao.body(s)):Feeds.article(s);
                    if(a==null||a.text.trim().isEmpty()){
                        if(hot(s))return new Article("");
                        throw new IOException("无正文");
                    }
                    check(s,a.spoken());
                    write(f,a.encode());
                    return a;
                });
                loading.put(s.url,task);
            }
        }
        task.run();
        try{
            Article result=task.get();
            if(!allowed(s))throw new Filtered();
            return result;
        }catch(ExecutionException e){
            if(e.getCause() instanceof Filtered)throw (Filtered)e.getCause();
            throw e;
        }
        finally{synchronized(loading){if(task.isDone()&&loading.get(s.url)==task)loading.remove(s.url);}}
    }
    void trim(){
        synchronized(loading){
            if(!loading.isEmpty())return;
            File[] all=files.listFiles();if(all==null||all.length<=120)return;
            Arrays.sort(all,(x,y)->Long.compare(y.lastModified(),x.lastModified()));
            Set<String> keep=new HashSet<>();
            for(Story s:stored(SAVED))keep.add(key(s));
            for(Story s:stored(HOT))keep.add(key(s));
            for(Story s:stored(FRONT))keep.add(key(s));
            for(Story s:stored("full.pool"))if(Community.post(s))keep.add(key(s));
            for(int i=120;i<all.length;i++){
                File f=all[i];
                if(!keep.contains(f.getName())&&f.delete())prefs.edit().remove("pos."+f.getName()).apply();
            }
        }
    }
}
