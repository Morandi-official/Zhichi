package cn.elder.news;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.*;

/**
 * One queue per user request, shared across manual skips. Reading indices stay
 * absolute even when the UI rolls over its cache or we drop old metadata.
 */
final class ReadingQueue {
    interface Fetcher { List<Story> fetch(Story tail,Recent seen) throws IOException; }
    private static final int LOOK_AHEAD=3;
    private final ArrayList<Story> rows=new ArrayList<>();
    private final Recent seen=new Recent();
    private final Set<String> urls=new HashSet<>();
    private final Predicate<Story> allowed;
    private final Executor io;
    private final Fetcher fetcher;
    private final Consumer<ReadingQueue> changed;
    private int base,lastRequest=-1;
    private FutureTask<Void> job;
    private boolean closed,ended,failed;

    ReadingQueue(List<Story> input,int first,Predicate<Story> allowed,Executor io,
                 Fetcher fetcher,Consumer<ReadingQueue> changed){
        this.allowed=allowed;this.io=io;this.fetcher=fetcher;this.changed=changed;
        for(int i=0;i<input.size();i++){
            Story s=input.get(i);
            if(i>=first&&allowed.test(s)&&(fetcher==null||i==first||!seen.contains(s,null)))rows.add(s);
            // A refresh may replace the list or remove its tail. Never wrap to
            // the stories above the user's chosen starting point.
            if(fetcher!=null){seen.add(s,null);urls.add(s.url);}
        }
        ended=fetcher==null||rows.isEmpty();
    }
    boolean continuous(){return fetcher!=null;}
    synchronized boolean canLoad(){return !closed&&!ended;}
    synchronized boolean failed(){return failed;}
    synchronized Story get(int index){
        int relative=index-base;
        return relative>=0&&relative<rows.size()?rows.get(relative):null;
    }
    synchronized void played(int index){
        if(index-base>=24&&get(index)!=null){
            rows.subList(0,index-base).clear();
            base=index;
        }
    }
    void prefetch(int index){
        FutureTask<Void> request;
        synchronized(this){
            if(!canLoad()||job!=null||index<=lastRequest||index+LOOK_AHEAD<base+rows.size())return;
            lastRequest=index;
            Story tail=rows.get(rows.size()-1);
            request=new FutureTask<>(()->{load(tail);return null;});
            job=request;
        }
        try{io.execute(request);}
        catch(RejectedExecutionException rejected){complete(Collections.emptyList(),true);}
    }
    private void load(Story tail){
        List<Story> batch=new ArrayList<>();
        try{
            for(Story s:fetcher.fetch(tail,seen)){
                if(Thread.currentThread().isInterrupted())throw new java.io.InterruptedIOException();
                if(allowed.test(s))batch.add(s);
            }
        }catch(IOException|RuntimeException|LinkageError ex){
            complete(Collections.emptyList(),true);return;
        }
        complete(batch,false);
    }
    private void complete(List<Story> batch,boolean error){
        synchronized(this){
            if(closed||ended)return;
            int previous=rows.size();
            for(Story s:batch){
                // Recent also handles punctuation variants. Keep canonical URLs
                // for the whole listening session, beyond Recent's sliding window.
                if(!urls.add(s.url)||seen.contains(s,null))continue;
                seen.add(s,null);rows.add(s);
            }
            job=null;
            ended=rows.size()==previous;
            failed=error;
            notifyAll();
        }
        changed.accept(this);
    }
    // Called only by the speech producer, never by the UI or AudioTrack.
    synchronized Story await(int index,BooleanSupplier cancelled,long timeoutMs)throws InterruptedException{
        long deadline=System.nanoTime()+TimeUnit.MILLISECONDS.toNanos(timeoutMs);
        while(get(index)==null&&job!=null&&!cancelled.getAsBoolean()){
            long left=deadline-System.nanoTime();
            if(left<=0){failed=true;close();return null;}
            TimeUnit.NANOSECONDS.timedWait(this,left);
        }
        return closed||cancelled.getAsBoolean()?null:get(index);
    }
    synchronized void wakeProducer(){notifyAll();}
    synchronized void close(){
        closed=true;
        if(job!=null){job.cancel(true);job=null;}
        notifyAll();
    }
}
