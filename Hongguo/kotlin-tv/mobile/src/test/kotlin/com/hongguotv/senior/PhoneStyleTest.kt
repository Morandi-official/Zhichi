// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import org.junit.Assert.*
import org.junit.Test
import kotlin.math.pow

class PhoneStyleTest {
    // WCAG relative luminance for opaque sRGB. Keep the test independent of android.graphics.
    private fun luminance(color: Int): Double {
        assertEquals(255, color ushr 24)
        fun linear(shift: Int): Double {
            val channel = (color ushr shift and 255) / 255.0
            return if (channel <= 0.04045) channel / 12.92 else ((channel + .055) / 1.055).pow(2.4)
        }
        return .2126 * linear(16) + .7152 * linear(8) + .0722 * linear(0)
    }

    private fun contrast(fg: Int, bg: Int): Double {
        val a = luminance(fg)
        val b = luminance(bg)
        return (maxOf(a, b) + .05) / (minOf(a, b) + .05)
    }

    @Test fun everyPaletteAndThePlayerKeepTextAndControlsLegible() {
        for (palette in 0..2) for (cinema in listOf(false, true)) {
            val colors = PhoneStyle(palette, cinema)
            fun check(fg: Int, bg: Int, minimum: Double) {
                val ratio = contrast(fg, bg)
                assertTrue("Palette $palette cinema=$cinema, contrast $ratio < $minimum", ratio >= minimum)
            }
            with(colors) {
                for (background in listOf(bg, panel, surface)) {
                    check(textColor, background, 7.0)
                    check(muted, background, 7.0)
                    check(accent, background, 7.0)
                    check(edge, background, 3.0)
                }
                check(onAccent, accent, 7.0)
                check(accent, edge, 3.0)
                if (cinema) assertTrue(luminance(bg) < luminance(textColor))
            }
        }
    }

    @Test fun highContrastGivesBlackOnWhiteAndReversesForVideo() {
        val reading = PhoneStyle(PhoneStyle.HIGH)
        val video = PhoneStyle(PhoneStyle.HIGH, true)
        assertEquals(0xff000000.toInt(), reading.textColor)
        assertEquals(0xffffffff.toInt(), reading.bg)
        assertEquals(reading.textColor, video.bg)
        assertEquals(reading.bg, video.textColor)
        assertEquals(21.0, contrast(reading.textColor, reading.bg), .001)
    }

    @Test fun newPaletteWinsAndBothLegacyChoicesArePreserved() {
        assertEquals(PhoneStyle.WARM, PhoneStyle.resolvePalette(-1, true))
        assertEquals(PhoneStyle.DARK, PhoneStyle.resolvePalette(-1, false))
        for (oldLight in listOf(true, false)) {
            for (palette in 0..2) assertEquals(palette, PhoneStyle.resolvePalette(palette, oldLight))
        }
    }

    @Test fun fourOriginalSizeStepsStayWithinBounds() {
        assertEquals(listOf(.9f, 1f, 1.15f, 1.3f), (0..3).map { PhoneStyle.factor(it) })
        assertEquals(.9f, PhoneStyle.factor(-1), 0f)
        assertEquals(1.3f, PhoneStyle.factor(4), 0f)
    }

    @Test fun playbackClockKeepsLeadingZerosAndUnboundedHours() {
        assertEquals("00:00", PhoneStyle.clock(-1))
        assertEquals("00:09", PhoneStyle.clock(9_999))
        assertEquals("09:05", PhoneStyle.clock(545_000))
        assertEquals("59:59", PhoneStyle.clock(3_599_999))
        assertEquals("1:00:00", PhoneStyle.clock(3_600_000))
        assertEquals("100:07:59", PhoneStyle.clock(360_479_000))
    }
}
