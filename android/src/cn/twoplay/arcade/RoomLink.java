package cn.twoplay.arcade;

import android.app.Service;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.ServiceConnection;
import android.os.Binder;
import android.os.Handler;
import android.os.IBinder;
import android.os.SystemClock;

/**
 * A visible player or reader consumes the main process's live call/room.
 * A ResultReceiver alone doesn't express this dependency to Android. The
 * empty, app-private bound service does. No startService, wake lock or
 * background playback responsibility. Never pass session data to the binder.
 */
public final class RoomLink extends Service {
    @Override public IBinder onBind(Intent request){return new Binder();}

    // Main thread of the consuming process. A connection belongs to one
    // visible window and is revoked on pause, close or expiry of a preview.
    static final class Binding {
        private final Handler ui;
        private Connection link;
        private final class Connection implements ServiceConnection {
            final Context app;
            Connection(Context app){this.app=app;}
            public void onServiceConnected(ComponentName name,IBinder service){}
            public void onServiceDisconnected(ComponentName name){if(link==this)release();}
            public void onBindingDied(ComponentName name){if(link==this)release();}
            public void onNullBinding(ComponentName name){if(link==this)release();}
        }
        private final Runnable expired=this::release;
        Binding(Handler ui){this.ui=ui;}
        void update(Context visible,boolean talking,long previewUntil){
            long delay=previewUntil-SystemClock.elapsedRealtime();
            if(visible==null||(!talking&&delay<=0)){release();return;}
            if(link==null){
                Context app=visible.getApplicationContext();
                link=new Connection(app);
                try{
                    if(!app.bindService(new Intent(app,RoomLink.class),link,Context.BIND_AUTO_CREATE)){
                        release();return;
                    }
                }catch(RuntimeException unavailable){release();return;}
            }
            ui.removeCallbacks(expired);
            if(!talking)ui.postDelayed(expired,delay);
        }
        void release(){
            ui.removeCallbacks(expired);
            Connection old=link;link=null;
            if(old!=null)try{old.app.unbindService(old);}catch(RuntimeException ignored){}
        }
    }
}
