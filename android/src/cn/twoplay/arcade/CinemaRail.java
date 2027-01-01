package cn.twoplay.arcade;

import android.app.Activity;
import android.content.res.Configuration;
import android.os.Build;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;

/**
 * Phone adaptation of the two native TV catalogues. Their display metrics
 * use width / 960, so neither the TV's dp nor its 5% column works on a phone.
 * Change only the original menu's LayoutParams. Playback, the content panel,
 * the overlay and the display metrics used for sharing stay with their owners.
 */
final class CinemaRail implements ViewTreeObserver.OnGlobalLayoutListener {
    private final ViewGroup content;
    private final boolean xt;

    private CinemaRail(ViewGroup content,boolean xt){
        this.content=content;
        this.xt=xt;
    }

    static CinemaRail attach(Activity screen){
        String name=screen.getClass().getName();
        boolean xt="com.chinasoul.xt.NativeMainActivity".equals(name);
        if(!xt&&!"com.chinasoul.bt.NativeMainActivity".equals(name))return null;
        View root=screen.findViewById(android.R.id.content);
        if(!(root instanceof ViewGroup))return null;
        Configuration config=root.getResources().getConfiguration();
        if(config.smallestScreenWidthDp>=600)return null;
        CinemaRail rail=new CinemaRail((ViewGroup)root,xt);
        root.getViewTreeObserver().addOnGlobalLayoutListener(rail);
        rail.onGlobalLayout();
        return rail;
    }

    void detach(){
        ViewTreeObserver observer=content.getViewTreeObserver();
        if(observer.isAlive())observer.removeOnGlobalLayoutListener(this);
    }

    @Override public void onGlobalLayout(){
        // BT may install the catalogue after the login/consent screen.
        // XT can rebuild its list after a change of order or visible tabs.
        View shell=content.getChildAt(0);
        if(!(shell instanceof FrameLayout))return;
        View strip=((FrameLayout)shell).getChildAt(xt?0:1);
        if(!(strip instanceof LinearLayout))return;
        LinearLayout row=(LinearLayout)strip;
        if(row.getOrientation()!=LinearLayout.HORIZONTAL||row.getChildCount()!=3||
                row.getChildAt(1).getClass()!=View.class||!(row.getChildAt(2) instanceof ViewGroup))return;
        View edge=row.getChildAt(0);
        View list=edge instanceof ScrollView?((ScrollView)edge).getChildAt(0):edge;
        if(!(list instanceof LinearLayout)||(!xt&&edge==list)||
                ((LinearLayout)list).getOrientation()!=LinearLayout.VERTICAL||
                !(edge.getLayoutParams() instanceof LinearLayout.LayoutParams))return;
        Configuration config=content.getResources().getConfiguration();
        if(config.densityDpi<=0)return;
        float density=config.densityDpi/160f;
        int left=0,top=0,bottom=0;
        WindowInsets insets=content.getRootWindowInsets();
        if(Build.VERSION.SDK_INT>=28&&insets!=null&&insets.getDisplayCutout()!=null){
            left=insets.getDisplayCutout().getSafeInsetLeft();
            top=insets.getDisplayCutout().getSafeInsetTop();
            bottom=insets.getDisplayCutout().getSafeInsetBottom();
        }
        fit(row,(LinearLayout)list,density,left,top,bottom);
    }

    static void fit(LinearLayout row,LinearLayout list,float density,int left,int top,int bottom){
        int width=row.getWidth(),height=row.getHeight();
        if(width<=0||height<=0)return;
        View edge=row.getChildAt(0);
        LinearLayout.LayoutParams rail=(LinearLayout.LayoutParams)edge.getLayoutParams();
        // Match only the original 5:95 row or this adapter's fixed-width rail.
        if(rail.weight!=5f&&rail.weight!=0f)return;
        int count=0;
        for(int i=0;i<list.getChildCount();i++){
            View item=list.getChildAt(i);
            if(button(item)&&item.getVisibility()!=View.GONE)count++;
        }
        if(count==0)return;
        if(edge==list){
            // XT has no scrolling container. Keep all button instances, listeners,
            // notification badges and focus order when there is not enough height.
            View focus=list.findFocus();
            ScrollView scroll=new ScrollView(row.getContext());
            scroll.setFillViewport(true);
            scroll.setFocusable(false);
            scroll.setDescendantFocusability(ViewGroup.FOCUS_AFTER_DESCENDANTS);
            row.removeViewAt(0);
            scroll.addView(list,new FrameLayout.LayoutParams(-1,-2));
            row.addView(scroll,0,rail);
            if(focus!=null)focus.requestFocus();
            edge=scroll;
        }
        ScrollView scroll=(ScrollView)edge;
        int side=Math.round(4*density);
        int hit=(int)Math.ceil(48*density);
        int column=hit+2*side;
        int icon=Math.round(36*density);
        int pad=Math.round(5*density);
        int gap=height-top-bottom-2*pad>=count*(hit+side)?side/2:0;
        if(rail.weight!=0||rail.width!=column||rail.leftMargin!=left){
            rail.weight=0;
            rail.width=column;
            rail.leftMargin=left;
            scroll.setLayoutParams(rail);
        }
        if(!scroll.isVerticalScrollBarEnabled())scroll.setVerticalScrollBarEnabled(true);
        if(list.getPaddingTop()!=top+pad||list.getPaddingBottom()!=bottom+pad)
            list.setPadding(0,top+pad,0,bottom+pad);
        for(int i=0;i<list.getChildCount();i++){
            View item=list.getChildAt(i);
            if(!button(item))continue;
            LinearLayout.LayoutParams button=(LinearLayout.LayoutParams)item.getLayoutParams();
            if(button.width!=-1||button.height!=hit||button.leftMargin!=side||
                    button.rightMargin!=side||button.topMargin!=gap||button.bottomMargin!=gap){
                button.width=-1;button.height=hit;
                button.setMargins(side,gap,side,gap);
                item.setLayoutParams(button);
            }
            ImageView glyph=(ImageView)((FrameLayout)item).getChildAt(0);
            ViewGroup.LayoutParams size=glyph.getLayoutParams();
            if(size.width!=icon||size.height!=icon){
                size.width=icon;size.height=icon;
                glyph.setLayoutParams(size);
            }
        }
    }

    private static boolean button(View child){
        return child instanceof FrameLayout&&child.getLayoutParams() instanceof LinearLayout.LayoutParams&&
                ((FrameLayout)child).getChildAt(0) instanceof ImageView;
    }
}
