package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Dialog;
import android.content.res.Configuration;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.graphics.Insets;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.text.Editable;
import android.text.InputFilter;
import android.text.InputType;
import android.text.SpannableString;
import android.text.TextWatcher;
import android.text.style.BackgroundColorSpan;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.BaseAdapter;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ListView;
import android.widget.TextView;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Text search for the pinned Legado 3.26.34 reader, scoped to its :reader process.
 * Use the reader's live Room, parser, display model and typed navigation. No
 * second database, network requests, search history or direct progress writes.
 */
final class ReaderShelf implements Runnable {
    private static final String TAG = "zhichi:reader:shelf";
    private static final String MAIN = "io.legado.app.ui.main.MainActivity";
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor();
    private static final int WRAP = ViewGroup.LayoutParams.WRAP_CONTENT;
    private static final int FILL = ViewGroup.LayoutParams.MATCH_PARENT;

    static void install(Activity a) {
        if (!MAIN.equals(a.getClass().getName())) return;
        try {
            FrameLayout root = a.findViewById(android.R.id.content);
            if (root != null && root.findViewWithTag(TAG) == null) new ReaderShelf(a, root);
        } catch (Exception | LinkageError ignored) {
            // A future incompatible reader must still open normally.
        }
    }
    static void pause(Activity a) {
        if (!MAIN.equals(a.getClass().getName())) return;
        View root = a.findViewById(android.R.id.content);
        if (root == null) return;
        View marker = root.findViewWithTag(TAG);
        if (marker instanceof Chip) ((Chip)marker).detach();
    }

    private final Activity a;
    private final FrameLayout root;
    private final Chip chip;
    private final ClassLoader loader;
    private final Method tracker, current;
    private final int paper, ink, muted, accent, tint, mark;
    private Dialog dialog;
    private EditText input;
    private static final String HINT = "搜索书架上的本地书和已缓存正文，跳过私密分组。点结果可定位到原文。";
    private TextView status, more, submit;
    private String submitted;
    private final ArrayList<Hit> hits = new ArrayList<>();
    private Results results;
    private volatile Job active;

    private int dp(int v) {return Math.round(v * a.getResources().getDisplayMetrics().density);}
    private GradientDrawable fill(int color, int radius) {
        GradientDrawable d = new GradientDrawable();
        d.setCornerRadius(dp(radius));
        d.setColor(color);
        return d;
    }
    private ReaderShelf(Activity host, FrameLayout parent) throws Exception {
        a = host; root = parent; loader = a.getClass().getClassLoader();
        tracker = a.getClass().getMethod("I");
        current = loader.loadClass("w00.x2").getMethod("a");
        boolean dark = (a.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        paper = dark ? 0xff1e1c24 : 0xfffef7ff;
        ink = dark ? 0xffefeaf4 : 0xff24212a;
        muted = dark ? 0xffbdb7c7 : 0xff625b70;
        accent = dark ? 0xffe0ccff : 0xff573190;
        tint = dark ? 0xff4d3970 : 0xffecdeff;
        mark = dark ? 0xff73551d : 0xffffdf87;
        chip = new Chip();
        FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(WRAP, WRAP, Gravity.BOTTOM | Gravity.END);
        p.setMargins(dp(14),dp(14),dp(14),dp(148));
        root.addView(chip,p);
        root.post(this);
    }
    private boolean home() {
        try {
            Object route = current.invoke(tracker.invoke(a));
            return route != null && "w00.v5".equals(route.getClass().getName());
        } catch (Exception | LinkageError e) {return false;}
    }
    @Override public void run() {
        if (chip.getParent() != root || a.isFinishing() || a.isDestroyed()) return;
        WindowInsets bounds = root.getRootWindowInsets();
        boolean show = home() && (bounds == null || !bounds.isVisible(WindowInsets.Type.ime()));
        chip.setVisibility(show ? View.VISIBLE : View.INVISIBLE);
        root.postDelayed(this, 240);
    }

    private final class Chip extends LinearLayout {
        private float x, y, tx, ty;
        private boolean moving;
        Chip() {
            super(a);
            setTag(TAG);
            setOrientation(HORIZONTAL);
            setGravity(Gravity.CENTER);
            setBackground(fill(tint,24));
            setElevation(dp(4));
            setVisibility(INVISIBLE);
            TextView find=action("搜正文"), link=action("同步");
            find.setOnClickListener(v->{if(home()&&dialog==null)open();});
            link.setOnClickListener(v->{if(home()&&dialog==null)ReaderCloud.settings(a);});
            View rule=new View(a);rule.setBackgroundColor(muted);rule.setAlpha(.35f);
            addView(find);addView(rule,dp(1),dp(18));addView(link);
        }
        @Override public boolean onInterceptTouchEvent(MotionEvent e) {
            if(e.getActionMasked()==MotionEvent.ACTION_DOWN) {
                x=e.getRawX();y=e.getRawY();tx=getTranslationX();ty=getTranslationY();moving=false;
            }
            if(e.getActionMasked()==MotionEvent.ACTION_MOVE &&
                 Math.hypot(e.getRawX()-x,e.getRawY()-y)>ViewConfiguration.get(a).getScaledTouchSlop())
                moving=true;
            return moving;
        }
        void detach() {
            root.removeCallbacks(ReaderShelf.this);
            if (dialog != null) dialog.dismiss();
            cancel();
            root.removeView(this);
        }
        @Override public boolean onTouchEvent(MotionEvent e) {
            float dx = e.getRawX()-x, dy = e.getRawY()-y;
            switch (e.getActionMasked()) {
                case MotionEvent.ACTION_DOWN:
                    x=e.getRawX(); y=e.getRawY(); tx=getTranslationX(); ty=getTranslationY();
                    moving=false; break;
                case MotionEvent.ACTION_MOVE:
                    if (!moving && Math.hypot(dx,dy)>ViewConfiguration.get(a).getScaledTouchSlop()) moving=true;
                    if (moving) {
                        WindowInsets b=root.getRootWindowInsets();
                        Insets i=b==null?Insets.NONE:b.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                        setX(Math.max(i.left, Math.min(root.getWidth()-i.right-getWidth(), getLeft()+tx+dx)));
                        setY(Math.max(i.top, Math.min(root.getHeight()-i.bottom-getHeight(), getTop()+ty+dy)));
                    }
                    break;
                case MotionEvent.ACTION_UP:
                    if (!moving) performClick(); break;
                default: break;
            }
            return true;
        }
        @Override public boolean performClick() {return super.performClick();}
    }

    private TextView label(String text, int size, int color) {
        TextView t = new TextView(a);
        t.setText(text); t.setTextSize(size); t.setTextColor(color);
        return t;
    }
    private TextView action(String text) {
        TextView v = label(text,15,accent);
        v.setTypeface(Typeface.DEFAULT_BOLD);
        v.setGravity(Gravity.CENTER);
        v.setPadding(dp(14),0,dp(14),0);
        v.setMinHeight(dp(48));
        v.setBackground(fill(tint,24));
        return v;
    }
    private LinearLayout row() {
        LinearLayout row = new LinearLayout(a);
        row.setGravity(Gravity.CENTER_VERTICAL);
        return row;
    }
    @SuppressWarnings("deprecation")
    private void open() {
        final Dialog d = new Dialog(a,android.R.style.Theme_Material_Light_NoActionBar);
        dialog = d;
        LinearLayout layout = new LinearLayout(a);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setBackgroundColor(paper);
        layout.setPadding(dp(16),dp(12),dp(16),dp(8));
        LinearLayout heading = row();
        TextView title = label("书架全文搜索",21,ink);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        heading.addView(title,new LinearLayout.LayoutParams(0,WRAP,1));
        TextView close = action("关闭");
        close.setOnClickListener(new View.OnClickListener(){public void onClick(View v){d.dismiss();}});
        heading.addView(close);
        layout.addView(heading,FILL,WRAP);

        LinearLayout box = row();
        box.setPadding(0,dp(10),0,0);
        input = new EditText(a);
        input.setHint("输入词语或句子");
        input.setHintTextColor(muted);
        input.setTextColor(ink);
        input.setTextSize(16);
        input.setSingleLine();
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        input.setFilters(new InputFilter[]{new InputFilter.LengthFilter(256)});
        input.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        input.setImeOptions(EditorInfo.IME_ACTION_SEARCH|EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING);
        input.setOnEditorActionListener(new TextView.OnEditorActionListener(){public boolean onEditorAction(TextView v,int id,android.view.KeyEvent e){
            if (id==EditorInfo.IME_ACTION_SEARCH || id==EditorInfo.IME_NULL) {
                if (e==null || e.getAction()==android.view.KeyEvent.ACTION_DOWN) search();
                return true;
            }
            return false;
        }});
        box.addView(input,new LinearLayout.LayoutParams(0,WRAP,1));
        submit = action("搜索");
        submit.setOnClickListener(new View.OnClickListener(){public void onClick(View v){
            if (active==null) {search();return;}
            cancel();
            more.setVisibility(View.GONE);
            submit.setText("搜索");
            status.setText("已停止 · 保留 "+hits.size()+" 处结果");
        }});
        box.addView(submit);
        layout.addView(box,FILL,WRAP);
        status = label(HINT,14,muted);
        status.setPadding(0,dp(10),0,dp(10));
        layout.addView(status,FILL,WRAP);
        final ListView list = new ListView(a);
        results = new Results();
        list.setAdapter(results);
        list.setOnItemClickListener(new android.widget.AdapterView.OnItemClickListener(){
            public void onItemClick(android.widget.AdapterView<?> parent,View view,int i,long id){
                if (i>=0 && i<hits.size()) navigate(hits.get(i));
            }
        });
        layout.addView(list,new LinearLayout.LayoutParams(FILL,0,1));
        more = action("继续搜索");
        more.setVisibility(View.GONE);
        more.setOnClickListener(new View.OnClickListener(){public void onClick(View v){
            Job j=active;
            if(j!=null){more.setVisibility(View.GONE);j.resume();}
        }});
        layout.addView(more,FILL,WRAP);
        // Editing must revoke the old query, including a worker awaiting the next page.
        // IMEs can commit the same text again when the keyboard is dismissed.
        input.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int start,int count,int after){}
            public void onTextChanged(CharSequence s,int start,int before,int count){}
            public void afterTextChanged(Editable s){
                if (dialog!=d || submitted==null || submitted.equals(s.toString().trim())) return;
                submitted=null;
                clearResults();
                list.setSelection(0);
                status.setText(HINT);
            }
        });
        d.setContentView(layout);
        Window window = d.getWindow();
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
                | WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
        window.setDecorFitsSystemWindows(false);
        window.setLayout(FILL,FILL);
        layout.setOnApplyWindowInsetsListener(new View.OnApplyWindowInsetsListener(){public WindowInsets onApplyWindowInsets(View v, WindowInsets b){
            Insets i=b.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
            v.setPadding(dp(16)+i.left,dp(8)+i.top,dp(16)+i.right,dp(8)+i.bottom);
            return b;
        }});
        d.setOnDismissListener(new android.content.DialogInterface.OnDismissListener(){public void onDismiss(android.content.DialogInterface ignored){
            cancel(); hits.clear(); submitted=null; dialog=null; results=null; status=null; input=null; more=null; submit=null;
        }});
        input.requestFocus();
        d.show();
    }
    private void cancel() {
        Job j=active; active=null;
        if (j!=null) j.resume();
    }
    private void clearResults() {
        cancel();
        hits.clear();
        results.notifyDataSetChanged();
        more.setVisibility(View.GONE);
        submit.setText("搜索");
    }
    private void search() {
        String q=input.getText().toString().trim();
        clearResults();
        submitted=q;
        if (q.isEmpty()) {status.setText("请输入词语或句子");return;}
        a.getSystemService(InputMethodManager.class).hideSoftInputFromWindow(input.getWindowToken(),0);
        status.setText("正在搜索书架…");
        submit.setText("停止");
        Job j=new Job(q);
        active=j;
        WORKER.execute(j);
    }
    private final class Results extends BaseAdapter {
        public int getCount(){return hits.size();}
        public Hit getItem(int i){return hits.get(i);}
        public long getItemId(int i){return i;}
        public View getView(int i,View view,ViewGroup group){
            LinearLayout cell=(LinearLayout)view;
            if (cell==null) {
                cell=new LinearLayout(a);
                cell.setOrientation(LinearLayout.VERTICAL);
                cell.setPadding(dp(3),dp(13),dp(3),dp(13));
                TextView name=label("",16,accent);
                name.setTypeface(Typeface.DEFAULT_BOLD);
                cell.addView(name);
                TextView chapter=label("",14,muted);
                chapter.setPadding(0,dp(3),0,dp(6));
                cell.addView(chapter);
                cell.addView(label("",16,ink));
            }
            Hit h=getItem(i);
            ((TextView)cell.getChildAt(0)).setText(h.book);
            ((TextView)cell.getChildAt(1)).setText(h.chapter);
            SpannableString s=new SpannableString(h.snippet);
            s.setSpan(new BackgroundColorSpan(mark),h.start,h.end,0);
            ((TextView)cell.getChildAt(2)).setText(s);
            return cell;
        }
    }
    private void navigate(Hit h) {
        try {
            if (!home()) throw new IllegalStateException();
            // The native MainRouteReadBook serializer accepts all nine fields.
            // Its chapterPos counts UTF-16 units, including any displayed title.
            Object route=loader.loadClass("w00.e6").getConstructor(int.class,String.class,loader.loadClass("pu.r2"),
                    String.class,int.class,int.class,boolean.class,boolean.class,boolean.class,String.class)
                    .newInstance(511,h.url,null,null,h.index,h.pos,false,true,true,null);
            Object event=loader.loadClass("w00.f0").getConstructor(loader.loadClass("mb.g"),boolean.class)
                    .newInstance(route,false);
            Object bus=a.getClass().getField("f1").get(a);
            if (!Boolean.TRUE.equals(loader.loadClass("c90.m1").getMethod("i",Object.class).invoke(bus,event)))
                throw new IllegalStateException();
            chip.setVisibility(View.INVISIBLE);
            dialog.dismiss();
        } catch (Exception | LinkageError e) {
            status.setText("暂时无法定位，请打开这本书使用书内搜索。");
        }
    }

    static final class Hit {
        final String url, book, chapter, snippet;
        final int index, pos, start, end;
        Hit(String url,String book,String chapter,int index,String text,int pos,int length){
            this.url=url; this.book=book; this.chapter=chapter;
            this.index=index; this.pos=pos;
            int before=Math.max(0,pos-30), after=Math.min(text.length(),pos+length+52);
            if(before>0 && Character.isLowSurrogate(text.charAt(before))) before--;
            if(after<text.length() && Character.isLowSurrogate(text.charAt(after))) after++;
            snippet=(before>0?"…":"")+text.substring(before,after).replace('\n',' ').replace('\r',' ')
                    +(after<text.length()?"…":"");
            start=pos-before+(before>0?1:0);
            end=start+length;
        }
    }
    // Keep Legado's exact UTF-16 offsets. For a rare phrase most chapters have
    // no matches. Avoid trimming and copying their entire bodies into a new
    // title + body string. A multi-line query may cross that boundary.
    static String matchingText(String header,String body,String query) {
        if (query.indexOf('\n')<0 && body.indexOf(query)<0 && (header==null || header.indexOf(query)<0))
            return null;
        int last=body.length();
        while(last>0 && body.charAt(last-1)=='\n')last--;
        if (header==null) return body.substring(0,last);
        if (last==0) return header;
        return new StringBuilder(header.length()+1+last).append(header).append('\n').append(body,0,last).toString();
    }

    private enum Stage { SCANNING, NEXT, DONE }
    private final class Job implements Runnable {
        final String query;
        private int books, read, missing, errors, found;
        private final ArrayList<Hit> batch=new ArrayList<>();
        private long last;
        private boolean waiting;
        Job(String query){this.query=query;}
        synchronized void resume(){waiting=false;notifyAll();}
        boolean live(){return active==this;}
        void post(String message,Stage stage) {
            if (!live()) return;
            final List<Hit> add=new ArrayList<>(batch); batch.clear();
            last=SystemClock.uptimeMillis();
            root.post(new Runnable(){public void run(){
                if (!live()) return;
                if (!add.isEmpty()) {hits.addAll(add);results.notifyDataSetChanged();}
                status.setText(message);
                more.setVisibility(stage==Stage.NEXT?View.VISIBLE:View.GONE);
                if (stage==Stage.DONE) {active=null;submit.setText("搜索");}
            }});
        }
        String summary(){
            return "已搜 "+books+" 本 · "+read+" 章 · "+found+" 处"
                    +(missing>0?" · "+missing+" 本缓存不全":"")+(errors>0?" · "+errors+" 项无法读取":"");
        }
        void progress() {
            if(SystemClock.uptimeMillis()-last>=180) post("正在搜索 · "+summary(),Stage.SCANNING);
        }
        synchronized void page() throws InterruptedException {
            waiting=true;
            post(summary()+"，可继续查找或缩小范围",Stage.NEXT);
            while(live() && waiting) wait();
        }
        @Override public void run(){
            if (!live()) return;
            Thread.currentThread().setContextClassLoader(loader);
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            try {
                Native n=new Native(loader);
                List<String> shelf=n.urls();
                for(String url:shelf) {
                    if(!live()) return;
                    books++;
                    progress();
                    try {
                        Object b=n.byUrl.invoke(n.books,url);
                        if (b==null) continue;
                        boolean local=(Boolean)n.local.invoke(null,b);
                        Set<?> cached=local?null:(Set<?>)n.cache.invoke(null,b);
                        if (cached!=null && cached.isEmpty()) {missing++;continue;}
                        List<?> chapters=(List<?>)n.chaptersFor.invoke(n.chapters,url);
                        if (chapters==null||chapters.isEmpty()) {missing++;continue;}
                        String name=(String)n.name.invoke(b);
                        Object processor=n.processor.invoke(n.factory,name,n.origin.invoke(b));
                        Object settings=n.settings.invoke(processor);
                        boolean partial=false;
                        for(Object ch:chapters) {
                            if(!live()) return;
                            progress();
                            if(cached!=null && !cached.contains(n.fileName.invoke(ch,"nb"))){partial=true;continue;}
                            try {
                                String raw=(String)n.raw.invoke(null,b,ch);
                                if (raw==null) {partial=true;continue;}
                                if(!live())return;
                                String text=n.text(b,ch,raw,processor,settings,query);
                                read++;
                                if(text==null || !live())continue;
                                int at=text.indexOf(query);
                                if (at<0) continue;
                                int index=(Integer)n.index.invoke(ch);
                                String title=(String)n.title.invoke(ch);
                                while(at>=0 && live()){
                                    // Wait only when there really is another result. An exact
                                    // multiple of 200 must finish without a phantom next page.
                                    if(found>0 && found%200==0) {
                                        page();
                                        if(!live())return;
                                    }
                                    batch.add(new Hit(url,name,title,index,text,at,query.length()));
                                    found++;
                                    if(found==1) post("正在搜索 · "+summary(),Stage.SCANNING);
                                    at=text.indexOf(query,at+query.length());
                                }
                            } catch(ReflectiveOperationException|RuntimeException e){errors++;}
                        }
                        if(partial) missing++;
                    } catch(ReflectiveOperationException|RuntimeException e){errors++;}
                }
                String message=summary();
                if (books==0) message="没有可搜索的书，请先在书架添加或导入文字书。";
                else if (read==0) message=(errors>0?"部分内容无法读取。":"")
                        +"没有已缓存的正文。请导入本地书、先缓存章节，或打开书本使用书内搜索。";
                else if (found==0) message="未找到 · "+message+(missing>0?"。可先缓存更多章节，或使用书内搜索。":"");
                post(message,Stage.DONE);
            } catch(Exception|LinkageError e){
                post("书架搜索暂不可用，请打开书本使用书内搜索。",Stage.DONE);
            }
        }
    }

    /** Shared public shelf filter. Includes local text, excludes transient and private books. */
    static final String BOOKS="SELECT bookUrl FROM books WHERE (type & 1024)=0 AND ((type & 8)!=0 OR "
            +"((type & 256)!=0 AND (type & 100)=0)) AND ([group]=0 OR ([group] & "
            +"(SELECT COALESCE(SUM(groupId),0) FROM book_groups WHERE groupId>0 AND isPrivate=1))=0) "
            +"ORDER BY durChapterTime DESC";
    private static final class Native {
        final SQLiteDatabase db;
        final Object books,chapters,factory,parser,empty;
        final Method byUrl,chaptersFor,name,origin,local,cache,fileName,raw,index,title,processor,settings,
                process,parse,useReplace,volume,display;
        final Field rows,body,rules,adapt,convert,replace;
        final int titleMode;
        Native(ClassLoader l) throws Exception {
            Object room=l.loadClass("yt.b").getMethod("a").invoke(null);
            Object helper=room.getClass().getMethod("g").invoke(room);
            Object support=l.loadClass("oc.a").getMethod("G").invoke(helper);
            db=(SQLiteDatabase)l.loadClass("pc.b").getField("i").get(support);
            if(!db.isOpen()||db.getVersion()!=137)throw new IllegalStateException();
            books=room.getClass().getMethod("A").invoke(room);
            chapters=room.getClass().getMethod("y").invoke(room);
            byUrl=l.loadClass("zt.v0").getMethod("g",String.class);
            chaptersFor=l.loadClass("zt.b0").getMethod("e",String.class);
            Class<?> book=l.loadClass("io.legado.app.data.entities.Book");
            Class<?> chapter=l.loadClass("io.legado.app.data.entities.BookChapter");
            name=book.getMethod("getName");
            origin=book.getMethod("getOrigin");
            useReplace=book.getMethod("getUseReplaceRule",boolean.class);
            fileName=chapter.getMethod("getFileName",String.class);
            index=chapter.getMethod("getIndex");
            title=chapter.getMethod("getTitle");
            volume=chapter.getMethod("isVolume");
            display=chapter.getMethod("getDisplayTitle",List.class,boolean.class,boolean.class,int.class);
            local=l.loadClass("mw.d").getMethod("p",book);
            Class<?> help=l.loadClass("mw.a0");
            cache=help.getMethod("q",book);
            raw=help.getMethod("t",book,chapter);
            Class<?> cp=l.loadClass("mw.o0");
            factory=cp.getField("h").get(null);
            processor=l.loadClass("hk.f").getMethod("g",String.class,String.class);
            settings=cp.getMethod("a");
            process=cp.getMethod("b",book,chapter,String.class,boolean.class,boolean.class,boolean.class,boolean.class);
            rules=cp.getField("c");
            rows=l.loadClass("mw.a").getField("b");
            Class<?> options=l.loadClass("mw.k0");
            adapt=options.getField("b");
            convert=options.getField("a");
            replace=options.getField("c");
            Class<?> semantic=l.loadClass("sv.n"), block=l.loadClass("ew.a");
            parser=semantic.getField("a").get(null);
            empty=block.getField("a").get(null);
            parse=semantic.getMethod("c",semantic,int.class,String.class,l.loadClass("e50.c"),boolean.class,
                    block,Map.class,l.loadClass("sv.u"),int.class);
            body=l.loadClass("sv.h").getField("e");
            Class<?> config=l.loadClass("io.legado.app.help.config.ReadBookConfig");
            titleMode=(Integer)config.getMethod("getTitleMode").invoke(config.getField("INSTANCE").get(null));
        }
        List<String> urls(){
            ArrayList<String> urls=new ArrayList<>();
            try(Cursor c=db.rawQuery(BOOKS,null)){while(c.moveToNext())urls.add(c.getString(0));}
            return urls;
        }
        String text(Object b,Object c,String raw,Object processor,Object options,String query) throws ReflectiveOperationException {
            // Match Legado's SearchContentRepository including replacement rules,
            // paragraph indentation, special styles and title visibility.
            Object lines=rows.get(process.invoke(processor,b,c,raw,false,true,true,true));
            Object model=parse.invoke(null,parser,0,"",lines,adapt.getBoolean(options),empty,null,null,448);
            String visible=(String)body.get(model);
            if(titleMode==2 && !(Boolean)volume.invoke(c) && !((List<?>)lines).isEmpty())
                return matchingText(null,visible,query);
            String header=(String)display.invoke(c,rules.get(processor),
                    useReplace.invoke(b,replace.getBoolean(options)),true,convert.getInt(options));
            return matchingText(header,visible,query);
        }
    }
}
