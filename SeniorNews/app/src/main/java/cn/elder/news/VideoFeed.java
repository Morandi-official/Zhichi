package cn.elder.news;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Predicate;
import cn.elder.news.Clips.Clip;

/** The playable queue and page cursors stay in memory. No signed links in preferences. */
final class VideoFeed {
    private VideoFeed(){}
    private static final ExecutorService NETWORK=Executors.newFixedThreadPool(4);
    private static final int MAX=32;
    private static final int ROTATE=3;

    static List<String> desks(Collection<String> names,int round){
        List<String> pool=new ArrayList<>(names);
        if(!pool.isEmpty())Collections.rotate(pool,-(int)Math.floorMod((long)round*ROTATE,(long)pool.size()));
        return new ArrayList<>(pool.subList(0,Math.min(ROTATE,pool.size())));
    }
    static boolean eligible(Clip c,Screening filter){
        return c!=null && Clips.video(c.story) && (c.channel.isEmpty()?Clips.DESKS.containsKey(c.story.source):c.story.authorId.matches("[1-9][0-9]{3,20}"))
                && !filter.excludes(c.story.title) && !filter.excludes(c.description)
                && !Screening.unsuitable(c.story.title) && !Quality.blockArticle(c.story.title,c.description)
                && !Feeds.isAd(c.story.title) && !Feeds.isAd(c.description)
                && !c.urls.isEmpty();
    }
    static boolean fresh(Clip c,long now){return c.expires>now+45;}
    static List<Clip> combine(List<List<Clip>> groups,Predicate<Clip> allow,long now){
        return combine(groups,allow,now,new Recent(),MAX);
    }
    static List<Clip> combine(List<List<Clip>> groups,Predicate<Clip> allow,long now,Recent seen,int limit){
        List<Clip> out=new ArrayList<>();
        Recent batch=new Recent();
        for(int row=0;out.size()<limit;row++){
            boolean any=false;
            for(List<Clip> group:groups){
                if(row>=group.size())continue;
                any=true;
                Clip c=group.get(row);
                if(!fresh(c,now)||seen.contains(c.story,c.videoId)||batch.contains(c.story,c.videoId)||!allow.test(c))continue;
                batch.add(c.story,c.videoId);
                out.add(c);
                if(out.size()==limit)break;
            }
            if(!any)break;
        }
        return out;
    }
    static List<Clip> load(Paper paper,int round,FeedPages pages,Recent seen)throws IOException{
        return load(paper,round,pages,seen,null);
    }
    static List<Clip> load(Paper paper,int round,FeedPages pages,Recent seen,Recent previous)throws IOException{
        List<Future<List<Clip>>> tasks=new ArrayList<>();
        List<String> open=new ArrayList<>(OpenVideos.categories());
        open.remove("video");open.remove("__all__");
        if(!open.isEmpty())Collections.rotate(open,-Math.floorMod(round,open.size()));
        tasks.add(NETWORK.submit(()->OpenVideos.fetch("video",pages)));
        tasks.add(NETWORK.submit(()->OpenVideos.fetch("__all__",pages)));
        tasks.add(NETWORK.submit(()->Community.load(round*2).videos));
        for(String category:open.subList(0,Math.min(3,open.size())))
            tasks.add(NETWORK.submit(()->OpenVideos.fetch(category,pages)));
        tasks.add(NETWORK.submit(()->Community.load(round*2+1).videos));
        List<String> desks=desks(Clips.DESKS.keySet(),round);
        String reserve=desks.remove(Math.floorMod(round,desks.size()));
        for(String name:desks)tasks.add(NETWORK.submit(()->Clips.fetch(name)));
        List<List<Clip>> groups=new ArrayList<>();
        try{
            for(int i=0;i<tasks.size();i++){
                try{groups.add(tasks.get(i).get());}
                catch(ExecutionException skipped){/* Remaining publishers can still be used. */}
                if(i==1){
                    // Profile discovery uses only this page's two public inputs.
                    // A failed author request never takes down the other sources.
                    List<Story> seeds=new ArrayList<>();
                    for(List<Clip> group:groups)for(Clip c:group)seeds.add(c.story);
                    Story owner=PublicFeed.pickCreator(seeds,round);
                    tasks.add(NETWORK.submit(()->{
                        if(owner==null)return Clips.fetch(reserve);
                        List<Clip> extras=Clips.creatorVideos(owner);
                        extras.removeIf(c->owner.url.equals(c.story.url));
                        return new ArrayList<>(extras.subList(0,Math.min(3,extras.size())));
                    }));
                }
            }
        }catch(InterruptedException e){
            for(Future<?> f:tasks)f.cancel(true);
            Thread.currentThread().interrupt();throw new IOException(e);
        }
        Screening filter=new Screening(paper.words());
        List<Clip> verified=combine(groups,c->eligible(c,filter)&&paper.allowed(c.story),
                System.currentTimeMillis()/1000,seen,96);
        List<Clip> result=paper.orderVideos(verified,previous);
        return new ArrayList<>(result.subList(0,Math.min(MAX,result.size())));
    }
    static boolean same(Clip a,Clip b){
        return a.videoId.equals(b.videoId)&&a.story.url.equals(b.story.url)&&a.story.source.equals(b.story.source)&&a.story.authorId.equals(b.story.authorId);
    }
    static Clip renew(Paper paper,Clip old)throws IOException{
        Screening filter=new Screening(paper.words());
        List<Clip> batch=old.channel.isEmpty()?Clips.fetch(old.story.source):
                "creator".equals(old.channel)?Clips.creatorVideos(old.story):
                old.channel.startsWith("topic.")?Community.fetch(old.channel.substring(6)).videos:OpenVideos.fetch(old.channel,new FeedPages(old.origin));
        for(Clip c:batch){
            if(same(old,c)&&fresh(c,System.currentTimeMillis()/1000)&&eligible(c,filter)&&paper.allowed(c.story))return c;
        }
        throw new IOException("视频已更新或已下架");
    }
}
