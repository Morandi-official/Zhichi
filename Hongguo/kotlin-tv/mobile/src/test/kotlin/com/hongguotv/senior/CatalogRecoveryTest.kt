// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import com.hongguotv.core.*
import java.io.IOException
import java.net.SocketTimeoutException
import javax.net.ssl.SSLHandshakeException
import org.junit.Assert.*
import org.junit.Test

class CatalogRecoveryTest {
    private class Catalog(var problem: IOException? = null) : ContentRepository() {
        val pages = mutableListOf<Int>()
        override fun home(page: Int, type: ContentType, genre: Genre?): CatalogPage {
            problem?.let { throw it }
            return CatalogPage(listOf(Series("44", "家庭剧")), true)
        }
        override fun realDrama(page: Int): CatalogPage {
            pages.add(page)
            return CatalogPage(listOf(Series("33", "广告位", badge = "推广"),
                Series("10$page", "备用目录")), true)
        }
    }

    @Test fun firstPageCanFailOverWithoutMixingSourcesOrPromotions() {
        val source = Catalog(IOException("页面没有内容数据"))
        PhoneRepository(source) { false }.use { repo ->
            assertEquals("101",repo.list("全部","",1).items.single().id)
            source.problem = null
            assertEquals("102",repo.list("全部","",2).items.single().id)
            assertEquals("44",repo.list("全部","",1).items.single().id)
            assertEquals("44",repo.list("全部","",2).items.single().id)
            assertEquals(listOf(1,2),source.pages)
        }
    }

    @Test fun noSecondRequestForCertificateErrorsOrDenials() {
        val source = Catalog()
        PhoneRepository(source) { false }.use { repo ->
            listOf(SSLHandshakeException("test"), IOException("内容请求失败（HTTP 403）"),
                IOException("内容请求失败（HTTP 429）")).forEach { failure ->
                source.problem = failure
                assertThrows(IOException::class.java) { repo.list("全部","",1) }
            }
            assertTrue(source.pages.isEmpty())
        }
    }

    @Test fun wrappedTlsErrorNeverShowsNetworkSecrets() {
        val error = IOException("sensitive",SSLHandshakeException("sensitive"))
        val text = error.viewerMessage("视频")
        assertTrue(text.contains("安全连接"))
        assertFalse(text.contains("sensitive"))
        assertFalse(error.tryOtherCatalog())
        assertTrue(SocketTimeoutException().tryOtherCatalog())
    }
}
