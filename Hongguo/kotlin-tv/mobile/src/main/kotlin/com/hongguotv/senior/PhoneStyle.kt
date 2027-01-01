// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

/** Opaque sRGB colours shared by the preview and the actual app. */
class PhoneStyle(palette: Int, cinema: Boolean = false) {
    companion object {
        const val WARM = 0
        const val DARK = 1
        const val HIGH = 2
        private val factors = floatArrayOf(.9f, 1f, 1.15f, 1.3f)
        fun factor(font: Int) = factors[font.coerceIn(0, factors.lastIndex)]

        /** Old installations stored a Boolean and did not record the default. */
        internal fun resolvePalette(saved: Int, oldLight: Boolean): Int = when (saved) {
            WARM, DARK, HIGH -> saved
            else -> if (oldLight) WARM else DARK
        }

        // Avoid String.format and its per-tick formatter and argument array.
        internal fun clock(ms: Long): String {
            val seconds = ms.coerceAtLeast(0) / 1000
            return buildString(8) {
                if (seconds >= 3600) append(seconds / 3600).append(':')
                val minute = (seconds / 60 % 60).toInt()
                val second = (seconds % 60).toInt()
                if (minute < 10) append('0')
                append(minute).append(':')
                if (second < 10) append('0')
                append(second)
            }
        }
    }

    // Keep the player dark to avoid a bright border around the video.
    private val high = palette == HIGH
    private val dark = cinema || palette == DARK
    private fun tint(warm: Int, night: Int, contrast: Int, cinemaContrast: Int) =
        0xff000000.toInt() or when {
            high && dark -> cinemaContrast
            high -> contrast
            dark -> night
            else -> warm
        }

    val bg        = tint(0xFFFCF3, 0x0D1521, 0xFFFFFF, 0x000000)
    val panel     = tint(0xFFFFFF, 0x192738, 0xFFFFFF, 0x08101B)
    val surface   = tint(0xF5F0E5, 0x243448, 0xF5F7FA, 0x142032)
    val textColor = tint(0x1B1B19, 0xFAFCFF, 0x000000, 0xFFFFFF)
    val muted     = tint(0x4C3D36, 0xDCEAF5, 0x131D27, 0xE8F1FF)
    val accent    = tint(0x691E08, 0xFFDE82, 0x002A5B, 0xFFE073)
    val onAccent  = tint(0xFFFFFF, 0x201A0D, 0xFFFFFF, 0x000000)
    // Also used as the progress track. It must differ from both the fill and the panel.
    val edge      = tint(0x948476, 0x708098, 0x697DA0, 0x6B809F)
}
