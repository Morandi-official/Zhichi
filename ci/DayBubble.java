package cn.twoplay.dayprobe;

import android.app.*;
import android.content.Intent;
import android.media.*;
import android.os.Handler;
import android.os.IBinder;
import android.util.Log;
import android.content.ContentValues;
import android.graphics.Bitmap;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import java.io.OutputStream;

/** Only installed on a throwaway emulator. Separate UID. No network, camera or audio file. */
public final class DayBubble extends Activity {
    private static View mark;
    private boolean pending;
    @Override public void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        pending=intent.getBooleanExtra("hold",false);
        if(hasWindowFocus())startPending();
    }
    @Override public void onWindowFocusChanged(boolean focus){
        super.onWindowFocusChanged(focus);
        if(focus)startPending();
    }
    private void startPending(){
        if(!pending)return;
        pending=false;
        // Start only while the probe Activity is visible. This matters for
        // Android 14+ microphone services and while-in-use permissions.
        startForegroundService(new Intent(this,Call.class));
        mark.postDelayed(new Runnable(){public void run(){
            if(Call.ready){moveTaskToBack(true);Log.i("DayProbe","CALL_BACKGROUND");}
            else mark.postDelayed(this,250);
        }},750);
    }
    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if(!("ranchu".equals(android.os.Build.HARDWARE)||"goldfish".equals(android.os.Build.HARDWARE))||
            Settings.Global.getInt(getContentResolver(),Settings.Global.AIRPLANE_MODE_ON,0)!=1)throw new IllegalStateException();
        pending=getIntent().getBooleanExtra("hold",false);
        if(mark!=null)return;
        if(!Settings.canDrawOverlays(this))throw new IllegalStateException();
        try {
            ContentValues v=new ContentValues();
            v.put(MediaStore.Images.Media.DISPLAY_NAME,"DayFixture.png");
            v.put(MediaStore.Images.Media.MIME_TYPE,"image/png");
            v.put(MediaStore.Images.Media.RELATIVE_PATH,"Pictures/DayFixture");
            v.put(MediaStore.Images.Media.IS_PENDING,1);
            Uri uri=getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI,v);
            Bitmap b=Bitmap.createBitmap(320,320,Bitmap.Config.ARGB_8888);
            b.eraseColor(0xfff08c7f);
            try(OutputStream out=getContentResolver().openOutputStream(uri)){
                if(!b.compress(Bitmap.CompressFormat.PNG,100,out))throw new IllegalStateException();
            }
            v.clear();v.put(MediaStore.Images.Media.IS_PENDING,0);
            if(getContentResolver().update(uri,v,null,null)!=1)throw new IllegalStateException();
            WindowManager wm=(WindowManager)getApplicationContext().getSystemService(WINDOW_SERVICE);
            WindowManager.LayoutParams p=new WindowManager.LayoutParams(45,45,
                WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE|WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,
                PixelFormat.TRANSLUCENT);
            p.gravity=Gravity.TOP|Gravity.END;p.alpha=.55f;p.y=70;p.setTitle("DayProbeBubble");
            mark=new View(getApplicationContext());
            mark.setBackgroundColor(0xff007c84);
            wm.addView(mark,p);
            if(!pending)mark.postDelayed(new Runnable(){public void run(){moveTaskToBack(true); android.util.Log.i("DayProbe","FIXTURE_READY");}},750);
        }catch(Exception failure){throw new IllegalStateException("fixture setup failed");}
    }
    // No read() calls. Only Android's policy and recording-state metadata
    // for our own client are observed. Stop automatically even on runner timeout.
    public static final class Call extends Service implements Runnable {
        static boolean ready;
        AudioRecord recorder;
        AudioManager manager;
        Handler h;
        int before;
        @Override public IBinder onBind(Intent i){return null;}
        @Override public void onCreate(){
            super.onCreate();
            final String channel="isolated-probe";
            getSystemService(NotificationManager.class).createNotificationChannel(
                new NotificationChannel(channel,"Offline probe",NotificationManager.IMPORTANCE_LOW));
            startForeground(12,new Notification.Builder(this,channel)
                .setSmallIcon(android.R.drawable.ic_btn_speak_now)
                .setContentTitle("Synthetic audio policy test").build());
            manager=getSystemService(AudioManager.class);
            before=manager.getMode();
            if(before==AudioManager.MODE_NORMAL)manager.setMode(AudioManager.MODE_IN_COMMUNICATION);
            AudioFormat mono=new AudioFormat.Builder().setSampleRate(16000)
                .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                .setChannelMask(AudioFormat.CHANNEL_IN_MONO).build();
            recorder=new AudioRecord.Builder()
                .setAudioSource(MediaRecorder.AudioSource.VOICE_COMMUNICATION)
                .setAudioFormat(mono).setBufferSizeInBytes(65536).build();
            recorder.startRecording();
            h=new Handler(getMainLooper());
            h.postDelayed(new Runnable(){public void run(){stopSelf();}},180000);
            h.post(this);
        }
        @Override public int onStartCommand(Intent i,int flags,int id){return START_NOT_STICKY;}
        @Override public void run(){
            AudioRecordingConfiguration own=recorder.getActiveRecordingConfiguration();
            boolean active=recorder.getRecordingState()==AudioRecord.RECORDSTATE_RECORDING
                && own!=null && own.getClientAudioSource()==MediaRecorder.AudioSource.VOICE_COMMUNICATION;
            String flag=!active?"INACTIVE":own.isClientSilenced()?"SILENCED":"LIVE";
            Log.i("DayProbe","MIC_"+flag+(manager.getMode()==AudioManager.MODE_IN_COMMUNICATION?"_COMM":"_OTHER"));
            if("LIVE".equals(flag))ready=true;
            h.postDelayed(this,300);
        }
        @Override public void onDestroy(){
            ready=false;
            if(h!=null)h.removeCallbacksAndMessages(null);
            if(recorder!=null){recorder.stop();recorder.release();}
            if(manager!=null&&before==AudioManager.MODE_NORMAL)manager.setMode(before);
            super.onDestroy();
        }
    }
}
