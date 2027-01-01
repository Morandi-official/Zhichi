// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.Rect
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.TypedValue
import android.view.*
import android.view.ViewGroup.LayoutParams.*
import android.widget.*
import androidx.media3.common.Player
import androidx.media3.common.VideoSize
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView

/** The video surface lives for the whole screen. Updating the controls never starts a new stream. */
@androidx.annotation.OptIn(UnstableApi::class)
class Cinema(
    private var ui:PhoneUi,private val engine:WatchEngine,private val prefs:PhonePrefs,
    private val back:()->Unit,private val home:()->Unit,private val picker:()->Unit,
    private val rotate:()->Unit
) {
    private val ctx=ui.ctx
    val root=FrameLayout(ctx).apply{setBackgroundColor(Color.BLACK)}
    // Composite the video within the activity window. A separate SurfaceView can
    // stall Android 9's SurfaceControl when rotating a paused video.
    private val canvas=(LayoutInflater.from(ctx).inflate(R.layout.phone_player, root, false) as PlayerView).apply{
        useController=false
        resizeMode=AspectRatioFrameLayout.RESIZE_MODE_FIT
        setKeepContentOnPlayerReset(true)
        player=engine.player
    }
    private val touch=View(ctx).apply{
        setOnClickListener{
            if(inPlayback && toggle!=null){
                hidden=!hidden
                presentControls()
            }
        }
    }
    private val info=FrameLayout(ctx)
    private val handler=Handler(Looper.getMainLooper())
    private var hidden=false
    private var closed=false
    private var oldState:WatchState?=null
    private var previousIndex=-1
    private var bar:ProgressBar?=null
    private var time:TextView?=null
    private var notice:TextView?=null
    private var lastPlaying=false
    private var toggle:TextView?=null
    private var statusLabel:TextView?=null
    private var displayedSecond=-1L
    private var durationSecond=-1L
    private var lengthLabel="--:--"
    private val visibleBounds=Rect()
    private var sidePanels=false
    private val inPlayback get()=engine.state==WatchState.READY || engine.state==WatchState.LOADING
    private val listener=object:Player.Listener{
        override fun onVideoSizeChanged(videoSize:VideoSize){
            // A change in resolution alone does not change the controls.
            if(!closed && toggle!=null && ui.land && ui.w>=530 &&
                sidePanels!=(videoSize.width<=videoSize.height))render()
        }
    }
    private val hide=Runnable{
        if(!closed && engine.playing && engine.state==WatchState.READY){hidden=true;presentControls()}
    }
    init{
        root.addView(canvas,MATCH_PARENT,MATCH_PARENT)
        root.addView(touch,MATCH_PARENT,MATCH_PARENT)
        root.addView(info,MATCH_PARENT,MATCH_PARENT)
        engine.player.addListener(listener)
    }
    /** Keep the attached video surface, including the last paused frame. */
    fun resize(next:PhoneUi){
        if(closed)return
        ui=next
        render()
    }
    fun dispose(){
        if(closed)return
        closed=true
        handler.removeCallbacksAndMessages(null)
        engine.player.removeListener(listener)
        engine.progressListener=null
        canvas.player=null
    }
    private fun updateTime(){
        val label=time?:return
        val duration=engine.duration
        val position=engine.position
        val second=position/1000
        val length=if(duration>0)duration/1000 else -1L
        if(second!=displayedSecond || durationSecond!=length){
            if(durationSecond!=length){
                durationSecond=length
                lengthLabel=if(duration>0)ui.clock(duration) else "--:--"
            }
            displayedSecond=second
            label.text=ui.ctx.getString(R.string.player_progress,ui.clock(position),lengthLabel)
        }
        val progress=if(duration<=0)0 else (position*1000/duration).toInt().coerceIn(0,1000)
        bar?.let { if(it.progress!=progress)it.progress=progress }
    }
    fun update(){
        if(closed)return
        if(engine.state==oldState && engine.index==previousIndex && engine.playing==lastPlaying){
            // A duration can become available while a paused stream finishes preparing.
            if(!hidden && inPlayback)updateTime()
            if(engine.state!=WatchState.OFFLINE)notice?.let{
                if(it.text!=engine.message)it.text=engine.message
            }
            return
        }
        val sameEpisode=previousIndex==engine.index
        if(!engine.playing || !sameEpisode || !inPlayback)hidden=false
        previousIndex=engine.index;oldState=engine.state;lastPlaying=engine.playing
        // Keep the controls, accessibility focus and scroll offset across buffering and pause.
        if(sameEpisode && inPlayback && toggle!=null){
            statusLabel?.text=statusText()
            toggle?.let{ key ->
                val text=playText()
                if(key.text!=text){
                    key.text=text
                    val fg=ui.onAccent
                    key.setCompoundDrawables(ui.icon(playIcon(),23,fg),null,null,null)
                }
            }
            presentControls()
        }else render()
    }
    private fun col()=LinearLayout(ctx).apply{orientation=LinearLayout.VERTICAL}
    private fun row()=LinearLayout(ctx).apply{
        gravity=Gravity.CENTER_VERTICAL;isBaselineAligned=false
    }
    private fun LinearLayout.put(v:View,top:Int=0,left:Int=0,weight:Float=0f){
        addView(v,LinearLayout.LayoutParams(if(weight==0f)MATCH_PARENT else 0,WRAP_CONTENT,weight).apply{
            setMargins(ui.dp(left),ui.dp(top),0,0)
        })
    }
    private fun frame(v:View,x:Int,y:Int,w:Int,h:Int){
        info.addView(v,FrameLayout.LayoutParams(ui.dp(w),ui.dp(h)).apply{
            leftMargin=ui.dp(x);topMargin=ui.dp(y)
        })
    }
    private fun placeVideo(x:Int,y:Int,w:Int,h:Int){
        visibleBounds.set(x,y,x+w,y+h)
    }
    private fun layoutVideo(full:Boolean){
        val x=if(full)0 else ui.dp(visibleBounds.left)
        val y=if(full)0 else ui.dp(visibleBounds.top)
        val w=ui.dp(if(full)ui.w else visibleBounds.width())
        val h=ui.dp(if(full)ui.h else visibleBounds.height())
        val old=canvas.layoutParams as FrameLayout.LayoutParams
        if(old.leftMargin==x && old.topMargin==y && old.width==w && old.height==h)return
        val lp=FrameLayout.LayoutParams(w,h).apply{leftMargin=x;topMargin=y}
        canvas.layoutParams=lp;touch.layoutParams=FrameLayout.LayoutParams(lp)
    }
    private fun presentControls(){
        handler.removeCallbacks(hide)
        info.visibility=if(hidden)View.GONE else View.VISIBLE
        touch.contentDescription=if(hidden)"显示播放按钮" else "隐藏播放按钮"
        layoutVideo(hidden)
        val active=!hidden && engine.playing && engine.state==WatchState.READY
        engine.progressListener=if(active) ::updateTime else null
        if(!hidden)updateTime()
        if(active && !prefs.sticky)handler.postDelayed(hide,7000)
    }
    private fun panel(content:View,x:Int,y:Int,w:Int,h:Int){
        // Keep every control reachable even at large system text sizes.
        val wrap=LinearLayout(ctx).apply{
            gravity=Gravity.CENTER_VERTICAL;minimumHeight=ui.dp(h)
            addView(content,MATCH_PARENT,WRAP_CONTENT)
        }
        frame(ScrollView(ctx).apply{addView(wrap,MATCH_PARENT,WRAP_CONTENT)},x,y,w,h)
    }
    // Keep the entire button label in the narrow side panel. Pre-26 devices
    // use the scrollable, wrapping fallback when the font is very large.
    private fun TextView.fitLine(minimum:Int=15)=apply{
        if(Build.VERSION.SDK_INT>=26){
            val limit=(textSize/resources.displayMetrics.density).toInt().coerceAtLeast(minimum+1)
            setSingleLine(true)
            setHorizontallyScrolling(false)
            setAutoSizeTextTypeUniformWithConfiguration(minimum,limit,1,TypedValue.COMPLEX_UNIT_DIP)
        }
    }
    private fun orient()=ui.button(if(ui.land)"竖屏看" else "横屏看",
        if(ui.land)"vertical" else "horizontal",false,18,rotate).fitLine()
    private fun backButton()=ui.button("返回","left",size=18,click=back).fitLine()
    private fun title()=ui.label(engine.detail?.series?.title.orEmpty(),21,true).apply{
        maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END
    }
    private fun episode()=ui.label("第 ${engine.index+1} 集",19,true,ui.muted).fitLine(14)
    private fun statusText()=when{
        engine.state==WatchState.LOADING->"正在加载…"
        engine.playing->"正在播放"
        else->"已暂停"
    }
    private fun status()=ui.label(statusText(),18,true,ui.accent).fitLine(14).also{statusLabel=it}
    private fun LinearLayout.progress(){
        time=ui.label("",16,true,ui.muted).fitLine(13)
        bar=ProgressBar(ctx,null,android.R.attr.progressBarStyleHorizontal).apply{
            max=1000;progressTintList=ColorStateList.valueOf(ui.accent)
            progressBackgroundTintList=ColorStateList.valueOf(ui.edge)
            importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_NO
        }
        put(time!!,6);put(bar!!,2)
    }
    private fun playText()=if(engine.playing)"暂停" else "继续播放"
    private fun playIcon()=if(engine.playing)"pause" else "play"
    private fun playButton()=ui.button(playText(),playIcon(),true,21){
        if(lastPlaying)engine.pause() else engine.play()
    }.fitLine().also{toggle=it}
    private fun nextButton()=ui.button("下一集",size=19,click=engine::next).fitLine()
    private fun chooseButton()=ui.button("选集",size=19,click=picker).fitLine()
    private val more get()=engine.index<(engine.detail?.episodes?.lastIndex?:-1)
    private fun LinearLayout.actions(single:Boolean=false){
        val compact=single && ui.w>=370*ui.scale
        if(!compact)put(playButton(),9)
        put(row().apply{
            if(compact)put(playButton(),weight=1.9f)
            put(chooseButton(),left=if(compact)12 else 0,weight=1f)
            if(more)put(nextButton(),left=if(sidePanels)6 else 12,weight=1.1f)
        },12)
    }
    private fun header()=row().apply{
        put(backButton(),weight=1f)
        put(orient(),left=12,weight=1.36f)
    }
    private fun render(){
        if(closed)return
        handler.removeCallbacks(hide)
        info.removeAllViews()
        info.setBackgroundColor(Color.TRANSPARENT)
        bar=null;time=null;notice=null;toggle=null;statusLabel=null
        displayedSecond=-1L
        val w=ui.w;val h=ui.h;val a=ui.scale.coerceAtLeast(1f)
        if(!inPlayback){
            engine.progressListener=null
            touch.visibility=View.GONE
            info.visibility=View.VISIBLE
            layoutVideo(true)
            showMessage()
            return
        }
        touch.visibility=View.VISIBLE
        val video=engine.player.videoSize
        sidePanels=ui.land && w>=530 && video.width<=video.height
        when {
            !ui.land ->{
                val top=(70*a).toInt().coerceAtMost(h/4)
                val btm=((if(w>=370*a)183 else 256)*a).toInt().coerceAtMost(h/2)
                placeVideo(0,top,w,(h-top-btm).coerceAtLeast(1))
                panel(header(),16,0,w-32,top)
                val controls=col().apply {
                    put(row().apply{put(title(),weight=1.8f);put(episode(),left=6,weight=1f);put(status(),left=5,weight=1.05f)})
                    progress();actions(true)
                    if(btm>=246*a || w>=370*a)put(ui.label("轻点画面可收起或显示按钮",16,false,ui.muted).apply{gravity=Gravity.CENTER},9)
                }
                panel(controls,14,h-btm,w-28,btm)
            }
            sidePanels ->{
                val width=(h*9/16).coerceAtMost(w-360)
                val side=(w-width)/2
                placeVideo(side,0,width,h)
                val left=col().apply{
                    put(backButton());put(title(),16);put(episode(),8);put(status(),8);put(orient(),16)
                }
                val right=col().apply{
                    progress();actions()
                    if(h>=260*a)put(ui.label("轻点画面收起按钮",16,false,ui.muted).apply{gravity=Gravity.CENTER},14)
                }
                panel(left,14,0,side-28,h);panel(right,side+width+14,0,side-28,h)
            }
            else->{
                val side=(259*a).toInt().coerceAtMost(w/2)
                placeVideo(0,0,w-side,h)
                val controls=col().apply{
                    put(header());put(title(),7);put(episode(),4);progress();actions()
                }
                panel(controls,w-side+6,0,side-18,h)
            }
        }
        presentControls()
    }
    private fun showMessage(){
        val d=engine.detail?:return
        val data=engine.state==WatchState.ASK_DATA
        val card=col().apply{
            setPadding(ui.dp(16),ui.dp(19),ui.dp(16),ui.dp(19))
            background=ui.shape(ui.panel,22,ui.edge)
            val heading=when(engine.state){
                WatchState.ASK_DATA -> "要用手机流量吗？"
                WatchState.OFFLINE -> "网络断开了"
                WatchState.WAITING -> "请稍等"
                WatchState.ERROR -> "暂时看不了"
                WatchState.COUNTDOWN -> "这一集已看完"
                else-> if(more)"本集已看完" else "本季已看完"
            }
            put(ui.label(heading,24,true).apply{gravity=Gravity.CENTER})
            put(ui.label(d.series.title+"  ·  第 "+(engine.index+1)+" 集  "+ui.clock(engine.position),18,true,ui.muted).apply{
                gravity=Gravity.CENTER;maxLines=2;ellipsize=android.text.TextUtils.TruncateAt.END
            },10)
            if(engine.state!=WatchState.ENDED){
                notice=ui.label(if(engine.state==WatchState.OFFLINE)"连上网后，可以从这里继续看。" else engine.message,18).apply{gravity=Gravity.CENTER}
                put(notice!!,13)
            }
            fun pair(first:View,second:View){
                if(ui.land && ui.w>470*ui.scale){
                    put(row().apply{put(first,weight=1f);put(second,left=12,weight=1f)},15)
                }else{put(first,14);put(second,12)}
            }
            val leave=ui.button("返回",size=19,click=back)
            val goHome=ui.button("回首页","home",click=home)
            when(engine.state){
                WatchState.ASK_DATA,WatchState.OFFLINE->pair(
                    ui.button(if(data)"等无线网络" else "继续等",primary=true,click=engine::waitWifi),
                    if(data)ui.button("仅本次用流量",click=engine::allowData) else goHome)
                WatchState.WAITING ->pair(ui.button("重新检查",primary=true,click=engine::retry),goHome)
                WatchState.ERROR->{
                    pair(ui.button("再试一次",primary=true,click=engine::retry),chooseButton())
                    put(leave,12)
                }
                WatchState.COUNTDOWN->pair(ui.button("停止连播",primary=true,click=engine::stopAutoplay),nextButton())
                else->{
                    pair(if(more)nextButton() else ui.button("重新播放","play",true,click=engine::play),chooseButton())
                    put(leave,12)
                }
            }
        }
        info.setBackgroundColor(0xAC07101C.toInt())
        val space=((ui.w-590)/2).coerceAtLeast(14)
        panel(card,space,8,ui.w-2*space,ui.h-16)
    }
}
