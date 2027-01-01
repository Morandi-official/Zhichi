package cn.elder.news;

import android.app.Activity;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.util.TypedValue;
import android.view.*;
import android.view.accessibility.AccessibilityManager;
import android.widget.*;
import androidx.media3.common.*;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.exoplayer.DecoderCounters;
import androidx.media3.exoplayer.ExoPlayer;
import java.util.*;
import java.util.concurrent.Future;
import cn.elder.news.Clips.Clip;

/** Rotation lays out the same surface and the same player. No restart or second sound track. */
@UnstableApi
public final class VideoActivity extends Activity {
    private static final int F=-1,W=-2;
    private static final long CONTROLS_MS=6000;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private Paper paper;
    private ReadingStyle style;
    private FrameLayout root,stage,controls;
    private LinearLayout library,top,foot;
    private TextView counter,refresh,back,title,turn,info,toggle,previous,next,auto,notice,time,end;
    private ListView list;
    private SeekBar seek;
    private SurfaceView surface;
    private Future<?> request,feedRequest;
    private final WatchTime watched=new WatchTime();
    private final Recent seen=new Recent();
    private FeedPages pages=new FeedPages();
    private boolean noMore,appending,automatic;
    private final ClipGesture gesture=new ClipGesture();
    private enum Advance { NONE, MANUAL, AUTO }
    private Advance pendingAdvance=Advance.NONE;
    private Cards cards;
    private TextView more;
    private int generation,route,revision;
    private long resumeAt,shownPosition=-1,shownDuration=-1;
    private boolean active,loading,autoPlay,dragging,finished,waiting,userWantsPlay,streamError,renewed;
    private String savedUrl;
    private float ratio=16f/9;
    private int font;
    final List<Clip> clips=new ArrayList<>();
    int index=-1;
    private int queued=-1;
    ExoPlayer player;
    int rendered;
    private final Runnable hide=()->{
        AccessibilityManager a=getSystemService(AccessibilityManager.class);
        if(pendingAdvance==Advance.NONE&&player!=null&&player.isPlaying()&&!dragging&&(a==null||!a.isTouchExplorationEnabled()))
            controls.setVisibility(View.GONE);
    };
    private final Runnable timeout=()->{
        if(active&&waiting&&userWantsPlay)tryAnotherRoute();
    };
    private final Runnable tick=new Runnable(){
        public void run(){
            if(!active||index<0||player==null)return;
            boolean playing=player.isPlaying();
            long duration=player.getDuration();
            long pos=player.getCurrentPosition();
            observe(pos,duration,false);
            if(!dragging){
                if(playing){
                    maybePrefetch();
                    queueNext(duration,pos);
                }
                if(controls.getVisibility()==View.VISIBLE){
                    if(duration>0){
                        int progress=(int)Math.min(1000,1000*pos/duration);
                        if(seek.getProgress()!=progress)seek.setProgress(progress);
                        showDuration(duration);
                    }
                    showPosition(pos);
                }
            }
            // A paused player only needs a single refresh on seek or state change.
            if(playing)ui.postDelayed(this,500);
        }
    };
    private void observe(long position,long duration,boolean forward){
        if(!active||!hasWindowFocus()||dragging||waiting||streamError||finished||!player.isPlaying()){
            watched.pause();
            return;
        }
        DecoderCounters video=player.getVideoDecoderCounters();
        if(video==null){watched.pause();return;}
        video.ensureUpdated();
        int weight=watched.sample(SystemClock.uptimeMillis(),position,duration,video.renderedOutputBufferCount,automatic);
        Clip clip=current();
        if(watched.takeExposure())paper.exposed(clip.story,clip.videoId);
        if(weight>0)paper.learned(clip.story,weight);
        else if(forward&&watched.quickSkip(duration))paper.learned(clip.story,Interests.SKIP);
    }
    private int dp(int n){return n<0?n:Math.round(n*getResources().getDisplayMetrics().density);}
    private boolean wide(){return getResources().getConfiguration().orientation==Configuration.ORIENTATION_LANDSCAPE;}
    private LinearLayout box(boolean row){
        LinearLayout l=new LinearLayout(this);
        l.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
        if(row)l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    private void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    private <T extends View>T add(LinearLayout g,T v,int w,int h,float weight){
        g.addView(v,new LinearLayout.LayoutParams(dp(w),dp(h),weight));return v;
    }
    private TextView text(String s,int sp,int color,boolean bold){
        TextView v=new TextView(this);v.setText(s);v.setTextColor(color);
        v.setTextSize(TypedValue.COMPLEX_UNIT_SP,sp);style.apply(v,bold);
        v.setLineSpacing(dp(3),1.08f);return v;
    }
    private void fit(TextView v,int min,int max){
        // Single-line mode enables horizontal scrolling, which bypasses width fitting.
        v.setSingleLine(true);v.setHorizontallyScrolling(false);
        v.setAutoSizeTextTypeUniformWithConfiguration(min,max,1,TypedValue.COMPLEX_UNIT_DIP);
    }
    private TextView button(String s,boolean primary,boolean night,Runnable task){
        Button v=new Button(this,null,android.R.attr.borderlessButtonStyle);
        v.setText(s);v.setAllCaps(false);v.setGravity(Gravity.CENTER);v.setLetterSpacing(0);
        v.setMinWidth(0);v.setMinimumWidth(0);v.setMinHeight(dp(48));v.setMinimumHeight(dp(48));
        v.setTextColor(night||primary?Color.WHITE:style.JADE);v.setStateListAnimator(null);
        GradientDrawable bg=new GradientDrawable();
        bg.setColor(night?(primary?0xff085548:0xff182e2d):(primary?style.JADE:style.PAPER));
        bg.setCornerRadius(dp(12));bg.setStroke(dp(2),night?0xff98bbb5:style.EDGE);
        v.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x339abfae),bg,null));
        pad(v,4,2);style.apply(v,true);fit(v,14,20);
        v.setOnClickListener(z->task.run());return v;
    }
    private void gap(LinearLayout l){add(l,new View(this),6,1,0);}
    private static String clock(long millis){
        long sec=Math.max(millis,0)/1000;
        long minutes=sec/60,seconds=sec%60;
        return (minutes<10?"0":"")+minutes+(seconds<10?":0":":")+seconds;
    }
    private void showPosition(long millis){
        if(shownPosition==millis/1000)return;
        shownPosition=millis/1000;time.setText(clock(millis));
    }
    private void showDuration(long millis){
        if(shownDuration==millis/1000)return;
        shownDuration=millis/1000;end.setText(clock(millis));
    }
    @Override protected void onCreate(Bundle state){
        super.onCreate(state);
        Thumbnails.init(getCacheDir());
        paper=Paper.get(this);style=ReadingStyle.load(paper.prefs);
        autoPlay=paper.prefs.getBoolean("video.auto",true);
        font=new int[]{20,24,28,33}[Math.min(3,Math.max(0,paper.prefs.getInt("font",1)))];
        if(ReaderService.active())ReaderService.control(ReaderService.STOP);
        root=new FrameLayout(this);root.setBackgroundColor(style.PAPER);setContentView(root);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,insets)->{
                Insets b=insets.getInsets(index<0?WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()
                        :WindowInsets.Type.displayCutout());
                v.setPadding(b.left,b.top,b.right,b.bottom);return insets;
            });
        }
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::goBack);
        if(state!=null){
            savedUrl=state.getString("post");
            resumeAt=state.getLong("position",0);
        }
        buildList();systemBars(false);loadBatch(state!=null);
    }
    @Override protected void onSaveInstanceState(Bundle state){
        if(index>=0){state.putString("post",current().story.url);state.putLong("position",position());}
        super.onSaveInstanceState(state);
    }
    @Override protected void onResume(){
        super.onResume();active=true;
        if(index>=0){
            if(player==null&&!finished&&!streamError){
                waiting=false;notice("已暂停，点继续播放");toggle.setText("继续");
            }
            updateButtons();showControls();startClock();systemBars(true);
        }
    }
    @Override protected void onPause(){
        active=false;ui.removeCallbacks(tick);watched.interrupt();gesture.cancel();cancelAdvance();
        if(index>=0){
            userWantsPlay=false;ui.removeCallbacks(timeout);
            if(player!=null)player.pause();
            showControls();keepAwake(false);
        }
        super.onPause();
    }
    @Override protected void onStop(){
        if(index>=0){resumeAt=position();release();waiting=false;}
        super.onStop();
    }
    @Override protected void onDestroy(){
        revision++;generation++;
        if(request!=null)request.cancel(true);
        if(feedRequest!=null)feedRequest.cancel(true);
        release();ui.removeCallbacksAndMessages(null);super.onDestroy();
    }
    @Override public void onConfigurationChanged(Configuration c){
        super.onConfigurationChanged(c);
        watched.interrupt();gesture.cancel();
        if(index>=0){
            turn.setText(wide()?"转竖屏":"转横屏");
            title.setMaxLines(wide()?1:3);title.setTextSize(wide()?18:21);
            sizeVideo();systemBars(true);showControls();
        }else if(list.getAdapter()!=null)cards.notifyDataSetChanged();
    }
    @Override public void onWindowFocusChanged(boolean b){
        super.onWindowFocusChanged(b);
        if(b&&index>=0)systemBars(true);
        if(!b)watched.interrupt();
    }
    @SuppressWarnings("deprecation")
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed(){goBack();}
    private void goBack(){
        if(index<0){finish();return;}
        int previousIndex=index;
        release();ui.removeCallbacksAndMessages(null);
        index=-1;savedUrl=null;
        root.removeView(stage);stage=null;controls=null;surface=null;
        refreshCards(previousIndex);
        root.setBackgroundColor(style.PAPER);library.setVisibility(View.VISIBLE);
        systemBars(false);keepAwake(false);
        if(getRequestedOrientation()!=ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED)
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
        list.setSelection(previousIndex);
    }
    private void systemBars(boolean full){
        Window w=getWindow();
        w.setStatusBarColor(full?Color.BLACK:style.CREAM);w.setNavigationBarColor(full?Color.BLACK:style.JADE);
        if(Build.VERSION.SDK_INT>=30){
            WindowInsetsController bar=w.getInsetsController();
            if(bar!=null){
                bar.setSystemBarsAppearance(full?0:WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS,
                        WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS);
                if(full){
                    bar.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    bar.hide(WindowInsets.Type.systemBars());
                }else bar.show(WindowInsets.Type.systemBars());
            }
            root.requestApplyInsets();
        }else w.getDecorView().setSystemUiVisibility(full?View.SYSTEM_UI_FLAG_FULLSCREEN|
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|
            View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION|View.SYSTEM_UI_FLAG_LAYOUT_STABLE:View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
    }
    private void buildList(){
        library=box(false);root.addView(library,new FrameLayout.LayoutParams(F,F));
        LinearLayout nav=add(library,box(true),F,62,0);pad(nav,10,5);
        add(nav,button("‹ 返回",false,false,this::goBack),0,50,1);
        TextView heading=add(nav,text("新闻视频",24,style.INK,true),0,F,1.45f);
        fit(heading,18,24);heading.setGravity(Gravity.CENTER);
        refresh=add(nav,button("换一批",false,false,()->loadBatch(false)),0,50,1);
        counter=add(library,text("",16,style.SUB,false),F,W,0);
        counter.setBackgroundColor(style.CREAM);pad(counter,15,6);
        list=add(library,new ListView(this),F,0,1);
        list.setTag("clips");list.setCacheColorHint(Color.TRANSPARENT);list.setDivider(new ColorDrawable(style.RULE));
        list.setDividerHeight(dp(1));list.setOnItemClickListener((g,v,pos,id)->{
            if(pos<clips.size()&&(!loading||appending))watch(pos,true,0);
        });
        more=button("继续加载",false,false,()->loadBatch(false,true));
        more.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        FrameLayout footer=new FrameLayout(this);
        footer.addView(more,new FrameLayout.LayoutParams(F,dp(54)));
        list.addFooterView(footer,null,false);more.setVisibility(View.GONE);
        cards=new Cards();list.setAdapter(cards);
        new PagingScroll(list,()->{
            if(active&&index<0&&!noMore&&!clips.isEmpty())loadBatch(false,true);
        },item->{
            if(active&&index<0&&item instanceof Clip)paper.learned(((Clip)item).story,Interests.SKIP);
        });
    }
    // During playback the list is GONE. Publish the latest rows before showing it again.
    private void refreshCards(int start){
        Set<String> names=new HashSet<>();
        List<Story> thumbs=new ArrayList<>(5);
        for(int i=0;i<clips.size();i++){
            Story story=clips.get(i).story;
            names.add(story.source);
            if(i>=start&&thumbs.size()<5&&!story.image.isEmpty())thumbs.add(story);
        }
        counter.setText(names.size()+" 位作者 · "+clips.size()+" 条视频　全屏可上下滑");
        Thumbnails.preload(thumbs);
        cards.notifyDataSetChanged();
    }
    private void loadBatch(boolean restore){loadBatch(restore,false);}
    private void loadBatch(boolean restore,boolean append){
        if(loading||(!append&&index>=0))return;
        int cursor=paper.prefs.getInt("video.round",0);
        int round=restore?Math.max(0,cursor-1):cursor;
        FeedPages positions=append?pages:new FeedPages();
        Recent exclude=append?seen:new Recent();
        loading=true;appending=append;noMore=false;
        refresh.setEnabled(false);more.setEnabled(false);more.setText("正在加载…");
        if(!append)counter.setText("正在筛选新闻视频…");
        int token=++revision;
        feedRequest=Paper.IO.submit(()->{
            List<Clip> data=new ArrayList<>();
            int used=0;
            try{
                do{
                    data=VideoFeed.load(paper,round+used,positions,exclude,append||restore?null:seen);
                    used++;
                }while(append&&data.isEmpty()&&used<2);
            }catch(Exception ignored){/* Keep all previously displayed rows available. */}
            List<Clip> ready=data;
            int nextRound=(round+used)%10000;
            runOnUiThread(()->{
                if(isDestroyed()||isFinishing()||revision!=token)return;
                loading=false;appending=false;refresh.setEnabled(true);
                more.setEnabled(true);
                // Fetching does not grant permission to play. Recheck changed
                // exclusions and expired addresses before publishing any row.
                long now=System.currentTimeMillis()/1000;
                ready.removeIf(c->!VideoFeed.fresh(c,now)||!paper.allowed(c.story));
                if(!ready.isEmpty()){
                    int first=list.getFirstVisiblePosition();
                    int y=list.getChildCount()==0?0:list.getChildAt(0).getTop();
                    if(!append){clips.clear();seen.clear();}
                    pages=positions;
                    for(Clip item:ready){
                        clips.add(item);seen.add(item.story,item.videoId);
                    }
                    // Never evict a playing item or change its successor during a pending append.
                    int trim=Math.max(0,clips.size()-128);
                    if(index>=0)trim=Math.min(trim,index);
                    if(trim>0){
                        clips.subList(0,trim).clear();
                        if(index>=0)index-=trim;
                        if(queued>=0)queued-=trim;
                    }
                    if(index>=0){
                        showInfo();updateButtons();
                    }else{
                        refreshCards(Math.max(0,clips.size()-ready.size()));
                        if(append)list.setSelectionFromTop(Math.max(0,first-trim),y);
                        else list.setSelection(0);
                    }
                }else if(append)noMore=true;
                else counter.setText(clips.isEmpty()?"暂时没有可播放的视频，请换一批或检查网络":"更新失败，保留上次列表");
                if(append||!ready.isEmpty())paper.prefs.edit().putInt("video.round",nextRound).apply();
                more.setText(noMore?"暂无新内容，点此重试":"继续加载");
                more.setVisibility(clips.isEmpty()?View.GONE:View.VISIBLE);
                if(append)resolveAdvance();
                if(savedUrl!=null){
                    String old=savedUrl;savedUrl=null;
                    for(int i=0;i<clips.size();i++)if(old.equals(clips.get(i).story.url)){
                        watch(i,false,resumeAt);break;
                    }
                }
            });
        });
    }
    private final class Cards extends BaseAdapter{
        // Media pagination may trim and grow clips while a hidden ListView
        // still has pending layout work. Keep its rows stable until notified.
        private final List<Clip> rows=new ArrayList<>();
        @Override public void notifyDataSetChanged(){
            rows.clear();rows.addAll(clips);
            super.notifyDataSetChanged();
        }
        @Override public int getCount(){return rows.size();}
        @Override public Clip getItem(int i){return rows.get(i);}
        @Override public long getItemId(int i){return i;}
        @Override public View getView(int i,View row,ViewGroup group){
            LinearLayout card=(LinearLayout)row;
            if(card==null){
                card=box(false);pad(card,16,13);
                card.setBackgroundColor(style.PAPER);
                add(card,text("",font,style.INK,true),F,W,0).setLineSpacing(dp(4),1.09f);
                LinearLayout by=add(card,box(true),F,W,0);by.setPadding(0,dp(8),0,0);
                add(by,text("",16,style.SUB,false),0,W,1);
                add(by,text("",17,style.JADE,true),W,W,0);
            }
            Clip c=getItem(i);
            TextView label=(TextView)card.getChildAt(0);
            if(card.getTag()!=c){
                card.setTag(c);
                label.setText(c.story.title);
                LinearLayout by=(LinearLayout)card.getChildAt(1);
                ((TextView)by.getChildAt(0)).setText(c.story.source+"  "+c.story.shortDate());
                ((TextView)by.getChildAt(1)).setText("▶  "+clock(1000L*c.seconds));
            }
            Thumbnails.bind(label,c.story,dp(Math.min(125,Math.round(getResources().getConfiguration().screenWidthDp*.275f))),dp(11));
            return card;
        }
    }
    private String autoLabel(){return autoPlay?"连播 开":"连播 关";}
    private void changeAuto(){
        autoPlay=!autoPlay;paper.prefs.edit().putBoolean("video.auto",autoPlay).apply();
        if(!autoPlay&&pendingAdvance!=Advance.NONE){
            cancelAdvance();
            if(finished)userWantsPlay=false;
            updateButtons();
        }
        if(!autoPlay&&player!=null&&queued>=0){
            queued=-1;
            int from=player.getCurrentMediaItemIndex()+1;
            if(from<player.getMediaItemCount())player.removeMediaItems(from,player.getMediaItemCount());
        }
        auto.setText(autoLabel());auto.setContentDescription("自动连续播放，"+(autoPlay?"已开启":"已关闭"));
        showControls();
        maybePrefetch();
        Toast.makeText(this,autoPlay?"将自动播放下一条":"本条播放完就停止",Toast.LENGTH_SHORT).show();
    }
    // Controls receive their own events first. The stage handles only unclaimed
    // touches starting on the picture, including the black bars around it.
    private final class PlayerStage extends FrameLayout {
        PlayerStage(){super(VideoActivity.this);}
        @Override public boolean performClick(){return super.performClick();}
        @Override public boolean onTouchEvent(MotionEvent e){
            float x=e.getX(),y=e.getY();
            switch(e.getActionMasked()){
                case MotionEvent.ACTION_DOWN:
                    gesture.cancel();
                    if(controls.getVisibility()==View.VISIBLE&&(y<top.getBottom()||y>=foot.getTop()))
                        return false;
                    gesture.start(x,y,ViewConfiguration.get(getContext()).getScaledTouchSlop(),
                            getResources().getDisplayMetrics().density,getHeight());
                    return true;
                case MotionEvent.ACTION_MOVE:gesture.move(x,y);break;
                case MotionEvent.ACTION_CANCEL:
                case MotionEvent.ACTION_POINTER_DOWN:gesture.cancel();break;
                case MotionEvent.ACTION_UP:
                    ClipGesture.Action action=gesture.end(x,y);
                    if(!active||index<0)break;
                    if(action==ClipGesture.Action.TAP)performClick();
                    else if(action==ClipGesture.Action.NEXT)jump(1);
                    else if(action==ClipGesture.Action.PREVIOUS)jump(-1);
                    break;
            }
            return true;
        }
    }
    private void buildStage(){
        library.setVisibility(View.GONE);root.setBackgroundColor(Color.BLACK);
        shownPosition=shownDuration=-1;
        stage=new PlayerStage();stage.setBackgroundColor(Color.BLACK);stage.setTag("fullVideo");
        root.addView(stage,new FrameLayout.LayoutParams(F,F));
        surface=new SurfaceView(this);surface.setTag("screen");
        stage.addView(surface,new FrameLayout.LayoutParams(F,F,Gravity.CENTER));
        stage.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{if(r-l!=or-ol||b-t!=ob-ot)sizeVideo();});
        stage.setOnClickListener(v->{
            if(controls.getVisibility()==View.VISIBLE&&player!=null&&player.isPlaying())
                controls.setVisibility(View.GONE);
            else showControls();
        });
        stage.setContentDescription("点按显示或隐藏播放控制，上滑看下一条，下滑看上一条");
        controls=new FrameLayout(this);stage.addView(controls,new FrameLayout.LayoutParams(F,F));
        top=box(false);top.setBackgroundColor(0xed091715);pad(top,9,5);
        controls.addView(top,new FrameLayout.LayoutParams(F,W,Gravity.TOP));
        LinearLayout heading=add(top,box(true),F,50,0);
        back=add(heading,button("‹ 返回",false,true,this::goBack),0,48,1);
        info=add(heading,text("",17,Color.WHITE,true),0,F,1.8f);
        info.setGravity(Gravity.CENTER);fit(info,13,19);info.setEllipsize(android.text.TextUtils.TruncateAt.END);
        turn=add(heading,button(wide()?"转竖屏":"转横屏",false,true,()->{
            setRequestedOrientation(wide()?ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT:
                ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            showControls();
        }),0,48,1);
        title=add(top,text("",wide()?18:21,Color.WHITE,true),F,W,0);title.setTag("clipTitle");
        title.setGravity(Gravity.CENTER);title.setMaxLines(wide()?1:3);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);pad(title,6,4);
        notice=text("",19,Color.WHITE,true);notice.setBackgroundColor(0xf0152724);
        notice.setGravity(Gravity.CENTER);pad(notice,14,9);
        notice.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        stage.addView(notice,new FrameLayout.LayoutParams(W,W,Gravity.CENTER));
        foot=box(false);foot.setBackgroundColor(0xed091715);pad(foot,8,6);
        controls.addView(foot,new FrameLayout.LayoutParams(F,W,Gravity.BOTTOM));
        LinearLayout progress=add(foot,box(true),F,48,0);
        time=add(progress,text("00:00",16,Color.WHITE,true),56,F,0);time.setGravity(Gravity.CENTER);fit(time,13,17);
        seek=add(progress,new SeekBar(this),0,48,1);seek.setMax(1000);seek.setContentDescription("播放进度");
        android.content.res.ColorStateList tint=android.content.res.ColorStateList.valueOf(0xff84e1bd);
        seek.setProgressTintList(tint);seek.setThumbTintList(tint);
        seek.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0xff788783));
        end=add(progress,text("00:00",16,Color.WHITE,true),56,F,0);end.setGravity(Gravity.CENTER);fit(end,13,17);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){watched.interrupt();dragging=true;showControls();}
            public void onStopTrackingTouch(SeekBar s){dragging=false;moveTo(s.getProgress());}
            public void onProgressChanged(SeekBar s,int value,boolean user){
                if(user&&player!=null&&player.getDuration()>0){
                    showPosition(player.getDuration()*value/1000);
                    if(!dragging)moveTo(value);
                }
            }
        });
        LinearLayout keys=add(foot,box(true),F,52,0);
        previous=add(keys,button("上一条",false,true,()->jump(-1)),0,F,1);gap(keys);
        toggle=add(keys,button("暂停",true,true,this::togglePlay),0,F,1);gap(keys);
        next=add(keys,button("下一条",false,true,()->jump(1)),0,F,1);gap(keys);
        auto=add(keys,button(autoLabel(),false,true,this::changeAuto),0,F,1);
        auto.setContentDescription("自动连续播放，"+(autoPlay?"已开启":"已关闭"));
        systemBars(true);
    }
    private void moveTo(int value){
        if(player==null||player.getDuration()<=0)return;
        cancelAdvance();finished=false;notice(null);
        watched.interrupt();
        player.seekTo(player.getDuration()*value/1000);
        startClock();
        updateButtons();showControls();
    }
    private void sizeVideo(){
        if(stage==null||surface==null||stage.getWidth()==0||stage.getHeight()==0||!(ratio>0))return;
        int w=stage.getWidth(),h=stage.getHeight();
        if(w/(float)h>ratio)w=Math.max(1,Math.round(h*ratio));else h=Math.max(1,Math.round(w/ratio));
        FrameLayout.LayoutParams p=(FrameLayout.LayoutParams)surface.getLayoutParams();
        if(p.width!=w||p.height!=h){p.width=w;p.height=h;surface.setLayoutParams(p);}
    }
    private void showControls(){
        ui.removeCallbacks(hide);
        if(controls==null)return;
        if(controls.getVisibility()!=View.VISIBLE)startClock();
        controls.setVisibility(View.VISIBLE);
        if(active&&player!=null&&player.isPlaying()&&!dragging)ui.postDelayed(hide,CONTROLS_MS);
    }
    private void notice(String value){
        if(notice==null||index<0)return;
        notice.setText(value);notice.setVisibility(value==null?View.GONE:View.VISIBLE);
    }
    private void keepAwake(boolean keep){
        if(keep&&active)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    private Clip current(){return clips.get(index);}
    private long position(){return player==null?resumeAt:Math.max(0,player.getCurrentPosition());}
    private void maybePrefetch(){
        if(index>=0&&active&&autoPlay&&userWantsPlay&&!finished&&!streamError
                &&!loading&&!noMore&&clips.size()-index<=2)loadBatch(false,true);
    }
    private void cancelAdvance(){
        if(pendingAdvance==Advance.NONE)return;
        pendingAdvance=Advance.NONE;
        notice(finished?"本条已播完":null);
        keepAwake(player!=null&&player.isPlaying());
    }
    private void requestNext(Advance intent){
        if(!active||index<0)return;
        if(index+1<clips.size()){
            watch(index+1,true,0);
            automatic=intent==Advance.AUTO;
            return;
        }
        // A forward swipe at the end also works when continuous play is off.
        if(intent==Advance.AUTO&&noMore){endNotice();return;}
        pendingAdvance=intent;
        showControls();notice("正在加载下一条…");keepAwake(true);
        updateButtons();
        if(!loading)loadBatch(false,true);
    }
    private void resolveAdvance(){
        Advance intent=pendingAdvance;
        if(intent==Advance.NONE)return;
        pendingAdvance=Advance.NONE;
        if(!active||index<0)return;
        if(intent==Advance.AUTO&&(!autoPlay||!userWantsPlay)){endNotice();return;}
        if(index+1<clips.size()){
            requestNext(intent);
        }else if(finished){
            endNotice();
        }else{
            keepAwake(player!=null&&player.isPlaying());
            notice(null);updateButtons();
            Toast.makeText(this,"暂时没有新视频，稍后再试",Toast.LENGTH_SHORT).show();
        }
    }
    private void endNotice(){
        pendingAdvance=Advance.NONE;finished=true;userWantsPlay=false;
        keepAwake(false);showControls();updateButtons();
        notice(noMore&&index+1==clips.size()?"暂无新视频，点下一条重试":"本条已播完");
    }
    private void advanceAtEnd(){
        finished=true;
        if(pendingAdvance==Advance.MANUAL)return;
        if(active&&userWantsPlay&&autoPlay)requestNext(Advance.AUTO);
        else endNotice();
    }
    private void jump(int step){
        if(index<0||!active)return;
        if(step>0){
            // A request waiting for pagination may be cancelled or fail. Never infer a skip there.
            if(index+1<clips.size()&&player!=null&&pendingAdvance==Advance.NONE)
                observe(player.getCurrentPosition(),player.getDuration(),true);
            requestNext(Advance.MANUAL);
            return;
        }
        if(index>0)watch(index-1,true,0);
        else {
            cancelAdvance();updateButtons();showControls();
            Toast.makeText(this,"已经是第一条",Toast.LENGTH_SHORT).show();
        }
    }
    private void updateButtons(){
        if(index<0||controls==null)return;
        previous.setEnabled(index>0);previous.setAlpha(index>0?1:.65f);
        boolean pending=pendingAdvance!=Advance.NONE;
        next.setEnabled(!pending);next.setAlpha(pending?.65f:1);
        String nextLabel=pending?"加载中":"下一条";
        String action=pending?"取消":streamError?"重试":finished?"重播":userWantsPlay?"暂停":"继续";
        if(!nextLabel.contentEquals(next.getText()))next.setText(nextLabel);
        if(!action.contentEquals(toggle.getText()))toggle.setText(action);
        seek.setEnabled(player!=null&&!streamError&&player.getDuration()>0);
    }
    private void startClock(){
        ui.removeCallbacks(tick);
        if(active&&player!=null&&index>=0)ui.post(tick);
    }
    private void release(){
        gesture.cancel();pendingAdvance=Advance.NONE;
        watched.pause();queued=-1;generation++;ui.removeCallbacks(timeout);ui.removeCallbacks(hide);ui.removeCallbacks(tick);
        if(player!=null){
            ExoPlayer old=player;player=null;
            old.release();
        }
        keepAwake(false);
    }
    private boolean allowed(Clip clip){
        return paper.allowed(clip.story)&&VideoFeed.eligible(clip,new Screening(paper.words()));
    }
    private void watch(int at,boolean play,long offset){
        if(at<0||at>=clips.size())return;
        if(ReaderService.active())ReaderService.control(ReaderService.STOP);
        boolean continuing=at==index&&!finished;
        release();index=at;dragging=false;
        if(!continuing){automatic=false;watched.reset(offset);}
        if(stage==null)buildStage();
        describe(offset);
        userWantsPlay=play&&active;
        showControls();open();maybePrefetch();
    }
    private void showInfo(){
        info.setText(current().story.source+"  "+(index+1)+"/"+clips.size());
    }
    private void describe(long offset){
        gesture.cancel();pendingAdvance=Advance.NONE;
        Clip c=current();
        showInfo();
        title.setText(c.story.title);
        showDuration(c.seconds*1000L);showPosition(offset);seek.setProgress(0);
        route=0;renewed=false;finished=streamError=false;resumeAt=offset;
    }
    // Keep just one checked successor in the existing player. Media3 can keep
    // compatible decoders and the audio output alive across the boundary.
    private void queueNext(long duration,long position){
        if(player==null||queued>=0||!autoPlay||!active||!userWantsPlay||index<0||
                index+1>=clips.size()||duration<=0||duration-position>5000||
                player.getPlaybackState()==Player.STATE_ENDED)return;
        Clip successor=clips.get(index+1);
        if(!VideoFeed.fresh(successor,System.currentTimeMillis()/1000L+10)||!allowed(successor))return;
        queued=index+1;
        try{
            player.addMediaSource(VideoTransport.source(successor.urls.get(0),successor.videoId));
        }catch(IllegalArgumentException invalid){
            queued=-1; // The usual end handler will refresh unavailable links.
        }
    }
    private void open(){
        Clip c=current();
        if(!allowed(c)){stopOnError("这条视频已被筛选隐藏");return;}
        if(!active){userWantsPlay=false;updateButtons();return;}
        if(!VideoFeed.fresh(c,System.currentTimeMillis()/1000)){renew();return;}
        waiting=true;streamError=false;
        int token=++generation;
        notice("正在加载视频…");keepAwake(userWantsPlay);
        try{
            player=VideoTransport.build(this);
            ExoPlayer session=player;
            player.addListener(new Player.Listener(){
                private boolean stale(){return generation!=token||player!=session||index<0;}
                @Override public void onMediaItemTransition(MediaItem media,int reason){
                    if(stale()||reason!=Player.MEDIA_ITEM_TRANSITION_REASON_AUTO||queued<0)return;
                    Clip following=clips.get(queued);
                    if(media==null||!following.videoId.equals(media.mediaId)||!autoPlay||!allowed(following)){
                        session.pause();
                        ui.post(()->{if(!stale())stopOnError("连播已停止，请选择视频");});
                        return;
                    }
                    index=queued;queued=-1;dragging=false;automatic=true;watched.reset(0);
                    describe(0);updateButtons();showControls();maybePrefetch();
                    android.util.Log.i("VideoNews","playlist advanced to "+index);
                    // Drop past sources only after the current event dispatch.
                    ui.post(()->{
                        if(stale())return;
                        int prior=session.getCurrentMediaItemIndex();
                        if(prior>0)session.removeMediaItems(0,prior);
                    });
                }
                @Override public void onVideoSizeChanged(VideoSize size){
                    if(stale()||size.width<=0||size.height<=0)return;
                    ratio=size.width*size.pixelWidthHeightRatio/size.height;sizeVideo();
                }
                @Override public void onRenderedFirstFrame(){
                    if(stale())return;
                    rendered++;
                    // Anchor short clips at the first rendered frame, not the next half-second tick.
                    if(session.isPlaying())startClock();
                    android.util.Log.i("VideoNews","first frame at "+index+" source="+current().story.source);
                }
                @Override public void onPositionDiscontinuity(Player.PositionInfo before,Player.PositionInfo after,int reason){
                    if(!stale()&&(reason==Player.DISCONTINUITY_REASON_SEEK||reason==Player.DISCONTINUITY_REASON_SEEK_ADJUSTMENT))
                        watched.interrupt();
                }
                @Override public void onIsPlayingChanged(boolean playing){
                    if(stale())return;
                    if(!playing)watched.pause();
                    startClock();
                    keepAwake(playing||waiting&&userWantsPlay);
                    if(playing){notice(null);showControls();}
                }
                @Override public void onPlayWhenReadyChanged(boolean ready,int reason){
                    if(stale())return;
                    userWantsPlay=ready;
                    if(!ready){cancelAdvance();showControls();ui.removeCallbacks(timeout);keepAwake(false);}
                    updateButtons();
                }
                @Override public void onPlaybackStateChanged(int state){
                    if(stale())return;
                    if(state==Player.STATE_BUFFERING){
                        waiting=true;notice("正在加载视频…");
                        ui.removeCallbacks(timeout);if(userWantsPlay)ui.postDelayed(timeout,55000);
                    }else if(state==Player.STATE_READY){
                        waiting=false;notice(null);ui.removeCallbacks(timeout);updateButtons();startClock();
                    }else if(state==Player.STATE_ENDED){
                        waiting=false;ui.removeCallbacks(timeout);keepAwake(false);
                        // Avoid changing Media3's playlist during event dispatch.
                        ui.post(()->{
                            if(!stale()&&session.getPlaybackState()==Player.STATE_ENDED)advanceAtEnd();
                        });
                    }
                }
                @Override public void onPlayerError(PlaybackException error){
                    if(stale())return;
                    android.util.Log.w("VideoNews","Playback error "+error.errorCode);
                    ui.post(()->{if(!stale())tryAnotherRoute();});
                }
            });
            player.setVideoSurfaceView(surface);
            player.setMediaSource(VideoTransport.source(c.urls.get(route),c.videoId),resumeAt);
            player.prepare();player.setPlayWhenReady(userWantsPlay);
            updateButtons();startClock();
        }catch(RuntimeException | LinkageError e){stopOnError("设备暂时无法播放，请重试");}
    }
    private void tryAnotherRoute(){
        if(index<0||!active)return;
        resumeAt=Math.max(resumeAt,position());
        release();
        if(++route<current().urls.size()&&route<2){open();return;}
        if(!renewed){renew();return;}
        stopOnError("视频暂不可用，请重试或换一条");
    }
    private void renew(){
        if(renewed){stopOnError("视频已过期，请换一条");return;}
        renewed=true;waiting=true;notice("正在更新播放地址…");updateButtons();
        int token=++generation;Clip old=current();
        request=Paper.IO.submit(()->{
            Clip updated=null;
            try{updated=VideoFeed.renew(paper,old);}catch(Exception ignored){}
            Clip fresh=updated;
            runOnUiThread(()->{
                if(generation!=token||index<0||!active)return;
                if(fresh==null){stopOnError("视频已更新，请换一条");return;}
                clips.set(index,fresh);route=0;open();
            });
        });
    }
    private void stopOnError(String msg){
        release();waiting=false;streamError=true;userWantsPlay=false;
        notice(msg);updateButtons();showControls();
    }
    private void togglePlay(){
        showControls();
        if(pendingAdvance!=Advance.NONE){
            cancelAdvance();userWantsPlay=false;
            if(player!=null)player.pause();
            updateButtons();return;
        }
        if(finished){watch(index,true,0);return;}
        if(streamError){watch(index,true,resumeAt);return;}
        if(player==null&&!waiting){watch(index,true,resumeAt);return;}
        userWantsPlay=!userWantsPlay;
        if(player!=null)player.setPlayWhenReady(userWantsPlay);
        if(waiting&&userWantsPlay){ui.removeCallbacks(timeout);ui.postDelayed(timeout,55000);}
        updateButtons();
    }
}
