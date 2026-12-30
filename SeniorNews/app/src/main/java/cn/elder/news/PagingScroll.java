package cn.elder.news;

import android.view.MotionEvent;
import android.view.ViewConfiguration;
import android.widget.AbsListView;
import android.widget.ListView;

/** One request per forward swipe. Relayouts, rotation and scrolling back never start requests. */
final class PagingScroll implements AbsListView.OnScrollListener {
    private final Runnable more;
    private boolean armed,forward;
    private float startY;
    @android.annotation.SuppressLint("ClickableViewAccessibility") // Observe only. The ListView still handles every event.
    PagingScroll(ListView list,Runnable more){
        this.more=more;
        int slop=ViewConfiguration.get(list.getContext()).getScaledTouchSlop();
        list.setOnTouchListener((v,event)->{
            switch(event.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    startY=event.getY();armed=true;forward=false;break;
                case MotionEvent.ACTION_MOVE:
                    if(armed&&startY-event.getY()>slop){
                        forward=true;
                        check(list,list.getLastVisiblePosition()+1,list.getCount());
                    }
                    break;
                case MotionEvent.ACTION_CANCEL: armed=false;break;
            }
            return false;
        });
        list.setOnScrollListener(this);
    }
    @Override public void onScrollStateChanged(AbsListView view,int state){
        if(state==SCROLL_STATE_IDLE)armed=false;
    }
    @Override public void onScroll(AbsListView view,int first,int visible,int total){
        if(visible>0)check(view,first+visible,total);
    }
    private void check(AbsListView view,int end,int total){
        // Both lists have one footer, including while a request is in flight.
        if(!armed||!forward||total<=1||end<total-1-3)return;
        armed=false;
        view.post(more);
    }
}
