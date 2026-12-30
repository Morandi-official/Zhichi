package cn.elder.news;
import android.test.InstrumentationTestCase;
import android.util.Log;

public class VoiceTest extends InstrumentationTestCase {
    public void testLocalModel() throws Exception {
        long start=System.currentTimeMillis();
        try(Voice v = new Voice(getInstrumentation().getTargetContext())){
            Log.i("ReaderQA","model ready ms="+(System.currentTimeMillis()-start));
            short[] pcm=v.generate("早上好。",1f);
            long energy=0;
            for(short x:pcm) energy+=Math.abs((int)x);
            Log.i("ReaderQA","samples="+pcm.length+" energy="+energy+" rate="+v.sampleRate()+" duration ms="+(System.currentTimeMillis()-start));
            assertTrue(pcm.length>v.sampleRate()/5);
            assertTrue(energy>30L*pcm.length);
        }
    }
}
