package cn.twoplay.arcade;
import java.util.concurrent.atomic.AtomicInteger;
public class MediaFramesTest {
    public static void main(String[] args)throws Exception {
        MediaFrames frames=new MediaFrames();
        byte[] b={7};
        assert frames.offer("a",new byte[MediaFrames.MAX_BYTES+1],0)==null;
        String first=frames.offer("a",b,0),second=frames.offer("a",b,1);
        assert !first.equals(second)&&first.matches("[0-9a-f]{32}");
        assert frames.take("invalid",100)==null&&frames.take(first,149)==b;
        assert frames.take(first,149)==null&&frames.take(second,151)==null;
        first=frames.offer("a",b,200);
        for(int i=0;i<3;i++)frames.offer("a",b,200);
        assert frames.take(first,200)==null;
        String prior=frames.offer("a",b,200),next=frames.offer("b",b,201);
        assert frames.take(prior,201)==null;
        AtomicInteger got=new AtomicInteger();
        Runnable take=()->{if(frames.take(next,201)==b)got.incrementAndGet();};
        Thread t=new Thread(take);
        t.start();take.run();t.join();
        assert got.get()==1;
        String last=frames.offer("b",b,202);frames.clear();
        assert frames.take(last,203)==null;
        System.out.println("MediaFrames expired, overflow, session, atomic consumption and teardown OK");
    }
}
