package cn.twoplay.arcade;

import java.io.RandomAccessFile;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.Base64;
import java.util.Random;

/** Host-side contract checks. Run with -ea, SDK android.jar and a writable scratch directory. */
public final class DayMediaCheck {
    private static void invalid(Runnable operation){
        try{operation.run();throw new AssertionError("invalid input accepted");}
        catch(IllegalArgumentException expected){}
    }
    private static void roundTrip(Path dir,int length)throws Exception{
        byte[] data=new byte[length],read=new byte[length];
        new Random(length).nextBytes(data);
        try(RandomAccessFile fd=DayMedia.scratch(dir.toFile())){
            // The path disappears before recording begins, not just at stop.
            assert dir.toFile().list().length==0;
            fd.write(data);
            assert fd.length()==length;
            fd.seek(0);fd.readFully(read);
        }
        assert Arrays.equals(data,read);
        assert dir.toFile().list().length==0;
        String encoded=Base64.getEncoder().encodeToString(read);
        StringBuilder joined=new StringBuilder();
        int chunks=0;
        for(int at=0;at<encoded.length();at+=DayMedia.CHUNK){
            String part=encoded.substring(at,Math.min(at+DayMedia.CHUNK,encoded.length()));
            assert part.length()%4==0;
            joined.append(part);chunks++;
        }
        assert chunks>1;
        assert Arrays.equals(data,Base64.getDecoder().decode(joined.toString()));
    }
    public static void main(String[] args)throws Exception{
        assert DayMedia.PHOTO_LIMIT==1500000 && DayMedia.AUDIO_LIMIT==1000000;
        assert DayMedia.CHUNK<=65536 && DayMedia.CHUNK%4==0;
        assert DayMedia.seconds(1)==1;
        assert DayMedia.seconds(1000)==1;
        assert DayMedia.seconds(1200)==2;
        assert DayMedia.seconds(59634)==60;
        assert DayMedia.seconds(60000)==60;
        invalid(()->DayMedia.seconds(0));
        invalid(()->DayMedia.seconds(60001));
        assert DayMedia.scaled(3024,4032,1920)==1440;
        assert DayMedia.scaled(4032,4032,1920)==1920;
        assert DayMedia.scaled(480,640,1920)==480;
        assert DayMedia.scaled(1,32768,1920)==1;
        invalid(()->DayMedia.scaled(0,0,1920));
        invalid(()->DayMedia.scaled(480,400,1920));
        invalid(()->DayMedia.scaled(1,65536,1920));
        Path dir=Files.createTempDirectory("day-media-");
        try{
            roundTrip(dir,DayMedia.AUDIO_LIMIT);
            roundTrip(dir,DayMedia.PHOTO_LIMIT);
        }finally{Files.delete(dir);}
        System.out.println("DayMediaCheck passed");
    }
}
