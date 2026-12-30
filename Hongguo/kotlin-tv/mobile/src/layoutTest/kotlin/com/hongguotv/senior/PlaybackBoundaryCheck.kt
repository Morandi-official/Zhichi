// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.content.Context
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.NetworkInfo
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import com.hongguotv.core.Detail
import com.hongguotv.core.Series
import com.hongguotv.nativeapp.ArtworkLoader
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.LooperMode
import org.robolectric.shadows.ShadowNetworkCapabilities
import org.robolectric.shadows.ShadowNetworkInfo
import java.util.concurrent.TimeUnit

/** The clock and network are simulated. No media URLs or real playback requests are needed. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "zh-rCN-mdpi")
@LooperMode(LooperMode.Mode.PAUSED)
class PlaybackBoundaryCheck {
    private class Session(val ctx: Activity) {
        val season = Detail(Series("123", "茶山来信"), listOf("101", "102", "103"))
        val prefs = PhonePrefs(ctx).apply { autoplay = true; wifiOnly = true; sleepUntil = 0 }
        val images = ArtworkLoader(ctx)
        val repo = PhoneRepository(ctx) { false }
        var sleeps = 0
        val engine = WatchEngine(ctx, repo, prefs, {}, prefs::save, {
            sleeps++
            prefs.sleepUntil = 0
        })

        @Suppress("DEPRECATION")
        fun network(cellular: Boolean) {
            val manager = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val type = if (cellular) ConnectivityManager.TYPE_MOBILE else ConnectivityManager.TYPE_WIFI
            val transport = if (cellular) NetworkCapabilities.TRANSPORT_CELLULAR else NetworkCapabilities.TRANSPORT_WIFI
            val info = ShadowNetworkInfo.newInstance(NetworkInfo.DetailedState.CONNECTED, type, 0, true, true)
            shadowOf(manager).setActiveNetworkInfo(info)
            val capabilities = ShadowNetworkCapabilities.newInstance()
            shadowOf(capabilities).addTransportType(transport)
            shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            shadowOf(manager).setNetworkCapabilities(requireNotNull(manager.activeNetwork), capabilities)
        }

        fun advance(ms: Long) = shadowOf(Looper.getMainLooper()).idleFor(ms, TimeUnit.MILLISECONDS)

        fun end(index: Int = 0) {
            // Substitute only the final signal from Media3. The real engine handles saving,
            // countdown, interruptions, and jumping to the next episode.
            engine.start(season, index, 86_000L)
            engine.foreground()
            WatchEngine::class.java.getDeclaredField("playing").apply {
                isAccessible = true
                setBoolean(engine, true)
            }
            WatchEngine::class.java.getDeclaredMethod("ended").apply {
                isAccessible = true
                invoke(engine)
            }
        }

        private fun View.labels(): List<TextView> {
            if (visibility != View.VISIBLE) return emptyList()
            if (this is TextView) return listOf(this)
            if (this !is ViewGroup) return emptyList()
            return (0 until childCount).flatMap { getChildAt(it).labels() }
        }

        /** Recreate just the controls and surface, as PhoneActivity does on a size change. */
        fun controls(w: Int, h: Int, check: (List<TextView>) -> Unit) {
            val original = engine.player
            val cinema = Cinema(PhoneUi(ctx, w, h, prefs, images, true), engine, prefs, {}, {}, {}, {})
            try {
                cinema.update()
                val root = cinema.root
                root.measure(View.MeasureSpec.makeMeasureSpec(w, View.MeasureSpec.EXACTLY),
                    View.MeasureSpec.makeMeasureSpec(h, View.MeasureSpec.EXACTLY))
                root.layout(0, 0, w, h)
                check(root.labels())
            } finally {
                cinema.dispose()
            }
            assertSame(original, engine.player)
        }
    }

    private fun scenario(block: Session.() -> Unit) {
        val activity = Robolectric.buildActivity(Activity::class.java).setup()
        val s = Session(activity.get())
        try {
            s.network(cellular = false)
            // Stop at the audio gate *after* next() chooses its episode, before transport opens.
            val audio = s.ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            shadowOf(audio).setNextFocusRequestResponse(AudioManager.AUDIOFOCUS_REQUEST_FAILED)
            s.block()
        } finally {
            s.engine.release()
            s.repo.close()
            s.images.close()
            activity.pause().stop().destroy()
        }
    }

    private fun List<TextView>.button(text: String) = first { it.isClickable && it.text.toString() == text }

    @Test fun tenSecondCountdownAdvancesExactlyOneEpisodeAndIgnoresAnImmediateSecondTap() = scenario {
        end()
        assertEquals(WatchState.COUNTDOWN, engine.state)
        assertEquals("10 秒后播放下一集", engine.message)
        assertFalse(engine.playing)
        assertEquals(1, prefs.record(season.series)!!.index)
        advance(9_500)
        assertEquals(0, engine.index)
        assertEquals("1 秒后播放下一集", engine.message)
        advance(500)
        assertEquals(1, engine.index)
        assertEquals(0L, engine.position)
        engine.next()
        assertEquals(1, engine.index)
        assertFalse(engine.canLoad())
        advance(10_500)
        assertEquals(1, engine.index)
    }

    @Test fun rotatingDoesNotResetTheClockAndStopAutoplayStillWorksAfterRebinding() = scenario {
        end()
        controls(360, 720) { labels -> assertTrue(labels.button("停止连播").height >= 56) }
        advance(4_000)
        prefs.font = 3
        controls(540, 320) { labels ->
            assertTrue(labels.any { it.text.toString() == "6 秒后播放下一集" })
            assertTrue(labels.button("停止连播").performClick())
        }
        assertEquals(WatchState.ENDED, engine.state)
        advance(12_000)
        assertEquals(0, engine.index)
        assertFalse(engine.playing)
        controls(320, 540) { labels ->
            assertTrue(labels.button("下一集").isEnabled)
            assertFalse(labels.any { it.text.toString() == "停止连播" })
        }
    }

    @Test fun finalEpisodeStopsAtTheSeasonBoundaryAndOffersReplayInsteadOfNext() = scenario {
        end(season.episodes.lastIndex)
        assertEquals(WatchState.ENDED, engine.state)
        assertTrue(prefs.record(season.series)!!.finished)
        for ((w, h) in listOf(360 to 720, 720 to 360)) {
            controls(w, h) { labels ->
                assertTrue(labels.any { it.text.toString() == "本季已看完" })
                assertTrue(labels.button("重新播放").isEnabled)
                assertFalse(labels.any { it.text.toString() in listOf("下一集", "停止连播") })
            }
        }
        advance(11_000)
        engine.next()
        assertEquals(season.episodes.lastIndex, engine.index)
        assertFalse(engine.playing)
    }

    @Test fun turningAutoplayOffStillOffersAManualNextEpisode() = scenario {
        prefs.autoplay = false
        end()
        advance(12_000)
        assertEquals(WatchState.ENDED, engine.state)
        assertEquals(0, engine.index)
        controls(720, 360) { labels -> assertTrue(labels.button("下一集").performClick()) }
        assertEquals(1, engine.index)
    }

    @Test fun backgroundingDuringTheCountdownPreventsPlaybackAfterUnlock() = scenario {
        end()
        advance(3_000)
        engine.background()
        advance(11_000)
        engine.foreground()
        advance(11_000)
        assertEquals(WatchState.ENDED, engine.state)
        assertEquals(0, engine.index)
        assertFalse(engine.playing)
    }

    @Test fun meteredNetworkInterruptsTheCountdownEvenWhenWifiLaterReturns() = scenario {
        end()
        advance(2_000)
        network(cellular = true)
        advance(1_000)
        assertEquals(WatchState.ENDED, engine.state)
        network(cellular = false)
        advance(12_000)
        assertEquals(0, engine.index)
        assertFalse(engine.canLoad())
    }

    @Test fun sleepDeadlineCancelsAutoplayAndFiresOnlyOnce() = scenario {
        end()
        advance(1_000)
        prefs.sleepUntil = System.currentTimeMillis()
        advance(12_000)
        assertEquals(1, sleeps)
        assertEquals(WatchState.ENDED, engine.state)
        assertEquals(0, engine.index)
        assertFalse(engine.playing)
    }
}
