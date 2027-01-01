// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.hongguotv.core.Detail
import com.hongguotv.core.Series
import com.hongguotv.nativeapp.ArtworkLoader
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rCN-mdpi")
class EpisodeSelectionCheck {
    private val detail = Detail(Series("123", "桂花巷里"), (1..18).map(Int::toString))

    private fun View.shown(): List<View> {
        if (visibility != View.VISIBLE) return emptyList()
        if (this !is ViewGroup) return listOf(this)
        return listOf(this) + (0 until childCount).flatMap { getChildAt(it).shown() }
    }

    private fun View.textView(label: String) = shown().filterIsInstance<TextView>()
        .single { it.text.toString() == label }

    private fun View.cards() = shown().filter {
        it.isClickable && it.contentDescription?.startsWith("第 ") == true
    }

    private fun View.fit(w: Int) {
        measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED))
        layout(0, 0, measuredWidth, measuredHeight)
        cards().forEach { assertTrue(it.width >= 48 && it.height >= 48) }
    }

    @Test fun changingSelectionReusesCardsAndRequiresConfirmation() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val prefs = PhonePrefs(ctx)
        val images = ArtworkLoader(ctx)
        try {
            for ((w, h) in listOf(320 to 540, 540 to 320, 720 to 360, 384 to 800)) {
                for (font in listOf(1, 3)) {
                    prefs.setDisplay(font, 2, PhoneStyle.HIGH)
                    var pick = 11
                    val plays = mutableListOf<Int>()
                    val page = Episodes(PhoneUi(ctx, w, h, prefs, images)).render(
                        detail, pick, pick, 1, { pick = it }, {}, { plays.add(pick) }, {})
                    page.fit(w)
                    val original = page.cards()
                    val confirm = page.textView("播放第 12 集")
                    assertEquals(8, original.size)
                    assertTrue(original[3].isSelected)
                    val watching = original[3].textView("正在看")
                    // No rendering callback from the host: one tap must update only the picker.
                    for (cell in listOf(7, 0, 3, 1, 1)) {
                        original[cell].performClick()
                        page.fit(w)
                        assertTrue(plays.isEmpty())
                        assertEquals(8 + cell, pick)
                        val after = page.cards()
                        assertEquals(8, after.size)
                        for (i in after.indices) {
                            assertSame(original[i], after[i])
                            assertEquals(i == cell, after[i].isSelected)
                        }
                        assertSame(watching, after[3].textView("正在看"))
                        assertSame(confirm, page.textView("播放第 ${pick + 1} 集"))
                        assertTrue(confirm.isClickable && confirm.height >= 48)
                    }
                    confirm.performClick()
                    assertEquals(listOf(9), plays)
                }
            }
        } finally { images.close(); control.pause().stop().destroy() }
    }

    @Test fun partialGroupCannotPlayASelectionFromAnotherPage() {
        val control = Robolectric.buildActivity(Activity::class.java).setup()
        val ctx = control.get()
        val images = ArtworkLoader(ctx)
        try {
            var pick = 0
            var group = 2
            var played = -1
            val picker = Episodes(PhoneUi(ctx, 320, 540, PhonePrefs(ctx), images))
            val page = picker.render(detail, 0, pick, group, { pick = it }, { group = it }, { played = pick }, {})
            page.fit(320)
            assertEquals(listOf("第 17 集", "第 18 集"), page.cards().map { it.contentDescription.toString() })
            assertTrue(page.cards().none { it.isSelected })
            val confirm = page.textView("请先点选集数")
            assertFalse(confirm.isClickable)
            confirm.performClick()
            assertEquals(-1, played)
            page.cards().last().performClick()
            assertEquals(-1, played)
            assertSame(confirm, page.textView("播放第 18 集"))
            confirm.performClick()
            assertEquals(17, played)
            assertFalse(page.shown().any { it is TextView && it.text.toString() == "下一组" })
            page.textView("上一组").performClick()
            assertEquals(1, group)
            picker.render(detail, 0, -1, group, {}, { group = it }, {}, {}).textView("下一组").performClick()
            assertEquals(2, group)
        } finally { images.close(); control.pause().stop().destroy() }
    }
}
