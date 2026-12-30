package cn.elder.news;

import java.io.IOException;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import org.junit.Test;

import static org.junit.Assert.*;

public class ReadingQueueTest {
    private static Story item(int n){
        return new Story("新闻"+n,"记者","","item:"+n);
    }
    private static List<Story> items(int count){
        List<Story> l=new ArrayList<>();
        for(int i=0;i<count;i++)l.add(item(i));
        return l;
    }
    private static class Manual implements Executor {
        final Queue<Runnable> tasks=new ConcurrentLinkedQueue<>();
        public void execute(Runnable task){tasks.add(task);}
        void run(){tasks.remove().run();}
    }
    private static ReadingQueue queue(Executor io,ReadingQueue.Fetcher fetch){
        return new ReadingQueue(items(4),0,s->true,io,fetch,q->{});
    }

    @Test public void fixedSnapshotNeverContinuesOrDropsTailAtEighty(){
        Manual io=new Manual();
        List<Story> rows=items(240);
        ReadingQueue q=new ReadingQueue(rows,17,s->!s.url.equals("item:100"),io,null,t->fail());
        rows.clear();
        assertFalse(q.continuous());assertFalse(q.canLoad());
        assertEquals("item:17",q.get(0).url);
        assertEquals("item:101",q.get(83).url);
        assertEquals("item:239",q.get(221).url);
        q.prefetch(220);q.prefetch(222);
        assertNull(q.get(222));assertTrue(io.tasks.isEmpty());
    }

    @Test public void threeRemainingStartOneFetchAndNextDoesNotRestartIt()throws Exception{
        Manual io=new Manual();AtomicInteger callbacks=new AtomicInteger();
        List<Story> initial=items(11);
        ReadingQueue q=new ReadingQueue(initial,4,s->!s.url.equals("item:11"),io,(tail,seen)->{
            assertEquals("item:10",tail.url);
            for(Story s:initial)assertTrue(seen.contains(s,null));
            return Arrays.asList(item(1),item(5),item(11),item(12),item(12),
                    new Story("新 闻！１２","来源","","different"),item(13));
        },t->callbacks.incrementAndGet());
        assertTrue(q.continuous());q.prefetch(3);assertTrue(io.tasks.isEmpty());
        q.prefetch(4);q.prefetch(4);q.prefetch(5);q.prefetch(7);
        assertEquals(1,io.tasks.size());assertNull(q.get(7));
        assertEquals("item:10",q.get(6).url);
        io.run();
        assertEquals(1,callbacks.get());
        assertEquals("item:12",q.await(7,()->false,100).url);
        assertEquals("item:13",q.get(8).url);assertNull(q.get(9));
        for(int i=0;i<7;i++)assertSame(initial.get(i+4),q.get(i));
    }

    @Test public void latePageWakesSpeechWorkerInOrder()throws Exception{
        Manual io=new Manual();
        ReadingQueue q=queue(io,(tail,seen)->Arrays.asList(item(4),item(5)));
        q.prefetch(1);
        CountDownLatch waiting=new CountDownLatch(1);
        FutureTask<Story> take=new FutureTask<>(()->q.await(4,()->{
            waiting.countDown();return false;
        },5000));
        Thread thread=new Thread(take);thread.start();
        try{
            assertTrue(waiting.await(2,TimeUnit.SECONDS));
            assertFalse(take.isDone());
            io.run();
            assertEquals("item:4",take.get(2,TimeUnit.SECONDS).url);
            assertEquals("item:5",q.get(5).url);
        }finally{q.close();thread.join(2000);}
    }

    @Test public void skipWakesOldProducerButKeepsSharedRequest()throws Exception{
        Manual io=new Manual();
        ReadingQueue q=queue(io,(tail,seen)->Collections.singletonList(item(4)));
        q.prefetch(2);
        CountDownLatch waiting=new CountDownLatch(1);
        AtomicBoolean cancel=new AtomicBoolean();
        FutureTask<Story> old=new FutureTask<>(()->q.await(4,()->{
            waiting.countDown();return cancel.get();
        },5000));
        Thread thread=new Thread(old);thread.start();
        try{
            assertTrue(waiting.await(2,TimeUnit.SECONDS));
            cancel.set(true);q.wakeProducer();assertNull(old.get(2,TimeUnit.SECONDS));
            q.prefetch(4);assertEquals(1,io.tasks.size());
            io.run();assertEquals("item:4",q.await(4,()->false,50).url);
        }finally{q.close();thread.join(2000);}
    }

    @Test public void stoppingDuringNetworkIgnoresEvenALateSuccess()throws Exception{
        CountDownLatch started=new CountDownLatch(1),release=new CountDownLatch(1);
        AtomicInteger changed=new AtomicInteger();
        ExecutorService io=Executors.newSingleThreadExecutor();
        ReadingQueue q=new ReadingQueue(items(3),0,s->true,io,(tail,seen)->{
            started.countDown();
            try{release.await();}catch(InterruptedException ignored){}
            return Collections.singletonList(item(3));
        },t->changed.incrementAndGet());
        try{
            q.prefetch(0);assertTrue(started.await(2,TimeUnit.SECONDS));
            q.close();assertNull(q.await(3,()->false,1000));
        }finally{release.countDown();io.shutdown();assertTrue(io.awaitTermination(2,TimeUnit.SECONDS));}
        assertEquals(0,changed.get());assertNull(q.get(3));assertFalse(q.canLoad());
    }

    @Test public void timeoutDoesNotRetryOrDiscardSpeechAlreadyQueued()throws Exception{
        Manual io=new Manual();
        ReadingQueue q=queue(io,(tail,seen)->{throw new AssertionError("Cancelled before start");});
        q.prefetch(1);assertNull(q.await(4,()->false,1));
        q.prefetch(4);assertEquals(1,io.tasks.size());io.run();
        assertEquals("item:3",q.get(3).url);assertTrue(q.failed());assertFalse(q.canLoad());
    }

    @Test public void noRetryLoopOnEmptyDuplicateUnsafeFailedOrRejectedPage(){
        for(int mode=0;mode<5;mode++){
            final int outcome=mode;AtomicInteger count=new AtomicInteger();
            Executor e=task->{count.incrementAndGet();if(outcome==4)throw new RejectedExecutionException();task.run();};
            ReadingQueue q=new ReadingQueue(items(4),0,s->!"item:9".equals(s.url),e,(tail,seen)->{
                if(outcome==0)return Collections.emptyList();
                if(outcome==1)return items(4);
                if(outcome==2)return Collections.singletonList(item(9));
                throw new IOException();
            },t->{});
            for(int i=0;i<20;i++)q.prefetch(i);
            assertEquals(1,count.get());assertFalse(q.canLoad());
            assertEquals(outcome>=3,q.failed());
            assertNotNull(q.get(3));assertNull(q.get(4));
        }
    }

    @Test public void longSessionDropsConsumedRowsWithoutRepeatingOrResettingIndices(){
        AtomicInteger next=new AtomicInteger(4);
        ReadingQueue q=queue(Runnable::run,(tail,seen)->{
            int i=next.getAndIncrement();
            return Arrays.asList(item(0),item(i-1),item(i));
        });
        for(int i=0;i<1000;i++){
            q.prefetch(i);q.prefetch(i);
            assertEquals("item:"+i,q.get(i).url);
            q.played(i);
            if(i>=24)assertNull(q.get(i-24));
        }
        assertEquals(1003,next.get());
        assertNotNull(q.get(1002));assertNull(q.get(1003));
    }
}
