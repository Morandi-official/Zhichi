// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import com.hongguotv.core.*
import java.io.IOException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.FutureTask
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import org.junit.Assert.*
import org.junit.Test

class PendingReadsTest {
    private val item = Series("42", "桂花巷里", cover = "https://example.org/cover.jpg")
    private val started = CountDownLatch(1)
    private val release = CountDownLatch(1)
    private val calls = AtomicInteger()

    private fun holdFirstRead() {
        if (calls.incrementAndGet() == 1) {
            started.countDown()
            assertTrue(release.await(5, TimeUnit.SECONDS))
        }
    }

    private fun <T> overlap(read: () -> T): T {
        val first = FutureTask { read() }
        val second = FutureTask { read() }
        Thread(first).start()
        try {
            assertTrue(started.await(5, TimeUnit.SECONDS))
            val joining = Thread(second).apply { start() }
            // Let the second call join or complete before unblocking the fake server.
            val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(3)
            while (!second.isDone && joining.state != Thread.State.WAITING && System.nanoTime() < deadline) {
                Thread.sleep(1)
            }
        } finally {
            release.countDown()
        }
        val result = first.get(5, TimeUnit.SECONDS)
        assertEquals(result, second.get(5, TimeUnit.SECONDS))
        assertEquals(1, calls.get())
        return result
    }

    @Test fun homeAndBrowseShareOneFilteredFirstPageButRefreshFetchesAgain() {
        val source = object : ContentRepository() {
            override fun home(page: Int, type: ContentType, genre: Genre?): CatalogPage {
                holdFirstRead()
                return CatalogPage(listOf(item, item.copy(id = "43", badge = "推广"),
                    item.copy(id = "44", cover = "//example.org/next.jpg")), false)
            }
        }
        PhoneRepository(source) { false }.use { repo ->
            val page = overlap { repo.list("全部", "", 1) }
            assertEquals(listOf("42", "44"), page.items.map { it.id })
            assertSame(item, page.items.first())
            assertEquals("https://example.org/next.jpg", page.items.last().cover)
            repo.list("全部", "", 1)
            assertEquals(2, calls.get())
        }
    }

    @Test fun matchingCardsShareDetailAndFailedResponseDoesNotBlockRetry() {
        val source = object : ContentRepository() {
            override fun detailFeed(series: Series): Detail {
                holdFirstRead()
                val card = if (calls.get() == 2) series.copy(badge = "广告") else series
                return Detail(card, listOf("v1_first"))
            }
        }
        PhoneRepository(source) { false }.use { repo ->
            assertEquals(item, overlap { repo.detail(item.copy()) }.series)
            assertThrows(IOException::class.java) { repo.detail(item) }
            assertEquals(item, repo.detail(item).series)
            assertEquals(3, calls.get())
        }
    }
}
