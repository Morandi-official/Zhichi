// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.content.res.ColorStateList
import android.graphics.*
import android.graphics.drawable.*
import android.util.TypedValue
import android.view.Gravity
import android.widget.*
import android.view.ViewGroup.LayoutParams.*
import androidx.core.graphics.PathParser
import com.hongguotv.core.Series
import com.hongguotv.nativeapp.ArtworkLoader
import kotlin.math.roundToInt
import java.util.Locale

/** Sizes use density-independent units and follow both the system and the in-app font scale. */
class PhoneUi(val ctx: Activity, val w: Int, val h: Int, prefs: PhonePrefs,
              private val images: ArtworkLoader, cinema:Boolean = false) {
    val land = w > h
    private val density = ctx.resources.displayMetrics.density
    private val light = !cinema && prefs.light
    val scale = ctx.resources.configuration.fontScale * floatArrayOf(.9f,1f,1.15f,1.3f)[prefs.font]
    private fun tint(night:Int,day:Int) = (if(light) day else night) or Color.BLACK
    val bg = tint(0x0D1521,0xF8F5EC)
    val panel = tint(0x192738,0xFFFFFF)
    val surface = tint(0x243448,0xF4EDDE)
    val edge = tint(0x536880,0xADA495)
    val textColor = tint(0xFAFCFF,0x1B262F)
    val muted = tint(0xCEDAE9,0x495563)
    val accent = tint(0xFFCF69,0x8F3617)
    val onAccent = tint(0x201A0D,0xFFFFFF)
    fun dp(n:Int) = (n * density).roundToInt()
    fun clock(ms:Long):String {
        val t=ms.coerceAtLeast(0)/1000
        return if (t>=3600) String.format(Locale.ROOT,"%d:%02d:%02d",t/3600,t/60%60,t%60)
        else String.format(Locale.ROOT,"%02d:%02d",t/60,t%60)
    }
    fun shape(color:Int,radius:Int=16,stroke:Int=0)=GradientDrawable().apply {
        setColor(color); cornerRadius=dp(radius).toFloat()
        if (stroke!=0) setStroke(dp(1).coerceAtLeast(1),stroke)
    }
    fun label(s:String,size:Int=19,bold:Boolean=false,color:Int=textColor)=TextView(ctx).apply{
        text=s;setTextColor(color);setTextSize(TypedValue.COMPLEX_UNIT_DIP,size*scale)
        isSingleLine=false;includeFontPadding=false
        setLineSpacing(0f,1.07f)
        if(bold) setTypeface(Typeface.DEFAULT,Typeface.BOLD)
    }
    fun button(s:String,icon:String="",primary:Boolean=false,size:Int=20,click:()->Unit):TextView {
        val fg=if (primary) onAccent else textColor
        return label(s,size,true,fg).apply{
            gravity=Gravity.CENTER
            minHeight=dp(56); minWidth=dp(56)
            setPadding(dp(8),dp(10),dp(8),dp(10))
            background=RippleDrawable(ColorStateList.valueOf((fg and 0xFFFFFF) or 0x36000000),
                if(primary) shape(accent,15) else shape(surface,15,edge),null)
            if(icon.isNotBlank()){
                compoundDrawablePadding=dp(6)
                setCompoundDrawables(this@PhoneUi.icon(icon,size+2,fg),null,null,null)
            }
            isFocusable=true
            accessibilityDelegate=object:android.view.View.AccessibilityDelegate(){
                override fun onInitializeAccessibilityNodeInfo(v:android.view.View,i:android.view.accessibility.AccessibilityNodeInfo){
                    super.onInitializeAccessibilityNodeInfo(v,i);i.className=Button::class.java.name
                }
            }
            setOnClickListener{click()}
        }
    }
    fun header(title:String,back:()->Unit,action:String="",act:()->Unit={},backLabel:String="返回"):android.view.View {
        val row=LinearLayout(ctx).apply{gravity=Gravity.CENTER_VERTICAL;isBaselineAligned=false}
        val nav=button(backLabel,"left",size=19,click=back)
        nav.background=RippleDrawable(ColorStateList.valueOf(0x44888888),null,shape(textColor))
        nav.setPadding(0,dp(8),dp(3),dp(8));nav.gravity=Gravity.START or Gravity.CENTER_VERTICAL
        val head=label(title,24,true).apply{gravity=Gravity.CENTER}
        val end=if(action.isEmpty()) Space(ctx) else button(action,size=19,click=act).apply{
            setTextColor(accent);setPadding(dp(2),dp(8),dp(3),dp(8));gravity=Gravity.END or Gravity.CENTER_VERTICAL
            background=RippleDrawable(ColorStateList.valueOf(0x44888888),null,shape(textColor))
        }
        if(w < 288*scale+42){
            row.addView(nav,LinearLayout.LayoutParams(0,WRAP_CONTENT,1f));row.addView(end,LinearLayout.LayoutParams(0,WRAP_CONTENT,1f))
            return LinearLayout(ctx).apply {
                orientation=LinearLayout.VERTICAL;addView(row,MATCH_PARENT,WRAP_CONTENT)
                addView(head,MATCH_PARENT,WRAP_CONTENT);head.setPadding(0,dp(4),0,dp(13))
            }
        }
        val side=dp((78*scale).roundToInt())
        row.addView(nav,side,WRAP_CONTENT);row.addView(head,LinearLayout.LayoutParams(0,WRAP_CONTENT,1f));row.addView(end,side,WRAP_CONTENT)
        row.minimumHeight=dp(60)
        return row
    }
    fun cover(series:Series,radius:Int=16) = ImageView(ctx).apply{
        scaleType=ImageView.ScaleType.CENTER_CROP
        background=shape(surface,radius);clipToOutline=true
        importantForAccessibility=android.view.View.IMPORTANT_FOR_ACCESSIBILITY_NO
        if(series.cover.isNotBlank())images.load(this,series.cover)
    }
    fun icon(name:String,size:Int,color:Int):Drawable {
        val n=dp(size)
        if(name=="logo")return ctx.getDrawable(R.drawable.launcher)!!.mutate().apply{setBounds(0,0,n,n)}
        val data=when(name){
            "search"->"M17 10 A7 7 0 1 1 3 10 A7 7 0 1 1 17 10 M15 15 L22 22"
            "heart"->"M12 21C8 18 2 14 2 8C2 2 9 1 12 6C15 1 22 2 22 8C22 14 16 18 12 21Z"
            "play"->"M6 3L21 12L6 21Z"
            "pause"->"M5 3H10V21H5ZM14 3H19V21H14Z"
            "next"->"M3 3L17 12L3 21ZM18 3H21V21H18Z"
            "check"->"M3 12L9 18L21 5"
            "left"->"M15 4L7 12L15 20"
            "chev"->"M9 4L17 12L9 20"
            "arr"->"M2 12H22M14 4L22 12L14 20"
            "hist"->"M2 5V10H7M2 10A10 10 0 1 1 4 18M12 6V12L16 15"
            "clock"->"M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M12 6V12L16 15"
            "home"->"M2 10L12 2L22 10M4 9V21H10V14H14V21H20V9"
            "cog"->"M10 2H14L15 5L18 6L21 6L23 10L20 12L21 15L21 18L18 21L15 19L13 22H10L9 19L6 18L3 18L1 14L4 12L3 9L3 6L6 4L9 5ZM16 12A4 4 0 1 1 8 12A4 4 0 1 1 16 12"
            "vertical"->"M5 2H19V22H5ZM10 18H14"
            "horizontal"->"M2 5H22V19H2ZM18 10V14"
            "back"->"M8 3L2 9L8 15M2 9H15C24 9 24 21 15 21H9"
            else->"M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H21V21H14Z"
        }
        val path=PathParser.createPathFromPathData(data)!!
        val paint=Paint(Paint.ANTI_ALIAS_FLAG).apply{
            this.color=color;strokeWidth=2f;strokeJoin=Paint.Join.ROUND;strokeCap=Paint.Cap.ROUND
            style=if(name in setOf("play","pause","next"))Paint.Style.FILL else Paint.Style.STROKE
        }
        return object:Drawable(){
            override fun getIntrinsicWidth()=n
            override fun getIntrinsicHeight()=n
            override fun draw(canvas:Canvas){
                canvas.save();canvas.translate(bounds.left.toFloat(),bounds.top.toFloat())
                canvas.scale(bounds.width()/24f,bounds.height()/24f)
                canvas.drawPath(path,paint);canvas.restore()
            }
            override fun setAlpha(alpha:Int){paint.alpha=alpha}
            override fun setColorFilter(filter:ColorFilter?){paint.colorFilter=filter}
            @Deprecated("Legacy Android") override fun getOpacity()=PixelFormat.TRANSLUCENT
        }.apply{setBounds(0,0,n,n)}
    }
}
