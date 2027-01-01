package cn.elder.news;

import java.io.IOException;
import java.io.InterruptedIOException;
import java.util.*;
import java.util.concurrent.*;

/** Share compressed cover bytes between a list preview and the larger article picture. */
final class CoverCache {
    interface Source { byte[] read() throws IOException; }

    private int budget;
    private int used;
    private final LinkedHashMap<String,byte[]> cache=new LinkedHashMap<>(16,.75f,true);
    private final Map<String,FutureTask<byte[]>> fetching=new HashMap<>();

    CoverCache(int budget){this.budget=budget;}

    // Worker threads only. Keep per-request limits independent, and never
    // hold the cache monitor while reading a stream or waiting for a peer.
    byte[] get(String url,int limit,Source source)throws IOException{
        String key=limit+" "+url;
        FutureTask<byte[]> task;
        synchronized(this){
            byte[] hit=cache.get(url);
            if(hit!=null)return hit.length<=limit?hit:null;
            task=fetching.get(key);
            if(task==null){
                task=new FutureTask<>(()->{
                    byte[] bytes=source.read();
                    if(bytes==null||bytes.length==0||bytes.length>limit)return null;
                    keep(url,bytes);
                    return bytes;
                });
                fetching.put(key,task);
            }
        }
        // FutureTask.run is a no-op if a peer has already started this job.
        task.run();
        try{return task.get();}
        catch(InterruptedException e){Thread.currentThread().interrupt();throw new InterruptedIOException();}
        catch(ExecutionException e){throw new IOException(e.getCause());}
        finally{if(task.isDone())synchronized(this){fetching.remove(key,task);}}
    }
    private synchronized void keep(String url,byte[] bytes){
        if(bytes.length>budget)return;
        byte[] previous=cache.put(url,bytes);
        if(previous!=null)used-=previous.length;
        used+=bytes.length;
        trim();
    }
    synchronized void resize(int bytes){
        budget=Math.max(0,bytes);
        trim();
    }
    private void trim(){
        if(used<=budget)return;
        Iterator<byte[]> oldest=cache.values().iterator();
        while(used>budget){used-=oldest.next().length;oldest.remove();}
    }
    synchronized void reject(String url,byte[] bytes){
        if(cache.remove(url,bytes))used-=bytes.length;
    }
}
