    // SPDX-License-Identifier: GPL-3.0-only
    // Zhichi's single-APK interface. Only Android framework types cross loaders.
    override fun getClassLoader(): ClassLoader = javaClass.classLoader!!
    override fun getCacheDir(): java.io.File = java.io.File(super.getCacheDir(),"hongguo").apply { mkdirs() }
    override fun getExternalCacheDir(): java.io.File? = super.getExternalCacheDir()?.let {
        java.io.File(it,"hongguo").apply { mkdirs() }
    }
    fun duoTheme(): Int = R.style.AppTheme
    private val duoSeries = Regex("[0-9]{1,24}")
    private val duoEpisode = Regex("[0-9]{1,30}|v1_[A-Za-z0-9_-]{1,60}")
    private var duoOpening: String? = null
    private var duoKind = 1001
    private var duoLevel = 1f
    fun duoBrowse(): Boolean = foreground && hasWindowFocus() && ::library.isInitialized &&
        library.isLoaded && !tvTools.showing && !updater.showing &&
        ((screen=="catalog" && tab in 0..2 && collection==null) || screen=="detail")
    fun duoId(): String? {
        if(screen!="player" || tab==6 || !foreground || playError) return null
        val data=detail ?: return null
        val ep=data.episodes.getOrNull(episodeIndex) ?: return null
        val id=data.series.id
        if(!duoSeries.matches(id)||!duoEpisode.matches(ep)) return null
        val kind=if(duoOpening==id) duoKind else if(library.contentType==ContentType.COMIC) 1004 else 1001
        return "hg:"+id+":"+kind+":"+ep
    }
    fun duoOpen(series:String,kind:Int,episode:String,ms:Long):Boolean {
        if(isFinishing || isDestroyed || !foreground || !::library.isInitialized || !library.isLoaded) return false
        if(!duoSeries.matches(series)||!duoEpisode.matches(episode)||(kind!=1001 && kind!=1004)) return false
        val pos=ms.coerceIn(0L,86_400_000L)
        duoKind=kind
        duoOpening=series
        if(detail?.series?.id==series && screen=="player"){
            val index=detail?.episodes?.indexOf(episode) ?: -1
            if(index>=0) {
                if(index!=episodeIndex || playError) playEpisode(index,pos,autoplay=false)
                else duoAdjust(pos,false,1f)
                return true
            }
        }
        val entry=Series(series,"")
        val target=CloudProgress(entry,episode,0,pos,0L,0L)
        openDetail(entry,resume=true,autoplay=false,cloud=target)
        return true
    }
    fun duoPlayer(): Bundle? {
        if(duoId()==null) return null
        val p=player ?: return null
        return Bundle().apply {
            putLong("pos",currentPosition().coerceAtLeast(0))
            putLong("duration",p.duration.coerceAtLeast(0))
            putFloat("speed",p.playbackParameters.speed)
            putBoolean("play",p.playWhenReady && !pausedForLifecycle && p.playbackState!=Player.STATE_ENDED)
            putBoolean("running",p.isPlaying)
            putBoolean("ready",playbackReady && p.playbackState==Player.STATE_READY)
            putFloat("gain",p.volume)
            putInt("session",p.audioSessionId)
        }
    }
    fun duoAdjust(ms:Long,play:Boolean,speed:Float) {
        if(duoId()==null) return
        val p=player ?: return
        if(ms>=0 && playbackReady) p.seekTo(ms.coerceAtMost(86_400_000L))
        if(speed.isFinite() && speed in 0.5f..3.5f && kotlin.math.abs(p.playbackParameters.speed-speed)>.001f) {
            sessionSpeed=speed
            p.setPlaybackSpeed(speed)
        }
        if(p.playWhenReady!=play || requestedAutoplay!=play || (play && pausedForLifecycle)) {
            requestPlayback(play)
            if(play && playbackReady) hidePlaybackOverlay()
        }
    }
    fun duoGain(gain:Float) {
        if(gain.isFinite()){
            duoLevel=gain.coerceIn(0f,1f)
            player?.let { if(it.volume!=duoLevel)it.volume=duoLevel }
        }
    }
