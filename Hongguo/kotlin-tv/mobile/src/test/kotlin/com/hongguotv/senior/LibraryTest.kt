// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import com.hongguotv.core.CatalogPage
import com.hongguotv.core.Detail
import com.hongguotv.core.Series
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class LibraryTest {
    private val series = Series(
        "123", "桂花巷里", "https://example.org/123.jpg", "一家人的故事", "全 3 集", "家庭"
    )
    private val detail = Detail(series, listOf("100", "v1_second", "102"))

    @Test fun slowDecoderCannotPushTheClockPastTheEndOfAnEpisode() {
        assertEquals(178_422L, episodePosition(194_526L, 178_422L))
        assertEquals(0L, episodePosition(-5L, 178_422L))
        assertEquals(12_345L, episodePosition(12_345L, 0L))
        assertEquals(12_345L, episodePosition(12_345L, 178_422L))
    }

    @Test fun pauseRestoresTheSameEpisodeAndMillisecondPositionAfterSerialization() {
        val saved = WatchRecord.saved(detail, 1, 86_371L, 150_999L, ended = false)
        val restored = WatchRecord.read(JSONObject(saved.json().toString()))
        assertEquals(WatchRecord(series, 1, 86_371L, 150_999L, false, "v1_second"), restored)
        assertEquals(1, restored.resolve(detail))
        // An inserted episode must not silently move the viewer to the preceding episode.
        assertEquals(2, restored.resolve(detail.copy(episodes = listOf("99") + detail.episodes)))
    }

    @Test fun finishingOneEpisodeQueuesOnlyTheNextEpisodeAtTheBeginning() {
        val next = WatchRecord.saved(detail, 1, 150_000L, 150_000L, ended = true)
        assertEquals(WatchRecord(series, 2, 0L, 0L, false, "102"), next)
        assertEquals(2, next.resolve(detail))
    }

    @Test fun theFinalEpisodeIsCompleteOnlyAfterThePlayerReportsAnEnd() {
        val paused = WatchRecord.saved(detail, 2, 118_000L, 118_000L, ended = false)
        assertFalse(paused.finished)
        val ended = WatchRecord.saved(detail, 2, 118_000L, 118_000L, ended = true)
        assertEquals(WatchRecord(series, 2, 118_000L, 118_000L, true, "102"), ended)
        assertEquals(ended, WatchRecord.read(ended.json()))
    }

    @Test fun missingEpisodeIdsUseTheStoredIndexWithinTheAvailableRange() {
        val old = WatchRecord.read(series.toJson().put("index", 1).put("position", 4000))
        assertEquals(1, old.resolve(detail))
        assertEquals(0, old.resolve(detail.copy(episodes = listOf("100"))))
        assertEquals(0, old.copy(index = -1).resolve(detail))
        val removed = WatchRecord.saved(detail, 2, 10_000L, 90_000L, ended = false)
        assertEquals(1, removed.resolve(detail.copy(episodes = detail.episodes.take(2))))
    }

    private fun rows(ids: IntRange) = ids.map { Series(it.toString(), "剧目 $it") }

    @Test fun aPartialPhonePageNeedsMoreUntilFourDistinctItemsAreAvailable() {
        val window = CatalogWindow()
        assertTrue(window.needs(1))
        window.append(CatalogPage(rows(1..3), true))
        assertTrue(window.needs(1))
        window.append(CatalogPage(rows(3..4), true))
        assertFalse(window.needs(1))
        assertEquals(CatalogPage(rows(1..4), true), window.slice(1))
        assertTrue(window.needs(2))
        window.append(CatalogPage(rows(4..7), true))
        assertTrue(window.needs(2))
        window.append(CatalogPage(rows(7..8), false))
        assertFalse(window.needs(2))
        assertEquals(CatalogPage(rows(5..8), false), window.slice(2))
        assertFalse(window.needs(3))
        assertEquals(4, window.pages)
    }

    @Test fun overlappingServerPagesAreDeduplicatedByIdWithoutDroppingTheTail() {
        val window = CatalogWindow()
        window.append(CatalogPage(rows(1..6), true))
        assertTrue(window.needs(2))
        window.append(CatalogPage(listOf(series.copy(id = "4")) + rows(6..11), false))
        val pages = (1..3).map { window.slice(it) }
        assertEquals(listOf(4, 4, 3), pages.map { it.items.size })
        assertEquals(listOf(true, true, false), pages.map { it.hasMore })
        assertEquals((1..11).map { it.toString() }, pages.flatMap { page -> page.items.map { it.id } })
        assertFalse(window.needs(3))
        assertEquals(pages.first(), window.slice(1))
    }

    @Test fun aLargeServerPageCanBeBrowsedWithoutFetchingAgainOrConfusingSameTitles() {
        val window = CatalogWindow()
        val sameTitle = rows(1..12).map { it.copy(title = "故乡") }
        window.append(CatalogPage(sameTitle, true))
        for (number in 1..3) {
            assertFalse(window.needs(number))
            assertEquals(sameTitle.subList((number - 1) * 4, number * 4), window.slice(number).items)
            assertTrue(window.slice(number).hasMore)
        }
        assertTrue(window.needs(4))
        window.append(CatalogPage(emptyList(), false))
        assertFalse(window.needs(4))
        assertFalse(window.slice(3).hasMore)
        assertEquals(CatalogPage(emptyList(), false), window.slice(4))
    }

    @Test fun changingTheSearchClearsThePreviousResultsAndServerCursor() {
        val window = CatalogWindow()
        window.append(CatalogPage(rows(1..8), false))
        window.reset()
        assertEquals(0, window.pages)
        assertTrue(window.needs(1))
        assertTrue(window.slice(1).items.isEmpty())
        window.append(CatalogPage(rows(15..16), false))
        assertEquals(CatalogPage(rows(15..16), false), window.slice(1))
        assertFalse(window.needs(1))
    }
}
