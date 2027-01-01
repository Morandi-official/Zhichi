// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.Activity
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.C
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import com.hongguotv.core.Detail
import com.hongguotv.core.PlaybackRateLimitedException
import com.hongguotv.core.PlaybackThrottledException
import com.hongguotv.core.UnplayableVideoException
import java.util.concurrent.Executors
import java.util.concurrent.Future

enum class WatchState { IDLE, LOADING, READY, ASK_DATA, OFFLINE, WAITING, ERROR, ENDED, COUNTDOWN }

// A slow video decoder can still be draining after the audio clock passes the end.
// Keep the display and resume point in range. Only STATE_ENDED may start autoplay.
internal fun episodePosition(raw: Long, duration: Long): Long =
    raw.coerceIn(0L, if (duration > 0L) duration else Long.MAX_VALUE)

/** One player per Activity. All state changes run on the main thread, except the read-only
 * [canLoad] check used by the repository before opening a video request. Rotation only rebinds
 * the surface. Picking an episode or leaving the app never creates a second player. */
@androidx.annotation.OptIn(UnstableApi::class)
class WatchEngine(
    val activity: Activity,
    val repo: PhoneRepository,
    val prefs: PhonePrefs,
    val onState: () -> Unit,
    val onSave: (Detail, Int, Long, Long, Boolean) -> Unit,
    val onSleep: () -> Unit
) {
    private val main = Handler(Looper.getMainLooper())
    private val worker = Executors.newSingleThreadExecutor()
    private val connectivity = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    private val audio = activity.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    private var released = false
    private var foreground = false
    private var listeningForNetwork = false
    @Volatile private var mediaOpen = false
    @Volatile private var allowMobile = false
    private var generation = 0
    private var pending: Future<*>? = null
    private var attached = false
    private var reachedReady = false
    private var savedPosition = 0L
    private var savedDuration = 0L
    private var finished = false
    private var resumeAfterPicker = false
    private var nextAllowedAt = 0L
    private var autoplayAt = 0L
    private var retryAt = 0L
    private var lastSavedAt = 0L
    private var lastSavedEnd: Boolean? = null

    // The visible controls share the playback watchdog instead of running a second clock.
    internal var progressListener: (() -> Unit)? = null

    var detail: Detail? = null
        private set
    var index = 0
        private set
    var playing = false
        private set
    var state = WatchState.IDLE
        private set
    var message = ""
        private set
    val position: Long get() = episodePosition(if (attached) player.currentPosition else savedPosition, duration)
    val duration: Long get() = if (attached) player.duration.takeIf { it > 0 } ?: savedDuration else savedDuration

    val player: ExoPlayer = ExoPlayer.Builder(activity,
        DefaultRenderersFactory(activity).setEnableDecoderFallback(true)).build().apply {
        setHandleAudioBecomingNoisy(true)
        addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                if (!attached || finished) return
                when (playbackState) {
                    Player.STATE_READY -> {
                        if (!currentTracks.isTypeSelected(C.TRACK_TYPE_VIDEO)) {
                            failure(VideoUnsupported())
                            return
                        }
                        if (!reachedReady) {
                            reachedReady = true
                            save()
                        }
                        publish(WatchState.READY)
                    }
                    Player.STATE_BUFFERING -> if (playing) publish(WatchState.LOADING, "正在加载…")
                    Player.STATE_IDLE -> Unit // Stop, prepare and playback errors have their own transitions.
                    Player.STATE_ENDED -> ended()
                }
            }

            override fun onIsLoadingChanged(isLoading: Boolean) {
                // A paused player can still be refilling its buffer.
                if (attached && !playing) scheduleTick()
            }

            override fun onPlayWhenReadyChanged(playWhenReady: Boolean, reason: Int) {
                if (!playWhenReady && reason == Player.PLAY_WHEN_READY_CHANGE_REASON_AUDIO_BECOMING_NOISY) {
                    this@WatchEngine.pause()
                }
            }

            override fun onPlayerError(error: PlaybackException) {
                if (attached) failure(error)
            }
        })
    }

    private fun publish(value: WatchState, text: String = "") {
        state = value
        message = text
        scheduleTick()
        if (!released) onState()
    }

    fun start(detail: Detail, index: Int, position: Long) {
        if (released || index !in detail.episodes.indices) return
        save()
        closeMedia()
        abandonFocus()
        resumeAfterPicker = false
        this.detail = detail
        this.index = index
        savedPosition = position.coerceAtLeast(0L)
        savedDuration = 0L
        finished = false
        lastSavedEnd = null
        state = WatchState.READY
        if (foreground) play() else publish(WatchState.READY)
    }

    fun next() {
        val current = detail ?: return
        val now = SystemClock.elapsedRealtime()
        if (!foreground || now < nextAllowedAt || index >= current.episodes.lastIndex) return
        nextAllowedAt = now + 500
        start(current, index + 1, 0)
    }

    fun play() {
        val current = detail ?: return
        if (released || !foreground || playing || checkSleep()) return
        if (!checkNetwork(prompt = true) || waitingForServer()) return
        if (!requestFocus()) {
            publish(WatchState.ERROR, "暂时无法播放声音，请稍后再试。")
            return
        }
        if (finished) {
            closeMedia()
            savedPosition = 0L
            finished = false
        }
        playing = true
        if (attached) {
            player.play()
            publish(if (player.playbackState == Player.STATE_READY) WatchState.READY else WatchState.LOADING)
            return
        }
        mediaOpen = true
        publish(WatchState.LOADING, "正在加载…")
        val ticket = generation
        val episode = index
        pending = worker.submit {
            val result = runCatching { repo.media(current, episode) }
            main.post {
                // Both a switch of episode and a pause while resolving invalidate old responses.
                if (released || generation != ticket || !playing || checkSleep() || !checkNetwork()) return@post
                pending = null
                result.onSuccess { source ->
                    player.setMediaSource(source, savedPosition)
                    attached = true
                    player.prepare()
                    player.play()
                }.onFailure { failure(it) }
            }
        }
    }

    private fun save() {
        val current = detail ?: return
        // Failed loads must not replace a previously watched episode or blank its duration.
        if (!reachedReady && !finished) return
        val pos = position
        val length = duration
        lastSavedAt = SystemClock.elapsedRealtime()
        // Pausing, rotating and leaving at the same position must not rewrite
        // the entire history. A completed episode always advances the record.
        if (lastSavedEnd == finished && savedPosition == pos && savedDuration == length) return
        savedPosition = pos
        savedDuration = length
        lastSavedEnd = finished
        onSave(current, index, pos, length, finished)
    }

    /** Pause alone leaves Media3 free to refill its buffer. Close the transport as well
     * before going into the background, switching networks or changing episode. */
    private fun closeMedia() {
        mediaOpen = false
        generation++
        pending?.cancel(true)
        pending = null
        repo.cancelMedia()
        attached = false
        reachedReady = false
        playing = false
        player.pause()
        player.stop()
        player.clearMediaItems()
    }

    fun pause() {
        if (state == WatchState.COUNTDOWN) return stopAutoplay()
        if (!playing) return
        save()
        playing = false
        if (attached) player.pause() else closeMedia()
        abandonFocus()
        publish(WatchState.READY)
    }

    fun suspendForPicker() {
        resumeAfterPicker = playing
        pause()
    }

    fun cancelPicker() {
        val resume = resumeAfterPicker
        resumeAfterPicker = false
        if (resume) play()
    }

    private fun interrupt() {
        resumeAfterPicker = false
        val hadMedia = mediaOpen
        mediaOpen = false
        pause()
        if (hadMedia && attached) closeMedia()
        abandonFocus()
    }

    private fun ended() {
        val continueSeason = playing && foreground && prefs.autoplay &&
            index < (detail?.episodes?.lastIndex ?: -1)
        finished = true
        playing = false
        save()
        player.pause()
        if (continueSeason) {
            autoplayAt = SystemClock.elapsedRealtime() + 10_000
            publish(WatchState.COUNTDOWN, "10 秒后播放下一集")
        } else {
            abandonFocus()
            publish(WatchState.ENDED, "本集已看完")
        }
    }

    fun stopAutoplay() {
        if (state != WatchState.COUNTDOWN) return
        abandonFocus()
        publish(WatchState.ENDED, "本集已看完")
    }

    private class VideoUnsupported : java.io.IOException()
    private fun failure(error: Throwable) {
        if (!checkNetwork()) return
        save()
        closeMedia()
        abandonFocus()
        resumeAfterPicker = false
        if (error is VideoUnsupported || (error is PlaybackException && error.errorCode in 4001..4005)) {
            publish(WatchState.ERROR, "这部手机暂时解码不了，请换一集或换部剧试试。")
            return
        }
        when (error) {
            is PlaybackThrottledException -> retryAt = SystemClock.elapsedRealtime() + error.remainingMs
            is PlaybackRateLimitedException -> retryAt = SystemClock.elapsedRealtime() +
                (error.retryAfterMs.takeIf { it > 0 } ?: 30_000L)
            is UnplayableVideoException -> return publish(WatchState.ERROR, "这集暂时无法播放，请选其他集。")
        }
        if (!waitingForServer()) publish(WatchState.ERROR, error.viewerMessage("视频"))
    }

    fun retry() {
        if (state == WatchState.ERROR) play()
        else if (state == WatchState.WAITING && checkNetwork(prompt = true) && !waitingForServer()) {
            publish(WatchState.READY, "请点继续播放")
        }
    }

    private fun waitingForServer(): Boolean {
        val wait = retryAt - SystemClock.elapsedRealtime()
        if (wait <= 0) return false
        val text = "服务繁忙，请等 ${(wait + 999) / 1000} 秒再试"
        if (state != WatchState.WAITING || message != text) publish(WatchState.WAITING, text)
        return true
    }

    private enum class Connection { WIFI, OTHER, OFFLINE }

    @Suppress("DEPRECATION")
    private fun connection(): Connection {
        return try {
            if (Build.VERSION.SDK_INT >= 23) {
                val network = connectivity.activeNetwork ?: return Connection.OFFLINE
                val caps = connectivity.getNetworkCapabilities(network) ?: return Connection.OFFLINE
                when {
                    !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) ||
                        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_CAPTIVE_PORTAL) -> Connection.OFFLINE
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> Connection.OTHER
                    caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) ||
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> Connection.WIFI
                    else -> Connection.OTHER
                }
            } else {
                val info = connectivity.activeNetworkInfo
                when {
                    info?.isConnected != true -> Connection.OFFLINE
                    info.type == ConnectivityManager.TYPE_WIFI ||
                        info.type == ConnectivityManager.TYPE_ETHERNET -> Connection.WIFI
                    else -> Connection.OTHER
                }
            }
        } catch (_: SecurityException) {
            Connection.OFFLINE
        }
    }

    private fun permits(network: Connection) = network != Connection.OFFLINE &&
        (network == Connection.WIFI || allowMobile || !prefs.wifiOnly)

    fun canLoad(): Boolean = mediaOpen && permits(connection())

    private fun checkNetwork(prompt: Boolean = false): Boolean {
        val network = connection()
        if (permits(network)) return true
        if (mediaOpen || playing || resumeAfterPicker) interrupt()
        val target = when {
            !prompt && state == WatchState.WAITING -> WatchState.WAITING
            network == Connection.OFFLINE -> WatchState.OFFLINE
            else -> WatchState.ASK_DATA
        }
        val text = when (target) {
            WatchState.WAITING -> if (network == Connection.OFFLINE) "正在等待网络恢复" else "正在等无线网络"
            WatchState.OFFLINE -> "网络断开了"
            else -> "用手机流量看剧可能产生费用。"
        }
        if (state != target || message != text) publish(target, text)
        return false
    }

    fun waitWifi() {
        if (state != WatchState.ASK_DATA && state != WatchState.OFFLINE) return
        publish(WatchState.WAITING, if (state == WatchState.OFFLINE) "正在等待网络恢复" else "正在等无线网络")
    }

    fun allowData() {
        if (state != WatchState.ASK_DATA || !foreground) return
        allowMobile = connection() == Connection.OTHER
        play()
    }

    private fun networkChanged() {
        if (!foreground || detail == null || state == WatchState.ENDED) return
        if (state == WatchState.COUNTDOWN) {
            if (!permits(connection())) interrupt()
            return
        }
        if (!checkNetwork()) return
        if (state == WatchState.ASK_DATA || state == WatchState.OFFLINE || state == WatchState.WAITING) {
            if (!waitingForServer()) publish(WatchState.READY, "请点继续播放")
        }
    }

    private val networkCallback = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) { main.post { networkChanged() } }
        override fun onLost(network: Network) { main.post { networkChanged() } }
        override fun onCapabilitiesChanged(network: Network, caps: NetworkCapabilities) {
            main.post { networkChanged() }
        }
    }

    // No automatic audio-focus recovery. Even a transient interruption (including ducking
    // during a call) must leave the app silent until the viewer explicitly taps Continue.
    private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
        if (change < 0 && !released) {
            resumeAfterPicker = false
            pause()
        }
    }
    private val focusRequest = if (Build.VERSION.SDK_INT >= 26) {
        AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build())
            .setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(focusListener, main)
            .build()
    } else null
    private var hasFocus = false

    @Suppress("DEPRECATION")
    private fun requestFocus(): Boolean {
        if (!hasFocus) {
            val result = if (Build.VERSION.SDK_INT >= 26) audio.requestAudioFocus(requireNotNull(focusRequest))
                else audio.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN)
            hasFocus = result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
        }
        return hasFocus
    }

    @Suppress("DEPRECATION")
    private fun abandonFocus() {
        if (!hasFocus) return
        hasFocus = false
        if (Build.VERSION.SDK_INT >= 26) audio.abandonAudioFocusRequest(requireNotNull(focusRequest))
        else audio.abandonAudioFocus(focusListener)
    }

    private fun checkSleep(): Boolean {
        val deadline = prefs.sleepUntil
        if (deadline <= 0 || System.currentTimeMillis() < deadline) return false
        interrupt()
        onSleep()
        return true
    }

    private fun scheduleTick() {
        main.removeCallbacks(tick)
        if (!foreground || released || detail == null) return
        // Keep the network fallback when streaming, during countdown and on
        // phones without a default-network callback. Idle screens need no poll.
        val interval = when {
            state == WatchState.COUNTDOWN ->
                (autoplayAt - SystemClock.elapsedRealtime()).coerceIn(1L, 1_000L)
            playing || (mediaOpen && !finished && (!listeningForNetwork || player.isLoading)) -> 500L
            state == WatchState.WAITING || state == WatchState.ASK_DATA || state == WatchState.OFFLINE -> 1_000L
            else -> Long.MAX_VALUE
        }
        val sleep = prefs.sleepUntil
        val delay = if (sleep > 0) minOf(interval, (sleep - System.currentTimeMillis()).coerceAtLeast(1L))
            else interval
        if (delay != Long.MAX_VALUE) main.postDelayed(tick, delay)
    }

    private val tick = object : Runnable {
        override fun run() {
            if (!foreground || released || detail == null) return
            if (!checkSleep()) {
                // Also covers API 21–23 and devices whose network callbacks are delayed.
                networkChanged()
                val now = SystemClock.elapsedRealtime()
                if (state == WatchState.COUNTDOWN) {
                    val left = autoplayAt - now
                    if (left <= 0) {
                        next()
                        return
                    } else {
                        val text = "${(left + 999) / 1000} 秒后播放下一集"
                        if (message != text) publish(WatchState.COUNTDOWN, text)
                    }
                }
                if (playing && attached) {
                    if (state == WatchState.READY) progressListener?.invoke()
                    if (now - lastSavedAt >= 4_000L) save()
                }
            }
            scheduleTick()
        }
    }

    fun foreground() {
        if (released || foreground) return
        foreground = true
        if (Build.VERSION.SDK_INT >= 24) {
            listeningForNetwork = runCatching { connectivity.registerDefaultNetworkCallback(networkCallback) }.isSuccess
        }
        if (detail != null) main.post(tick)
    }

    fun background() {
        if (!foreground) return
        foreground = false
        main.removeCallbacks(tick)
        if (listeningForNetwork) {
            runCatching { connectivity.unregisterNetworkCallback(networkCallback) }
            listeningForNetwork = false
        }
        interrupt()
    }

    fun leave() {
        if (released || detail == null) return
        main.removeCallbacks(tick)
        save()
        closeMedia()
        abandonFocus()
        allowMobile = false
        resumeAfterPicker = false
        detail = null
        index = 0
        savedPosition = 0L
        savedDuration = 0L
        finished = false
        publish(WatchState.IDLE)
    }

    fun release() {
        if (released) return
        leave()
        background()
        released = true
        progressListener = null
        worker.shutdownNow()
        main.removeCallbacksAndMessages(null)
        player.release()
    }
}
