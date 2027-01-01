package cn.elder.news;

import java.util.*;
import java.util.concurrent.*;
import java.io.*;
import java.time.Instant;

/** Short-term spot checks of public articles using the same parsers as the reader. */
public final class FullProbe {
    public static void main(String[] args)throws Exception{
        final int rounds=args.length>0?Integer.parseInt(args[0]):1;
        final int wait=args.length>1?Integer.parseInt(args[1]):60;
        ExecutorService pool=Executors.newFixedThreadPool(3);
        try{
            for(int k=1;k<=rounds;k++){
                Community.Batch stream=new Community.Batch();
                List<Story> list=Headlines.candidates(pool,new FeedPages(),stream);
                Set<String> authors=new HashSet<>();
                for(Story s:list)authors.add(s.authorId);
                int extra=0;
                for(Story s:stream.posts.keySet())if(authors.add(s.authorId))extra++;
                System.out.println(Instant.now()+" round="+k+" candidates="+list.size()
                        +" posts="+stream.posts.size()+" additionalAuthors="+extra+" linkedTopics="+stream.related.size());
                int usable=0,illustrated=0,total=0;
                for(int start=0;start<Math.min(list.size(),12);start+=3){
                    List<Story> batch=list.subList(start,Math.min(start+3,list.size()));
                    List<Future<Article>> work=new ArrayList<>();
                    for(Story s:batch)work.add(pool.submit(()->LongRead.fetch(s)));
                    for(int i=0;i<work.size();i++){
                        Story s=batch.get(i);
                        total++;
                        try{
                            Article article=work.get(i).get();
                            boolean safe=!Quality.blockArticle(s.title,article.text);
                            System.out.println((safe?"OK":"BLOCK")+" "+s.source+" "+s.url+" "+s.title+" chars="+article.text.length()+" photos="+article.photos.size());
                            if(!safe)continue;
                            if(!article.photos.isEmpty())illustrated++;
                            usable++;
                        }catch(ExecutionException e){System.out.println("SKIP "+s.title+" "+e.getCause());}
                    }
                }
                System.out.printf("result %d checked=%d usable=%d illustrated=%d%n",k,total,usable,illustrated);
                if(usable<1)throw new IOException("No usable articles");
                if(k!=rounds)Thread.sleep(wait*1000L);
            }
        }finally{pool.shutdownNow();}
    }
}
