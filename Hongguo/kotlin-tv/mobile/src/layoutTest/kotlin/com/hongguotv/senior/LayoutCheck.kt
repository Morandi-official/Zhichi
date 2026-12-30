// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.hongguotv.core.Detail
import com.hongguotv.core.Series
import com.hongguotv.nativeapp.ArtworkLoader
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rCN-mdpi")
class LayoutCheck {
    private val series = Series("10", "桂花巷里和故乡的那些年")
    private val d = Detail(series, (1..99).map { it.toString() })
    private val r = WatchRecord(series, 11, 86_000, 132_000, false)
    private val sizes = listOf(360 to 720, 720 to 360, 320 to 540, 540 to 320)

    private fun View.all(): List<View> = if(visibility != View.VISIBLE) emptyList() else listOf(this) + if (this is ViewGroup)
        (0 until childCount).flatMap { getChildAt(it).all() } else emptyList()
    private fun View.fit(w: Int, h: Int = 0): View {
        measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(h, if (h == 0) View.MeasureSpec.UNSPECIFIED else View.MeasureSpec.EXACTLY))
        layout(0,0,measuredWidth,measuredHeight)
        check(measuredWidth == w && measuredHeight > 0)
        all().filter { it.isClickable && it.visibility == View.VISIBLE && (it is TextView || !it.contentDescription.isNullOrEmpty()) }
            .forEach { check(it.width > 0 && it.height > 0) { "No touch area for ${it.contentDescription} or ${(it as? TextView)?.text}" } }
        return this
    }
    private fun View.button(label: String) = all().firstOrNull {
        it.isClickable && ((it as? TextView)?.text?.toString() == label || it.contentDescription?.toString() == label)
    } ?: error("Missing button $label")

    @Test fun homeAndPickerWorkAtBothFontExtremesAndInBothOrientations() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val prefs = PhonePrefs(ctx)
        val images = ArtworkLoader(ctx)
        try {
            for ((w,h) in sizes) for (size in listOf(0,1,2,3)) {
                prefs.font = size
                val ui = PhoneUi(ctx,w,h,prefs,images)
                val browse = Browse(ui)
                var play = 0
                var selected = -1
                val home = browse.home(r,null,false,null,{ play++ },{},{},{},{},{},{},{}).fit(w)
                home.button("接着看").performClick()
                check(play == 1)
                val list = (1..4).map { Series(it.toString(), "剧名 $it") }
                browse.find(list, "全部", "", 1, true, false, null, {},{},{},{},{},{}).fit(w)
                browse.details(series,d,r,false,null,{},{},{},{},{}).fit(w)
                browse.collection(list,false,mapOf(series.id to r),{},{},{}).fit(w)
                browse.collection(list,true,emptyMap(),{},{},{}).fit(w)
                PreferencesPage(ui,prefs).render({}){}.fit(w)
                fun pick(i:Int) = Episodes(ui).render(d,11,i,1,{ selected=it },{},{ play++ },{}).fit(w)
                pick(11).button("第 13 集").performClick()
                check(play == 1 && selected == 12)
                pick(12).button("播放第 13 集").performClick()
                check(play == 2)
            }
        } finally { images.close(); control.pause().stop().destroy() }
    }

    @Test fun emptySlotDoesNotStretchLastRowInScrollView() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val images = ArtworkLoader(ctx)
        try {
            val view = Episodes(PhoneUi(ctx,384,696,PhonePrefs(ctx),images))
                .render(d,-1,0,0,{},{},{},{})
            val scroll = android.widget.ScrollView(ctx).apply { isFillViewport = true; addView(view) }
            scroll.fit(384,696)
            check(view.button("第 7 集").height == view.button("第 4 集").height)
            check(view.button("下一组").height >= 56)
        } finally { images.close(); control.pause().stop().destroy() }
    }

    @Test fun rotatingPausedVideoKeepsPlayerEpisodePositionAndPause() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val prefs = PhonePrefs(ctx)
        val images = ArtworkLoader(ctx)
        val repo = PhoneRepository(ctx) { false }
        val engine = WatchEngine(ctx,repo,prefs,{},prefs::save,{})
        try {
            engine.start(d,11,86_000)
            val original = engine.player
            for ((w,h) in sizes) {
                val cinema = Cinema(PhoneUi(ctx,w,h,prefs,images,true),engine,prefs,{},{},{},{})
                cinema.update()
                cinema.root.fit(w,h).button("继续播放")
                check(original === engine.player && engine.index == 11 && engine.position == 86_000L && !engine.playing)
                cinema.dispose()
            }
        } finally { engine.release(); repo.close(); images.close(); control.pause().stop().destroy() }
    }
}
