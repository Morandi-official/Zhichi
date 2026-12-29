package cn.twoplay.arcade;

import android.app.Activity;
import android.content.Context;
import android.content.ContextWrapper;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.WindowManager;
import android.view.inspector.WindowInspector;
import android.widget.TextView;

/** Size the original car consent dialog without replacing the vendor's
 * text, links, buttons, input handlers or consent flow. */
final class CarPrompt implements ViewTreeObserver.OnWindowFocusChangeListener, View.OnLayoutChangeListener {
    private final Activity activity;
    private final View root;
    private View dialog;
    private ViewGroup body;
    private TextView accept,leave;

    private CarPrompt(Activity a){
        activity=a;
        root=a.getWindow().getDecorView();
    }
    static void watch(Activity a){
        CarPrompt prompt=new CarPrompt(a);
        prompt.root.getViewTreeObserver().addOnWindowFocusChangeListener(prompt);
        prompt.root.post(prompt::find);
        // A cold launch can attach the child window before the activity gets focus.
        prompt.root.postDelayed(prompt::find,400);
    }
    @Override public void onWindowFocusChanged(boolean focused){
        if(!focused)root.post(this::find);
    }
    private boolean owns(Context c){
        for(int i=0;i<10;i++){
            if(c==activity)return true;
            if(!(c instanceof ContextWrapper))return false;
            c=((ContextWrapper)c).getBaseContext();
        }
        return false;
    }
    private void find(){
        if(dialog!=null||activity.isDestroyed()||activity.isFinishing()||!root.isAttachedToWindow())return;
        // WindowInspector is public since API 29 and only sees our process.
        for(View window:WindowInspector.getGlobalWindowViews()){
            View left=window.findViewWithTag("LaunchDialogAgree");
            if(!(left instanceof TextView)||!owns(left.getContext()))continue;
            View right=window.findViewWithTag("LaunchDialogQuit");
            if(!(right instanceof TextView)||!(left.getParent() instanceof ViewGroup)||
                    left.getParent()!=right.getParent())continue;
            root.getViewTreeObserver().removeOnWindowFocusChangeListener(this);
            dialog=window;
            body=(ViewGroup)left.getParent();
            accept=(TextView)left;
            leave=(TextView)right;
            root.addOnLayoutChangeListener(this);
            fit();
            break;
        }
    }
    @Override public void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob){
        if(r-l!=or-ol||b-t!=ob-ot)root.post(this::fit);
    }

    // Pinned 6.2.81 uses raw pixels, fixes its width at launch and does
    // not resize the dialog on rotation. Leave room for both equal actions.
    static int width(int w,int h){
        return Math.min(w-32, Math.min(960, Math.max(560,Math.round(w*(w<h?.88f:.72f)))));
    }
    private void fit(){
        if(activity.isDestroyed()||activity.isFinishing()||!dialog.isAttachedToWindow()){
            root.removeOnLayoutChangeListener(this);
            return;
        }
        int w=root.getWidth(),h=root.getHeight();
        if(w<240||h<240||!(dialog.getLayoutParams() instanceof WindowManager.LayoutParams))return;
        WindowManager.LayoutParams window=(WindowManager.LayoutParams)dialog.getLayoutParams();
        int width=width(w,h);
        if(window.width!=width){
            int old=window.width;
            window.width=width;
            try{activity.getWindowManager().updateViewLayout(dialog,window);}
            catch(RuntimeException detached){window.width=old;}
        }
        int side=width<600?14:40;
        int vertical=h<700?12:32;
        body.setPadding(side,vertical,side,vertical);
        for(int i=0;i<body.getChildCount();i++){
            View item=body.getChildAt(i);
            if(!(item instanceof TextView)||!(item.getLayoutParams() instanceof ViewGroup.MarginLayoutParams))continue;
            ViewGroup.MarginLayoutParams lp=(ViewGroup.MarginLayoutParams)item.getLayoutParams();
            if(item==leave)lp.setMarginStart(side);
            else if(item!=accept){
                if(lp.topMargin>0)lp.topMargin=vertical;
                if(lp.bottomMargin>0)lp.bottomMargin=vertical;
            }
            item.setLayoutParams(lp);
        }
    }
}
