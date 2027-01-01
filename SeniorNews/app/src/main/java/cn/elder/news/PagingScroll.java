package cn.elder.news;

import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.widget.AbsListView;
import android.widget.ListView;
import android.os.SystemClock;
import android.view.View;
import java.util.function.Consumer;

/** One request per forward swipe. Relayouts, rotation and scrolling back never start requests. */
final class PagingScroll implements AbsListView.OnScrollListener {
    private final Runnable more;
    private boolean armed,forward;
    private float startY,startX;
    private final QuickPass gesture=new QuickPass();
    private int topPosition;
    private static Object row(AbsListView v,int index){
        return index>=0&&index<v.getCount()?v.getItemAtPosition(index):null;
    }
    @android.annotation.SuppressLint("ClickableViewAccessibility") // Observe only. The ListView still handles every event.
    PagingScroll(ListView list,Runnable more,Consumer<Object> skipped){
        this.more=more;
        float density=list.getResources().getDisplayMetrics().density;
        int slop=ViewConfiguration.get(list.getContext()).getScaledTouchSlop();
        list.setOnTouchListener((v,event)->{
            switch(event.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    startX=event.getX();startY=event.getY();armed=true;forward=false;
                    gesture.down(topPosition,event.getEventTime());break;
                case MotionEvent.ACTION_MOVE:
                    if(armed&&startY-event.getY()>slop){
                        forward=true;
                        check(list,list.getLastVisiblePosition()+1,list.getCount());
                    }
                    break;
                case MotionEvent.ACTION_UP:
                    Object passed=gesture.finish(row(list,gesture.position()),list.getFirstVisiblePosition(),
                            event.getEventTime(),(startY-event.getY())/density,(event.getX()-startX)/density);
                    if(passed!=null&&list.hasWindowFocus())skipped.accept(passed);
                    break;
                case MotionEvent.ACTION_POINTER_DOWN:
                case MotionEvent.ACTION_CANCEL: gesture.cancel();armed=false;break;
            }
            return false;
        });
        list.setOnScrollListener(this);
    }
    @Override public void onScrollStateChanged(AbsListView view,int state){
        if(state==SCROLL_STATE_IDLE)armed=false;
    }
    @Override public void onScroll(AbsListView view,int first,int visible,int total){
        // Consider just the first mostly visible card. A footer or a sliver is not a view.
        topPosition=first;
        View child=view.getChildAt(0);
        if(child!=null&&child.getTop() < -child.getHeight()/3){
            topPosition++;
            child=view.getChildAt(1);
        }
        boolean readable=child!=null&&child.getHeight()>0&&
                Math.min(child.getBottom(),view.getHeight())-Math.max(0,child.getTop())>=child.getHeight()*2/3;
        gesture.visible(readable?row(view,topPosition):null,SystemClock.uptimeMillis());
        if(visible>0)check(view,first+visible,total);
    }
    private void check(AbsListView view,int end,int total){
        // Both lists have one footer, including while a request is in flight.
        if(!armed||!forward||total<=1||end<total-1-3)return;
        armed=false;
        view.post(more);
    }
}
