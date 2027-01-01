// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.content.Context
import android.graphics.Paint
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.ImageView
import android.widget.TextView
import com.hongguotv.core.Detail
import com.hongguotv.core.Series
import com.hongguotv.nativeapp.ArtworkLoader
import org.json.JSONArray
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowDialog
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rCN-mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class DisplayCheck {
    private val sizes = listOf(320 to 540, 540 to 320, 360 to 720, 720 to 360)
    private val series = Series("10", "桂花巷里")
    private val record = WatchRecord(series, 2, 11_000, 160_000, false)
    private val detail = Detail(series, (1..8).map(Int::toString))

    private fun View.tree(): List<View> = listOf(this) + if (this is ViewGroup)
        (0 until childCount).flatMap { getChildAt(it).tree() } else emptyList()

    private fun View.fit(w: Int, h: Int): View {
        measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.AT_MOST))
        layout(0, 0, measuredWidth, measuredHeight)
        return this
    }
    private fun View.text(label: String) = tree().filterIsInstance<TextView>().first { it.text.toString() == label }
    private fun View.actions() = tree().filterIsInstance<TextView>().filter { it.isClickable }
    private fun View.checkFit() {
        for (key in actions()) {
            val label = key.text.toString()
            assertTrue("touch size $label ${key.width}x${key.height}", key.width >= 48 && key.height >= 48)
            if (key.maxLines == 1) {
                assertTrue("width $label", key.paint.measureText(label) <= key.width - key.compoundPaddingLeft - key.compoundPaddingRight + 1)
                assertTrue("clipped $label", key.layout.getEllipsisCount(0) == 0)
            }
            var y = key.top
            var ancestor = key.parent
            while (ancestor is View) {
                assertTrue("below viewport $label $y + ${key.height} > ${ancestor.height}", y >= 0 && y + key.height <= ancestor.height)
                y += ancestor.top
                ancestor = ancestor.parent
            }
        }
    }

    @Test fun appearancePreviewsAllChoicesAndFitsSmallPhones() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val prefs = PhonePrefs(ctx)
        val images = ArtworkLoader(ctx)
        try {
            assertEquals(DisplayDraft(1, 1, PhoneStyle.WARM), DisplayDraft(prefs))
            for ((w,h) in sizes) {
                val ui = PhoneUi(ctx,w,h,prefs,images)
                val choice = DisplayDraft(prefs)
                val panel = DisplayPanel(ui, choice)
                var ok = 0
                val content = panel.render({}, { ok++ })
                for (i in 0..3) {
                    content.text(DisplayDraft.fonts[i]).performClick()
                    for (j in 0..2) {
                        content.text(DisplayDraft.weights[j]).performClick()
                        for (k in 0..2) {
                            content.text(DisplayDraft.colors[k]).performClick()
                            content.fit(panel.width, h).checkFit()
                            assertEquals(12, content.actions().size)
                            assertEquals(DisplayDraft(i,j,k), choice)
                            val sample = content.text("桂花巷里")
                            assertEquals(25 * PhoneStyle.factor(i), sample.textSize, 0.1f)
                            assertEquals(PhoneStyle(k).textColor, sample.currentTextColor)
                            assertEquals(j == 2, sample.paint.style == Paint.Style.FILL_AND_STROKE)
                            assertTrue(content.text(DisplayDraft.weights[j]).isSelected)
                        }
                    }
                }
                assertEquals(0, ok)
                assertEquals(DisplayDraft(1,1,0), DisplayDraft(prefs))
                content.text("确定").performClick()
                assertEquals(1, ok)
            }
        } finally {images.close();control.pause().stop().destroy()}
    }

    @Suppress("DEPRECATION")
    @Test fun appearanceDraftSurvivesRotationAndOnlyConfirmPersistsIt() {
        // A local resume record avoids fetching recommendations when launching this activity.
        val initial = PhonePrefs(RuntimeEnvironment.getApplication())
        initial.save(detail, 2, 11_000, 160_000, false)
        val control = Robolectric.buildActivity(PhoneActivity::class.java).setup()
        val ctx = control.get()
        val main = shadowOf(Looper.getMainLooper())
        fun openPanel(): View {
            val root = ctx.window.decorView
            root.tree().single { it.contentDescription?.startsWith("字体与配色，") == true }.performClick()
            main.idle()
            return ShadowDialog.getLatestDialog().window!!.decorView
        }
        try {
            main.idle()
            assertEquals(PhoneStyle(PhoneStyle.WARM).bg, ctx.window.statusBarColor)
            ctx.window.decorView.text("设置").performClick()
            val panel = openPanel()
            for (option in listOf("超大", "特粗", "高对比")) panel.text(option).performClick()
            val before = ShadowDialog.getLatestDialog()
            RuntimeEnvironment.setQualifiers("+land")
            control.configurationChange()
            main.idle()
            val after = ShadowDialog.getLatestDialog()
            assertNotSame(before, after)
            assertTrue(after.isShowing)
            val rotated = after.window!!.decorView
            for (option in listOf("超大", "特粗", "高对比")) assertTrue(rotated.text(option).isSelected)
            rotated.text("取消").performClick()
            main.idle()
            assertEquals(DisplayDraft(1, 1, PhoneStyle.WARM), DisplayDraft(PhonePrefs(ctx)))
            val next = openPanel()
            for (option in listOf("特大", "特粗", "深色", "确定")) next.text(option).performClick()
            main.idle()
            assertEquals(DisplayDraft(2, 2, PhoneStyle.DARK), DisplayDraft(PhonePrefs(ctx)))
            assertEquals(PhoneStyle(PhoneStyle.DARK).bg, ctx.window.navigationBarColor)
            assertEquals(11_000L, PhonePrefs(ctx).history.single().position)
        } finally { control.pause().stop().destroy() }
    }

    @Test fun settingsKeepExistingChoicesAndOldFavoritesWithoutNewSaveButtons(){
        val control=Robolectric.buildActivity(Activity::class.java).setup()
        val ctx=control.get()
        val images=ArtworkLoader(ctx)
        try{
            val store=ctx.getSharedPreferences("phone-v1",Context.MODE_PRIVATE)
            store.edit().putInt("font",2).putBoolean("light",false).apply()
            val fresh=PhonePrefs(ctx)
            assertEquals(DisplayDraft(2,1,PhoneStyle.DARK),DisplayDraft(fresh))
            val ui=PhoneUi(ctx,360,720,fresh,images)
            assertTrue(PreferencesPage(ui,fresh).render({}){}.tree().none{it.contentDescription?.startsWith("我的收藏")==true})
            val legacy=JSONArray().put(series.toJson()).toString()
            store.edit().putString("favorites",legacy).apply()
            val saved=PhonePrefs(ctx)
            var favorites=0
            val settings=PreferencesPage(ui,saved).render({},{favorites++}){}
            settings.tree().single{it.contentDescription?.startsWith("我的收藏")==true}.performClick()
            assertEquals(1,favorites)
            saved.setDisplay(3,2,PhoneStyle.HIGH)
            val reopened=PhonePrefs(ctx)
            assertEquals(DisplayDraft(3,2,PhoneStyle.HIGH),DisplayDraft(reopened))
            assertEquals(legacy,store.getString("favorites",""))
            assertEquals(series.id,reopened.favorites.single().id)
            val keys=Browse(ui).details(series,detail,record,null,{},{},{},{}).actions()
            assertEquals(listOf("返回","接着看","选集"),keys.map{it.text.toString()})
        }finally{images.close();control.pause().stop().destroy()}
    }

    @Test fun homeAndLibraryBoundTheNumberOfCoversAndReachTheLastPage(){
        val control=Robolectric.buildActivity(Activity::class.java).setup()
        val ctx=control.get()
        val images=ArtworkLoader(ctx)
        val prefs=PhonePrefs(ctx)
        try{
            for ((w,h) in sizes) for (font in listOf(0,1,3)) {
                prefs.setDisplay(font,2,2)
                val browse=Browse(PhoneUi(ctx,w,h,prefs,images))
                var played=0
                val home=browse.home(record,null,false,null,{played++},{},{},{},{},{}).fit(w,h)
                assertEquals(listOf("找剧看","看过的","设置","接着看"),home.actions().map{it.text.toString()})
                home.checkFit()
                home.text("接着看").performClick()
                assertEquals(1,played)
            }
            val all=(1..100).map{Series(it.toString(),"短剧 $it")}
            val browse=Browse(PhoneUi(ctx,360,720,prefs,images))
            for(favorites in listOf(true,false)) {
                var cursor=1
                var opened=""
                val seen=mutableListOf<String>()
                for(page in 1..17){
                    assertEquals(page,cursor)
                    val screen=browse.collection(all,favorites,emptyMap(),{},{opened=it.id},{},cursor){cursor=it}
                    val covers=screen.tree().filterIsInstance<ImageView>()
                    assertEquals(if(page==17)4 else 6,covers.size)
                    val rows=screen.tree().filter{it.isClickable && it.contentDescription?.contains("短剧 ")==true}
                    assertEquals(covers.size,rows.size)
                    rows.forEach{it.performClick();seen.add(opened)}
                    if(page<17)screen.text("下一页").performClick()
                    else screen.text("上一页").performClick()
                }
                assertEquals(16,cursor)
                assertEquals(all.map{it.id},seen)
            }
        }finally{images.close();control.pause().stop().destroy()}
    }
}
