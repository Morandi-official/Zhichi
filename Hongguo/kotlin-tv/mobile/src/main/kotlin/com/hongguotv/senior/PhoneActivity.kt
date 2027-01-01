// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.app.AlertDialog
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.*
import android.view.*
import android.view.ViewGroup.LayoutParams.*
import android.view.inputmethod.EditorInfo
import android.widget.*
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import com.hongguotv.core.*
import com.hongguotv.nativeapp.ArtworkLoader
import java.util.concurrent.Executors

/** A single phone window. The view hierarchy can change, the playback session does not. */
class PhoneActivity : Activity() {
    private enum class Page { HOME, FIND, HISTORY, FAVORITES, DETAIL, PICK, VIDEO, SETTINGS }
    private enum class IntentAfterLoad { INFO, WATCH }
    private data class Route(val page:Page,var offset:Int=0,var libraryPage:Int=1)
    private val stack=mutableListOf(Route(Page.HOME))
    private val page get()=stack.last().page
    private lateinit var root:FrameLayout
    private lateinit var gallery:ArtworkLoader
    private lateinit var prefs:PhonePrefs
    private lateinit var repo:PhoneRepository
    private lateinit var engine:WatchEngine
    private lateinit var ui:PhoneUi
    private val main=Handler(Looper.getMainLooper())
    private val jobs=Executors.newFixedThreadPool(3)
    private var view:ScrollView?=null
    private var playerLayout:Cinema?=null
    private var settings:PreferencesPage?=null
    private var modal:AlertDialog?=null
    private var searchField:EditText?=null
    private var widthPx=0
    private var heightPx=0
    private var finished=false
    private var homeBusy=false
    private var homeError:String?=null
    private var listBusy=false
    private var listError:String?=null
    private var fetchId=0
    private var detailId=0
    private var detailError:String?=null
    private var pageNo=1
    private var category="全部"
    private var query=""
    private val catalog=CatalogWindow()
    private var lastList:CatalogPage?=null
    private var selectedSeries:Series?=null
    private var detail:Detail?=null
    private var detailsPending=IntentAfterLoad.INFO
    private var chosen=-1
    private var group=0
    private var current=-1
    private var pauseGeneration=0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        WindowCompat.setDecorFitsSystemWindows(window,false)
        prefs=PhonePrefs(this)
        if(prefs.sleepUntil < System.currentTimeMillis())prefs.sleepUntil=0
        gallery=ArtworkLoader(this){filterPromotions()}
        repo=PhoneRepository(this){::engine.isInitialized && engine.canLoad()}
        engine=WatchEngine(this,repo,prefs,::watchChanged,prefs::save){
            prefs.sleepUntil=0
            notifyViewer("定时时间到了，已停止播放")
        }
        val host=FrameLayout(this)
        root=FrameLayout(this)
        host.addView(root,MATCH_PARENT,MATCH_PARENT)
        ViewCompat.setOnApplyWindowInsetsListener(host){v,i->
            val padding=i.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            v.setPadding(padding.left,padding.top,padding.right,padding.bottom)
            i
        }
        root.addOnLayoutChangeListener { _,l,t,r,b,_,_,_,_ ->
            if(r-l>0 && b-t>0 && (r-l!=widthPx || b-t!=heightPx)){
                widthPx=r-l;heightPx=b-t
                refreshAfterResize()
            }
        }
        setContentView(host)
        if(Build.VERSION.SDK_INT>=33)registerBack()
    }
    @androidx.annotation.RequiresApi(33)
    @androidx.annotation.DoNotInline
    private fun registerBack(){
        onBackInvokedDispatcher.registerOnBackInvokedCallback(
            android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT){back()}
    }
    override fun onConfigurationChanged(newConfig:Configuration){
        super.onConfigurationChanged(newConfig)
        refreshAfterResize()
    }
    private val resize=Runnable{
        if(finished || widthPx==0)return@Runnable
        val draft=searchField?.text?.toString()
        val display=settings?.draft?.copy()
        remember()
        draw()
        if(draft!=null && page==Page.FIND)search(draft)
        if(display!=null && page==Page.SETTINGS)settings?.appearance(display){remember();draw()}
    }
    private fun refreshAfterResize(){ main.removeCallbacks(resize);main.post(resize) }
    override fun onResume(){super.onResume();engine.foreground()}
    override fun onPause(){pauseGeneration++;engine.background();super.onPause()}
    override fun onTrimMemory(level:Int){super.onTrimMemory(level);if(::gallery.isInitialized)gallery.trimMemory(level)}
    override fun onDestroy(){
        finished=true
        modal?.dismiss();settings?.dismiss();playerLayout?.dispose()
        engine.release();repo.close();gallery.close();jobs.shutdownNow()
        main.removeCallbacksAndMessages(null)
        super.onDestroy()
    }
    // Android 13+ uses registerBack() in onCreate. Older versions still require this callback.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Deprecated("For Android 12 and earlier")
    override fun onBackPressed(){back()}
    private fun remember(){view?.let{stack.last().offset=it.scrollY}}
    private fun push(p:Page){remember();stack.add(Route(p));if(p==Page.FIND)ensurePage() else draw()}
    private fun pop(){
        if(stack.size>1)stack.removeAt(stack.lastIndex)
        draw()
    }
    private fun back(){
        when(page){
            Page.HOME->finish()
            Page.PICK->{
                val resume=stack[stack.lastIndex-1].page==Page.VIDEO
                pop()
                if(resume)engine.cancelPicker()
            }
            Page.VIDEO->{
                if(engine.state in listOf(WatchState.ASK_DATA,WatchState.OFFLINE)){engine.waitWifi();return}
                exitPlayer(false)
            }
            Page.DETAIL->{detailId++;pop()}
            else->pop()
        }
    }
    private fun exitPlayer(home:Boolean){
        engine.leave()
        requestedOrientation=ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
        if(home)while(stack.size>1)stack.removeAt(stack.lastIndex) else stack.removeAt(stack.lastIndex)
        draw()
    }
    private fun notifyViewer(s:String){if(!finished)Toast.makeText(this,s,Toast.LENGTH_SHORT).show()}
    private fun watchChanged(){
        if(finished)return
        main.removeCallbacks(syncControls);main.post(syncControls)
    }
    private val syncControls=Runnable{
        if(finished)return@Runnable
        val active=page==Page.VIDEO && (engine.playing || engine.state==WatchState.COUNTDOWN)
        if(active)window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        playerLayout?.update()
    }
    @Suppress("DEPRECATION")
    private fun updateSystemBars(light:Boolean) {
        // Android 15+ draws our background under the system bars. Before that, pair each
        // bar with the app colour only on versions that can also switch its icon contrast.
        if(Build.VERSION.SDK_INT in 23..34)window.statusBarColor=ui.bg
        if(Build.VERSION.SDK_INT in 26..34)window.navigationBarColor=ui.bg
        val bars=WindowCompat.getInsetsController(window,window.decorView)
        bars.isAppearanceLightStatusBars=light
        bars.isAppearanceLightNavigationBars=light
    }
    private fun draw(){
        if(finished || widthPx==0 || heightPx==0)return
        val video=page==Page.VIDEO
        val density=resources.displayMetrics.density
        ui=PhoneUi(this,(widthPx/density).toInt(),(heightPx/density).toInt(),prefs,gallery,video)
        settings?.dismiss();settings=null
        modal?.dismiss();modal=null;searchField=null
        if(video)playerLayout?.let {
            it.resize(ui)
            syncControls.run()
            return
        }
        playerLayout?.dispose();playerLayout=null;view=null
        root.removeAllViews()
        root.setBackgroundColor(ui.bg)
        val container=root.parent as View
        container.setBackgroundColor(ui.bg)
        updateSystemBars(prefs.light && !video)
        if(video){
            val layout=Cinema(ui,engine,prefs,::back,{exitPlayer(true)},{
                engine.suspendForPicker()
                openPicker(engine.detail!!,engine.index)
            },{
                requestedOrientation=if(ui.land) ActivityInfo.SCREEN_ORIENTATION_PORTRAIT else ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            })
            playerLayout=layout
            root.addView(layout.root,MATCH_PARENT,MATCH_PARENT)
            syncControls.run()
            return
        }
        window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        val browse=Browse(ui)
        val content=when(page){
            Page.HOME->{
                val resume=prefs.history.firstOrNull{!it.finished}
                // Defer the first catalog request until there is no unfinished drama to resume.
                if(resume==null && lastList==null && !homeBusy && homeError==null)loadHome(redraw=false)
                browse.home(resume,if(resume==null) (lastList?.items?.firstOrNull() ?: prefs.pick) else null,homeBusy,homeError,
                    ::resumeSeries,::info,{push(Page.FIND)},{push(Page.HISTORY)},{push(Page.SETTINGS)},{loadHome()})
            }
            Page.FIND->{
                val slice=catalog.slice(pageNo)
                browse.find(slice.items,category,query,pageNo,slice.hasMore,listBusy,listError,::back,
                    {search(query)},{newList(it,"")},::info,{pageNo=it;stack.last().offset=0;ensurePage()},::ensurePage)
            }
            Page.HISTORY,Page.FAVORITES->browse.collection(if(page==Page.HISTORY)prefs.history.map{it.series} else prefs.favorites,
                page==Page.FAVORITES,prefs.history.associateBy{it.series.id},::back,::info,::resumeSeries,
                stack.last().libraryPage){number->
                    stack.last().apply { libraryPage=number;offset=0 }
                    draw()
                }
            Page.DETAIL->browse.details(selectedSeries!!,detail,prefs.record(selectedSeries!!),detailError,
                ::back,{detail?.let{begin(it)}},{detail?.let{openPicker(it,prefs.record(it.series)?.resolve(it)?:-1)}},
                {loadDetail(selectedSeries!!,detailsPending,false)})
            Page.PICK->Episodes(ui).render(detail!!,current,chosen,group,{chosen=it},
                {group=it;chosen=-1;stack.last().offset=0;draw()},{if(chosen in detail!!.episodes.indices)begin(detail!!,chosen)},::back)
            Page.SETTINGS->PreferencesPage(ui,prefs).also{settings=it}.render(::back,{push(Page.FAVORITES)}){remember();draw()}
            else->error("invalid page")
        }
        val offset=stack.last().offset
        val scroll=ScrollView(this).also{view=it}
        scroll.isFillViewport=true
        scroll.addView(content,MATCH_PARENT,WRAP_CONTENT)
        root.addView(scroll,MATCH_PARENT,MATCH_PARENT)
        if(offset>0)scroll.post{scroll.scrollTo(0,offset)}
    }

    private fun info(s:Series)=loadDetail(s,IntentAfterLoad.INFO)
    private fun resumeSeries(s:Series)=loadDetail(s,IntentAfterLoad.WATCH)
    private fun loadDetail(s:Series,intent:IntentAfterLoad,add:Boolean=true){
        detailsPending=intent
        selectedSeries=s;detail=null;detailError=null
        val id=++detailId
        val startGeneration=pauseGeneration
        if(add)push(Page.DETAIL) else draw()
        runAsync({repo.detail(s)}){result->
            if(id!=detailId || page!=Page.DETAIL)return@runAsync
            val loaded=result.getOrNull()
            if(loaded==null || loaded.episodes.isEmpty()){
                detailError=result.exceptionOrNull().viewerMessage("剧集");draw();return@runAsync
            }
            detail=loaded
            // Locking the screen or answering a call cancels the pending request to play aloud.
            if(intent==IntentAfterLoad.WATCH && startGeneration!=pauseGeneration){
                detailsPending=IntentAfterLoad.INFO
                draw()
                return@runAsync
            }
            if(intent!=IntentAfterLoad.INFO){stack.removeAt(stack.lastIndex);view=null}
            when(intent){
                IntentAfterLoad.INFO->draw()
                IntentAfterLoad.WATCH->begin(loaded)
            }
        }
    }
    private fun openPicker(d:Detail,index:Int){
        detail=d;current=index;chosen=index.coerceAtLeast(0);group=chosen/8
        push(Page.PICK)
    }
    private fun begin(d:Detail,explicit:Int?=null){
        val r=prefs.record(d.series)?.takeUnless{it.finished}
        val index=explicit ?: r?.resolve(d) ?: 0
        val pos=if(r!=null && index==r.resolve(d))r.position else 0L
        if(page==Page.PICK){stack.removeAt(stack.lastIndex);view=null}
        if(engine.detail==null && prefs.sleepUntil in 1L..System.currentTimeMillis())prefs.sleepUntil=0
        engine.start(d,index,pos)
        if(page!=Page.VIDEO)push(Page.VIDEO) else draw()
    }
    private fun popup(title:String,body:View,no:String,yes:String,ok:()->Unit){
        modal?.dismiss()
        val layout=LinearLayout(this).apply{
            orientation=LinearLayout.VERTICAL;setPadding(ui.dp(18),ui.dp(22),ui.dp(18),ui.dp(20))
            setBackgroundColor(ui.bg)
            addView(ui.label(title,24,true),MATCH_PARENT,WRAP_CONTENT)
        }
        fun add(v:View){layout.addView(v,LinearLayout.LayoutParams(MATCH_PARENT,WRAP_CONTENT).apply{topMargin=ui.dp(14)})}
        add(body)
        val dialog=AlertDialog.Builder(this).setView(ScrollView(this).apply{addView(layout)}).create()
        val confirm=ui.button(yes,primary=true){dialog.dismiss();ok()}
        val cancel=ui.button(no){dialog.dismiss()}
        add(confirm);add(cancel)
        modal=dialog
        dialog.setOnDismissListener{
            if(modal===dialog){
                val refresh=searchField!=null && page==Page.FIND
                searchField=null;modal=null
                if(refresh && !finished)draw()
            }
        }
        dialog.show()
    }
    private fun search(draft:String){
        val input=EditText(this).apply{
            setSingleLine(true);setText(draft);setSelection(draft.length);setTextColor(ui.textColor)
            hint="请输入剧名";setHintTextColor(ui.muted);minHeight=ui.dp(56)
            setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP,21f*ui.scale)
            ui.applyWeight(this,false)
            imeOptions=EditorInfo.IME_ACTION_SEARCH
            filters=arrayOf(android.text.InputFilter.LengthFilter(80))
        }
        fun send(){
            val q=input.text.toString().trim()
            if(q.isNotEmpty())newList("全部",q) else notifyViewer("请先输入剧名")
        }
        popup("搜剧名",input,"取消","搜索",::send);searchField=input
        input.setOnEditorActionListener{_,action,_->
            if(action==EditorInfo.IME_ACTION_SEARCH){modal?.dismiss();send();true}else false
        }
        input.requestFocus()
        modal?.window?.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE or WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
    }
    private fun loadHome(redraw:Boolean=true){
        if(homeBusy)return
        homeBusy=true;homeError=null
        if(redraw && page==Page.HOME)draw()
        runAsync({repo.list("全部","",1)}){result->
            homeBusy=false
            val first=result.getOrNull()
            if(first!=null && first.items.isNotEmpty()){
                prefs.pick=first.items.first()
                lastList=first
                if(category=="全部" && query.isEmpty() && catalog.pages==0 && !listBusy)catalog.append(first)
            }else homeError=result.exceptionOrNull().viewerMessage("推荐剧")
            if(page==Page.HOME){remember();draw()}
        }
    }
    private fun newList(type:String,term:String){
        fetchId++;listBusy=false;category=type;query=term;pageNo=1;catalog.reset()
        if(query.isEmpty() && category=="全部")lastList?.let{catalog.append(it)}
        stack.last().offset=0
        ensurePage()
    }
    private fun ensurePage(){
        if(listBusy){if(searchField==null)draw();return}
        listError=null
        if(!catalog.needs(pageNo)){draw();return}
        val token=++fetchId
        val type=category;val term=query;val next=catalog.pages+1
        listBusy=true;if(searchField==null)draw()
        runAsync({repo.list(type,term,next)}){result->
            if(token!=fetchId)return@runAsync
            listBusy=false
            val value=result.getOrNull()
            if(value==null)listError=result.exceptionOrNull().viewerMessage("剧单")
            else {
                if(type=="全部" && term.isEmpty() && next==1)lastList=value
                catalog.append(value)
                if(!catalog.needs(pageNo) && catalog.slice(pageNo).items.isEmpty() && pageNo>1)pageNo--
            }
            if(page==Page.FIND){
                if(value!=null && catalog.needs(pageNo))ensurePage()
                else if(searchField==null)draw()
            }
        }
    }
    private fun <T> runAsync(job:()->T,done:(Result<T>)->Unit){
        jobs.execute{
            val result=runCatching(job)
            main.post{if(!finished)done(result)}
        }
    }
}

/** Translate server pages of variable size into stable four-card phone pages. */
class CatalogWindow {
    var pages=0
        private set
    private val items=linkedMapOf<String,Series>()
    private var more=true
    fun reset(){pages=0;items.clear();more=true}
    fun append(page:CatalogPage){
        val count=items.size
        page.items.forEach{items[it.id]=it}
        pages++
        more=page.hasMore && items.size>count && pages<100
    }
    fun needs(number:Int)=more && items.size < number*4
    // Avoid copying the rest of a long catalog just to return four cards.
    fun slice(number:Int):CatalogPage{
        val from=(number-1).coerceAtLeast(0)*4
        val rows=items.values.asSequence().drop(from).take(4).toList()
        return CatalogPage(rows,more || items.size>from+4)
    }
}
