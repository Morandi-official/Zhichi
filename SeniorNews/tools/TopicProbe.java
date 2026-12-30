package cn.elder.news;
import java.util.*;
import java.time.*;
import java.util.concurrent.*;
import java.io.IOException;

/** Short-term spot test only. Do not treat the result as a guarantee of availability. */
public final class TopicProbe {
    public static void main(String[] args)throws Exception{
        int rounds=args.length>0?Integer.parseInt(args[0]):1;
        int seconds=args.length>1?Integer.parseInt(args[1]):60;
        ExecutorService io=Executors.newFixedThreadPool(3);
        try{
            for(int round=1;round<=rounds;round++){
                int ok=0,errors=0,query=0;
                List<Story> topics=Paper.ranking();
                int total=topics.size();
                topics.removeIf(s->Screening.unsuitable(s.title));
                topics.sort(Comparator.comparingInt(Screening::rank));
                System.out.println(ZonedDateTime.now()+" round="+round+" ranking="+total+" kept="+topics.size());
                for(int i=0;i<Math.min(topics.size(),9)&&ok<5;i+=3){
                    Map<Story,Future<String>> jobs=new LinkedHashMap<>();
                    for(int j=i;j<Math.min(topics.size(),i+3);j++){
                        Story s=topics.get(j);jobs.put(s,io.submit(()->Toutiao.body(s)));query++;
                    }
                    for(Map.Entry<Story,Future<String>> job:jobs.entrySet()){
                        Story s=job.getKey();
                        try{
                            String t=job.getValue().get();
                            if(t.isEmpty()||Quality.blockArticle(s.title,t)){
                                System.out.println("  skipped "+s.title);continue;
                            }
                            if(Feeds.isAd(t)||t.contains("<script")||t.contains("://"))throw new IOException("unexpected content");
                            System.out.println("  "+s.title+" • "+t.length()+" • "+t.split("\n")[0]);ok++;
                        }catch(ExecutionException e){errors++;System.out.println("  "+s.title+" "+e.getCause());}
                    }
                }
                System.out.println("round="+round+" requested="+query+" errors="+errors+" readable="+ok);
                if(ok<1)throw new IOException("empty topic list");
                if(round!=rounds)Thread.sleep(seconds*1000L);
            }
        }finally{io.shutdownNow();}
    }
}
