package cn.elder.news;

import android.content.Context;
import androidx.media3.common.C;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.MediaItem;
import androidx.media3.common.MimeTypes;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.okhttp.OkHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.SeekParameters;
import androidx.media3.exoplayer.source.MediaSource;
import androidx.media3.exoplayer.source.ProgressiveMediaSource;
import androidx.media3.exoplayer.upstream.DefaultLoadErrorHandlingPolicy;
import androidx.media3.extractor.Extractor;
import androidx.media3.extractor.mp4.Mp4Extractor;
import java.io.IOException;
import java.util.concurrent.TimeUnit;
import okhttp3.OkHttpClient;
import okhttp3.Response;

/** Accept only the publisher's progressive video. No playlists, link resolvers or ad loaders. */
@UnstableApi
final class VideoTransport {
    private VideoTransport(){}
    private static final OkHttpClient HTTP=new OkHttpClient.Builder()
        .connectTimeout(9,TimeUnit.SECONDS).readTimeout(14,TimeUnit.SECONDS)
        .followRedirects(false).followSslRedirects(false)
        .addInterceptor(chain->{
            if(!Clips.videoUrl(chain.request().url().toString()))throw new IOException("视频来源不可用");
            Response r=chain.proceed(chain.request());
            String type=r.header("Content-Type","");
            if(!r.isSuccessful()||!type.split(";",2)[0].trim().equalsIgnoreCase("video/mp4")){
                r.close();throw new IOException("未返回可播放的新闻视频");
            }
            return r;
        }).build();
    static MediaSource source(String url,String videoId){
        if(!Clips.videoUrl(url))throw new IllegalArgumentException("无效播放地址");
        OkHttpDataSource.Factory http=new OkHttpDataSource.Factory(HTTP);
        return new ProgressiveMediaSource.Factory(http,()->new Extractor[]{new Mp4Extractor()})
            .setLoadErrorHandlingPolicy(new DefaultLoadErrorHandlingPolicy(0))
            .createMediaSource(new MediaItem.Builder().setMediaId(videoId).setUri(url).setMimeType(MimeTypes.VIDEO_MP4).build());
    }
    static ExoPlayer build(Context c){
        DefaultLoadControl load=new DefaultLoadControl.Builder()
                .setBufferDurationsMs(6500,21000,850,1900).build();
        AudioAttributes audio=new AudioAttributes.Builder().setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE).build();
        return new ExoPlayer.Builder(c,new DefaultRenderersFactory(c).setEnableDecoderFallback(true))
                // A nearby keyframe avoids decoding an entire GOP after a seek on older phones.
                .setSeekParameters(new SeekParameters(1_200_000L,1_200_000L))
                .setLoadControl(load).setAudioAttributes(audio,true)
                .setHandleAudioBecomingNoisy(true).build();
    }
}
