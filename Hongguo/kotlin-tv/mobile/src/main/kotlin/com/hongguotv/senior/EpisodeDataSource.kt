// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior

import android.net.Uri
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.BaseDataSource
import androidx.media3.datasource.DataSpec
import com.hongguotv.core.RemoteVideo
import java.io.EOFException

/**
 * Media3 会频繁小范围读取和重新定位。保留一个小窗口，避免每次小读取都向上游取数据。
 * 这里只释放当前读取窗口，整集的生命周期由 EpisodeSession 持有，允许拖动进度后重新 open。
 */
@androidx.annotation.OptIn(UnstableApi::class)
internal class EpisodeDataSource(
    private val video: RemoteVideo,
    private val session: EpisodeSession,
) : BaseDataSource(true) {
    private var currentUri: Uri? = null
    private var position = 0L
    private var remaining = 0L
    private var window = ByteArray(0)
    private var cursor = 0

    override fun open(dataSpec: DataSpec): Long {
        transferInitializing(dataSpec)
        session.checkActive()
        if (dataSpec.position > video.total) throw EOFException("读取位置超出视频长度")
        position = dataSpec.position
        val available = video.total - position
        remaining = if (dataSpec.length == C.LENGTH_UNSET.toLong()) available
            else minOf(available, dataSpec.length)
        currentUri = dataSpec.uri
        transferStarted(dataSpec)
        return remaining
    }

    override fun read(buffer: ByteArray, offset: Int, length: Int): Int {
        if (length == 0) return 0
        if (remaining == 0L) return C.RESULT_END_OF_INPUT
        if (cursor == window.size) {
            val size = minOf(remaining, 256 * 1024L).toInt()
            window = session.run { video.read(position, size) }
            if (window.isEmpty()) throw EOFException("视频数据不完整")
            cursor = 0
        }
        val count = minOf(length, window.size - cursor)
        window.copyInto(buffer, offset, cursor, cursor + count)
        cursor += count
        position += count
        remaining -= count
        bytesTransferred(count)
        return count
    }

    override fun getUri(): Uri? = currentUri

    override fun close() {
        if (currentUri == null) return
        currentUri = null
        window = ByteArray(0)
        cursor = 0
        remaining = 0L
        transferEnded()
    }
}
