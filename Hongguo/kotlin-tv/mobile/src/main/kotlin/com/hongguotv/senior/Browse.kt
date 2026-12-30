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
        onPlay: (Series) -> Unit, onEpisodes: (Series) -> Unit, onDetail: (Series) -> Unit,
        onFind: () -> Unit, onHistory: () -> Unit, onFavorites: () -> Unit,
        onSettings: () -> Unit, onRetry: () -> Unit
    ): View = page().apply {
        val brand = ui.label("红果短剧", 26, true).apply {
            mark("logo", 34, ui.accent)
            compoundDrawablePadding = ui.dp(9)
        }
        put(brand)
        val split = ui.land && contentWidth >= 552 && contentWidth >= 480 * ui.scale
        val mainWidth = if (split) ((contentWidth - 16) * 0.56f).toInt() else contentWidth
        val series = resume?.series ?: pick
        val feature = when {
            series != null -> featured(series, resume, mainWidth, onPlay, onEpisodes, onDetail)
            loading -> notice("正在找推荐剧…", loading = true)
            else -> notice(error ?: "暂时没有推荐剧", retry = onRetry)
        }
        val links = listOf(
            Triple("找剧看", "search", onFind), Triple("看过的", "hist", onHistory),
            Triple("我的收藏", "heart", onFavorites), Triple("设置", "cog", onSettings)
        )
        val linksWidth = if (split) contentWidth - mainWidth - 16 else contentWidth
        val linksGrid = grid(links, if (linksWidth >= 218 * ui.scale) 2 else 1) { (name, icon, click) ->
            ui.label(name, 22, true).apply {
                action(ui.panel, ui.edge, click)
                gravity = Gravity.CENTER
                setPadding(ui.dp(4), ui.dp(10), ui.dp(4), ui.dp(10))
                mark(icon, if (compact) 29 else 32, ui.accent, above = true)
                minimumHeight = ui.dp(when {
                    split -> ((ui.h - 102) / 2).coerceIn(92, 128)
                    compact -> 92
                    else -> ((ui.h - 510) / 2).coerceIn(94, 115)
                })
            }
        }
        if (split) {
            put(row().apply {
                gravity = Gravity.TOP
                put(feature, w = mainWidth)
                put(linksGrid, left = 16, weight = 1f)
            }, top = 10)
        } else {
            put(feature, top = 14)
            put(linksGrid, top = 18)
        }
    }

    private fun featured(
        series: Series, record: WatchRecord?, available: Int, onPlay: (Series) -> Unit,
        onEpisodes: (Series) -> Unit, onDetail: (Series) -> Unit
    ): View = column().apply {
        background = ui.shape(ui.panel, 22, ui.edge)
        val horizontal = ui.land && available >= 305
        val inset = if (compact) 13 else 17
        val imageWidth = (available * 0.38f).toInt().coerceAtMost(270)
        val sideBySide = !horizontal && available - inset * 2 >= 244 * ui.scale
        val meta = column().apply {
            put(title(series.title, if (horizontal) 26 else 29))
            if (record != null && !record.finished) {
                val episode = ui.label("第 ${record.index + 1} 集", 20, true)
                val time = ui.label("上次看到 ${ui.clock(record.position)}", 18, false, ui.muted)
                if (sideBySide) put(row().apply {
                    put(episode, weight = 1f)
                    put(time, left = 6, w = WRAP_CONTENT)
                }, top = 9)
                else {
                    put(episode, top = 7)
                    put(time, top = 6)
                }
                progress(record)
            } else {
                val badge = if (record != null) "已看完" else
                    listOf("推荐给你", series.badge).filter { it.isNotBlank() }.joinToString("  ·  ")
                put(ui.label(badge, 18, true, ui.muted).apply {
                    maxLines = 2
                    ellipsize = TextUtils.TruncateAt.END
                }, top = 10)
            }
        }
        val picture = ui.cover(series, if (horizontal) 15 else 21)
        if (horizontal) {
            put(row().apply {
                pad(inset, 0)
                put(picture, w = imageWidth, h = (ui.h - 240).coerceIn(104, 142))
                put(meta, left = 14, weight = 1f)
            }, top = inset)
        } else {
            put(picture, h = minOf(available * 9 / 16, (ui.h * 0.27f).toInt()).coerceIn(112, 310))
            meta.pad(inset, 0)
            put(meta, top = 11)
        }
        val stack = available - 2 * inset < 234 * ui.scale
        val first = when {
            record == null -> ui.button("看看介绍", primary = true, size = 23) { onDetail(series) }
            record.finished -> ui.button("重新选集", "grid", true, 22) { onEpisodes(series) }
            else -> ui.button("接着看", "play", true, 24) { onPlay(series) }
        }.apply { minimumHeight = ui.dp(62) }
        val second = if (record?.finished == true) ui.button("看介绍") { onDetail(series) }
            else ui.button("选集", "grid") { onEpisodes(series) }
        second.minimumHeight = ui.dp(62)
        put((if (stack) column() else row()).apply {
            pad(inset, inset)
            if (stack) {
                put(first)
                put(second, top = gutter)
            } else {
                put(first, weight = 1.8f)
                put(second, left = gutter, weight = 1f)
            }
        })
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
            val count = if (contentWidth >= (4 * (65 * ui.scale + 6) + 3 * gutter)) 4 else 2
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
                    if (active) mark("check", 18, foreground)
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
        series: Series, detail: Detail?, record: WatchRecord?, favorite: Boolean, error: String?,
        onBack: () -> Unit, onPlay: () -> Unit, onEpisodes: () -> Unit,
        onFavorite: () -> Unit, onRetry: () -> Unit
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
                    val save = ui.button(
                        if (favorite) "已收藏" else "收藏",
                        if (favorite) "check" else "heart", click = onFavorite
                    ).apply {
                        if (favorite) contentDescription = "已收藏，点按可取消收藏"
                    }
                    if (wide && textWidth >= 394 * ui.scale) {
                        put(row().apply {
                            put(play, weight = 1.28f, h = MATCH_PARENT)
                            put(episodes, left = gutter, weight = 1f, h = MATCH_PARENT)
                            put(save, left = gutter, weight = 1.1f, h = MATCH_PARENT)
                        }, top = 20)
                    } else {
                        put(play, top = 20)
                        if (textWidth >= 218 * ui.scale) put(row().apply {
                            put(episodes, weight = 1f, h = MATCH_PARENT)
                            put(save, left = gutter, weight = 1f, h = MATCH_PARENT)
                        }, top = gutter)
                        else {
                            put(episodes, top = gutter)
                            put(save, top = gutter)
                        }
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
        onBack: () -> Unit, onDetail: (Series) -> Unit, onPlay: (Series) -> Unit
    ): View = page().apply {
        put(ui.header(if (favorites) "我的收藏" else "看过的", onBack))
        if (items.isEmpty()) {
            put(notice(if (favorites) "还没有收藏。在剧集详情里点「收藏」，以后就能在这里找到。"
                else "还没有观看记录。看过的剧会自动记在这部手机上。"), top = 16)
        } else if (favorites) {
            put(posters(items, records, onDetail), top = 12)
        } else {
            if (!ui.land) put(ui.label("这部手机上的观看记录", 18, true, ui.muted), top = 8)
            val columns = when {
                ui.land && contentWidth >= 668 * ui.scale -> 3
                ui.land && contentWidth >= 430 * ui.scale -> 2
                else -> 1
            }
            put(grid(items, columns) { series ->
                val record = records[series.id]
                val resume = record != null && !record.finished
                val caption = record?.caption() ?: series.badge
                val label = if (resume) "接着看" else "查看详情"
                val bar = column().apply {
                    put(title(series.title, 22))
                    if (caption.isNotBlank()) put(ui.label(caption, 18, false, ui.muted), top = 7)
                    if (record != null) progress(record)
                }
                column().apply {
                    background = ui.shape(ui.panel, 18, ui.edge)
                    val photo = ui.cover(series, 15)
                    if (columns == 1 && contentWidth >= 258 * ui.scale) {
                        put(row().apply {
                            pad(13, 0)
                            put(photo, w = minOf(contentWidth * 36 / 100, 172), h = 102)
                            put(bar, left = gutter, weight = 1f)
                        }, top = 13)
                    } else {
                        put(photo, h = if (ui.land) 100 else 140)
                        bar.pad(13, 0)
                        put(bar, top = 10)
                    }
                    put(column().apply {
                        pad(13)
                        put(ui.button(label, if (resume) "play" else "") {
                            if (resume) onPlay(series) else onDetail(series)
                        }.apply { contentDescription = "$label，${series.title}，$caption" })
                    })
                }
            }, top = if (ui.land) 8 else 16)
        }
    }
}
