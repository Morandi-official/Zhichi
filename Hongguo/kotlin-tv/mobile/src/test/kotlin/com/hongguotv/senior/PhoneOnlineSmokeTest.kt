// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test

/**
 * 手动联网检查，仅在 HONGGUO_SMOKE=1 时运行。读取首屏、首部剧详情和首集 MP4 头，
 * 不保存媒体文件，不输出播放地址、请求参数和身份信息。不能替代真机解码或 UI 验证。
 */
class PhoneOnlineSmokeTest {
    @Test fun publicCatalogDetailAndMp4Header() {
        assumeTrue(System.getenv("HONGGUO_SMOKE") == "1")
        val source = mobileCatalog()
        val video = source.childTransport(source.http.videoTransport { true })
        var step = "剧单"
        try {
            PhoneRepository(source) { true }.use { repo ->
                val first = repo.list("全部", "", 1).items
                assertTrue("剧单为空", first.isNotEmpty())
                println("剧单 ${first.size} 部，封面域名 ${first.first().cover.toHttpUrlOrNull()?.host}")
                step = "剧集详情"
                val detail = repo.detail(first.first())
                assertTrue("剧集列表为空", detail.episodes.isNotEmpty())
                println("分集 ${detail.episodes.size} 集")
                EpisodeSession { true }.use { session ->
                    step = "首集清晰度"
                    val tiers = session.run { video.ladder(detail.episodes.first()) }
                    step = "首集 MP4 准备"
                    val remote = session.prepare(video.http, tiers)
                    assertTrue(remote.total > 16L)
                    assertEquals("ftyp", String(session.run { remote.read(4, 4) }, Charsets.US_ASCII))
                    val url = remote.info.url.toHttpUrlOrNull()
                    println("首集 MP4 ${url?.scheme} ${url?.host} ${remote.info.quality}")
                }
            }
        } catch (problem: Exception) {
            throw AssertionError("$step 失败（${problem.javaClass.simpleName}）")
        }
    }
}
