// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.content.res.ColorStateList
import android.graphics.drawable.RippleDrawable
import android.os.Build
import android.text.SpannableString
import android.text.Spanned
import android.text.TextUtils
import android.text.style.ForegroundColorSpan
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ProgressBar
import android.widget.TextView
import com.hongguotv.core.Detail
import com.hongguotv.core.Series

/** Shared dp-based layout primitives. The host owns scrolling and navigation. */
abstract class PhoneLayout(val ui: PhoneUi) {
    private val side get() = when {
        ui.land && ui.w >= 760 -> 32
        ui.w >= 400 -> 20
        ui.w >= 350 -> 16
        else -> 12
    }
    protected val contentWidth get() = (ui.w - 2 * side).coerceAtLeast(1)
    protected val compact get() = ui.land || ui.h < 700
    protected val gutter = 12

    protected fun column() = LinearLayout(ui.ctx).apply { orientation = LinearLayout.VERTICAL }
    protected fun row() = LinearLayout(ui.ctx).apply {
        orientation = LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        isBaselineAligned = false
    }

    protected fun page() = column().apply {
        setPadding(ui.dp(side), ui.dp(if (compact) 4 else 10), ui.dp(side), ui.dp(20))
    }

    protected fun LinearLayout.put(
        child: View, top: Int = 0, left: Int = 0, weight: Float = 0f,
        w: Int = if (weight > 0f) 0 else MATCH_PARENT, h: Int = WRAP_CONTENT
    ) {
        addView(child, LinearLayout.LayoutParams(
            if (w > 0) ui.dp(w) else w, if (h > 0) ui.dp(h) else h, weight
        ).apply { setMargins(ui.dp(left), ui.dp(top), 0, 0) })
    }

    protected fun LinearLayout.pad(horizontal: Int, vertical: Int = horizontal) {
        setPadding(ui.dp(horizontal), ui.dp(vertical), ui.dp(horizontal), ui.dp(vertical))
    }

    protected fun TextView.mark(name: String, size: Int, color: Int, above: Boolean = false) {
        val drawable = ui.icon(name, size, color)
        drawable.setBounds(0, 0, ui.dp(size), ui.dp(size))
        compoundDrawablePadding = ui.dp(if (above) 8 else 4)
        if (above) setCompoundDrawables(null, drawable, null, null)
        else setCompoundDrawables(drawable, null, null, null)
    }

    protected fun View.action(backgroundColor: Int, stroke: Int, onClick: () -> Unit) {
        val ripple = (ui.textColor and 0x00ffffff) or 0x26000000
        val fill = ui.shape(backgroundColor, 17, stroke)
        if (stroke == ui.accent) fill.setStroke(ui.dp(2), stroke)
        background = RippleDrawable(ColorStateList.valueOf(ripple), fill, null)
        minimumHeight = ui.dp(56)
        isFocusable = true
        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        accessibilityDelegate = object : View.AccessibilityDelegate() {
            override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                super.onInitializeAccessibilityNodeInfo(host, info)
                info.className = Button::class.java.name
            }
        }
        setOnClickListener { onClick() }
    }

    protected fun title(name: String, size: Int, full: Boolean = false) =
        ui.label(name, size, true).apply {
            if (!full) {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }
            if (Build.VERSION.SDK_INT >= 28) isAccessibilityHeading = true
        }

    /** Rows stay equal in width when the last page has fewer items than columns. */
    protected fun <T> grid(items: List<T>, columns: Int, card: (T) -> View): View = column().apply {
        items.chunked(columns).forEachIndexed { index, chunk ->
            put(row().apply {
                repeat(columns) { i ->
                    // An unfilled slot must not stretch the final row when ScrollView
                    // remeasures its content to fill the viewport.
                    val occupied = i < chunk.size
                    val child = if (occupied) card(chunk[i]) else android.widget.Space(ui.ctx)
                    put(child, left = if (i == 0) 0 else gutter, weight = 1f,
                        h = MATCH_PARENT)
                }
            }, top = if (index == 0) 0 else gutter)
        }
    }

    protected fun notice(message: String, loading: Boolean = false, retry: (() -> Unit)? = null) =
        column().apply {
            background = ui.shape(ui.panel, 18, ui.edge)
            gravity = Gravity.CENTER
            pad(16, if (compact) 14 else 24)
            if (loading) put(ProgressBar(ui.ctx).apply {
                indeterminateTintList = ColorStateList.valueOf(ui.accent)
                importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            }, w = 36, h = 36)
            put(ui.label(message, 20, true).apply {
                gravity = Gravity.CENTER
                accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            }, top = if (loading) 12 else 0)
            if (retry != null) put(ui.button("再试一次", primary = true, click = retry), top = 16)
        }
}

class Browse(ui: PhoneUi) : PhoneLayout(ui) {
    private fun LinearLayout.progress(record: WatchRecord, gap: Int = 12) {
        if (record.duration <= 0L && !record.finished) return
        val portion = if (record.finished) 1f else
            (record.position.toFloat() / record.duration).coerceIn(0f, 1f)
        put(row().apply {
            weightSum = 1f
            background = ui.shape(ui.edge, 3)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            if (portion > 0f) put(View(ui.ctx).apply {
                background = ui.shape(ui.accent, 3)
            }, weight = portion, h = MATCH_PARENT)
        }, top = gap, h = 6)
    }

    private fun WatchRecord.caption() =
        if (finished) "已看完" else "第 ${index + 1} 集  ·  ${ui.clock(position)}"

    fun home(
        resume: WatchRecord?, pick: Series?, loading: Boolean, error: String?,
        onPlay: (Series) -> Unit, onDetail: (Series) -> Unit, onFind: () -> Unit,
        onHistory: () -> Unit, onSettings: () -> Unit, onRetry: () -> Unit
    ): View = page().apply {
        // Keep the same three positions, including while the first poster is loading.
        put(row().apply {
            val slot = (contentWidth - 16) / 3
            fun nav(name: String, click: () -> Unit) {
                val key = ui.button(name, size = 20, click = click)
                key.setPadding(ui.dp(2), ui.dp(6), ui.dp(2), ui.dp(6))
                ui.fitKey(key, slot - 4, 20)
                put(key, left = if (childCount == 0) 0 else 8, weight = 1f, h = 56)
            }
            nav("找剧看", onFind)
            nav("看过的", onHistory)
            nav("设置", onSettings)
        })
        val series = resume?.series ?: pick
        val feature = when {
            series != null -> featured(series, resume, onPlay, onDetail)
            loading -> notice("正在找推荐剧…", loading = true)
            else -> notice(error ?: "暂时没有推荐剧", retry = onRetry)
        }
        put(feature, top = if (compact) 12 else 18)
    }

    private fun featured(
        series: Series, record: WatchRecord?, onPlay: (Series) -> Unit, onDetail: (Series) -> Unit
    ): View {
        val across = ui.land && contentWidth >= 425
        val box = if (across) row() else column()
        val inset = if (compact) 12 else 16
        val side = if (across) (contentWidth * .38f).toInt().coerceAtMost(370) else contentWidth
        val coverHeight = if (across) (ui.h - 109).coerceIn(142, 360)
            else minOf(side, (ui.h * .41f).toInt()).coerceIn(130, 390)
        val cover = ui.cover(series, 18)
        val resume = record != null && !record.finished
        val title = title(series.title, if (compact) 25 else 29)
        // An existing viewer can open the introduction and episode list without starting playback.
        cover.contentDescription = "查看剧集，${series.title}"
        cover.importantForAccessibility = if (resume) View.IMPORTANT_FOR_ACCESSIBILITY_YES
            else View.IMPORTANT_FOR_ACCESSIBILITY_NO
        cover.isFocusable = resume
        cover.setOnClickListener { onDetail(series) }
        val meta = column().apply {
            pad(inset)
            put(title)
            if (resume) {
                put(ui.label(record.caption(), 19, true, ui.muted), top = 8)
                progress(record, 8)
            } else {
                val note = listOf("推荐给你", series.badge).filter(String::isNotBlank).joinToString("  ·  ")
                put(ui.label(note, 18, color = ui.muted).apply {
                    maxLines = 2; ellipsize = TextUtils.TruncateAt.END
                }, top = 8)
            }
            val button = if (resume) ui.button("接着看", "play", true, 23) { onPlay(series) }
                else ui.button("查看剧集", "grid", true, 22) { onDetail(series) }
            put(button.apply { minimumHeight = ui.dp(62) }, top = if (compact) 12 else 18)
        }
        return box.apply {
            background = ui.shape(ui.panel, 19, ui.edge)
            put(cover, w = side, h = coverHeight)
            if (across) put(meta, weight = 1f) else put(meta)
        }
    }

    fun find(
        items: List<Series>, category: String, query: String, page: Int, hasMore: Boolean,
        loading: Boolean, error: String?, onBack: () -> Unit, onSearch: () -> Unit,
        onCategory: (String) -> Unit, onDetail: (Series) -> Unit, onPage: (Int) -> Unit,
        onRetry: () -> Unit
    ): View = page().apply {
        put(ui.header("找剧看", onBack, "搜剧名", onSearch))
        if (query.isBlank()) {
            val categories = listOf("全部", "家庭", "乡村", "古装")
            val count = if (contentWidth >= 4 * (42 * ui.scale + 6) + 3 * gutter) 4 else 2
            put(grid(categories, count) { name ->
                val active = name == category.ifBlank { "全部" }
                val foreground = if (active) ui.onAccent else ui.textColor
                ui.label(name, 19, true, foreground).apply {
                    action(if (active) ui.accent else ui.surface, if (active) 0 else ui.edge) {
                        if (!active) onCategory(name)
                    }
                    setPadding(ui.dp(2), ui.dp(6), ui.dp(2), ui.dp(6))
                    gravity = Gravity.CENTER
                    isSelected = active
                    contentDescription = "分类，$name"
                }
            }, top = gutter)
        } else {
            val result = ui.label("“$query”的搜索结果", 20, true).apply {
                maxLines = 2
                ellipsize = TextUtils.TruncateAt.END
            }
            val reset = ui.button("回到全部", size = 19) { onCategory("全部") }
            if (contentWidth < 275 * ui.scale) {
                put(result, top = gutter)
                put(reset, top = gutter)
            } else put(row().apply {
                put(result, weight = 1f)
                put(reset, left = gutter, w = WRAP_CONTENT)
            }, top = gutter)
        }
        val body = when {
            loading -> notice("正在找剧…", loading = true)
            error != null -> notice(error, retry = onRetry)
            items.isEmpty() -> notice(if (query.isNotBlank()) "没有找到这部剧，试试更短的剧名。" else "暂无剧集，换个分类看看。")
            else -> posters(items, emptyMap(), onDetail)
        }
        put(body, top = if (compact) gutter else 18)
        if (!loading && (page > 1 || hasMore || items.isNotEmpty())) {
            put(pager(page, hasMore && error == null, onPage), top = if (compact) gutter else 18)
        }
    }

    private fun pager(page: Int, hasMore: Boolean, onPage: (Int) -> Unit): View {
        val number = ui.label("第 $page 页", 18, true, ui.muted)
        val previous = if (page > 1) ui.button("上一页", size = 19) { onPage(page - 1) } else null
        val next = if (hasMore) ui.button("下一页", size = 19) { onPage(page + 1) } else null
        if (contentWidth < 308 * ui.scale) return column().apply {
            number.gravity = Gravity.CENTER
            put(number)
            if (previous != null || next != null) put(row().apply {
                if (previous != null) put(previous, weight = 1f)
                if (next != null) put(next, left = if (previous == null) 0 else gutter, weight = 1f)
            }, top = gutter)
        }
        return row().apply {
            if (previous != null) put(previous, w = (110 * ui.scale).toInt())
            if (previous != null) number.gravity = Gravity.CENTER
            put(number, weight = 1f)
            if (next != null) put(next, w = (110 * ui.scale).toInt())
        }
    }

    private fun posters(
        items: List<Series>, records: Map<String, WatchRecord>, onDetail: (Series) -> Unit
    ): View {
        val columns = when {
            ui.land && contentWidth >= 568 * ui.scale -> 4
            contentWidth >= 274 * ui.scale -> 2
            else -> 1
        }
        val cell = (contentWidth - (columns - 1) * gutter) / columns
        val imageHeight = if (ui.land) (cell / 2).coerceIn(82, 152)
            else (cell * 3 / 4).coerceIn(110, 218)
        return grid(items, columns) { series ->
            val record = records[series.id]
            val subtitle = record?.caption() ?: if (ui.land) "" else series.badge
            column().apply {
                action(ui.panel, ui.edge) { onDetail(series) }
                contentDescription = listOf(series.title, subtitle, "查看介绍")
                    .filter { it.isNotBlank() }.joinToString("，")
                val body = column().apply {
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                    put(ui.cover(series), h = imageHeight)
                    val text = title(series.title, if (ui.land) 20 else 21).apply {
                        gravity = Gravity.CENTER
                        setPadding(ui.dp(7), ui.dp(10), ui.dp(7), ui.dp(10))
                    }
                    put(text)
                    if (subtitle.isNotBlank()) put(ui.label(subtitle, 18, false, ui.muted).apply {
                        gravity = Gravity.CENTER
                        maxLines = 2
                        ellipsize = TextUtils.TruncateAt.END
                        setPadding(ui.dp(6), 0, ui.dp(6), ui.dp(12))
                    })
                }
                put(body)
            }
        }
    }

    fun details(
        series: Series, detail: Detail?, record: WatchRecord?, error: String?,
        onBack: () -> Unit, onPlay: () -> Unit, onEpisodes: () -> Unit,
        onRetry: () -> Unit
    ): View = page().apply {
        put(ui.header("剧集详情", onBack))
        val data = detail?.series ?: series
        val wide = ui.land && contentWidth >= 490
        val imageWidth = (contentWidth * 0.39f).toInt().coerceAtMost(390)
        val image = ui.cover(if (data.cover.isBlank()) series else data, 20)
        val textWidth = if (wide) contentWidth - imageWidth - 18 else contentWidth
        val body = column().apply {
            put(title(data.title.ifBlank { series.title }, if (wide) 29 else 31, full = true))
            val genre = data.tags.ifBlank { series.tags }.substringBefore(" · ").trim()
            val count = detail?.episodes?.size ?: 0
            val badge = if (count > 0) "共 $count 集" else data.badge.ifBlank { series.badge }
            val meta = listOf(genre, badge).filter { it.isNotBlank() }.joinToString("  ·  ")
            if (meta.isNotBlank()) put(ui.label(meta, 20, true, ui.accent), top = 10)
            if (record != null) put(ui.label(
                if (record.finished) "已看完" else "上次看到第 ${record.index + 1} 集  ${ui.clock(record.position)}",
                18, true, ui.muted
            ), top = 8)
            val summary = data.description.ifBlank { series.description }.trim()
            if (summary.isNotEmpty()) put(description(summary, textWidth), top = if (wide) 12 else 18)
            when {
                error != null -> put(notice(error, retry = onRetry), top = 16)
                detail == null -> put(notice("正在读取剧集…", loading = true), top = 16)
                count == 0 -> put(notice("暂时没有可播放的剧集", retry = onRetry), top = 16)
                else -> {
                    val play = ui.button(
                        if (record == null || record.finished) "从头看" else "接着看",
                        "play", true, if (wide) 22 else 24, onPlay
                    ).apply { minimumHeight = ui.dp(64) }
                    val episodes = ui.button("选集", "grid", click = onEpisodes)
                    if (textWidth >= 252 * ui.scale) {
                        put(row().apply {
                            put(play, weight = 1.45f, h = MATCH_PARENT)
                            put(episodes, left = gutter, weight = 1f, h = MATCH_PARENT)
                        }, top = 16)
                    } else {
                        put(play, top = 16)
                        put(episodes, top = 10)
                    }
                }
            }
        }
        if (wide) put(row().apply {
            gravity = Gravity.TOP
            put(image, w = imageWidth, h = (ui.h - 100).coerceIn(165, 320))
            put(body, left = 18, weight = 1f)
        }, top = 8)
        else {
            put(image, top = 12, h = minOf(contentWidth * 7 / 10, (ui.h * 0.30f).toInt()).coerceIn(133, 335))
            put(body, top = 16)
        }
    }

    private fun description(summary: String, space: Int): TextView {
        val label = ui.label(summary, 20)
        label.setLineSpacing(ui.dp(5).toFloat(), 1f)
        val limit = ((space / (20 * ui.scale)).toInt() * 3 - 5).coerceAtLeast(12)
        if (summary.codePointCount(0, summary.length) <= limit && summary.count { it == '\n' } < 3)
            return label
        val short = summary.replace(Regex("\\s+"), " ")
        val cut = short.offsetByCodePoints(0, minOf(limit, short.codePointCount(0, short.length)))
        var expanded = false
        fun update() {
            val intro = if (expanded) summary else short.take(cut).trimEnd() + "…"
            val link = if (expanded) " 收起简介" else " 展开简介"
            label.text = SpannableString(intro + link).apply {
                setSpan(ForegroundColorSpan(ui.accent), intro.length, length, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE)
            }
        }
        label.minimumHeight = ui.dp(56)
        label.isFocusable = true
        label.setOnClickListener { expanded = !expanded; update() }
        update()
        return label
    }

    fun collection(
        items: List<Series>, favorites: Boolean, records: Map<String, WatchRecord>,
        onBack: () -> Unit, onDetail: (Series) -> Unit, onPlay: (Series) -> Unit,
        number: Int = 1, onPage: (Int) -> Unit = {}
    ): View = page().apply {
        put(ui.header(if (favorites) "我的收藏" else "看过的", onBack))
        if (items.isEmpty()) {
            put(notice(if (favorites) "暂无可看的旧收藏。"
                else "还没有观看记录。看过的剧会自动记在这部手机上。"), top = 16)
            return@apply
        }
        // Bound both view creation and cover work when the library contains many series.
        val count = 6
        val current = number.coerceIn(1, (items.size - 1) / count + 1)
        val from = (current - 1) * count
        val visible = items.subList(from, minOf(from + count, items.size))
        if (favorites) {
            put(posters(visible, records, onDetail), top = 12)
        } else {
            val columns = if (ui.land && contentWidth >= 546 * ui.scale) 2 else 1
            val cardWidth = (contentWidth - gutter * (columns - 1)) / columns
            put(grid(visible, columns) { series ->
                val record = records[series.id]
                val resume = record != null && !record.finished
                val caption = record?.caption() ?: series.badge
                val label = if (resume) "接着看" else "查看剧集"
                row().apply {
                    action(ui.panel, ui.edge) { if (resume) onPlay(series) else onDetail(series) }
                    contentDescription = listOf(label, series.title, caption).filter { it.isNotBlank() }.joinToString("，")
                    pad(10)
                    val photo = ui.cover(series, 12)
                    put(photo, w = (cardWidth / 4).coerceIn(54, 118), h = 108)
                    put(column().apply {
                        importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                        put(title(series.title, 21))
                        if (caption.isNotBlank()) put(ui.label(caption, 17, color = ui.muted), top = 6)
                        if (record != null) progress(record, 7)
                        put(ui.label(label, 18, true, ui.accent).apply {
                            mark(if (resume) "play" else "grid", 18, ui.accent)
                        }, top = 8)
                    }, left = 12, weight = 1f)
                }
            }, top = 10)
        }
        if (items.size > count) put(pager(current, from + visible.size < items.size, onPage), top = 14)
    }
}
