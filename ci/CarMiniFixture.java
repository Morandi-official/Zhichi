package cn.twoplay.arcade;

import android.graphics.Bitmap;
import android.media.MediaMetadata;
import android.media.browse.MediaBrowser;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.service.media.MediaBrowserService;
import android.util.Log;
import java.util.Collections;
import java.util.List;

/** Offline handoff AVD only. Simulated transport, no playback, file or URL. */
public final class CarMiniFixture extends MediaBrowserService {
    private MediaSession session;
    private boolean playing=true;
    private int track=0;
    private long position=5000;
    private static final long DURATION=600000;
    private static final long ACTIONS=PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|
            PlaybackState.ACTION_SKIP_TO_NEXT|PlaybackState.ACTION_SKIP_TO_PREVIOUS|PlaybackState.ACTION_SEEK_TO;

    private void update(String mark,boolean changed){
        if(changed){
            Bitmap art=Bitmap.createBitmap(40,40,Bitmap.Config.ARGB_8888);
            art.eraseColor(track==0?0xff2266ad:0xffa84670);
            session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_MEDIA_ID,track==0?"100101":"100102")
                .putString(MediaMetadata.METADATA_KEY_TITLE,track==0?"Fixture A":"Fixture B")
                .putString(MediaMetadata.METADATA_KEY_ARTIST,"Emulator")
                .putLong(MediaMetadata.METADATA_KEY_DURATION,DURATION)
                .putBitmap(MediaMetadata.METADATA_KEY_ART,art).build());
        }
        session.setPlaybackState(new PlaybackState.Builder().setActions(ACTIONS)
            .setState(playing?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,
                position,playing?1f:0f,SystemClock.elapsedRealtime()).build());
        Log.i("ZhichiCarMini",mark);
    }
    @Override public void onCreate(){
        super.onCreate();
        session=new MediaSession(this,"OfflineMiniTest");
        session.setCallback(new MediaSession.Callback(){
            @Override public void onPlay(){playing=true;update("MINI_PLAY",false);}
            @Override public void onPause(){playing=false;update("MINI_PAUSE",false);}
            @Override public void onSkipToNext(){track=1;position=0;update("MINI_NEXT",true);}
            @Override public void onSkipToPrevious(){track=0;position=0;update("MINI_PREVIOUS",true);}
            @Override public void onSeekTo(long ms){
                position=ms;
                update(ms>DURATION/4 && ms<DURATION*9/10?"MINI_SEEK":"MINI_MISSED",false);
            }
        },new Handler(Looper.getMainLooper()));
        session.setActive(true);
        update("MINI_READY",true);
        setSessionToken(session.getSessionToken());
    }
    @Override public BrowserRoot onGetRoot(String pkg,int uid,Bundle hints){
        return getPackageName().equals(pkg)&&uid==getApplicationInfo().uid?new BrowserRoot("nm_root",null):null;
    }
    @Override public void onLoadChildren(String parent,Result<List<MediaBrowser.MediaItem>> reply){
        reply.sendResult(Collections.<MediaBrowser.MediaItem>emptyList());
    }
    @Override public void onDestroy(){
        if(session!=null)session.release();
        super.onDestroy();
    }
}
