package cn.twoplay.arcade;

import android.app.Activity;
import android.os.SystemClock;
import android.view.DisplayCutout;
import android.view.Gravity;
import android.view.InputDevice;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;

/** The two known menu hierarchies populated with local, anonymous buttons.
 * Drive the real adapter, Android layout, scrolling and touch dispatch. */
final class LabRail implements ViewTreeObserver.OnGlobalLayoutListener {
    private final LinearLayout row,list;
    private final FrameLayout area;
    private final boolean xt;
    private final float scale;
    private int safeLeft,safeTop,safeBottom,safeRight,last=-1;
    private final int buttons=9;
    LabRail(Activity host,FrameLayout root,WebView web,boolean isXt){
        xt=isXt;
        scale=root.getResources().getConfiguration().densityDpi/160f;
        row=new LinearLayout(host);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setBackgroundColor(0xff12162c);
        list=new LinearLayout(host);
        list.setOrientation(LinearLayout.VERTICAL);
        for(int i=0;i<buttons;i++){
            final int id=i;
            FrameLayout frame=new FrameLayout(host);
            ImageView icon=new ImageView(host);
            icon.setBackgroundColor(0xff185582+i*0x061100);
            frame.addView(icon,new FrameLayout.LayoutParams(12,12,Gravity.CENTER));
            if(i==1){
                View dot=new View(host);dot.setBackgroundColor(0xffce6889);
                frame.addView(dot,new FrameLayout.LayoutParams(13,13,Gravity.TOP|Gravity.END));
            }
            frame.setSoundEffectsEnabled(false);
            frame.setOnClickListener(v->last=id);
            list.addView(frame,new LinearLayout.LayoutParams(17,17));
        }
        View edge=list;
        if(!xt){
            ScrollView scroll=new ScrollView(host);
            scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));
            edge=scroll;
        }
        row.addView(edge,new LinearLayout.LayoutParams(0,-1,5f));
        row.addView(new View(host),new LinearLayout.LayoutParams(1,-1));
        area=new FrameLayout(host);
        area.addView(web,new FrameLayout.LayoutParams(-1,-1));
        row.addView(area,new LinearLayout.LayoutParams(0,-1,95f));
        root.addView(row,new FrameLayout.LayoutParams(-1,-1));
        row.getViewTreeObserver().addOnGlobalLayoutListener(this);
    }
    @Override public void onGlobalLayout(){
        WindowInsets wi=row.getRootWindowInsets();
        DisplayCutout cut=wi==null?null:wi.getDisplayCutout();
        safeLeft=cut==null?0:cut.getSafeInsetLeft();
        safeTop=cut==null?0:cut.getSafeInsetTop();
        safeBottom=cut==null?0:cut.getSafeInsetBottom();
        safeRight=cut==null?0:cut.getSafeInsetRight();
        CinemaRail.fit(row,list,scale,safeLeft,safeTop,safeBottom);
    }
    private boolean closed;
    private int epoch;
    private void tap(int x,int y){
        long now=SystemClock.uptimeMillis();
        for(int action:new int[]{MotionEvent.ACTION_DOWN,MotionEvent.ACTION_UP}){
            MotionEvent e=MotionEvent.obtain(now,now,action,x,y,0);
            e.setSource(InputDevice.SOURCE_TOUCHSCREEN);
            try{row.dispatchTouchEvent(e);}finally{e.recycle();}
        }
    }
    private void measure(int round,int index,int corner,int rev){
        if(closed||rev!=epoch)return;
        if(!(row.getChildAt(0) instanceof ScrollView)){
            LabStats.line("PROBE kind=rail error=1");return;
        }
        ScrollView scroll=(ScrollView)row.getChildAt(0);
        View item=list.getChildAt(index);
        int[] base=new int[2],point=new int[2];row.getLocationInWindow(base);item.getLocationInWindow(point);
        int x=point[0]-base[0],y=point[1]-base[1],w=item.getWidth(),h=item.getHeight();
        int a=corner==0?1:corner==1?w-2:w/2;
        int b=corner==0?1:corner==1?h-2:h/2;
        last=-1;
        tap(x+a,y+b);
        row.postDelayed(()->{
            if(closed||rev!=epoch)return;
            LabStats.line("PROBE kind=rail xt="+(xt?1:0)+" round="+round+" item="+index+" point="+corner+
                " hit="+(last==index?1:0)+" w="+w+" h="+h+" dp100="+Math.round(Math.min(w,h)*100/scale)+
                " left="+x+" top="+y+" right="+(x+w)+" bottom="+(y+h)+
                " safeL="+safeLeft+" safeT="+safeTop+" safeR="+safeRight+" safeB="+safeBottom+
                " menuEnd="+scroll.getRight()+" pageLeft="+area.getLeft()+" pageWidth="+area.getWidth()+
                " width="+row.getWidth()+" height="+row.getHeight()+" y="+scroll.getScrollY()+
                " badge="+(((FrameLayout)list.getChildAt(1)).getChildCount()==2?1:0));
            if(corner<2)measure(round,index,corner+1,rev);
            else if(index==0){
                scroll.smoothScrollTo(0,list.getHeight());
                row.postDelayed(()->measure(round,buttons-1,0,rev),490);
            }
        },135);
    }
    void sample(int round){
        if(closed||!(row.getChildAt(0) instanceof ScrollView))return;
        int rev=++epoch;
        ((ScrollView)row.getChildAt(0)).scrollTo(0,0);
        row.postDelayed(()->measure(round,0,0,rev),160);
    }
    void close(){
        closed=true;
        ViewTreeObserver o=row.getViewTreeObserver();
        if(o.isAlive())o.removeOnGlobalLayoutListener(this);
    }
}
