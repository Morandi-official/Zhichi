// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.content.res.ColorStateList
import android.graphics.drawable.RippleDrawable
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.*
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** A transient choice. Only the confirmation writes to the shared preferences. */
data class DisplayDraft(var font: Int, var weight: Int, var palette: Int) {
    constructor(prefs: PhonePrefs) : this(prefs.font, prefs.weight, prefs.palette)
    val summary: String get() = listOf(fonts[font], weights[weight], colors[palette]).joinToString(" · ")
    companion object {
        val fonts = listOf("标准", "大字", "特大", "超大")
        val weights = listOf("常规", "加粗", "特粗")
        val colors = listOf("暖白", "深色", "高对比")
    }
}

/** Left preview and three compact rows when a landscape phone has little vertical space. */
class DisplayPanel(ui: PhoneUi, private val choice: DisplayDraft) : PhoneLayout(ui) {
    private val wide = ui.land && ui.w >= 500
    val width = minOf(ui.w - 16, if (wide) 800 else 454).coerceAtLeast(1)
    private val inset = if (wide) 10 else 12
    private val inner = width - inset * 2
    private val sampleWidth = if (wide) (inner - 12) * 38 / 100 else inner
    private val optionsWidth = if (wide) inner - sampleWidth - 12 else inner
    private val sample = ui.label("桂花巷里", 24, true)
    private val sub = ui.label("第 12 集", 18)
    private val preview = column()
    private val panel = column()
    private val headings = mutableListOf<TextView>()
    private val options = mutableListOf<Triple<TextView, Int, () -> Boolean>>()

    private fun paint() {
        val style = PhoneStyle(choice.palette)
        panel.background = ui.shape(style.bg, 18, style.edge)
        preview.background = ui.shape(style.surface, 12)
        val scale = ui.ctx.resources.configuration.fontScale * PhoneStyle.factor(choice.font)
        fun previewText(view: TextView, size: Int, color: Int) {
            view.setTextColor(color)
            view.setTextSize(TypedValue.COMPLEX_UNIT_DIP, size * scale)
            ui.applyWeight(view, view === sample, choice.weight)
        }
        previewText(sample, 25, style.textColor)
        previewText(sub, 18, style.muted)
        sample.contentDescription = "预览，桂花巷里，${choice.summary}"
        headings.forEach { it.setTextColor(style.textColor); ui.applyWeight(it, true, choice.weight) }
        options.forEach { (key, slot, active) ->
            val selected = active()
            key.isSelected = selected && key.text != "确定"
            val color = if (selected) style.onAccent else style.textColor
            key.setTextColor(color)
            ui.applyWeight(key, true, choice.weight)
            key.background = RippleDrawable(ColorStateList.valueOf((color and 0xffffff) or 0x26000000),
                if (selected) ui.shape(style.accent, 11) else ui.shape(style.panel, 11, style.edge), null)
            key.setPadding(ui.dp(2), 0, ui.dp(2), 0)
            ui.fitKey(key, slot - 6, 19)
        }
    }

    private fun LinearLayout.option(label: String, slot: Int, active: () -> Boolean, click: () -> Unit): TextView {
        val key = ui.button(label, click = click)
        options.add(Triple(key, slot, active))
        put(key, left = if (childCount == 0) 0 else 6, weight = 1f, h = if (wide) 50 else 52)
        return key
    }

    private fun LinearLayout.group(name: String, names: List<String>, selected: () -> Int, set: (Int) -> Unit) {
        val group = if (wide) row() else column()
        val title = ui.label(name, 18, true)
        if (wide) ui.fitKey(title, 38, 18)
        headings.add(title)
        with(group) {
            put(title, w = if (wide) 44 else MATCH_PARENT)
            val size = (optionsWidth - (if (wide) 44 else 0) - 6 * (names.size - 1)) / names.size
            val keys = row().apply {
                names.forEachIndexed { index, item ->
                    option(item, size, { selected() == index }) {
                        if (selected() != index) { set(index); paint() }
                    }.contentDescription = "$name，$item"
                }
            }
            put(keys, top = if (wide) 0 else 5, weight = if (wide) 1f else 0f)
        }
        put(group, top = if (wide && childCount == 0) 0 else 10)
    }

    fun render(cancel: () -> Unit, confirm: () -> Unit): View = panel.apply {
        pad(inset)
        val choices = column().apply {
            group("字号", DisplayDraft.fonts, { choice.font }) { choice.font = it }
            group("粗细", DisplayDraft.weights, { choice.weight }) { choice.weight = it }
            group("配色", DisplayDraft.colors, { choice.palette }) { choice.palette = it }
        }
        val actions = row().apply {
            option("取消", (sampleWidth - 6) / 2, { false }, cancel)
            option("确定", (sampleWidth - 6) / 2, { true }, confirm)
        }
        preview.apply {
            pad(6, 10)
            sample.gravity = Gravity.CENTER
            sub.gravity = Gravity.CENTER
            sample.accessibilityLiveRegion = View.ACCESSIBILITY_LIVE_REGION_POLITE
            put(sample); put(sub, top = 4)
        }
        val content = if (wide) row().apply {
            put(column().apply { put(preview); put(actions, top = 12) }, w = sampleWidth)
            put(choices, left = 12, weight = 1f)
        } else column().apply { put(preview); put(choices) }
        val scroll = ScrollView(ui.ctx).apply { addView(content, MATCH_PARENT, WRAP_CONTENT) }
        addView(scroll, LinearLayout.LayoutParams(MATCH_PARENT, WRAP_CONTENT, 1f))
        if (!wide) put(actions, top = 12)
        paint()
    }
}
