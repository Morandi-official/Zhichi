// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.app.ActivityManager
import android.content.Context
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.DataSource
import androidx.media3.exoplayer.source.MediaSource
import androidx.media3.exoplayer.source.ProgressiveMediaSource
import com.hongguotv.core.CatalogPage
import com.hongguotv.core.ContentRepository
import com.hongguotv.core.ContentType
import com.hongguotv.core.Detail
import com.hongguotv.core.RemoteVideo
import com.hongguotv.core.RequestScope
import com.hongguotv.core.Series
import com.hongguotv.core.StreamInfo
import com.hongguotv.core.UnplayableVideoException
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import java.io.Closeable
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.ExecutionException
import java.util.concurrent.FutureTask

/** Only share overlapping reads. A later retry must never reuse a previous response or error. */
private class PendingReads<K : Any, V> {
    private val requests = ConcurrentHashMap<K, FutureTask<V>>()

    fun read(key: K, fetch: () -> V): V {
        if (Thread.currentThread().isInterrupted) throw cancelled()
        val request = FutureTask { fetch() }
        val existing = requests.putIfAbsent(key, request)
        if (existing == null) {
            // Run on the current worker so RequestScope still owns the network calls.
            try { request.run() } finally { requests.remove(key, request) }
        }
        try {
            return (existing ?: request).get()
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            throw cancelled()
        } catch (e: ExecutionException) {
            throw e.cause ?: e
        }
    }
}

/** 阻塞接口，由调用方在工作线程执行。浏览和播放各自拥有独立的请求作用域。 */
@androidx.annotation.OptIn(UnstableApi::class)
class PhoneRepository internal constructor(
    private val catalog: ContentRepository,
    private val preferredHeight: Int = 1080,
    private val allowed: () -> Boolean,
) : Closeable {
    // 低内存手机优先较小的视频分块总量，不保留 Activity 引用。
    constructor(context: Context, allowed: () -> Boolean) : this(
        mobileCatalog(),
        if ((context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager)?.isLowRamDevice == true)
            480 else 1080,
        allowed,
    )

    private val browsing = RequestScope()
    private val firstPage = PendingReads<Unit, CatalogPage>()
    private val details = PendingReads<Series, Detail>()
    private val video = catalog.childTransport(catalog.http.videoTransport(allowed))
    private var session: EpisodeSession? = null

    @Volatile private var backupCatalog = false
    private fun CatalogPage.forPhone() = copy(
        items = items.mapNotNull { if (it.isPromotion()) null else it.withPhoneCover() }
    )

    fun list(category: String, query: String, page: Int): CatalogPage = browsing.run {
        require(page in 1..100)
        val all = query.isBlank() && category.trim() in setOf("", "全部")
        if (!all) return@run catalog.phonePage(category.trim(), query.trim(), page).forPhone()
        // Keep page numbers on the selected source. Search and individual categories
        // must never silently turn into another list.
        if (page > 1) return@run (if (backupCatalog) catalog.realDrama(page) else catalog.home(page)).forPhone()
        // Opening 找剧看 while the initial recommendation is loading needs this same page.
        firstPage.read(Unit, ::loadFirstPage)
    }

    private fun loadFirstPage(): CatalogPage {
        val first = try {
            catalog.home(1).forPhone()
        } catch (e: Exception) {
            if (!e.tryOtherCatalog() || browsing.isCancelled) throw e
            null
        }
        if (first != null && first.items.isNotEmpty()) {
            backupCatalog = false
            return first
        }
        if (browsing.isCancelled || Thread.currentThread().isInterrupted) throw cancelled()
        val other = catalog.realDrama(1).forPhone()
        backupCatalog = true
        return other
    }

    fun detail(series: Series): Detail = browsing.run {
        if (series.isPromotion()) throw IOException("这部剧暂时不能看")
        // 仅取当前剧和分集，跳过相关推荐、同名剧搜索和其他推广入口。
        // Match the entire card because the directory can reuse its metadata.
        details.read(series) {
            val result = catalog.detailFeed(series)
            if (result.series.isPromotion()) throw IOException("这部剧暂时不能看")
            val card = result.series.withPhoneCover()
            if (card === result.series) result else result.copy(series = card)
        }
    }

    fun media(detail: Detail, index: Int): MediaSource {
        val id = detail.episodes.getOrNull(index) ?: throw IOException("这一集暂时不能看")
        if (detail.series.isPromotion()) throw IOException("这部剧暂时不能看")
        val current = synchronized(this) {
            if (browsing.isCancelled || Thread.currentThread().isInterrupted) throw cancelled()
            cancelMedia()
            EpisodeSession(allowed).also { session = it }
        }
        try {
            val tiers = current.run { video.ladder(id) }
            val remote = current.prepare(video.http, tiers, preferredHeight)
            // 只交付这一集的 MP4。Media3 不接收外部网址、广告配置或第三方 HLS 播放列表。
            val item = MediaItem.Builder().setMediaId(id).setUri("hongguotv://episode/$id")
                .setMimeType(MimeTypes.VIDEO_MP4).build()
            val factory = DataSource.Factory { EpisodeDataSource(remote, current) }
            return ProgressiveMediaSource.Factory(factory).createMediaSource(item)
        } catch (problem: Exception) {
            synchronized(this) { if (session === current) cancelMedia() }
            throw problem
        }
    }

    @Synchronized fun cancelMedia() {
        session?.close()
        session = null
    }

    @Synchronized override fun close() {
        if (browsing.isCancelled) return
        browsing.cancel()
        cancelMedia()
        // childTransport 与目录共享连接池和调度器，仅在整个仓库销毁时释放。
        catalog.http.dispatcher.cancelAll()
        val http = catalog.http
        Thread({
            http.connectionPool.evictAll()
            http.dispatcher.executorService.shutdown()
        }, "mobile-network-close").start()
    }
}

private val aliases = mapOf(
    "家庭" to listOf("家庭", "家庭情感", "家庭伦理", "家庭生活", "亲情"),
    "乡村" to listOf("乡村", "农村", "乡村生活", "乡土", "田园"),
    "古装" to listOf("古装", "古代", "古装言情", "古风"),
)

internal fun ContentRepository.phonePage(
    category: String, query: String, page: Int,
    searchShort: (String, Int) -> CatalogPage = { key, number -> search(key, number, ContentType.SHORT) },
): CatalogPage {
    require(page in 1..100)
    if (query.isNotBlank()) return searchShort(query, page)
    if (category.isBlank() || category == "全部") return home(page, ContentType.SHORT)
    // core.home 校验网站返回的题材 ID，站点不接受筛选时按题材搜索，不能退回全部。
    try {
        val choices = genres(ContentType.SHORT).associateBy { it.name.trim() }
        val genre = (aliases[category] ?: listOf(category)).firstNotNullOfOrNull(choices::get)
        if (genre != null) return home(page, ContentType.SHORT, genre)
    } catch (problem: Exception) {
        if (Thread.currentThread().isInterrupted) throw cancelled()
        if (problem !is IOException && problem !is org.json.JSONException) throw problem
    }
    return searchShort(category, page)
}

private val promotionLabels = setOf(
    "广告", "推广", "商业推广", "赞助广告", "广告推广", "付费推广", "品牌推广",
    "廣告", "推廣", "商業推廣", "贊助廣告", "ad", "advertisement", "sponsored",
)
private val labelSeparators = Regex("[·•、,，|｜/;；\\[\\]【】()（）]")
// 只认角标和标签中的完整标记，剧名、简介和「无广告」「广告行业」均不作为过滤依据。
private fun String.hasPromotionLabel() = isNotBlank() &&
    split(labelSeparators).any { it.trim().lowercase() in promotionLabels }

private fun Series.isPromotion() = badge.hasPromotionLabel() || tags.hasPromotionLabel() ||
    cover.forMobileNetwork().toHttpUrlOrNull()?.isAd() == true

private fun Series.withPhoneCover(): Series {
    val normalized = cover.forMobileNetwork()
    return if (normalized == cover) this else copy(cover = normalized)
}

// network_security_config.xml 仅允许这三个上游域名及其子域名采用明文 CDN。
private val legacyCdn = setOf("douyinvod.com", "byteicdn.com", "byteimg.com")
private fun String.belongsTo(domain: String) = this == domain || endsWith(".$domain")
internal fun String.forMobileNetwork(): String {
    if (startsWith("//")) return "https:$this"
    if (!startsWith("http://", ignoreCase = true)) return this
    val url = toHttpUrlOrNull() ?: return this
    if (url.port != 80 || legacyCdn.any { url.host.belongsTo(it) }) return this
    return url.newBuilder().scheme("https").port(443).build().toString()
}

// 保留上游 HlsAdFilter 的两个已知标志。其他标志只按完整路径段、独立域名或明确标签判断。
private val adSegments = setOf("adjump", "guanggao", "ad", "ads", "preroll", "midroll", "postroll", "advertisement")
private val assetExtensions = setOf("mp4", "ts", "m4s", "m3u8", "jpg", "jpeg", "webp", "png", "gif", "avif")
private val adHosts = setOf("ads", "ad", "adcdn", "ad-cdn", "adserver", "adservice")
private val adDomains = setOf("doubleclick.net", "googlesyndication.com", "pangolin-sdk-toutiao.com", "pangle.io")
private val trueValues = setOf("1", "true", "yes")
private fun String.isAdSegment(): Boolean {
    val part = substringBefore(';').lowercase()
    // ad.mp4 是独立广告文件，而 ad.episode.01.mp4 可能是正常文件名。
    return part in adSegments ||
        (part.substringAfterLast('.', "") in assetExtensions && part.substringBeforeLast('.') in adSegments)
}

private fun HttpUrl.isAd(): Boolean {
    val domain = host.removeSuffix(".")
    if (adDomains.any { domain.belongsTo(it) } ||
        domain.substringBeforeLast('.').split('.').any { it in adHosts }) return true
    if (pathSegments.any { segment -> segment.split('/').any { it.isAdSegment() } }) return true
    // OkHttp 已解码参数名和值。逐项检查重复标记，不在搜索词、跳转参数、签名中做子串匹配。
    for (i in 0 until querySize) {
        when (queryParameterName(i).lowercase()) {
            "is_ad", "isad", "is-ad", "is_sponsored" ->
                if (queryParameterValue(i)?.trim()?.lowercase() in trueValues) return true
            "ad_type", "adtype", "ad-type" -> {
                val type = queryParameterValue(i)?.trim()?.lowercase() ?: continue
                if (type.replace("-", "").replace("_", "") in adSegments) return true
            }
        }
    }
    return false
}

// The shared artwork loader has its own client. Both it and the catalog use this policy.
// Reject identifiable redirect targets before OkHttp starts the next connection.
private fun Interceptor.Chain.checkedResponse(accept: (HttpUrl) -> Boolean): okhttp3.Response {
    val url = request().url
    if (!accept(url)) throw IOException("已过滤推广或不支持的内容")
    val response = proceed(request())
    if (response.isRedirect) {
        val target = response.header("Location")?.let(url::resolve)
        if (target != null && !accept(target)) {
            response.close()
            throw IOException("已过滤推广或不支持的跳转")
        }
    }
    return response
}

internal fun OkHttpClient.Builder.filterPromotions(): OkHttpClient.Builder {
    val guard = Interceptor { chain -> chain.checkedResponse { !it.isAd() } }
    return addInterceptor(guard).addNetworkInterceptor(guard)
}

internal fun mobileCatalog(): ContentRepository {
    val base = ContentRepository()
    return base.childTransport(base.http.newBuilder().filterPromotions().build())
}

private fun HttpUrl.canPlay() = !isAd() &&
    !pathSegments.last().substringBefore(';').endsWith(".m3u8", ignoreCase = true)

private fun cancelled() = InterruptedIOException("播放已取消")

private fun requireVideo(allowed: () -> Boolean) {
    if (Thread.currentThread().isInterrupted) throw cancelled()
    if (!allowed()) throw IOException("请连接无线网络，或同意使用流量后再播放")
}

/** 首次请求前和每次真正发包前都要判断，包括 OkHttp 自动重定向和重新连接。 */
internal fun OkHttpClient.videoTransport(allowed: () -> Boolean): OkHttpClient {
    val check = Interceptor { chain ->
        requireVideo(allowed)
        chain.checkedResponse { it.canPlay() }
    }
    return newBuilder().addInterceptor(check).addNetworkInterceptor(check).build()
}

/** 一次播放对应一个作用域，切集或网络授权改变时同时取消取址、准备和正在读取的字节。 */
internal class EpisodeSession(private val allowed: () -> Boolean) : Closeable {
    private val scope = RequestScope()
    private var video: RemoteVideo? = null

    fun checkActive() {
        if (scope.isCancelled) throw cancelled()
        requireVideo(allowed)
    }

    fun <T> run(block: () -> T): T = scope.run {
        checkActive()
        val result = block()
        checkActive()
        result
    }

    fun prepare(http: OkHttpClient, tiers: List<StreamInfo>, preferredHeight: Int = 1080): RemoteVideo {
        val candidates = tiers.map { it.copy(url = it.url.forMobileNetwork()) }.filter {
            it.codec.lowercase() !in setOf("bytevc2", "bvc2") && it.url.toHttpUrlOrNull()?.canPlay() == true
        }.distinctBy { it.url }.sortedBy { if (it.qNum <= preferredHeight) -it.qNum else it.qNum }
        var failure: IOException? = null
        for (tier in candidates) {
            checkActive()
            // 不启用后台预读，切换网络后不会再有脱离本次请求作用域的流量。
            val remote = RemoteVideo(http, tier, chunkBytes = 512 * 1024, aheadBytes = 0L)
            try {
                run { remote.prepare() }
                synchronized(this) {
                    if (scope.isCancelled) throw cancelled()
                    video = remote
                }
                return remote
            } catch (problem: Exception) {
                remote.close()
                checkActive()
                if (problem !is IOException) throw problem
                failure = problem
            }
        }
        throw failure ?: UnplayableVideoException("这集暂时没有适合本机的画质，请换一集试试")
    }

    @Synchronized override fun close() {
        scope.cancel()
        video?.close()
        video = null
    }
}
