package cn.twoplay.arcade;

import android.os.SystemClock;
import android.view.MotionEvent;

/** UI-thread one-shot proof for a journal attachment, independent of the
 * much broader settings and file-import gesture. A system PiP can obscure
 * another part of the window without covering the touched button. */
final class DayGesture {
    private long down=-1, pressed=-1, tapped=-1;
    private boolean key, used;

    void clear(){
        down=pressed=tapped=-1;
        key=used=false;
    }

    boolean touch(MotionEvent e,int action,boolean visible){
        if(action==MotionEvent.ACTION_DOWN){
            clear();
            down=e.getDownTime();
        }
        if(!visible||e.getPointerCount()!=1||action==MotionEvent.ACTION_CANCEL||
                (e.getFlags()&MotionEvent.FLAG_WINDOW_IS_OBSCURED)!=0||
                down<0||down!=e.getDownTime()){
            clear();return false;
        }
        if(action==MotionEvent.ACTION_DOWN)pressed=SystemClock.uptimeMillis();
        if(action==MotionEvent.ACTION_UP){
            if(!used)tapped=SystemClock.uptimeMillis();
            down=pressed=-1;
        }
        return true;
    }

    void keyDown(){
        clear();key=true;pressed=SystemClock.uptimeMillis();
    }
    void keyUp(){
        if(key&&!used)tapped=SystemClock.uptimeMillis();
        key=false;pressed=-1;
    }
    boolean take(boolean photo){
        long at=photo?tapped:pressed;
        if(at<0||used)return false;
        used=true;
        long age=SystemClock.uptimeMillis()-at;
        return age>=0&&age<=2000;
    }
}
