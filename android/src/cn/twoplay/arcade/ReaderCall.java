package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Application;
import android.content.Intent;
import android.os.*;
import java.lang.ref.WeakReference;
import java.util.HashSet;

/**
 * A live call may follow the same app's private :reader Activity stack.
 * This bridge never supplies a follow identifier or samples a book page.
 * Only a callback for the current launch can keep an existing call alive.
 */
final class ReaderCall {
    private static final String KEY="cn.twoplay.arcade.reader.call";
    private static final String MAIN="io.legado.app.ui.main.MainActivity";
    private static final int START=11, STOP=12;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Runnable left;
    private Receipt current;
    private CarStage panel;
    ReaderCall(Runnable left){this.left=left;}
    boolean switching(){return current!=null;}
    boolean visible(){return current!=null&&current.process!=null&&!current.lost;}
    void video(boolean show){if(panel!=null)panel.call(show);}
    void attach(Intent intent,CarStage.Output display){
        close();
        Receipt r=current=new Receipt(this);
        panel=new CarStage(display);
        intent.putExtra(KEY,CarStage.endpoint(r));
        intent.putExtra(KEY+".preview",CarStage.endpoint(panel));
        ui.postDelayed(r,8000);
    }
    void close(){
        Receipt r=current;
        current=null;
        if(r!=null){
            ui.removeCallbacks(r);
            if(r.process!=null)try{r.process.unlinkToDeath(r,0);}catch(RuntimeException ignored){}
            r.process=null;
        }
        if(panel!=null){panel.close();panel=null;}
    }
    private static final class Receipt extends ResultReceiver implements IBinder.DeathRecipient,Runnable {
        final WeakReference<ReaderCall> owner;
        IBinder process;
        boolean lost;
        Receipt(ReaderCall o){super(o.ui);owner=new WeakReference<>(o);}
        public void binderDied(){
            ReaderCall o=owner.get();
            if(o!=null)o.ui.post(()->{
                if(o.current!=this)return;
                lost=true;
                o.video(false);
                o.ui.removeCallbacks(this);
                o.ui.postDelayed(this,350);
            });
        }
        @Override protected void onReceiveResult(int code,Bundle data){
            ReaderCall o=owner.get();
            if(o==null||o.current!=this||lost)return;
            if(code==STOP){run();return;}
            if(code!=START||process!=null||data==null)return;
            process=data.getBinder("process");
            if(process==null){run();return;}
            try{process.linkToDeath(this,0);}
            catch(RemoteException e){binderDied();return;}
            o.ui.removeCallbacks(this);
        }
        @Override public void run(){
            ReaderCall o=owner.get();
            if(o==null||o.current!=this)return;
            o.close();o.left.run();
        }
    }

    static final class Windows implements Application.ActivityLifecycleCallbacks {
        private final Handler ui=new Handler(Looper.getMainLooper());
        private final HashSet<Activity> started=new HashSet<>();
        private final Binder process=new Binder();
        private ResultReceiver out;
        private CarWindow preview;
        private final Runnable stop=()->{
            if(!started.isEmpty()||out==null)return;
            out.send(STOP,null);out=null;
            if(preview!=null){preview.close();preview=null;}
        };
        @SuppressWarnings("deprecation")
        @Override public void onActivityPreCreated(Activity a,Bundle state){
            if(!MAIN.equals(a.getClass().getName()))return;
            Intent i=a.getIntent();
            if(i==null||!i.hasExtra(KEY))return;
            Object channel=i.getParcelableExtra(KEY),surface=i.getParcelableExtra(KEY+".preview");
            i.removeExtra(KEY);i.removeExtra(KEY+".preview");
            if(!(channel instanceof ResultReceiver))return;
            if(preview!=null)preview.close();
            out=(ResultReceiver)channel;
            preview=surface instanceof ResultReceiver?new CarWindow((ResultReceiver)surface):null;
        }
        public void onActivityStarted(Activity a){
            ui.removeCallbacks(stop);
            started.add(a);
            if(out==null)return;
            Bundle data=new Bundle();data.putBinder("process",process);
            out.send(START,data);
        }
        public void onActivityResumed(Activity a){if(preview!=null)preview.show(a);}
        public void onActivityPaused(Activity a){if(preview!=null)preview.hide(a);}
        public void onActivityStopped(Activity a){
            if(started.remove(a)&&out!=null&&started.isEmpty()){
                // A short gap is possible across configuration changes.
                ui.postDelayed(stop,a.isChangingConfigurations()?600:150);
            }
        }
        public void onActivityDestroyed(Activity a){onActivityStopped(a);}
        public void onActivitySaveInstanceState(Activity a,Bundle b){}
        public void onActivityCreated(Activity a,Bundle b){}
    }
}
