// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Dialog
import android.content.res.ColorStateList
import android.graphics.Color
import android.graphics.drawable.ColorDrawable
import android.graphics.drawable.RippleDrawable
import android.text.format.DateFormat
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
    var draft: DisplayDraft? = null
        private set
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
        draft = null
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

    fun render(back: () -> Unit, favorites: () -> Unit = {}, refresh: () -> Unit): View = layout().apply {
        dismiss()
        setPadding(ui.dp(side), ui.dp(if (ui.land) 4 else 10), ui.dp(side), ui.dp(20))
        add(ui.header("设置", back))
        val display = DisplayDraft(prefs)
        add(setting("字体与配色", display.summary, false) { appearance(display.copy(), refresh) }, top = 10)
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
        ), split)
        if (prefs.favorites.isNotEmpty()) {
            add(setting("我的收藏", "${prefs.favorites.size} 部", false, favorites), top = 12)
        }
        add(ui.button("关于红果短剧", size = 18) {
            show("关于红果短剧") {
                add(ui.label("红果短剧 · 1.0.0-beta3", 19, true), top = 12)
                add(ui.label("观看记录、旧收藏和显示设置保存在这部手机上。字体调整不影响视频中自带的字幕。"), top = 12)
                add(ui.label("基于 jycao2/hongguoTV 二次开发，遵循 GPL-3.0 许可。", 18, color = ui.muted), top = 12)
                add(ui.button("知道了", primary = true) { dismiss() }, top = 20)
            }
        }, top = 20)
    }

    /** One accessible target for the name and the current value, including for TalkBack. */
    private fun setting(name: String, value: String, half: Boolean = split, click: () -> Unit): View {
        val available = if (half) (width - 12) / 2 else width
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

    fun appearance(choice: DisplayDraft, refresh: () -> Unit) {
        dismiss()
        if (ui.ctx.isFinishing || ui.ctx.isDestroyed) return
        draft = choice
        val panel = DisplayPanel(ui, choice)
        val popup = Dialog(ui.ctx)
        dialog = popup
        popup.requestWindowFeature(Window.FEATURE_NO_TITLE)
        popup.setTitle("字体与配色")
        popup.setContentView(panel.render(::dismiss) {
            val changed = choice != DisplayDraft(prefs)
            if (changed) prefs.setDisplay(choice.font, choice.weight, choice.palette)
            dismiss()
            if (changed) refresh()
        })
        popup.setOnDismissListener {
            if (dialog === popup) { dialog = null; draft = null }
        }
        popup.window?.setBackgroundDrawable(ColorDrawable(Color.TRANSPARENT))
        popup.show()
        popup.window?.setLayout(ui.dp(panel.width), WRAP_CONTENT)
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
