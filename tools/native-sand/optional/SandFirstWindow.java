package cn.twoplay.arcade;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;

/** Observe Unity's own first window without taking ownership of its buffers.
 * All calls and callbacks are on the :sand main looper. */
final class SandFirstWindow implements SurfaceHolder.Callback, View.OnLayoutChangeListener {
    private final Handler main=new Handler(Looper.getMainLooper());
    private final SurfaceView view;
    private final LocalPlayer player;
    private final SandActivity window;
    private final Runnable deliver=this::deliverReady;
    private Runnable ready;
    private boolean changed,queued,closed,delivered;

    private SandFirstWindow(SandActivity window,LocalPlayer player,SurfaceView view,Runnable ready){
        this.window=window;
        this.player=player;
        this.view=view;
        this.ready=ready;
    }

    private static SurfaceView find(View root){
        if(root instanceof SurfaceView)return (SurfaceView)root;
        if(root instanceof ViewGroup){
            ViewGroup group=(ViewGroup)root;
            for(int i=0;i<group.getChildCount();i++){
                SurfaceView child=find(group.getChildAt(i));
                if(child!=null)return child;
            }
        }
        return null;
    }

    static SandFirstWindow tryMount(SandActivity window,LocalPlayer player,int width,int height,Runnable ready){
        // Before Android 14 fractional alpha may be ignored by SurfaceView.
        // displayChanged(0, external) removes the internal view from this tree.
        if(Build.VERSION.SDK_INT<34||width<2||height<2||window.isFinishing()||
                window.isDestroyed()||player.getParent()!=null)return null;
        SurfaceView view=find(player);
        if(view==null)return null;
        SandFirstWindow first=new SandFirstWindow(window,player,view,ready);
        // Above the parent, alpha applies to the surface itself. Keep it
        // present for the engine's original holder callbacks and first swap.
        view.setZOrderOnTop(true);
        view.setAlpha(1f/255f);
        view.setFocusableInTouchMode(false);
        view.setFocusable(false);
        view.setEnabled(false);
        view.getHolder().addCallback(first);
        view.addOnLayoutChangeListener(first);
        player.addOnLayoutChangeListener(first);
        try{
            window.mount(player,width,height);
            return first;
        }catch(RuntimeException|LinkageError error){
            first.close();
            throw error;
        }
    }

    @Override public void surfaceCreated(SurfaceHolder holder){}
    @Override public void surfaceChanged(SurfaceHolder holder,int format,int width,int height){
        if(closed||holder!=view.getHolder())return;
        changed=width>1&&height>1&&holder.getSurface().isValid();
        if(!changed)delivered=false;
        schedule();
    }
    @Override public void surfaceDestroyed(SurfaceHolder holder){
        if(holder!=view.getHolder())return;
        changed=delivered=false;
        main.removeCallbacks(deliver);
        queued=false;
    }
    @Override public void onLayoutChange(View v,int l,int t,int r,int b,int ol,int ot,int or,int ob){
        schedule();
    }
    private void schedule(){
        // Never start playback inside a holder or traversal callback.
        if(!closed&&changed&&!queued&&!delivered&&ready!=null)queued=main.post(deliver);
    }
    private boolean usable(){
        return !closed&&changed&&!window.isFinishing()&&!window.isDestroyed()&&
                view.isAttachedToWindow()&&view.isLaidOut()&&view.getWidth()>1&&view.getHeight()>1&&
                player.isLaidOut()&&player.getWidth()>1&&player.getHeight()>1&&
                view.getHolder().getSurface().isValid()&&find(player)==view;
    }
    boolean isReady(){return delivered&&usable();}
    private void deliverReady(){
        queued=false;
        if(delivered||ready==null||!usable())return;
        // A destroyed holder loses this grant even if the host is unchanged.
        delivered=true;
        ready.run();
    }

    void close(){
        if(closed)return;
        closed=true;
        ready=null;
        main.removeCallbacks(deliver);
        player.removeOnLayoutChangeListener(this);
        view.removeOnLayoutChangeListener(this);
        view.getHolder().removeCallback(this);
        // LocalPlayer keeps the original view until host presentation or teardown.
    }
}
