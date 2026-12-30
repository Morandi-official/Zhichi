// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.widget.LinearLayout
import com.hongguotv.core.Detail

/** A tap only selects. Playback is an explicit, separate action for the visible group. */
class Episodes(ui: PhoneUi) : PhoneLayout(ui) {
    fun render(
        detail: Detail, current: Int, selected: Int, group: Int,
        onSelect: (Int) -> Unit, onGroup: (Int) -> Unit,
        onPlay: () -> Unit, cancel: () -> Unit
    ): View = page().apply {
        put(ui.header("选集", cancel, backLabel = "取消"))
        val total = detail.episodes.size
        if (total == 0) {
            put(notice("暂时没有可播放的剧集"), top = gutter)
            return@apply
        }

        val last = (total - 1) / 8
        val groupIndex = group.coerceIn(0, last)
        val start = groupIndex * 8
        val visible = start until minOf(total, start + 8)
        val wide = ui.land && contentWidth >= 500 * ui.scale
        val sidebar = maxOf((contentWidth * .24f).toInt(), (176 * ui.scale).toInt())
        val space = if (wide) contentWidth - sidebar - 18 else contentWidth
        val minCell = ((if (total < 100) 87 else 99) * ui.scale).toInt()
        val columns = ((space + gutter) / (minCell + gutter)).coerceIn(1, if (ui.land) 4 else 3)

        val name = title(detail.series.title, 27)
        val watching = if (current in detail.episodes.indices)
            ui.label("正在看第 ${current + 1} 集", 20, true, ui.accent) else null
        val count = ui.label("共 $total 集", 18, true, ui.muted)
        val play = if (selected in visible) {
            ui.button("播放第 ${selected + 1} 集", "play", true, if (wide) 19 else 23, onPlay)
        } else {
            ui.label("请先点选集数", 19, true, ui.muted).apply {
                background = ui.shape(ui.panel, 15, ui.edge)
                gravity = Gravity.CENTER
            }
        }
        play.minimumHeight = ui.dp(62)
        play.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE

        val numbers = grid(visible.toList(), columns) { index ->
            number(index, current == index, selected == index) { onSelect(index) }
        }
        val pages = if (last == 0) null else pager(visible, groupIndex, last, wide && space >= 374 * ui.scale, onGroup)

        if (wide) {
            put(row().apply {
                gravity = Gravity.TOP
                put(column().apply {
                    put(name)
                    if (watching != null) put(watching, top = 12)
                    put(count, top = 10)
                    put(play, top = 22)
                }, w = sidebar)
                put(column().apply {
                    put(numbers)
                    if (pages != null) put(pages, top = 16)
                }, left = 18, weight = 1f)
            }, top = 14)
        } else {
            put(name, top = 12)
            if (watching != null && contentWidth >= 250 * ui.scale) put(row().apply {
                put(watching, weight = 1f)
                put(count, left = gutter, w = WRAP_CONTENT)
            }, top = 8)
            else {
                if (watching != null) put(watching, top = 8)
                put(count, top = 8)
            }
            // Keep confirmation within reach when a larger font creates additional rows.
            val early = compact || columns < 3 || ui.h < 724 * ui.scale
            if (early) put(play, top = 16)
            put(numbers, top = 16)
            if (pages != null) put(pages, top = 18)
            if (!early) {
                if (selected in visible) put(ui.label("先点集数，再点下方播放", 18, false, ui.muted).apply {
                    gravity = Gravity.CENTER
                }, top = 20)
                put(play, top = 14)
            }
        }
    }

    private fun number(index: Int, current: Boolean, selected: Boolean, select: () -> Unit): View =
        column().apply {
            action(if (selected) ui.surface else ui.panel, if (selected) ui.accent else ui.edge, select)
            minimumHeight = ui.dp(if (ui.land) 68 else 78)
            gravity = Gravity.CENTER
            pad(4, 6)
            isSelected = selected
            val caption = "第 ${index + 1} 集"
            contentDescription = caption + if (current) "，正在看" else ""
            put(ui.label(caption, 19, true).apply {
                gravity = Gravity.CENTER
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            })
            if (selected || current) {
                val color = if (selected) ui.accent else ui.muted
                val status = ui.label(if (current) "正在看" else "已选", 16, true, color).apply {
                    mark(if (selected) "check" else "play", 15, color)
                    gravity = Gravity.CENTER
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }
                put(status, top = 2, w = WRAP_CONTENT)
            }
        }

    private fun pager(
        range: IntRange, group: Int, last: Int, inline: Boolean, onGroup: (Int) -> Unit
    ): LinearLayout {
        val previous = ui.button("上一组", "left", size = 19) { onGroup(group - 1) }
        val next = ui.button("下一组", "chev", size = 19) { onGroup(group + 1) }
        // Reserve both positions at the boundaries so repeated taps cannot reverse direction.
        if (group == 0) previous.visibility = View.INVISIBLE
        if (group == last) next.visibility = View.INVISIBLE
        val label = if (range.first == range.last) "第 ${range.first + 1} 集"
            else "第 ${range.first + 1}–${range.last + 1} 集"
        val caption = ui.label(label, 18, true, ui.muted).apply {
            gravity = Gravity.CENTER
            accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
        }
        if (inline) return row().apply {
            put(previous, weight = 1f)
            put(caption, left = gutter, weight = 1f)
            put(next, left = gutter, weight = 1f)
        }
        return column().apply {
            put(caption)
            put(row().apply {
                put(previous, weight = 1f)
                put(next, left = gutter, weight = 1f)
            }, top = 12)
        }
    }
}
