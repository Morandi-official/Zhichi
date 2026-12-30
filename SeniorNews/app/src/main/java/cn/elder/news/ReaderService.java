package cn.elder.news;

import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.util.Log;
import android.widget.Toast;
import java.util.*;
import java.util.concurrent.*;

/** Refresh never reorders a listening session. Follow only the original news channel. */
public final class ReaderService extends Service {
    static final String PLAY="play", TOGGLE="toggle", NEXT="next", STOP="stop";
    static final String CHANNEL="listen";
    private static final int NOTE=93;
    static volatile ReaderService live;
    interface Listener { void onNarration(); }
    static Listener listener;
    static void tell(){ if(listener!=null)listener.onNarration(); }
    // Both components live in the same process. Only a token crosses Binder:
    // even several hundred saved articles with long cover URLs fit in a start.
    private static final class Request {
        final List<Story> rows;
        final int first;
        final boolean titles;
        final String source;
        Request(List<Story> rows,int first,boolean titles,String source){
            this.rows=new ArrayList<>(rows);this.first=first;this.titles=titles;
            this.source=source;
        }
    }
    private static long serial;
    private static Request pending;
    static void start(Context c,List<Story> queue,int index,boolean headlines){
        start(c,queue,index,headlines,null);
    }
    static synchronized void start(Context c,List<Story> queue,int index,boolean headlines,String source){
        if(index<0||index>=queue.size())return;
        pending=new Request(queue,index,headlines,source);
        Intent i=new Intent(c,ReaderService.class).setAction(PLAY).putExtra("request",++serial);
        try{c.startForegroundService(i);}catch(RuntimeException e){
            pending=null;
            Toast.makeText(c,"请回到今日头条，重新点朗读",Toast.LENGTH_LONG).show();
        }
    }
    private static synchronized Request take(long id){
        if(id!=serial)return null;
        Request plan=pending;pending=null;return plan;
    }
    static boolean active(){return live!=null&&live.session!=null;}
    static void control(String action){if(active())live.handle(action);}
    private final Handler ui=new Handler(Looper.getMainLooper());
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static Voice voice;
    private Paper paper;
    private AudioManager sound;
    private AudioFocusRequest focus;
    private MediaSession media;
    private PowerManager.WakeLock wake;
    private NotificationManager notes;
    private final AudioAttributes attrs=new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
    private final BroadcastReceiver headphones=new BroadcastReceiver(){
        public void onReceive(Context c,Intent i){pause(true);}
    };
    private final Runnable idle=()->finishReading(null);
    private ReadingQueue articles;
    private int waitingFor=-1;
    boolean headlines;
    int position;
    volatile boolean paused,preparing;
    private Session session;
    Story current(){return articles.get(position);}
    boolean continuous(){return articles!=null&&articles.continuous();}
    boolean loadingMore(){return waitingFor>=0&&articles.get(waitingFor)==null&&articles.canLoad();}
    boolean hasNext(){
        return articles!=null&&waitingFor<0&&(articles.get(position+1)!=null||articles.canLoad());
    }
    String source;
    private void pageChanged(ReadingQueue queue){
        ui.post(()->{
            if(session==null||articles!=queue)return;
            updateMedia();tell();
        });
    }
    public void onCreate(){
        super.onCreate();
        paper=Paper.get(this);
        live=this;
        notes=getSystemService(NotificationManager.class);
        notes.createNotificationChannel(new NotificationChannel(CHANNEL,"听新闻",NotificationManager.IMPORTANCE_LOW));
        sound=getSystemService(AudioManager.class);
        wake=getSystemService(PowerManager.class).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"SeniorNews:read");
        wake.setReferenceCounted(false);
        media=new MediaSession(this,"今日头条");
        media.setCallback(new MediaSession.Callback(){
            public void onPause(){pause(true);}
            public void onPlay(){pause(false);}
            public void onSkipToNext(){handle(NEXT);}
            public void onStop(){handle(STOP);}
        });
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs)
            .setWillPauseWhenDucked(true).setOnAudioFocusChangeListener(v->{if(v<0)pause(true);},ui).build();
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(headphones,filter,Context.RECEIVER_NOT_EXPORTED);
        else registerReceiver(headphones,filter);
    }
    public IBinder onBind(Intent intent){return null;}
    public int onStartCommand(Intent intent,int flags,int id){
        if(intent!=null&&PLAY.equals(intent.getAction())){
            Request request=take(intent.getLongExtra("request",-1));
            if(request==null){
                if(session==null)stopSelfResult(id);
                return START_NOT_STICKY;
            }
            if(articles!=null)articles.close();
            final String channel=request.source;
            boolean follow=channel!=null&&request.rows.stream().allMatch(s->Paper.belongs(channel,s));
            source=follow?channel:null;
            articles=new ReadingQueue(request.rows,request.first,
                    s->(!follow||Paper.belongs(channel,s))&&paper.allowed(s),Paper.IO,
                    follow?(tail,seen)->paper.continueNews(channel,tail,seen):null,this::pageChanged);
            if(articles.get(0)==null){finishReading(null);return START_NOT_STICKY;}
            headlines=request.titles;
            begin(0);
        }else if(intent!=null&&session!=null)handle(intent.getAction());
        else stopSelf();
        return START_NOT_STICKY;
    }
    private void handle(String cmd){
        if(session==null)return;
        if(TOGGLE.equals(cmd))pause(!paused);
        else if(NEXT.equals(cmd)&&hasNext())begin(position+1);
        else if(STOP.equals(cmd))finishReading(null);
    }
    private void begin(int at){
        if(session!=null)session.cancel();
        // Skipping the last loaded story may have to wait for the next page.
        // Keep the previous metadata and reject repeated skips during that wait.
        waitingFor=articles.get(at)==null?at:-1;
        if(waitingFor<0)position=at;
        paused=false;preparing=true;ui.removeCallbacks(idle);
        Session s=new Session(at);session=s;
        media.setActive(true);
        startForeground(NOTE,notification());
        if(sound.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED){
            finishReading("其他应用正在播放，请稍后再试");return;
        }
        wake.acquire(3*60*60*1000L);
        articles.prefetch(at);
        tell();s.start();
    }
    private void pause(boolean value){
        if(session==null||paused==value)return;
        if(!value&&sound.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED)return;
        paused=value;
        ui.removeCallbacks(idle);
        if(value){
            if(wake.isHeld())wake.release();
            ui.postDelayed(idle,15*60*1000L);
            sound.abandonAudioFocusRequest(focus);
        }else wake.acquire(3*60*60*1000L);
        session.setPaused(value);
        updateMedia();tell();
    }
    // This is exclusively the MediaStyle notification for the foreground
    // MediaSession. Media session notifications are exempt on Android 13+.
    @android.annotation.SuppressLint("NotificationPermission")
    private void updateMedia(){ notes.notify(NOTE,notification()); }
    private PendingIntent action(String name,int code){
        return PendingIntent.getService(this,code,new Intent(this,ReaderService.class).setAction(name),PendingIntent.FLAG_IMMUTABLE);
    }
    private Notification notification(){
        Story s=current();
        boolean next=hasNext(),loading=loadingMore();
        media.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,s.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST,s.source).build());
        media.setPlaybackState(new PlaybackState.Builder().setActions(PlaybackState.ACTION_PLAY_PAUSE
                |PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY|PlaybackState.ACTION_STOP
                |(next?PlaybackState.ACTION_SKIP_TO_NEXT:0))
                .setState(paused?PlaybackState.STATE_PAUSED:loading?PlaybackState.STATE_BUFFERING:
                        PlaybackState.STATE_PLAYING,0,paused?0:1).build());
        Notification.Builder b=new Notification.Builder(this,CHANNEL).setSmallIcon(R.drawable.book)
                .setOngoing(!paused).setOnlyAlertOnce(true).setShowWhen(false)
                .setContentTitle(s.title).setContentText(paused?"已暂停":loading?"正在加载下一批":
                        preparing?"正在准备语音":s.source)
                .setDeleteIntent(action(STOP,4))
                .setContentIntent(PendingIntent.getActivity(this,1,new Intent(this,MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP|Intent.FLAG_ACTIVITY_CLEAR_TOP),PendingIntent.FLAG_IMMUTABLE))
                .addAction(paused?android.R.drawable.ic_media_play:android.R.drawable.ic_media_pause,paused?"继续":"暂停",action(TOGGLE,2));
        if(next)b.addAction(android.R.drawable.ic_media_next,headlines?"下一条":"下一篇",action(NEXT,3));
        b.addAction(android.R.drawable.ic_menu_close_clear_cancel,"停止",action(STOP,4));
        return b.setStyle(new Notification.MediaStyle().setMediaSession(media.getSessionToken())
            .setShowActionsInCompactView(next?new int[]{0,1,2}:new int[]{0,1})).build();
    }
    private void finishReading(String msg){
        if(session!=null){session.cancel();session=null;}
        if(articles!=null)articles.close();
        waitingFor=-1;
        ui.removeCallbacks(idle);
        if(wake.isHeld())wake.release();
        media.setActive(false);sound.abandonAudioFocusRequest(focus);
        stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();tell();
        if(msg!=null)Toast.makeText(this,msg,Toast.LENGTH_LONG).show();
    }
    @Override public void onDestroy(){
        if(session!=null)session.cancel();
        if(articles!=null)articles.close();
        session=null;ui.removeCallbacksAndMessages(null);
        if(wake.isHeld())wake.release();
        unregisterReceiver(headphones);media.release();sound.abandonAudioFocusRequest(focus);
        if(live==this)live=null;
        worker.execute(()->{if(voice!=null){voice.close();voice=null;}});
        tell();super.onDestroy();
    }
    private static final class Block {
        final int at;final short[] pcm;
        Block(int i,short[] data){at=i;pcm=data;}
    }
    /** One producer and a bounded queue keep synthesis ahead of the audio device. */
    private final class Session {
        final ReadingQueue queue=articles;
        final int start;
        Session(int at){start=at;}
        final boolean titles=headlines;
        final BlockingQueue<Block> buffer=new ArrayBlockingQueue<>(3);
        volatile boolean cancelled;
        volatile String failure;
        private AudioTrack track;
        private Thread player;
        void start(){
            player=new Thread(this::play,"ReadAudio");player.start();
            worker.execute(this::generate);
        }
        synchronized void setPaused(boolean value){
            if(track!=null){if(value)track.pause();else track.play();}
            notifyAll();
        }
        synchronized void cancel(){
            cancelled=true;
            if(track!=null){track.pause();track.flush();}
            if(player!=null)player.interrupt();
            queue.wakeProducer();
            notifyAll();
        }
        synchronized boolean ready() throws InterruptedException{
            while(paused&&!cancelled)wait();
            return !cancelled;
        }
        void offer(Block block)throws InterruptedException{
            while(!cancelled)if(buffer.offer(block,200,TimeUnit.MILLISECONDS))return;
        }
        void generate(){
            if(cancelled)return;
            try{
                if(voice==null)voice=new Voice(getApplicationContext());
                int failed=0,skipped=0;
                for(int i=start;ready();i++){
                    queue.prefetch(i);
                    Story story=queue.get(i);
                    if(story==null){
                        if(!queue.canLoad())break;
                        // The audio thread sees this marker after all preceding
                        // PCM, so ordinary prefetching never shows a loading state.
                        offer(new Block(i,null));
                        story=queue.await(i,()->cancelled,90000);
                        if(story==null||!ready())break;
                    }
                    // Stop a feed that returns pages of entirely unplayable content.
                    if(queue.continuous()&&++skipped>18){failure="暂时没有更多可朗读的新闻";break;}
                    if(!paper.allowed(story))continue;
                    List<String> chunks=new ArrayList<>();
                    if(titles||!Community.post(story))chunks.addAll(SpeechText.split(story.title+"。"));
                    // Continuous titles must pass the same cached-body checks as text,
                    // even just after the user has changed the exclusion list.
                    if(!titles||queue.continuous()){
                        try{
                            Article article=paper.article(story);
                            if(article.text.trim().isEmpty())continue;
                            if(!titles)chunks.addAll(SpeechText.split(article.spoken()));
                        }catch(Paper.Filtered ex){continue;}
                        catch(Exception ex){
                            Log.w("Paper","Skipping unavailable story "+i);
                            if(++failed>=3){failure="多篇文章暂时无法加载，请检查网络";break;}
                            continue;
                        }
                    }
                    failed=0;
                    for(int j=0;j<chunks.size()&&ready();j++){
                        float speed=paper.prefs.getFloat("speed",0.94f);
                        short[] pcm=voice.generate(chunks.get(j),speed);
                        if(cancelled)return;
                        if(pcm.length==0)continue;
                        skipped=0;
                        int gap=j==chunks.size()-1?11025:j==0?6500:2205;
                        offer(new Block(i,Arrays.copyOf(pcm,pcm.length+gap)));
                    }
                }
                if(failure==null&&queue.failed())failure="后续新闻暂时无法加载，请稍后再试";
            }catch(Exception|LinkageError e){
                Log.e("Paper","Local voice failed",e);
                failure="语音未能加载，请停止后重新点听新闻";
            }finally{try{offer(new Block(-1,null));}catch(InterruptedException ex){Thread.currentThread().interrupt();}}
        }
        private synchronized AudioTrack output(){
            if(cancelled)return null;
            int n=AudioTrack.getMinBufferSize(22050,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
            track=new AudioTrack.Builder().setAudioAttributes(attrs).setAudioFormat(new AudioFormat.Builder()
                .setSampleRate(22050).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                .setBufferSizeInBytes(Math.max(8820,n*2)).setTransferMode(AudioTrack.MODE_STREAM).build();
            if(!paused)track.play();
            return track;
        }
        private void play(){
            long frames=0;int last=-1;
            try{
                AudioTrack t=null;
                while(ready()){
                    Block b=buffer.take();
                    if(b.at<0)break;
                    if(!ready())return;
                    if(b.pcm==null){
                        ui.post(()->{
                            if(session!=this||cancelled||queue.get(b.at)!=null||!queue.canLoad())return;
                            waitingFor=b.at;preparing=true;updateMedia();tell();
                        });
                        continue;
                    }
                    if(last!=b.at&&!paper.allowed(queue.get(b.at)))continue;
                    if(t==null)t=output();
                    if(t==null)return;
                    if(last!=b.at){
                        last=b.at;
                        Log.i("Paper","audio item="+last+" frames="+frames+" head="+t.getPlaybackHeadPosition());
                        ui.post(()->{if(session==this&&!cancelled){
                            position=b.at;preparing=false;waitingFor=-1;
                            queue.played(position);
                            if(!paused)wake.acquire(3*60*60*1000L);
                            if(!titles)paper.remember(Paper.HISTORY,current(),true);
                            updateMedia();tell();
                        }});
                    }
                    int p=0;
                    while(p<b.pcm.length&&ready()){
                        int n=t.write(b.pcm,p,Math.min(2048,b.pcm.length-p),AudioTrack.WRITE_BLOCKING);
                        if(n<0)throw new IllegalStateException("AudioTrack status "+n);
                        if(n==0)Thread.sleep(16);
                        p+=n;frames+=n;
                    }
                }
                if(t!=null){
                    long prev=-1;int still=0;
                    while(ready()){
                        long head=Integer.toUnsignedLong(t.getPlaybackHeadPosition());
                        if(head>=frames)break;
                        if(head==prev&&++still>200)throw new IllegalStateException("Audio stalled");
                        if(head!=prev)still=0;
                        prev=head;Thread.sleep(20);
                    }
                    Log.i("Paper","drained "+frames+" head="+t.getPlaybackHeadPosition());
                }
                if(frames==0&&failure==null)failure="文章暂时无法朗读，请换一篇";
            }catch(InterruptedException ex){Thread.currentThread().interrupt();}
            catch(RuntimeException ex){Log.e("Paper","Audio failed",ex);failure="无法播放，请检查音频设备";}
            finally{
                synchronized(this){if(track!=null){track.release();track=null;}}
                ui.post(()->{if(session==this&&!cancelled)finishReading(failure!=null?failure:
                        queue.continuous()?"暂时没有更多可朗读的新闻":"本组新闻已播完");});
            }
        }
    }
}
