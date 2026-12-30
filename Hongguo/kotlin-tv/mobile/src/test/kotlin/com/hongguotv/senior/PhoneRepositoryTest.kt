// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import com.hongguotv.core.CatalogPage
import com.hongguotv.core.ContentRepository
import com.hongguotv.core.ContentType
import com.hongguotv.core.Detail
import com.hongguotv.core.Genre
import com.hongguotv.core.Series
import com.hongguotv.core.StreamInfo
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import okio.Buffer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.IOException
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class PhoneRepositoryTest {
    private val drama = Series("123", "故乡的路")
    private val detail = Detail(drama, listOf("v1_first"))

    private class Catalog : ContentRepository() {
        var failed = false
        var extra = emptyList<Series>()
        val pages = mutableListOf<Pair<Int, String?>>()
        override fun genres(type: ContentType) = listOf(
            Genre("rural", "农村", listOf("1")), Genre("home", "家庭情感", listOf("2")),
            Genre("period", "古装", listOf("3")), Genre("family", "家庭", listOf("4")),
        )
        override fun home(page: Int, type: ContentType, genre: Genre?): CatalogPage {
            pages.add(page to genre?.slug)
            if (failed) throw IOException("筛选失效")
            return CatalogPage(listOf(
                Series("123", "故乡的路"), Series("124", "剧情里的广告人"),
                Series("125", "推广内容", badge = "广告"),
                Series("126", "推广内容", cover = "https://example.org/adjump/1.jpg")
            ) + extra, true)
        }
        override fun detailFeed(series: Series) = Detail(series, listOf("v1_first"))
    }

    @Test fun categoryMatchesExactNameBeforeSynonymsAndFallsBackToSearchOnly() {
        val source = Catalog()
        val searches = mutableListOf<Pair<String, Int>>()
        val search = { key: String, page: Int ->
            searches += key to page
            CatalogPage(emptyList(), false)
        }
        source.phonePage("家庭", "", 2, search)
        source.phonePage("乡村", "", 3, search)
        source.phonePage("古装", "", 1, search)
        source.phonePage("家庭", "故乡", 1, search)
        source.phonePage("未知", "", 1, search)
        source.failed = true
        source.phonePage("乡村", "", 2, search)
        assertEquals(listOf(2 to "family", 3 to "rural", 1 to "period", 2 to "rural"), source.pages)
        assertEquals(listOf("故乡" to 1, "未知" to 1, "乡村" to 2), searches)
    }

    @Test fun disallowingVideoStillPermitsBrowsingAndIgnoresAdsWithoutMatchingDramaTitles() {
        PhoneRepository(Catalog()) { false }.use { repo ->
            assertEquals(listOf("123", "124"), repo.list("全部", "", 1).items.map { it.id })
            assertEquals(detail, repo.detail(drama))
            assertThrows(IOException::class.java) { repo.media(detail, 0) }
            assertThrows(IOException::class.java) { repo.media(detail, 1) }
            repo.cancelMedia()
            assertEquals(detail, repo.detail(drama))
        }
    }

    @Test fun mixedLabelsAndMarkedCoversAreRejectedWithoutMatchingDescriptionsOrPartialWords() {
        val valid = drama.copy(id = "127", title = "推广员的故事", description = "广告",
            badge = "无广告", tags = "广告行业 · 家庭", cover = "//cdn.example.org/ad.drama.1.jpg")
        val promoted = listOf(
            drama.copy(id = "128", badge = "全 10 集 ·【广告】"),
            drama.copy(id = "129", tags = "都市｜商業推廣"),
            drama.copy(id = "130", tags = "短剧 [Sponsored]"),
            drama.copy(id = "131", cover = "//img.example.org/p.jpg?IsAd=true"),
        )
        val source = Catalog().apply { extra = promoted + valid }
        PhoneRepository(source) { false }.use { repo ->
            val page = repo.list("家庭", "", 1)
            assertEquals(listOf("123", "124", "127"), page.items.map { it.id })
            assertTrue(page.hasMore)
            assertEquals(valid.id, repo.detail(valid).series.id)
            for (item in promoted) assertThrows(IOException::class.java) { repo.detail(item) }
        }
    }

    @Test fun transportRechecksRedirectDestinationsAndNeverRequestsAdPaths() {
        MockWebServer().use { server ->
            val client = OkHttpClient().videoTransport { true }
            val ad = server.url("/video/ADJUMP/time/a.ts")
            server.enqueue(MockResponse().setResponseCode(302).addHeader("Location", ad))
            server.enqueue(MockResponse().setBody("should not be reached"))
            val request = Request.Builder().url(server.url("/episode.mp4?signature=/adjump/")).build()
            assertThrows(IOException::class.java) { client.newCall(request).execute().close() }
            assertEquals(1, server.requestCount)
            assertThrows(IOException::class.java) {
                client.newCall(request.newBuilder().url(server.url("/video/guanggao/a.ts")).build())
                    .execute().close()
            }
            assertEquals(1, server.requestCount)
        }
    }

    @Test fun coversAndCatalogCheckEachRedirectAndBlockPromotionalDestinations() {
        MockWebServer().use { server ->
            val client = OkHttpClient.Builder().filterPromotions().build()
            server.enqueue(MockResponse().setResponseCode(302).addHeader("Location", "/poster/123.jpg"))
            server.enqueue(MockResponse().setResponseCode(307).addHeader("Location", "/ads/promo.jpg"))
            server.enqueue(MockResponse().setBody("must not load"))
            val request = Request.Builder().url(server.url("/cover")).build()
            assertThrows(IOException::class.java) { client.newCall(request).execute().close() }
            val ad = request.newBuilder().url(server.url("/list?is_ad=0&is_ad=1")).build()
            assertThrows(IOException::class.java) { client.newCall(ad).execute().close() }
            assertEquals(2, server.requestCount)
        }
    }

    @Test fun safeSearchAndSignedMediaSurviveRedirectsButEncodedAdFlagsDoNot() {
        MockWebServer().use { server ->
            val catalog = OkHttpClient.Builder().filterPromotions().build()
            val video = catalog.videoTransport { true }
            server.enqueue(MockResponse().setResponseCode(302)
                .addHeader("Location", "/ad.episode.1.mp4?is_ad=0&ad_type=none&signature=%2Fads%2F"))
            server.enqueue(MockResponse().setBody("ok"))
            val episode = Request.Builder().url(server.url("/episode?source=preroll")).build()
            video.newCall(episode).execute().use { assertEquals("ok", it.body?.string()) }
            server.enqueue(MockResponse().setBody("search"))
            val query = Request.Builder().url(server.url("/search?keyword=广告&query=is_ad%3D1")).build()
            catalog.newCall(query).execute().use { assertEquals("search", it.body?.string()) }
            server.enqueue(MockResponse().setResponseCode(308)
                .addHeader("Location", "./cover.jpg?is_ad=0&IS%5FAD=%74rue"))
            server.enqueue(MockResponse().setBody("must not load"))
            assertThrows(IOException::class.java) { catalog.newCall(query).execute().close() }
            assertEquals(4, server.requestCount)
        }
    }

    @Test fun onlyLegacyCdnMayKeepHttpAndSitesWithSimilarNamesReceiveNoException() {
        assertEquals("http://v.douyinvod.com/1.mp4", "http://v.douyinvod.com/1.mp4".forMobileNetwork())
        assertEquals("https://img.example.org/p?name=a%2Fb",
            "http://img.example.org/p?name=a%2Fb".forMobileNetwork())
        assertEquals("https://example.org/cover", "//example.org/cover".forMobileNetwork())
        assertEquals("https://fakedouyinvod.com/1.mp4", "http://fakedouyinvod.com/1.mp4".forMobileNetwork())
    }

    @Test fun dedicatedAdHostsSegmentsAndMetadataAreRejectedBeforeAnyRequest() {
        var reached = false
        val client = OkHttpClient().videoTransport { true }.newBuilder()
            .addInterceptor { reached = true; throw IOException("unexpected request") }.build()
        for (address in listOf("https://example.org/ads/1.mp4", "https://example.org/AD/1.mp4",
                "https://example.org/PreRoll.mp4", "https://example.org/midroll/1.mp4",
                "https://adcdn.example.org/1.mp4", "https://example.org/1.mp4?is_ad=1",
                "https://v1.adcdn.example.org/1.mp4", "https://example.org/1.mp4?adType=pre-roll",
                "https://example.org/x%2Fads%2F1.mp4", "https://example.org/playlist%2Em3u8")) {
            assertThrows(IOException::class.java) {
                client.newCall(Request.Builder().url(address).build()).execute().close()
            }
        }
        assertEquals(false, reached)
    }

    @Test fun sessionReadsOnlyRequestedMp4RangesAndStopsAfterRevocation() {
        MockWebServer().use { server ->
            var allowed = true
            val client = OkHttpClient().videoTransport { allowed }
            val size = 512 * 1024
            val body = Buffer().writeInt(16).writeUtf8("ftypisom0000").writeInt(8)
                .writeUtf8("moov").write(ByteArray(size - 24))
            server.enqueue(MockResponse().setResponseCode(206)
                .addHeader("Content-Range", "bytes 0-${size - 1}/${size + 4}").setBody(body))
            server.enqueue(MockResponse().setResponseCode(206)
                .addHeader("Content-Range", "bytes $size-${size + 3}/${size + 4}").setBody("tail"))
            val session = EpisodeSession { allowed }
            val tiers = listOf(
                StreamInfo(server.url("/video/guanggao/x.mp4").toString(), null, "480P", qNum = 480),
                StreamInfo(server.url("/list.m3u8").toString(), null, "480P", qNum = 480),
                StreamInfo(server.url("/tv.mp4").toString(), null, "480P", "bytevc2", 480),
                StreamInfo(server.url("/large.mp4").toString(), null, "1080P", qNum = 1080),
                StreamInfo(server.url("/main.mp4").toString(), null, "480P", qNum = 480)
            )
            val video = session.prepare(client, tiers, 480)
            assertEquals("/main.mp4", server.takeRequest(5, TimeUnit.SECONDS)?.path)
            assertEquals(1, server.requestCount)
            allowed = false
            assertThrows(IOException::class.java) { video.read(size.toLong(), 4) }
            assertEquals(1, server.requestCount)
            allowed = true
            assertEquals("tail", String(session.run { video.read(size.toLong(), 4) }))
            assertEquals(2, server.requestCount)
            session.close()
            assertThrows(IOException::class.java) { session.run { video.read(0, 4) } }
        }
    }

    @Test fun cancellationStopsAnInFlightEpisodeLookup() {
        MockWebServer().use { server ->
            server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
            val client = OkHttpClient.Builder().addInterceptor { chain ->
                chain.proceed(chain.request().newBuilder().url(server.url("/lookup")).build())
            }.build()
            val worker = Executors.newSingleThreadExecutor()
            try {
                PhoneRepository(ContentRepository(client)) { true }.use { repo ->
                    val failed = worker.submit<Boolean> {
                        runCatching { repo.media(detail, 0) }.exceptionOrNull() is IOException
                    }
                    assertEquals("/lookup", server.takeRequest(5, TimeUnit.SECONDS)?.path)
                    repo.cancelMedia()
                    assertTrue(failed.get(5, TimeUnit.SECONDS))
                    assertEquals(1, server.requestCount)
                }
            } finally {
                worker.shutdownNow()
            }
        }
    }
}
