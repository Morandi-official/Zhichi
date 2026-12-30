// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.RippleDrawable
import android.text.format.DateFormat
import android.util.TypedValue
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.Window
import android.view.accessibility.AccessibilityNodeInfo
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class PreferencesPage(val ui: PhoneUi, val prefs: PhonePrefs) {
    private val fontNames = listOf("标准", "大", "特大", "极大")
    private val factors = floatArrayOf(0.9f, 1f, 1.15f, 1.3f)
    private val side = when {
        ui.land && ui.w >= 760 -> 32
        ui.w >= 400 -> 20
        ui.w >= 350 -> 16
        else -> 12
    }
    private val width = ui.w - side * 2
    private val split = ui.land && width >= 520 && width >= 470 * ui.scale
    private val dialogWidth = (ui.w - 24).coerceIn(1, 520)
    private var dialog: Dialog? = null

    fun dismiss() {
        dialog?.dismiss()
        dialog = null
    }

    private fun layout(vertical: Boolean = true) = LinearLayout(ui.ctx).apply {
        orientation = if (vertical) LinearLayout.VERTICAL else LinearLayout.HORIZONTAL
        gravity = Gravity.CENTER_VERTICAL
        isBaselineAligned = false
    }

    private fun LinearLayout.add(
        child: View, top: Int = 0, left: Int = 0, weight: Float = 0f,
        width: Int = if (weight > 0) 0 else MATCH_PARENT, height: Int = WRAP_CONTENT
    ) {
        addView(child, LinearLayout.LayoutParams(width, height, weight).apply {
            setMargins(ui.dp(left), ui.dp(top), 0, 0)
        })
    }

    private fun LinearLayout.rows(items: List<View>, twoColumns: Boolean) {
        if (!twoColumns) {
            items.forEach { add(it, top = 12) }
            return
        }
        items.chunked(2).forEach { pair ->
            add(layout(false).apply {
                add(pair[0], weight = 1f, height = MATCH_PARENT)
                add(pair.getOrNull(1) ?: View(ui.ctx), left = 12, weight = 1f, height = MATCH_PARENT)
            }, top = 12)
        }
    }

    fun render(back: () -> Unit, refresh: () -> Unit): View = layout().apply {
        dismiss()
        setPadding(ui.dp(side), ui.dp(if (ui.land) 4 else 10), ui.dp(side), ui.dp(20))
        add(ui.header("设置", back))
        if (!ui.land) add(preview(ui.label("桂花巷里", 25, true),
            ui.label("第 12 集　接着看", 19, true, ui.muted)), top = 14)

        val until = prefs.sleepUntil
        val timer = if (until > System.currentTimeMillis()) DateFormat.format("HH:mm", until).toString() else "关"
        fun option(
            name: String, description: String, enabled: Boolean,
            labels: List<String> = listOf("开", "关"), save: (Boolean) -> Unit
        ): View =
            setting(name, if (enabled) "开" else "关") {
                choices(name, description, labels, if (enabled) 0 else 1, refresh) { save(it == 0) }
            }
        rows(listOf(
            setting("文字大小", fontNames[prefs.font]) { fontPreview(refresh) },
            option("按钮常显", "打开后，播放按钮会一直显示。轻点画面可以收起或找回按钮。",
                prefs.sticky) { prefs.sticky = it },
            option("同季自动连播", "每集播完等 10 秒。可以点「停止连播」。这一季结束就停下。",
                prefs.autoplay) { prefs.autoplay = it },
            setting("定时停止", timer) {
                choices("定时停止", "从现在开始计时。时间到了，播放会暂停。", listOf("15 分钟", "30 分钟", "60 分钟", "关闭定时"),
                    if (timer == "关") 3 else -1, refresh) { which ->
                    prefs.sleepUntil = if (which == 3) 0L else System.currentTimeMillis() +
                        intArrayOf(15, 30, 60)[which] * 60_000L
                }
            },
            option("仅用无线网络播放", "允许手机流量后，没有无线网络也会加载视频，可能产生费用。",
                prefs.wifiOnly, listOf("只用无线网络", "允许手机流量")) { prefs.wifiOnly = it },
            setting("背景颜色", if (prefs.light) "浅色" else "深色") {
                choices("背景颜色", "选择看着舒服的背景颜色。", listOf("深色", "浅色"),
                    if (prefs.light) 1 else 0, refresh) { prefs.light = it == 1 }
            }
        ), split)
        add(ui.button("关于红果短剧", size = 18) {
            show("关于红果短剧") {
                add(ui.label("红果短剧 · 1.0.0-beta2", 19, true), top = 12)
                add(ui.label("本应用是非官方客户端，与红果官方无关联。观看记录和收藏保存在这部手机上。"), top = 12)
                add(ui.label("基于 jycao2/hongguoTV 二次开发，遵循 GPL-3.0 许可。", 18, color = ui.muted), top = 12)
                add(ui.button("知道了", primary = true) { dismiss() }, top = 20)
            }
        }, top = 20)
    }

    /** One accessible target for the name and the current value, including for TalkBack. */
    private fun setting(name: String, value: String, click: () -> Unit): View {
        val available = if (split) (width - 12) / 2 else width
        val nameView = ui.label(name, 20, true)
        val valueView = ui.label(value, 20, true, ui.accent).apply {
            gravity = Gravity.END or Gravity.CENTER_VERTICAL
            val arrow = ui.icon("chev", 20, ui.muted)
            arrow.setBounds(0, 0, ui.dp(20), ui.dp(20))
            compoundDrawablePadding = ui.dp(8)
            setCompoundDrawables(null, null, arrow, null)
        }
        val stack = nameView.paint.measureText(name) + valueView.paint.measureText(value) > ui.dp(available - 72)
        return layout(stack).apply {
            minimumHeight = ui.dp(if (ui.land) 62 else 66)
            setPadding(ui.dp(16), ui.dp(10), ui.dp(12), ui.dp(10))
            val ripple = (ui.textColor and 0x00ffffff) or 0x26000000
            background = RippleDrawable(ColorStateList.valueOf(ripple), ui.shape(ui.panel, 16, ui.edge), null)
            nameView.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            valueView.importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
            add(nameView, weight = if (stack) 0f else 1f)
            add(valueView, top = if (stack) 6 else 0, width = if (stack) MATCH_PARENT else WRAP_CONTENT)
            contentDescription = "$name，当前$value"
            isFocusable = true
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
            accessibilityDelegate = object : View.AccessibilityDelegate() {
                override fun onInitializeAccessibilityNodeInfo(host: View, info: AccessibilityNodeInfo) {
                    super.onInitializeAccessibilityNodeInfo(host, info)
                    info.className = Button::class.java.name
                }
            }
            setOnClickListener { click() }
        }
    }

    private fun preview(title: TextView, progress: TextView) = layout().apply {
        setPadding(ui.dp(16), ui.dp(16), ui.dp(16), ui.dp(16))
        background = ui.shape(ui.panel, 18, ui.edge)
        add(ui.label("文字大小示例", 17, true, ui.muted))
        add(title, top = 12)
        add(progress, top = 6)
    }

    private fun fontPreview(refresh: () -> Unit) = show("文字大小") {
        var chosen = prefs.font
        val title = ui.label("桂花巷里", 25, true)
        val progress = ui.label("第 12 集　接着看", 19, true, ui.muted)
        val titlePx = title.textSize / factors[chosen]
        val textPx = progress.textSize / factors[chosen]
        add(preview(title, progress), top = 12)
        val buttons = mutableListOf<TextView>()
        fun select(i: Int) {
            chosen = i
            title.setTextSize(TypedValue.COMPLEX_UNIT_PX, titlePx * factors[i])
            progress.setTextSize(TypedValue.COMPLEX_UNIT_PX, textPx * factors[i])
            buttons.forEachIndexed { which, button ->
                val selected = which == i
                button.isSelected = selected
                button.setTextColor(if (selected) ui.onAccent else ui.textColor)
                button.background = ui.shape(if (selected) ui.accent else ui.panel, 16, if (selected) 0 else ui.edge)
                val check = if (selected) ui.icon("check", 20, ui.onAccent).apply {
                    setBounds(0, 0, ui.dp(20), ui.dp(20))
                } else null
                button.setCompoundDrawables(check, null, null, null)
                button.compoundDrawablePadding = ui.dp(4)
            }
        }
        fontNames.forEachIndexed { i, label -> buttons.add(ui.button(label) { select(i) }) }
        select(chosen)
        rows(buttons, dialogWidth >= 220 * ui.scale)
        add(ui.label("片中自带的字幕大小不会改变。", 17, color = ui.muted), top = 12)
        add(ui.button("保存", primary = true) {
            prefs.font = chosen
            dismiss()
            refresh()
        }, top = 16)
        add(ui.button("取消") { dismiss() }, top = 12)
    }

    private fun choices(
        name: String, description: String, labels: List<String>, selected: Int, refresh: () -> Unit, save: (Int) -> Unit
    ) = show(name) {
        add(ui.label(description, 18, color = ui.muted), top = 12)
        val buttons = labels.mapIndexed { i, item ->
            ui.button(item, if (i == selected) "check" else "", primary = i == selected) {
                save(i)
                dismiss()
                refresh()
            }.apply { isSelected = i == selected }
        }
        rows(buttons, ui.land && dialogWidth >= 400 * ui.scale)
        add(ui.button("取消") { dismiss() }, top = 20)
    }

    private fun show(title: String, content: LinearLayout.() -> Unit) {
        dismiss()
        if (ui.ctx.isFinishing || ui.ctx.isDestroyed) return
        val body = layout().apply {
            setPadding(ui.dp(16), ui.dp(18), ui.dp(16), ui.dp(18))
            add(ui.label(title, 24, true))
            content()
        }
        // Small landscape windows and very large fonts must still reach Save and Cancel.
        val scroll = ScrollView(ui.ctx).apply {
            background = ui.shape(ui.bg, 20, ui.edge)
            addView(body, MATCH_PARENT, WRAP_CONTENT)
        }
        val popup = Dialog(ui.ctx)
        dialog = popup
        popup.requestWindowFeature(Window.FEATURE_NO_TITLE)
        popup.setTitle(title)
        popup.setContentView(scroll)
        popup.setOnDismissListener { if (dialog === popup) dialog = null }
        popup.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        popup.show()
        popup.window?.setLayout(ui.dp(dialogWidth), WRAP_CONTENT)
    }
}
