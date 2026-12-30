// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import java.io.IOException
import java.io.InterruptedIOException
import java.net.ConnectException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.security.cert.CertificateException
import javax.net.ssl.SSLException
import org.json.JSONException

// Never present raw URLs, exception details or request parameters to a viewer.
private inline fun <reified T:Throwable> Throwable?.hasCause(): Boolean =
    generateSequence(this) { it.cause }.take(10).any { it is T }

internal fun Throwable?.viewerMessage(subject: String): String = when {
    hasCause<SSLException>() || hasCause<CertificateException>() ->
        "无法建立安全连接，请检查手机日期和时间，或换个网络再试。"
    hasCause<UnknownHostException>() || hasCause<ConnectException>() ->
        "连不上服务器，请检查网络后再试。"
    hasCause<SocketTimeoutException>() || hasCause<InterruptedIOException>() ->
        "网络有点慢，请稍后再试。"
    hasCause<JSONException>() -> "暂时读不出$subject，请稍后再试。"
    else -> "${subject}暂时加载不了，请稍后再试。"
}

internal fun Throwable.tryOtherCatalog(): Boolean {
    if (Thread.currentThread().isInterrupted || hasCause<SSLException>() ||
        hasCause<CertificateException>() || hasCause<UnknownHostException>() ||
        hasCause<ConnectException>() || hasCause<InterruptedIOException>() && !hasCause<SocketTimeoutException>()
    ) return false
    if (this is JSONException) return true
    if (this !is IOException) return false
    // Only recover when the source page has changed, is unavailable, or timed out.
    // Do not retry permission denials, rate limits, ad filtering or trust failures.
    val causeText = message.orEmpty()
    return hasCause<SocketTimeoutException>() || causeText.startsWith("首页数据") || causeText.startsWith("页面数据") ||
        causeText.startsWith("页面没有内容数据") ||
        causeText.startsWith("接口响应为空") || causeText.startsWith("内容响应为空") ||
        causeText.contains("HTTP 404") || Regex("HTTP 5[0-9]{2}").containsMatchIn(causeText)
}
