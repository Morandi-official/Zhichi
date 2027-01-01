package cn.elder.news;

import org.junit.Test;
import static org.junit.Assert.*;

public class ReadingStyleTest {
    // WCAG relative luminance uses linear sRGB. Composite translucent text or
    // strokes on the actual surface before converting each channel.
    private static double linear(int color,int background,int shift){
        double alpha=(color>>>24)/255.0;
        double foreground=(color>>>shift)&255,behind=(background>>>shift)&255;
        double c=(foreground*alpha+behind*(1-alpha))/255.0;
        return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);
    }
    private static double luminance(int color,int background){
        return 0.2126*linear(color,background,16)
                +0.7152*linear(color,background,8)
                +0.0722*linear(color,background,0);
    }
    private static double ratio(int foreground,int background){
        assertEquals("Background must be opaque",255,background>>>24);
        double a=luminance(foreground,background),b=luminance(background,background);
        return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
    }
    private static void check(String pair,double minimum,int fg,int bg,int highFg,int highBg){
        double base=ratio(fg,bg),high=ratio(highFg,highBg);
        assertTrue(pair+" default contrast "+base+" below "+minimum,base>=minimum);
        assertTrue(pair+" high contrast "+high+" below default "+base,high>=base);
    }
    private static void textOn(String surface,ReadingStyle base,int bg,ReadingStyle high,int highBg){
        check("INK / "+surface,7,base.INK,bg,high.INK,highBg);
        check("SUB / "+surface,7,base.SUB,bg,high.SUB,highBg);
        check("JADE / "+surface,7,base.JADE,bg,high.JADE,highBg);
    }
    @Test public void allTextMeetsSevenToOneEvenAtNormalContrast(){
        for(int weight=0;weight<=2;weight++){
            ReadingStyle base=new ReadingStyle(weight,false),high=new ReadingStyle(weight,true);
            textOn("PAPER",base,base.PAPER,high,high.PAPER);
            textOn("CREAM",base,base.CREAM,high,high.CREAM);
            textOn("PALE",base,base.PALE,high,high.PALE);
            check("GOLD / CREAM",7,base.GOLD,base.CREAM,high.GOLD,high.CREAM);
            check("white / JADE",7,0xffffffff,base.JADE,0xffffffff,high.JADE);
        }
    }
    @Test public void controlOutlinesMeetThreeToOneOnBothSurfaces(){
        for(int weight=0;weight<=2;weight++){
            ReadingStyle base=new ReadingStyle(weight,false),high=new ReadingStyle(weight,true);
            check("EDGE / PAPER",3,base.EDGE,base.PAPER,high.EDGE,high.PAPER);
            check("EDGE / CREAM",3,base.EDGE,base.CREAM,high.EDGE,high.CREAM);
        }
    }
    @Test public void weightIsClampedIndependentlyOfContrast(){
        for(boolean contrast:new boolean[]{false,true}){
            for(int input:new int[]{Integer.MIN_VALUE,-1,0,1,2,3,Integer.MAX_VALUE}){
                ReadingStyle style=new ReadingStyle(input,contrast);
                assertEquals(Math.min(2,Math.max(0,input)),style.weight);
                assertEquals(contrast,style.contrast);
            }
        }
    }
}
