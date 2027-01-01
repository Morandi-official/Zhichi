package cn.elder.news;

import java.io.IOException;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.Test;
import static org.junit.Assert.*;

public class CoverCacheTest {
    private static byte[] unexpected(){throw new AssertionError("Unnecessary download");}

    @Test public void previewAndReaderShareOnlyTheExactCover(){
        CoverCache c=new CoverCache(16);
        byte[] first={1,2,3}, changed={4};
        assertSame(first,get(c,"photo?v=1",3,first));
        assertSame(first,get(c,"photo?v=1",8,null));
        assertNull(get(c,"photo?v=1",2,null));
        assertSame(changed,get(c,"photo?v=2",3,changed));
    }

    private byte[] get(CoverCache cache,String key,int max,byte[] source){
        try{return cache.get(key,max,()->source!=null?source:unexpected());}
        catch(IOException e){throw new AssertionError(e);}
    }

    @Test public void budgetEvictsLeastRecentBytesAndNeverRetainsOversizedFiles(){
        CoverCache c=new CoverCache(5);
        byte[] first={1,2,3}, second={4,5}, third={6,7};
        get(c,"a",5,first);get(c,"b",5,second);get(c,"a",5,null);get(c,"c",5,third);
        assertSame(first,get(c,"a",5,null));
        assertSame(third,get(c,"c",5,null));
        byte[] replacement={8};
        assertSame(replacement,get(c,"b",5,replacement));
        byte[] large=new byte[6];
        assertSame(large,get(c,"large",8,large));
        assertSame(replacement,get(c,"large",8,replacement));
    }

    @Test public void decodedThumbnailsReclaimSpaceWithoutBreakingSubsequentRequests(){
        CoverCache c=new CoverCache(8);
        byte[] a={1,2,3},b={4,5,6},newA={7,8};
        get(c,"a",8,a);get(c,"b",8,b);
        c.resize(3);
        assertSame(b,get(c,"b",8,null));
        c.resize(8);
        assertSame(newA,get(c,"a",8,newA));
        assertSame(b,get(c,"b",8,null));
        c.resize(0);
        assertSame(a,get(c,"a",8,a));
        assertSame(newA,get(c,"a",8,newA));
    }

    @Test public void failedOrRejectedCoverCanBeRetried()throws Exception{
        CoverCache c=new CoverCache(8);
        try{c.get("a",5,()->{throw new IOException();});fail();}
        catch(IOException expected){}
        assertNull(c.get("a",5,()->null));
        assertNull(c.get("a",5,()->new byte[0]));
        assertNull(c.get("a",5,()->new byte[6]));
        byte[] bad={1},good={2};
        assertSame(bad,get(c,"a",5,bad));
        c.reject("a",bad);
        assertSame(good,get(c,"a",5,good));
        c.reject("a",bad);
        assertSame(good,get(c,"a",5,null));
    }

    @Test public void simultaneousPreviewAndArticleUseOneGetWithoutBlockingOtherPictures()throws Exception{
        CoverCache c=new CoverCache(8);
        CountDownLatch started=new CountDownLatch(1),release=new CountDownLatch(1);
        AtomicInteger calls=new AtomicInteger();
        ExecutorService workers=Executors.newFixedThreadPool(3);
        try{
            CoverCache.Source online=()->{
                calls.incrementAndGet();started.countDown();
                try{if(!release.await(5,TimeUnit.SECONDS))throw new IOException("timeout");}
                catch(InterruptedException e){throw new IOException(e);}
                return new byte[]{1};
            };
            Future<byte[]> preview=workers.submit(()->c.get("photo",8,online));
            assertTrue(started.await(5,TimeUnit.SECONDS));
            Future<byte[]> article=workers.submit(()->c.get("photo",8,online));
            Future<byte[]> other=workers.submit(()->c.get("other",8,()->new byte[]{2}));
            assertArrayEquals(new byte[]{2},other.get(5,TimeUnit.SECONDS));
            release.countDown();
            assertSame(preview.get(5,TimeUnit.SECONDS),article.get(5,TimeUnit.SECONDS));
            assertEquals(1,calls.get());
        }finally{release.countDown();workers.shutdownNow();}
    }
}
