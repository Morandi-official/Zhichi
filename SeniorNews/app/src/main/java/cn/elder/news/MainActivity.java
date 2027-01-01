package cn.elder.news;

import android.app.*;
import android.content.*;
import android.content.res.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.text.*;
import android.util.TypedValue;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.text.SimpleDateFormat;
import java.util.*;
import java.util.concurrent.*;
import static cn.elder.news.Paper.*;
import static cn.elder.news.ReaderService.*;

/** Two layouts share the same news selection, text cursor, and audio session. */
public final class MainActivity extends Activity implements ReaderService.Listener {
    private ReadingStyle style;
    private int[] fontDraft;
    private final int MATCH=-1,WRAP=-2;
    private final int[] sizes={20,24,28,33};
    private final String[] labels={"标准","大字","特大","超大"};
    private Paper paper;
    private SharedPreferences prefs;
    int size;
    boolean wide,opened;
    String channel=FRONT;
    Story selected;
    String body;
    Article document;
    private final Map<TextView,Integer> paragraphs=new LinkedHashMap<>();
    private final List<Figure> figures=new ArrayList<>();
    private boolean failed,closed,restoring;
    private final String[] sources=Feeds.sources();
    private final Map<String,List<Story>> bySource=new LinkedHashMap<>();
    private final Set<String> pending=new HashSet<>(),down=new HashSet<>();
    List<Story> rows=new ArrayList<>();
    private LinearLayout root,page,panel,article,bar,browse,detail;
    private TextView status,bodyLabel,readerSource,readerOption,nowPlaying;
    private enum BarMode { LIST, EMPTY, ARTICLE, SPEECH }
    private BarMode barMode;
    private TextView pauseButton,skipButton;
    private String highlighted;
    private ScrollView reader;
    private ListView list;
    private Stories adapter;
    private TextView extra;
    private boolean fallback,noMore,resumed;
    private Story reading;
    private boolean focused;
    private final ReadingTime dwell=new ReadingTime();
    private final Runnable countRead=this::timeReading;
    // Only a manual selection starts a reading session. A split-screen preview and
    // an automatic narration switch do not count, even if the window remains open.
    private void track(Story story){
        root.removeCallbacks(countRead);
        reading=story;
        dwell.reset();
    }
    private void timeReading(){
        root.removeCallbacks(countRead);
        if(reading==null)return;
        if(reading!=selected||!inReader()||!paper.personal()||closed){track(null);return;}
        boolean visible=resumed&&focused&&!failed&&body!=null&&!body.isEmpty()
                &&(modal==null||!modal.isShowing());
        int weight=dwell.update(SystemClock.uptimeMillis(),visible);
        if(weight>0)paper.learned(reading,weight);
        long delay=dwell.nextDelay();
        if(delay>0)root.postDelayed(countRead,delay);
    }
    @Override protected void onResume(){super.onResume();resumed=true;timeReading();}
    @Override protected void onPause(){resumed=false;timeReading();super.onPause();}
    @Override public void onWindowFocusChanged(boolean value){
        super.onWindowFocusChanged(value);
        focused=value;
        if(root!=null)timeReading();
    }
    private int first,y,anchor;
    private AlertDialog modal;
    private EditText editingWords;
    private long lastUpdate,frontVersion;
    private int tick;
    private int dp(int x){return Math.round(x*getResources().getDisplayMetrics().density);}
    private int px(int x){return x<0?x:dp(x);}
    private LinearLayout.LayoutParams lp(int w,int h,float weight){return new LinearLayout.LayoutParams(px(w),px(h),weight);}
    private <T extends View>T put(LinearLayout group,T v,int w,int h,float weight){
        group.addView(v,lp(w,h,weight));return v;
    }
    private LinearLayout box(boolean row){
        LinearLayout b=new LinearLayout(this);b.setOrientation(row?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);if(row)b.setGravity(Gravity.CENTER_VERTICAL);return b;
    }
    private void pad(View v,int x,int y){v.setPadding(dp(x),dp(y),dp(x),dp(y));}
    private TextView text(String s,int sp,int color,boolean bold){
        TextView t=new TextView(this);
        t.setText(s);t.setTextColor(color);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP,sp);
        style.apply(t,bold);
        t.setIncludeFontPadding(false);
        t.setLineSpacing(dp(2),1.06f);
        if(Build.VERSION.SDK_INT>=29)t.setBreakStrategy(android.graphics.text.LineBreaker.BREAK_STRATEGY_SIMPLE);
        t.setHyphenationFrequency(Layout.HYPHENATION_FREQUENCY_NONE);
        return t;
    }
    private GradientDrawable bg(int fill,int r,int stroke){
        GradientDrawable g=new GradientDrawable();g.setColor(fill);g.setCornerRadius(dp(r));
        if(stroke!=0)g.setStroke(dp(2),stroke);return g;
    }
    private RippleDrawable touch(int fill,int r,int stroke){
        return new RippleDrawable(ColorStateList.valueOf(0x3360ad94),bg(fill,r,stroke),null);
    }
    private void paintButton(TextView b,ReadingStyle theme,boolean primary){
        theme.apply(b,true);
        b.setTextColor(primary?Color.WHITE:theme.JADE);
        b.setBackground(touch(primary?theme.JADE:theme.PAPER,11,primary?0:theme.EDGE));
        pad(b,4,2);
    }
    private TextView button(String name,boolean primary,Runnable task){
        TextView b=new Button(this, null, android.R.attr.borderlessButtonStyle);
        b.setText(name);b.setAllCaps(false);
        b.setSingleLine(true);b.setHorizontallyScrolling(false);b.setGravity(Gravity.CENTER);b.setMinWidth(0);b.setMinimumWidth(0);
        b.setMinHeight(dp(48));b.setMinimumHeight(dp(48));
        b.setStateListAnimator(null);paintButton(b,style,primary);
        b.setAutoSizeTextTypeUniformWithConfiguration(14,wide?19:20,1,TypedValue.COMPLEX_UNIT_DIP);
        b.setOnClickListener(v->task.run());return b;
    }
    private TextView action(LinearLayout g,String name,boolean primary,Runnable task){
        if(g.getChildCount()!=0)put(g,new View(this),wide?6:8,1,0);
        return put(g,button(name,primary,task),0,wide?48:54,1);
    }
    private void line(LinearLayout g,boolean v){put(g,new View(this),v?1:MATCH,v?MATCH:1,0).setBackgroundColor(style.RULE);}
    private int font(){return sizes[size];}
    private boolean inReader(){return opened||wide;}
    private boolean playing(){return ReaderService.active();}
    private boolean fresh(String key){return System.currentTimeMillis()-paper.time(key)<1000*60*10;}
    private String date(long stamp){return new SimpleDateFormat("MM-dd HH:mm",Locale.CHINA).format(new Date(stamp));}
    private void toast(String s){Toast.makeText(this,s,Toast.LENGTH_SHORT).show();}

    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        paper=Paper.get(this);prefs=paper.prefs;
        Thumbnails.init(getCacheDir());
        style=ReadingStyle.load(prefs);
        size=Math.max(0,Math.min(sizes.length-1,prefs.getInt("font",1)));
        root=box(false);root.setBackgroundColor(style.PAPER);
        if(Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,i)->{
                Insets b=i.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                v.setPadding(b.left,b.top,b.right,b.bottom);return i;
            });
            getWindow().setNavigationBarColor(Color.TRANSPARENT);
            getWindow().setStatusBarColor(Color.TRANSPARENT);
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR);
        }
        setContentView(root);
        frontVersion=paper.frontVersion;
        if(state!=null){
            channel=state.getString("channel",FRONT);opened=state.getBoolean("open");
            List<Story> restored=Paper.decode(state.getString("selection","[]"));
            if(!restored.isEmpty()&&paper.allowed(restored.get(0)))selected=restored.get(0);
            first=state.getInt("first");y=state.getInt("y");anchor=state.getInt("anchor");
        }
        if(playing())syncAudio();
        updateRows();
        render();
        if(selected!=null&&inReader())read();
        lastUpdate=System.currentTimeMillis();
        refresh(false);
        IO.execute(paper::trim);
        if(Build.VERSION.SDK_INT>=33)getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,this::back);
    }
    @Override protected void onStart(){
        super.onStart();ReaderService.listener=this;
        if(bar!=null)onNarration();
        if(System.currentTimeMillis()-lastUpdate>600000)refresh(false);
    }
    @Override protected void onStop(){
        capture();if(ReaderService.listener==this)ReaderService.listener=null;
        super.onStop();
    }
    @Override protected void onDestroy(){
        closed=true;track(null);clearArticle();if(modal!=null)modal.dismiss();super.onDestroy();
    }
    @Override protected void onSaveInstanceState(Bundle b){
        capture();b.putString("channel",channel);b.putBoolean("open",opened);
        b.putInt("first",first);b.putInt("y",y);b.putInt("anchor",anchor);
        if(selected!=null)b.putString("selection",Paper.encode(Collections.singletonList(selected)));
        super.onSaveInstanceState(b);
    }
    @Override public void onConfigurationChanged(Configuration cfg){
        capture();super.onConfigurationChanged(cfg);
        String draft=editingWords==null?null:editingWords.getText().toString();
        int[] fontOptions=fontDraft==null?null:fontDraft.clone();
        if(modal!=null)modal.dismiss();
        if(cfg.orientation==Configuration.ORIENTATION_PORTRAIT&&wide&&selected!=null)opened=true;
        render();
        if(inReader()&&selected!=null&&body==null&&!failed)read();
        if(draft!=null)editFilter(draft);
        else if(fontOptions!=null)fontDialog(fontOptions);
    }
    @Override protected void onNewIntent(Intent intent){super.onNewIntent(intent);onNarration();}
    // Android 13+ uses the onBackInvoked dispatcher registered in onCreate.
    // Keep the old callback only for hardware and older versions.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed(){back();}
    private void back(){
        if(!wide&&opened){capture();track(null);opened=false;updateRows();render();}
        else if(!FRONT.equals(channel))change(FRONT);
        else moveTaskToBack(true);
    }
    private void capture(){
        if(list!=null&&list.getChildCount()>0){
            first=list.getFirstVisiblePosition();y=list.getChildAt(0).getTop();
        }
        if(!restoring&&reader!=null&&bodyLabel!=null&&selected!=null){
            int scroll=reader.getScrollY();
            anchor=0;
            for(Map.Entry<TextView,Integer> part:paragraphs.entrySet()){
                TextView t=part.getKey();
                if(t.getTop()>scroll)break;
                Layout l=t.getLayout();
                if(l!=null)anchor=part.getValue()+l.getLineStart(l.getLineForVertical(Math.max(0,scroll-t.getTop()-t.getPaddingTop())))+1;
            }
            for(int i=0;i<figures.size();i++){
                FrameLayout box=figures.get(i).frame;
                if(scroll>=box.getTop()&&scroll<box.getBottom()){anchor=-i-1;break;}
            }
            String positionKey="pos."+key(selected);
            if(prefs.getInt(positionKey,0)!=anchor)prefs.edit().putInt(positionKey,anchor).apply();
        }
    }
    private void change(String name){
        if(playing())control(STOP);
        capture();track(null);channel=name;first=y=anchor=0;selected=null;body=null;failed=false;opened=false;
        updateRows();render();
        if(inReader()&&selected!=null)read();
        refresh(false);
    }
    private void refresh(boolean force){
        lastUpdate=System.currentTimeMillis();
        if(channel.equals(HISTORY)||channel.equals(SAVED)){
            capture();updateRows();render();return;
        }
        if(!force&&playing()&&live.continuous()&&live.source.equals(newsChannel())&&!rows.isEmpty()){
            status();return;
        }
        if(channel.equals(HOT)&&!paper.previewReady())force=true;
        if(channel.equals(FRONT)){
            if(force||!fresh(FRONT)||cached(FRONT).isEmpty()||down.contains(FRONT))topics(false);
            status();return;
        }
        sources(force);
    }
    private void topics(boolean more){
        if(!pending.add(FRONT))return;
        down.remove(FRONT);noMore=false;
        List<Story> front=cached(FRONT);
        Story tail=front.isEmpty()?null:front.get(front.size()-1);
        status();
        IO.execute(()->{
            try{
                if(more)paper.moreFront(tail);
                else paper.loadFront(false,part->runOnUiThread(()->received(FRONT,part)));
                runOnUiThread(()->{
                    if(closed)return;
                    pending.remove(FRONT);fallback=false;
                    frontVersion=paper.frontVersion;
                    List<Story> latest=paper.feed(FRONT);
                    if(more){
                        List<Story> previous=cached(FRONT);
                        int oldEnd=previous.isEmpty()?-1:find(latest,previous.get(previous.size()-1));
                        Thumbnails.preload(latest.subList(oldEnd+1,latest.size()));
                    }
                    received(FRONT,latest,more);
                });
            }catch(Exception|LinkageError e){
                android.util.Log.w("Paper","Complete articles unavailable",e);
                runOnUiThread(()->{
                    if(closed)return;
                    pending.remove(FRONT);
                    if(more){
                        noMore=true;
                        if(channel.equals(FRONT))status();
                        return;
                    }
                    down.add(FRONT);
                    fallback=paper.visible(cached(FRONT)).isEmpty();
                    if(fallback&&channel.equals(FRONT))sources(false);
                    received(FRONT,null);
                });
            }
        });
    }
    private void sources(boolean force){
        String[] names=channel.equals(HOME)||channel.equals(FRONT)?sources:new String[]{channel};
        for(String s:names)if(!pending.contains(s)&&(force||!fresh(s)||cached(s).isEmpty()||down.contains(s))){
            pending.add(s);down.remove(s);
            IO.execute(()->{
                List<Story> a=null;
                try{a=paper.load(s);}catch(Exception|LinkageError e){android.util.Log.w("Paper","Feed failed "+s,e);}
                List<Story> fresh=a;
                runOnUiThread(()->{
                    pending.remove(s);if(fresh==null)down.add(s);
                    received(s,fresh);
                });
            });
        }
        status();
    }
    private void received(String name,List<Story> items){received(name,items,false);}
    private void received(String name,List<Story> items,boolean append){
        if(closed)return;
        if(items!=null)bySource.put(name,items);
        if(channel.equals(name)||!FRONT.equals(name)&&!HOT.equals(name)&&(channel.equals(HOME)||channel.equals(FRONT)&&fallback)){
            capture();Story old=selected;
            Story top=append&&first<rows.size()?rows.get(first):null;
            updateRows();
            if(top!=null)first=Math.max(0,find(rows,top));
            if(list!=null){
                if(append){
                    highlighted=selection();
                    adapter.notifyDataSetChanged();list.setSelectionFromTop(Math.min(first,Math.max(0,rows.size()-1)),y);
                }else populate();
            }
            if(wide&&selected!=old){showArticle();if(selected!=null)read();}
            status();buttons();
        }
    }
    // Open the active section first. Other feeds can contain hundreds of cached rows.
    private List<Story> cached(String source){
        return bySource.computeIfAbsent(source,paper::feed);
    }
    private boolean archive(){return SAVED.equals(channel)||HISTORY.equals(channel);}
    private void updateRows(){
        if(channel.equals(HOME)||channel.equals(FRONT)&&fallback){
            List<List<Story>> lists=new ArrayList<>();for(String s:sources)lists.add(cached(s));
            rows=paper.visible(combine(lists));
        }else if(archive())rows=paper.feed(channel);
        else rows=paper.visible(cached(channel));
        if(selected!=null&&!paper.allowed(selected)){selected=null;opened=false;body=null;anchor=0;}
        boolean landscape=isWide();
        if(selected==null&&landscape&&!rows.isEmpty()){
            selected=rows.get(0);anchor=prefs.getInt("pos."+key(selected),0);
        }
        if(selected!=null&&find(rows,selected)<0&&(landscape||opened)&&!channel.equals(SAVED)&&!channel.equals(HISTORY))rows.add(0,selected);
    }
    private boolean isWide(){
        Configuration c=getResources().getConfiguration();
        return c.orientation==Configuration.ORIENTATION_LANDSCAPE&&c.screenWidthDp>=510;
    }
    private void select(Story s,boolean fromAudio){
        if(!paper.allowed(s)){updateRows();render();if(wide&&selected!=null)read();return;}
        if(!fromAudio&&playing())control(STOP);
        capture();selected=s;body=null;failed=false;anchor=prefs.getInt("pos."+key(s),0);opened=true;
        track(fromAudio?null:s);
        if(!fromAudio)paper.remember(HISTORY,s,true);
        if(wide){
            if(list!=null){
                highlight();
                int pos=find(rows,s);
                if(pos>=0&&(pos<list.getFirstVisiblePosition()||pos>list.getLastVisiblePosition()))list.setSelection(pos);
            }
            showArticle();buttons();
        }else if(reader!=null){
            readerSource.setText(s.source);
            showArticle();buttons();
        }else render();
        read();
    }
    private void next(){
        if(playing()){if(live.hasNext())control(NEXT);else toast("已经是最后一篇");return;}
        int i=find(rows,selected)+1;
        if(i<rows.size())select(rows.get(i),false);else toast("已经是最后一篇");
    }
    private void read(){
        Story s=selected;
        int v=++tick;
        if(s==null)return;
        IO.execute(()->{
            Article t=null;
            try{t=paper.article(s);}catch(Exception|LinkageError e){android.util.Log.w("Paper","Article unavailable",e);}
            Article value=t;
            runOnUiThread(()->{
                if(closed||v!=tick||s!=selected)return;
                if(!paper.allowed(s)){
                    toast("这篇内容已被筛选隐藏");
                    selected=null;opened=false;body=null;anchor=0;updateRows();render();
                    if(wide&&selected!=null)read();
                    return;
                }
                document=value;body=value==null?null:value.text;failed=body==null||body.isEmpty();if(inReader()){showArticle();buttons();timeReading();}
            });
        });
    }
    @androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
    private void render(){
        wide=isWide();
        if(wide&&selected==null&&!rows.isEmpty()){
            selected=rows.get(0);anchor=prefs.getInt("pos."+key(selected),0);
        }
        clearArticle();barMode=null;readerSource=readerOption=null;adapter=null;
        nowPlaying=pauseButton=skipButton=null;highlighted=null;
        root.removeAllViews();reader=null;list=null;browse=null;extra=null;status=null;bodyLabel=null;detail=null;article=null;
        boolean single=!wide&&opened;
        LinearLayout top=put(root,box(true),MATCH,wide?54:64,0);pad(top,wide?10:12,3);
        if(single){
            put(top,button("‹ 返回",false,this::back),0,49,1);
            TextView name=readerSource=text(selected==null?"阅读":selected.source,17,style.SUB,true);name.setGravity(Gravity.CENTER);name.setMaxLines(1);
            name.setAutoSizeTextTypeUniformWithConfiguration(13,18,1,TypedValue.COMPLEX_UNIT_DIP);
            put(top,name,0,48,1.25f);
            readerOption=put(top,button("字体",false,()->{if(playing())speed();else fontDialog();}),0,49,1);
        }else{
            boolean home=FRONT.equals(channel);
            action(top,home?"头条":"‹ 头条",home,()->{
                if(!FRONT.equals(channel))change(FRONT);
                else if(list!=null)list.setSelection(0);
            }).setSelected(home);
            action(top,"视频",false,this::videos);
            if(wide){
                if(!archive())action(top,"刷新",false,()->refresh(true));
                action(top,"字体",false,this::fontDialog);
            }
            action(top,"设置",false,this::settings);
        }
        line(root,false);
        page=put(root,box(true),MATCH,0,1);
        if(!single){
            browse=put(page,box(false),0,MATCH,wide?(getResources().getConfiguration().screenWidthDp<625?0.45f:0.40f):1f);
            status=put(browse,text("",15,style.SUB,false),MATCH,WRAP,0);
            status.setBackgroundColor(style.CREAM);pad(status,wide?10:16,5);
            list=put(browse,new ListView(this),MATCH,0,1);list.setCacheColorHint(Color.TRANSPARENT);
            list.setSelector(new ColorDrawable(0x20558877));list.setDivider(new ColorDrawable(style.RULE));list.setDividerHeight(dp(1));
            list.setTag("news");
            extra=button("继续加载",false,()->topics(true));
            extra.setMinimumHeight(dp(54));
            extra.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            FrameLayout footer=new FrameLayout(this);footer.addView(extra,new FrameLayout.LayoutParams(MATCH,WRAP));
            list.addFooterView(footer,null,false);
            list.setOnItemClickListener((parent,v,pos,id)->{if(pos<rows.size())select(rows.get(pos),false);});
            ListView currentList=list;
            new PagingScroll(list,()->{
                if(resumed&&list==currentList&&channel.equals(FRONT)&&!fallback&&!noMore&&!rows.isEmpty())
                    topics(true);
            },item->{
                if(resumed&&focused&&list==currentList&&FRONT.equals(channel)&&!fallback
                        &&item instanceof Story&&!(wide&&selected!=null&&selected.url.equals(((Story)item).url)))
                    paper.learned((Story)item,Interests.SKIP);
            });
            populate();status();
        }
        if(wide)line(page,true);
        if(inReader()){
            detail=put(page,box(false),0,MATCH,wide?(getResources().getConfiguration().screenWidthDp<625?0.55f:0.60f):1f);
            reader=put(detail,new ScrollView(this),MATCH,0,1);
            article=box(false);reader.addView(article);showArticle();
        }
        LinearLayout holder=wide?detail:root;
        line(holder,false);
        panel=put(holder,box(false),MATCH,WRAP,0);panel.setBackgroundColor(style.CREAM);
        bar=put(holder,box(true),MATCH,WRAP,0);bar.setBackgroundColor(style.CREAM);
        pad(bar,wide?8:10,wide?6:10);
        buttons();
    }
    @androidx.annotation.OptIn(markerClass=androidx.media3.common.util.UnstableApi.class)
    private void videos(){
        capture();
        if(playing())control(STOP);
        startActivity(new Intent(this,VideoActivity.class));
    }
    private void status(){
        if(status==null)return;
        boolean front=channel.equals(FRONT),home=channel.equals(HOME)||front&&fallback,cache=channel.equals(SAVED)||channel.equals(HISTORY);
        boolean busy=false;int loaded=0,issues=0;long last=0;
        for(String s:home?sources:new String[]{channel}){
            if(pending.contains(s))busy=true;
            if(down.contains(s))issues++;
            if(bySource.containsKey(s)&&!bySource.get(s).isEmpty())loaded++;
            last=Math.max(last,paper.time(s));
        }
        if(front&&pending.contains(FRONT))busy=true;
        extra.setVisibility(front&&!fallback&&!rows.isEmpty()?View.VISIBLE:View.GONE);
        extra.setEnabled(!busy);
        extra.setText(busy?"正在加载…":noMore?"暂无新内容，点此重试":"继续加载");
        String label=home?"综合要闻":channel;
        if(cache)label=(channel.equals(SAVED)?"我的收藏":"最近读过")+" · "+rows.size()+" 篇";
        else if(rows.isEmpty())label=busy?"正在获取新闻…":"暂无新闻，请点刷新";
        else if(front&&fallback)label=busy?"正在更新头条…":"头条暂缺 · 显示综合报道";
        else if(front&&issues>0)label="上次更新 "+date(last);
        else if(front)label=busy?"正在筛选头条…":"已筛选  ·  "+rows.size()+" 篇  ·  "+date(last).substring(6)+" 更新";
        else if(busy)label+=" · 更新中";
        else if(home&&issues>0)label=issues==sources.length?"上次更新 "+date(last):"部分来源暂不可用";
        else if(issues>0)label="上次更新 "+date(last);
        else if(home)label=loaded+" 家媒体  ·  "+date(last).substring(6)+" 更新";
        else label+=" · "+rows.size()+" 篇";
        status.setText(label);status.setTextColor(issues>0?style.GOLD:style.SUB);
        if(rows.isEmpty()){
            String hint;
            if(cache&&paper.hasStored(channel)){
                hint=channel.equals(SAVED)?"收藏已被筛选隐藏，记录仍在。":"阅读记录已被筛选隐藏。";
                if(!paper.words().isEmpty())hint+="可在「设置 → 筛选」里删除相关关键词后保存。";
            }else if(channel.equals(SAVED))hint="暂无可读的旧收藏。";
            else if(channel.equals(HISTORY))hint="点开新闻后，会在这里留下记录。";
            else if(busy)hint=front?"正在筛选头条…":"正在获取新闻…";
            else if(paper.words().isEmpty())hint="暂时没有可读新闻。请检查网络，再点「刷新」。";
            else hint="暂无匹配新闻。请检查「设置 → 筛选」里的关键词，或点「刷新」。";
            status.setText(hint);
            pad(status,14,20);
        }else pad(status,wide?10:16,5);
    }
    private void populate(){
        highlighted=selection();
        Thumbnails.preload(rows);
        if(adapter==null){adapter=new Stories();list.setAdapter(adapter);}
        else adapter.notifyDataSetChanged();
        if(first<rows.size())list.setSelectionFromTop(first,y);
    }
    private String selection(){
        if(playing()&&live.headlines)return live.current().url;
        return wide&&selected!=null?selected.url:null;
    }
    private void highlight(){
        if(list==null||Objects.equals(highlighted,selection()))return;
        highlighted=selection();
        for(int i=0;i<list.getChildCount();i++){
            View view=list.getChildAt(i);
            if(view instanceof NewsCard)((NewsCard)view).highlight();
        }
    }
    private final class NewsCard extends LinearLayout{
        final TextView title,meta;
        final int side,gap;
        Story bound;
        NewsCard(){
            super(MainActivity.this);
            setOrientation(VERTICAL);pad(this,wide?12:17,wide?12:16);
            title=put(this,text("",font()-(wide?3:0),style.INK,true),MATCH,WRAP,0);
            title.setLineSpacing(dp(4),1.10f);
            meta=put(this,text("",wide?14:16,style.SUB,false),MATCH,WRAP,0);
            meta.setPadding(0,dp(8),0,0);
            int w=getResources().getConfiguration().screenWidthDp;
            side=dp(wide?Math.min(87,Math.round(w*.104f)):Math.min(112,Math.round(w*.277f)));
            gap=dp(wide?8:12);
            setBackgroundColor(style.PAPER);
        }
        boolean active;
        void highlight(){
            boolean on=bound!=null&&bound.url.equals(highlighted);
            if(active==on)return;
            active=on;setBackgroundColor(on?style.PALE:style.PAPER);
            title.setTextColor(on?style.JADE:style.INK);
            setActivated(on);
        }
        void bind(Story s){
            if(bound!=s){
                bound=s;
                title.setText(s.title);
                String d=s.shortDate();
                meta.setText(hot(s)?"头条简讯  ·  "+d.substring(Math.max(0,d.length()-5)):
                        (Community.post(s)?"微头条 · ":"")+s.source+"  "+d);
            }
            highlight();
            Thumbnails.bind(title,s,side,gap);
        }
    }
    private final class Stories extends BaseAdapter {
        public int getCount(){return rows.size();}
        public Story getItem(int i){return rows.get(i);}
        public long getItemId(int i){return i;}
        public View getView(int i,View reuse,ViewGroup parent){
            NewsCard card=reuse instanceof NewsCard?(NewsCard)reuse:new NewsCard();
            card.bind(getItem(i));
            return card;
        }
    }
    private void clearArticle(){
        for(Figure f:figures)f.unload();
        paragraphs.clear();figures.clear();
    }
    private void showArticle(){
        if(article==null)return;
        clearArticle();article.removeAllViews();restoring=false;bodyLabel=null;reader.scrollTo(0,0);
        pad(article,wide?17:20,wide?12:20);
        if(selected==null){
            put(article,text(rows.isEmpty()?"请从左侧选择栏目":"请点左侧的新闻标题",22,style.SUB,true),MATCH,WRAP,0);
            return;
        }
        Story s=selected;
        TextView headline=put(article,text(s.title,font()+(wide?2:4),style.INK,true),MATCH,WRAP,0);
        headline.setLineSpacing(dp(3),1.12f);
        String byline=hot(s)?"头条话题  ·  "+s.date+" 获取":s.source+"  ·  "+s.date;
        if(Community.post(s))byline="微头条 · "+s.source+"  "+s.date;
        if(Headlines.full(s))byline="头条号 · "+s.source+"  "+s.shortDate();
        TextView meta=put(article,text(byline,16,style.SUB,false),MATCH,WRAP,0);
        pad(meta,0,12);line(article,false);
        if(body==null||body.isEmpty()){
            String message=hot(s)?"本话题暂时没有合适的媒体简讯，请看下一篇。":"本篇暂时无法打开，可以重试或阅读下一篇。";
            TextView hint=put(article,text(failed?message:"正在打开正文…",20,style.SUB,false),MATCH,WRAP,0);
            pad(hint,0,18);
            if(failed)put(article,button("重新加载",false,()->{failed=false;showArticle();read();}),MATCH,54,0);
            return;
        }else{
            int offset=0;
            if(document!=null)for(Article.Photo photo:document.photos){
                paragraph(offset,photo.offset);
                figures.add(new Figure(s,photo));
                offset=photo.offset;
            }
            paragraph(offset,body.length());
            TextView end=put(article,text(hot(s)?"简讯完  ·  今日头条":"全文完  ·  "+s.source,16,style.SUB,false),MATCH,WRAP,0);
            end.setGravity(Gravity.CENTER);pad(end,0,18);
            restoring=true;ScrollView scroller=reader;TextView label=bodyLabel;
            scroller.setOnScrollChangeListener((v,x,y,oldX,oldY)->{if(scroller==reader)nearby();});
            // Wait for text layout, including on rotation and attachment to a new window.
            scroller.getViewTreeObserver().addOnGlobalLayoutListener(new ViewTreeObserver.OnGlobalLayoutListener(){
                @Override public void onGlobalLayout(){
                    scroller.getViewTreeObserver().removeOnGlobalLayoutListener(this);
                    restorePosition(scroller,label);
                }
            });
        }
    }
    private void restorePosition(ScrollView scroller,TextView label){
        if(label!=bodyLabel||scroller!=reader)return;
        int target=0;
        if(anchor<0&&anchor>=-figures.size())target=figures.get(-anchor-1).frame.getTop();
        else if(anchor>0)for(Map.Entry<TextView,Integer> part:paragraphs.entrySet()){
            TextView t=part.getKey();int local=anchor-1-part.getValue();
            if(local<0)break;
            Layout l=t.getLayout();
            if(l!=null)target=t.getTop()+l.getLineTop(l.getLineForOffset(Math.min(local,t.length())));
        }
        scroller.scrollTo(0,target);
        restoring=false;nearby();
    }
    private void paragraph(int from,int to){
        while(from<to){
            int next=body.indexOf('\n',from);
            if(next<0||next>to)next=to;
            if(next>from){
                TextView t=put(article,text(body.substring(from,next),font(),style.INK,false),MATCH,WRAP,0);
                if(bodyLabel==null)bodyLabel=t;
                t.setTag("paragraph");pad(t,0,8);t.setLineSpacing(dp(4),1.20f);
                paragraphs.put(t,from);
            }
            from=next+1;
        }
    }
    private void nearby(){
        if(reader==null||restoring)return;
        int top=reader.getScrollY(),h=reader.getHeight();
        for(Figure f:figures){
            if(f.frame.getBottom()>=top-h&&f.frame.getTop()<=top+h*2)f.load();
            else if(f.frame.getBottom()<top-3*h||f.frame.getTop()>top+4*h)f.unload();
        }
    }
    private final class Figure {
        final FrameLayout frame;
        final ImageView image;
        final TextView hint;
        final Article.Photo photo;
        final Story story;
        boolean loading,error;
        Future<?> task;
        int version;
        Figure(Story s,Article.Photo p){
            photo=p;story=s;
            frame=put(article,new FrameLayout(MainActivity.this),MATCH,wide?124:182,0);
            frame.setBackgroundColor(style.CREAM);
            image=new ImageView(MainActivity.this);
            image.setTag("figure");image.setScaleType(ImageView.ScaleType.FIT_CENTER);
            image.setContentDescription((p.caption.isEmpty()?"新闻配图":p.caption)+"，点按放大");
            frame.addView(image,new FrameLayout.LayoutParams(MATCH,MATCH));
            hint=text("正在加载配图…",17,style.SUB,false);hint.setGravity(Gravity.CENTER);
            frame.addView(hint,new FrameLayout.LayoutParams(MATCH,MATCH));
            image.setOnClickListener(v->{if(image.getDrawable()!=null)zoom(image.getDrawable(),p.caption);});
            hint.setOnClickListener(v->{if(error){error=false;hint.setText("正在加载配图…");load();}});
            if(!p.caption.isEmpty()){
                TextView caption=put(article,text(p.caption,Math.max(18,font()-4),style.SUB,false),MATCH,WRAP,0);
                caption.setTag("caption");pad(caption,0,7);
            }
            put(article,new View(MainActivity.this),1,9,0);
        }
        void unload(){
            if(task!=null){version++;task.cancel(false);task=null;loading=false;}
            if(image.getDrawable()!=null){
                image.setImageDrawable(null);hint.setVisibility(View.VISIBLE);
            }
        }
        void load(){
            if(loading||error||image.getDrawable()!=null)return;
            loading=true;
            int current=++version;
            task=Thumbnails.page(new File(getCacheDir(),"pictures"),story,photo,b->{
                if(version!=current)return;
                task=null;
                loading=false;
                if(closed||reader==null||!figures.contains(this)||selected!=story)return;
                if(b==null){error=true;hint.setText("配图未加载，点此重试");return;}
                image.setImageBitmap(b);hint.setVisibility(View.GONE);
                int h=Math.max(dp(48),Math.round(frame.getWidth()*(float)b.getHeight()/b.getWidth()));
                int delta=h-frame.getHeight();
                boolean above=reader.getScrollY()>=frame.getBottom();
                ViewGroup.LayoutParams box=frame.getLayoutParams();box.height=h;frame.setLayoutParams(box);
                frame.post(()->{
                    if(reader==null||!figures.contains(this))return;
                    if(above)reader.scrollBy(0,delta);
                    nearby();
                });
            });
        }
    }
    private void zoom(Drawable source,String caption){
        if(modal!=null)modal.dismiss();
        LinearLayout content=box(false);
        ScrollView vertical=put(content,new ScrollView(this),MATCH,0,1);
        HorizontalScrollView horizontal=new HorizontalScrollView(this);
        vertical.addView(horizontal,new ScrollView.LayoutParams(MATCH,WRAP));
        ImageView view=new ImageView(this);
        view.setContentDescription(caption.isEmpty()?"放大的新闻配图":caption);
        Drawable.ConstantState state=source.getConstantState();
        view.setImageDrawable(state==null?source:state.newDrawable(getResources()));
        // The scroll container measures its only child with an unspecified width.
        FrameLayout canvas=new FrameLayout(this);
        horizontal.addView(canvas,new FrameLayout.LayoutParams(WRAP,WRAP));
        canvas.addView(view);
        int[] scale={2};
        Runnable resize=()->{
            int width=horizontal.getWidth()*scale[0];if(width==0)return;
            int height=Math.round((float)width*source.getIntrinsicHeight()/Math.max(1,source.getIntrinsicWidth()));
            view.setLayoutParams(new FrameLayout.LayoutParams(width,height));
        };
        LinearLayout controls=put(content,box(true),MATCH,WRAP,0);pad(controls,10,8);
        action(controls,"缩小",false,()->{scale[0]=Math.max(1,scale[0]-1);resize.run();});
        action(controls,"放大",false,()->{scale[0]=Math.min(4,scale[0]+1);resize.run();});
        action(controls,"返回",true,()->modal.dismiss());
        horizontal.addOnLayoutChangeListener((v,l,t,r,b,oldL,oldT,oldR,oldB)->{
            if(r-l>0&&r-l!=oldR-oldL)v.post(resize);
        });
        modal=new AlertDialog.Builder(this).setView(content).show();
        modal.getWindow().setLayout(MATCH,MATCH);
    }
    private void buttons(){
        if(bar==null)return;
        BarMode mode=playing()?BarMode.SPEECH:inReader()&&selected!=null?BarMode.ARTICLE:
                rows.isEmpty()?BarMode.EMPTY:BarMode.LIST;
        boolean rebuild=barMode!=mode;
        if(rebuild){
            barMode=mode;
            bar.removeAllViews();panel.removeAllViews();nowPlaying=pauseButton=skipButton=null;
            if(readerOption!=null)readerOption.setText(mode==BarMode.SPEECH?"语速":"字体");
        }
        if(mode==BarMode.SPEECH){
            ReaderService r=live;
            if(rebuild){
                nowPlaying=put(panel,text("",16,style.JADE,true),MATCH,WRAP,0);
                nowPlaying.setMaxLines(1);nowPlaying.setEllipsize(TextUtils.TruncateAt.END);
                nowPlaying.setPadding(dp(12),dp(4),dp(12),0);
                pauseButton=action(bar,"暂停",true,()->control(TOGGLE));
                skipButton=action(bar,"下一篇",false,()->control(NEXT));
                action(bar,"停止",false,()->control(STOP));
            }
            String info=(r.paused?"已暂停":r.loadingMore()?"正在加载下一批…":r.preparing?"准备语音…":"正在读")+"  "+r.current().title;
            if(!info.contentEquals(nowPlaying.getText()))nowPlaying.setText(info);
            String pause=r.paused?"继续":"暂停",skip=r.headlines?"下一条":"下一篇";
            if(!pause.contentEquals(pauseButton.getText()))pauseButton.setText(pause);
            if(!skip.contentEquals(skipButton.getText()))skipButton.setText(skip);
            skipButton.setEnabled(r.hasNext());skipButton.setAlpha(r.hasNext()?1:.45f);
            return;
        }
        if(!rebuild)return;
        if(mode==BarMode.ARTICLE){
            action(bar,"听正文",true,()->play(false));
            action(bar,"下一篇",false,this::next);
        }else if(mode==BarMode.EMPTY){
            if(archive())action(bar,"去看头条",true,()->change(FRONT));
            else if(!wide)action(bar,"刷新",true,()->refresh(true));
        }else{
            if(!archive())action(bar,"刷新",false,()->refresh(true));
            action(bar,"听新闻",true,()->play(false));
        }
    }
    private String newsChannel(){
        if(SAVED.equals(channel)||HISTORY.equals(channel))return null;
        return FRONT.equals(channel)&&fallback?HOME:channel;
    }
    private void play(boolean titles){
        int at=inReader()?find(rows,selected):0;
        if(at<0&&selected!=null)ReaderService.start(this,Collections.singletonList(selected),0,titles);
        else ReaderService.start(this,rows,at,titles,newsChannel());
    }
    private void syncAudio(){
        if(!playing())return;
        ReaderService r=live;Story s=r.current();
        if(r.headlines&&!opened&&!wide)return;
        if(selected==null||!s.url.equals(selected.url)){
            if(root.getChildCount()==0){selected=s;opened=true;if(hot(s))channel=HOT;else if(Headlines.full(s)||Community.post(s))channel=FRONT;}
            else select(s,true);
        }
    }
    @Override public void onNarration(){
        if(closed||bar==null)return;
        if(frontVersion!=paper.frontVersion&&!pending.contains(FRONT)){
            frontVersion=paper.frontVersion;
            noMore=false;
            received(FRONT,paper.feed(FRONT),true);
        }
        if(!playing()&&!rows.isEmpty()&&rows.stream().anyMatch(s->!paper.allowed(s))){
            capture();updateRows();render();if(wide&&selected!=null&&body==null)read();
        }
        if(playing()&&live.continuous()&&live.source.equals(newsChannel())
                &&find(rows,live.current())<0&&paper.allowed(live.current())){
            rows.add(live.current());
            if(rows.size()>120)rows.remove(0);
            if(list!=null)adapter.notifyDataSetChanged();
            status();
        }
        syncAudio();buttons();
        highlight();
        if(playing()&&list!=null&&live.headlines){
            int i=find(rows,live.current());
            if(i>=0&&(i<list.getFirstVisiblePosition()||i>=list.getLastVisiblePosition()))list.setSelection(i);
        }
    }
    private void menu(String title,String[] entries,int choice,java.util.function.IntConsumer click){
        if(modal!=null)modal.dismiss();
        LinearLayout content=box(false);content.setBackgroundColor(style.PAPER);pad(content,16,12);
        TextView head=put(content,text(title,21,style.INK,true),MATCH,WRAP,0);pad(head,4,10);
        for(int i=0;i<entries.length;i++){
            final int n=i;
            TextView option=button(entries[i],choice==i,()->{modal.dismiss();click.accept(n);});
            option.setSelected(choice==i);
            put(content,option,MATCH,54,0);put(content,new View(this),1,7,0);
        }
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        modal=new AlertDialog.Builder(this).setView(scroll).setNegativeButton("关闭",null).show();
        styleCloseButton();
    }
    private void fontDialog(){
        fontDialog(new int[]{size,style.weight,style.contrast?1:0});
    }
    private void fontDialog(int[] draft){
        if(modal!=null)modal.dismiss();
        fontDraft=draft;
        LinearLayout content=box(false);
        pad(content,wide?12:15,wide?8:14);
        LinearLayout body=put(content,box(wide),MATCH,WRAP,1);
        // A small landscape phone may have less than 240 dp of usable height.
        // Put the actions under the sample so all three rows stay in view.
        LinearLayout left=wide?put(body,box(false),0,WRAP,38):body;
        LinearLayout preview=put(left,box(false),MATCH,WRAP,0);
        pad(preview,6,wide?10:12);
        TextView sample=put(preview,text("窗外阳光好",24,style.INK,false),MATCH,WRAP,0);
        sample.setGravity(Gravity.CENTER);
        sample.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        TextView note=put(preview,text("阅读示例",16,style.SUB,false),MATCH,WRAP,0);
        note.setGravity(Gravity.CENTER);note.setPadding(0,dp(6),0,0);
        if(wide)put(body,new View(this),12,1,0);
        ScrollView scroll=put(body,new ScrollView(this),wide?0:MATCH,WRAP,wide?62:1);
        LinearLayout choices=box(false);scroll.addView(choices);
        String[][] options={labels,{"常规","加粗","特粗"},{"暖白","高对比"}};
        String[] groups={"字号","粗细","配色"};
        List<TextView> headings=new ArrayList<>();
        List<List<TextView>> rows=new ArrayList<>();
        LinearLayout actions=put(wide?left:content,box(true),MATCH,WRAP,0);
        actions.setPadding(0,dp(12),0,0);
        TextView cancel=action(actions,"取消",false,()->modal.dismiss());
        TextView accept=action(actions,"确定",true,()->{
            modal.dismiss();
            if(size==draft[0]&&style.weight==draft[1]&&style.contrast==(draft[2]==1))return;
            capture();
            size=draft[0];style=new ReadingStyle(draft[1],draft[2]==1);
            style.save(prefs,size);
            root.setBackgroundColor(style.PAPER);
            render();
        });
        Runnable update=()->{
            ReadingStyle theme=new ReadingStyle(draft[1],draft[2]==1);
            content.setBackgroundColor(theme.PAPER);
            preview.setBackground(bg(theme.CREAM,12,0));
            sample.setTextSize(TypedValue.COMPLEX_UNIT_SP,sizes[draft[0]]);
            sample.setTextColor(theme.INK);theme.apply(sample,false);
            sample.setContentDescription("阅读示例，窗外阳光好，"+labels[draft[0]]+"，"+options[1][draft[1]]+"，"+options[2][draft[2]]);
            note.setTextColor(theme.SUB);theme.apply(note,false);
            for(int i=0;i<groups.length;i++){
                TextView title=headings.get(i);
                title.setTextColor(theme.INK);theme.apply(title,true);
                for(int j=0;j<options[i].length;j++){
                    TextView key=rows.get(i).get(j);
                    boolean selected=draft[i]==j;
                    key.setSelected(selected);
                    key.setContentDescription(groups[i]+"，"+options[i][j]);
                    paintButton(key,theme,selected);
                }
            }
            paintButton(cancel,theme,false);paintButton(accept,theme,true);
        };
        for(int i=0;i<groups.length;i++){
            if(wide&&i>0)put(choices,new View(this),1,12,0);
            LinearLayout groupRow=wide?put(choices,box(true),MATCH,WRAP,0):choices;
            TextView title=put(groupRow,text(groups[i],18,style.INK,true),wide?46:MATCH,WRAP,0);
            if(wide){
                title.setPadding(0,0,dp(6),0);
                title.setMaxLines(1);
                title.setAutoSizeTextTypeUniformWithConfiguration(15,18,1,TypedValue.COMPLEX_UNIT_DIP);
            }else title.setPadding(dp(2),dp(10),0,dp(4));
            headings.add(title);
            LinearLayout row=put(groupRow,box(true),wide?0:MATCH,WRAP,wide?1:0);
            List<TextView> keys=new ArrayList<>();rows.add(keys);
            for(int j=0;j<options[i].length;j++){
                int group=i,option=j;
                keys.add(action(row,options[i][j],false,()->{
                    draft[group]=option;
                    update.run();
                }));
            }
        }
        update.run();
        modal=new AlertDialog.Builder(this).setView(content).show();
        modal.setOnDismissListener(d->{if(fontDraft==draft)fontDraft=null;});
        Window window=modal.getWindow();
        window.setTitle("字体与配色");
        int max=dp(wide?820:460),screen=dp(getResources().getConfiguration().screenWidthDp);
        window.setLayout(Math.min(max,screen),WRAP);
    }
    private void speed(){
        float[] speeds={0.81f,0.94f,1.1f,1.27f};
        int current=1;for(int i=0;i<speeds.length;i++)if(speeds[i]==prefs.getFloat("speed",0.94f))current=i;
        menu("超文 · 普通话语速",new String[]{"慢一些","舒缓（默认）","稍快","更快"},current,i->{
            prefs.edit().putFloat("speed",speeds[i]).apply();
            toast(playing()?"新语速将在已准备的几句话播完后生效":"已保存语速");
        });
    }
    private void channels(){
        String[] keys={FRONT,HOME,sources[0],sources[1],sources[2],HOT};
        String[] options={"头条","综合",sources[0],sources[1],sources[2],HOT};
        menu("新闻来源",options,Arrays.asList(keys).indexOf(channel),i->change(keys[i]));
    }
    private void filters(){editFilter(paper.words());}
    private void editFilter(String initial){
        if(modal!=null)modal.dismiss();
        LinearLayout content=box(false);content.setBackgroundColor(style.PAPER);pad(content,18,14);
        TextView head=put(content,text("新闻筛选已开启",22,style.JADE,true),MATCH,WRAP,0);
        pad(head,0,6);
        TextView explain=put(content,text("自动隐藏夸张标题、可疑偏方、理财骗局和煽动攻击等内容。筛选可能有遗漏，重要消息请核实。",18,style.SUB,false),MATCH,WRAP,0);
        pad(explain,0,8);
        TextView label=put(content,text("还想屏蔽哪些词？",20,style.INK,true),MATCH,WRAP,0);
        pad(label,0,8);
        EditText input=put(content,new EditText(this),MATCH,WRAP,0);
        input.setId(View.generateViewId());label.setLabelFor(input.getId());
        input.setMinLines(2);input.setMaxLines(5);input.setGravity(Gravity.TOP);
        style.apply(input,false);input.setTextSize(20);input.setTextColor(style.INK);input.setHintTextColor(style.SUB);
        input.setHint("例如　炒股，明星八卦");
        input.setBackground(bg(style.PAPER,9,style.EDGE));pad(input,10,9);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(600)});
        input.setText(initial);input.setSelection(input.length());
        TextView hint=put(content,text("用逗号或换行隔开。删掉词再保存即可恢复。关键词只保存在这部手机上。",16,style.SUB,false),MATCH,WRAP,0);
        pad(hint,0,8);
        LinearLayout actions=put(content,box(true),MATCH,WRAP,0);
        action(actions,"取消",false,()->modal.dismiss());
        action(actions,"保存",true,()->{
            String value=input.getText().toString().trim();
            modal.dismiss();
            if(value.equals(paper.words()))return;
            if(playing())control(STOP);
            capture();++tick;
            paper.setWords(value);
            reloadLists();
            IO.execute(()->{
                paper.recheck();
                runOnUiThread(()->{
                    if(closed)return;
                    if(!paper.words().equals(value))return;
                    if(selected!=null&&!paper.allowed(selected))reloadLists();
                    else{
                        capture();Story before=selected;
                        updateRows();if(list!=null)populate();status();buttons();
                        if(wide&&selected!=before){showArticle();if(selected!=null)read();}
                    }
                    toast("已保存筛选词");
                });
            });
        });
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        modal=new AlertDialog.Builder(this).setView(scroll).show();
        editingWords=input;
        modal.setOnDismissListener(dialog->{if(editingWords==input)editingWords=null;});
        modal.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
    }
    private void reloadLists(){
        bySource.clear();
        first=y=anchor=0;selected=null;body=null;opened=false;failed=false;
        updateRows();render();if(wide&&selected!=null)read();
    }
    private void settings(){
        Map<String,Runnable> options=new LinkedHashMap<>();
        options.put("字体与配色",this::fontDialog);
        options.put("朗读语速",this::speed);
        options.put("筛选",this::filters);
        options.put("新闻来源",this::channels);
        options.put("个性化推荐",this::preferences);
        options.put("连续听本栏标题",()->{
            if(rows.isEmpty())toast("当前没有标题");
            else ReaderService.start(this,rows,0,true,newsChannel());
        });
        options.put("最近读过",()->change(HISTORY));
        if(paper.hasStored(SAVED))options.put("我的收藏",()->change(SAVED));
        options.put("新闻与语音说明",this::about);
        String[] names=options.keySet().toArray(new String[0]);
        menu("阅读设置",names,-1,i->options.get(names[i]).run());
    }
    private void preferences(){
        boolean on=paper.personal();
        LinearLayout content=box(false);content.setBackgroundColor(style.PAPER);pad(content,18,16);
        put(content,text(on?"个性化推荐已开启":"个性化推荐已关闭",23,style.JADE,true),MATCH,WRAP,0);
        TextView note=put(content,text(on?
            "根据阅读时间和视频看了多少，推荐你喜欢的内容。快速划过的内容会少推荐，也会穿插其他话题。":
            "已停止记录推荐偏好，新内容按来源顺序排列。重新开启后可以继续使用已有偏好。",19,style.INK,false),MATCH,WRAP,0);
        pad(note,0,12);
        TextView privacy=put(content,text("偏好只保存在本机。刷新或加载更多时生效。新闻筛选始终开启。",17,style.SUB,false),MATCH,WRAP,0);
        pad(privacy,0,8);
        put(content,button(on?"关闭推荐":"开启推荐",true,()->{
            paper.personal(!on);track(null);modal.dismiss();
            toast(on?"推荐已关闭，筛选仍生效":"已开启个性化推荐");
        }),MATCH,54,0);
        put(content,new View(this),1,10,0);
        put(content,button("清空偏好",false,()->{
            modal.dismiss();
            menu("清空推荐偏好？收藏、阅读记录和屏蔽词都会保留。",new String[]{"确认清空","取消"},-1,i->{
                if(i==0){paper.forgetInterests();track(null);toast("推荐偏好已清空");}
            });
        }),MATCH,54,0);
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        modal=new AlertDialog.Builder(this).setView(scroll).setNegativeButton("关闭",null).show();
        styleCloseButton();
    }
    private void styleCloseButton(){
        Button close=modal.getButton(AlertDialog.BUTTON_NEGATIVE);
        close.setTextSize(TypedValue.COMPLEX_UNIT_DIP,18);
        close.setTextColor(style.JADE);
        close.setMinHeight(dp(48));
        style.apply(close,true);
    }
    private void about(){
        String s="「头条」汇集今日头条公开推荐、分类和话题中的图文与微头条，作者包括普通用户、自媒体和新闻机构。个人观点请自行判断。点正文配图可以放大。「设置 → 新闻来源」里的「头条简讯」单独提供话题摘要、微头条和视频配文，时间为获取时间。综合报道来自央视网、中国新闻网、新华网。内容归原作者和发布机构所有。\n\n「视频」可看公开推荐、话题与头条号中的视频。点标题或封面全屏播放，点画面可显示控制栏。在画面中间向上滑看下一条，向下滑看上一条，也可以直接点按钮。开启连播会自动加载下一批，直到关闭连播、离开播放页或没有可用内容。连续播放会消耗流量，建议使用无线网络。离开播放页面会暂停。\n视频筛选检查账号、标题、配文和推广标记，无法识别所有画面和声音中的广告及错误信息。\n\n本机筛选夸张标题、可疑养生理财宣传和煽动攻击等内容。筛选可能误判或漏过，不能核实每条新闻的真伪。用药、转账等重要决定请另行核实。\n\n点「听新闻」或「听正文」可连续收听正文和图注。正文和标题朗读会在本栏目联网续载。没有新内容时自动停止。点「停止」可随时结束收听。收藏、阅读记录仅播放所选列表。锁屏时也可继续收听。暂停 15 分钟后结束本次播放。\n\n「头条」和「视频」列表向下浏览时会自动加载更多内容。初次升级会参考近期阅读记录和收藏，之后按主动阅读和实际播放时长学习。偏好只保存在本机，可在「设置」的「个性化推荐」里关闭或清空。\n\n新闻和新闻配图通过加密连接获取。列表优先预载前五张可用配图，正文配图按阅读进度加载，图片缓存可由系统自动清理。筛选词、阅读记录、收藏和近期正文保存在本机，语音在本地生成。无需注册，不含广告组件。未标明的推广文字可能无法完全识别。\n\n";
        try(BufferedReader in=new BufferedReader(new InputStreamReader(getAssets().open("notices/voice-sources.txt")))){
            StringBuilder sb=new StringBuilder(s);String line;while((line=in.readLine())!=null)sb.append(line).append('\n');s=sb.toString();
        }catch(IOException ignored){}
        LinearLayout content=box(false);pad(content,18,14);content.setBackgroundColor(style.PAPER);
        put(content,text("新闻与语音说明",23,style.INK,true),MATCH,WRAP,0);
        TextView copy=put(content,text(s,Math.max(20,font()-3),style.INK,false),MATCH,WRAP,0);
        copy.setLineSpacing(dp(4),1.16f);copy.setPadding(0,dp(12),0,0);
        ScrollView scroll=new ScrollView(this);scroll.addView(content);
        modal=new AlertDialog.Builder(this).setView(scroll).setNegativeButton("知道了",null).show();
        styleCloseButton();
    }
}
