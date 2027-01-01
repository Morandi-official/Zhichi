package cn.elder.news;

import java.util.*;
import java.io.*;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;
import cn.elder.news.Clips.Clip;

/** Live diagnostic. Never log or save expiring playback links. */
public final class VideoProbe {
    private static boolean mp4(String uri)throws IOException{
        if(!Clips.videoUrl(uri))return false;
        HttpsURLConnection c=(HttpsURLConnection)new URL(uri).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(9000);c.setReadTimeout(14000);
        c.setRequestProperty("Range","bytes=0-8191");
        try{
            int code=c.getResponseCode();
            if((code!=200&&code!=206)||!"video/mp4".equalsIgnoreCase(c.getContentType().split(";")[0]))return false;
            try(InputStream in=c.getInputStream()){
                byte[] buf=in.readNBytes(8192);
                return buf.length==8192&&buf[4]=='f'&&buf[5]=='t'&&buf[6]=='y'&&buf[7]=='p';
            }
        }finally{c.disconnect();}
    }
    public static void main(String[] args)throws Exception{
        List<List<Clip>> groups=new ArrayList<>();
        int topics=args.length==0?3:Math.max(0,Math.min(10,Integer.parseInt(args[0])));
        List<Story> seeds=new ArrayList<>();
        for(String channel:OpenVideos.categories()){
            try{
                List<Clip> feed=OpenVideos.fetch(channel);
                if("video".equals(channel)||"__all__".equals(channel))
                    for(Clip c:feed)seeds.add(c.story);
                System.out.println(channel+" candidates="+feed.size());groups.add(feed);
            }catch(IOException unavailable){System.out.println("Unavailable "+channel);}
        }
        Story author=PublicFeed.pickCreator(seeds,0);
        if(author!=null){
            try{
                List<Clip> more=Clips.creatorVideos(author);
                more.removeIf(c->author.url.equals(c.story.url));
                groups.add(more.subList(0,Math.min(3,more.size())));
            }catch(IOException unavailable){System.out.println("Unavailable creator");}
        }
        int posts=0;
        for(int n=0;n<topics;n++){
            try{
                Community.Batch t=Community.load(n);groups.add(t.videos);
                posts+=t.posts.size();
                System.out.printf("topic %d posts=%d videos=%d%n",n,t.posts.size(),t.videos.size());
            }catch(IOException unavailable){System.out.println("Unavailable topic "+n);}
        }
        Screening filter=new Screening("");
        List<Clip> candidates=VideoFeed.combine(groups,c->VideoFeed.eligible(c,filter),System.currentTimeMillis()/1000);
        int other=0,images=0,creator=0;
        Set<String> people=new HashSet<>();
        for(Clip c:candidates){
            people.add(c.story.authorId);
            if("creator".equals(c.channel))creator++;
            if(!Clips.DESKS.containsValue(c.story.authorId))other++;
            if(Clips.imageUrl(c.story.image))images++;
        }
        System.out.printf("posts=%d clips=%d authors=%d outsideSupplementaryList=%d covers=%d viaCreator=%d%n",
                        posts,candidates.size(),people.size(),other,images,creator);
        int tested=0,ok=0;
        for(Clip c:candidates){
            if(tested>=8)break;
            tested++;
            for(String url:c.urls){
                try{if(mp4(url)){ok++;break;}}catch(IOException ignored){}
            }
        }
        System.out.printf("MP4 signature checked=%d available=%d%n",tested,ok);
        if(ok==0)throw new IOException("No MP4 sample available");
    }
}
