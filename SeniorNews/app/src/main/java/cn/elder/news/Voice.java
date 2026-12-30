package cn.elder.news;

import android.content.Context;

import com.k2fsa.sherpa.onnx.GeneratedAudio;
import com.k2fsa.sherpa.onnx.OfflineTts;
import com.k2fsa.sherpa.onnx.OfflineTtsConfig;
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig;

import java.io.IOException;

/** Local, single-speaker Mandarin synthesis. The owner serializes all operations. */
final class Voice implements AutoCloseable {
    private OfflineTts engine;
    private final int rate;

    Voice(Context app) throws IOException {
        OfflineTtsConfig cfg = new OfflineTtsConfig();
        cfg.getModel().setNumThreads(Math.min(2, Runtime.getRuntime().availableProcessors()));
        OfflineTtsVitsModelConfig vits = cfg.getModel().getVits();
        vits.setModel("voice/zh_CN-chaowen-medium.onnx");
        vits.setTokens("voice/tokens.txt");
        vits.setLexicon("voice/lexicon.txt");
        // Keep prosody variation moderate for sustained reading.
        vits.setNoiseScale(0.60f);
        vits.setNoiseScaleW(0.55f);
        cfg.setSilenceScale(0.6f);
        cfg.setMaxNumSentences(1);

        engine = new OfflineTts(app.getAssets(), cfg);
        rate = engine.sampleRate();
        if (rate != 22050) {
            close();
            throw new IOException("本地普通话语音包未能加载");
        }
    }

    int sampleRate() {
        return rate;
    }

    short[] generate(String text, float speed) throws IOException {
        if (engine == null) throw new IllegalStateException("语音引擎已经关闭");
        if (text == null || text.trim().isEmpty()) return new short[0];
        GeneratedAudio audio = engine.generate(text.replace('〇', '零'), 0,
                Math.max(0.65f, Math.min(speed, 1.6f)));
        if (audio == null || audio.getSampleRate() != rate || audio.getSamples() == null)
            throw new IOException("语音合成失败");
        float[] samples = audio.getSamples();
        short[] pcm = new short[samples.length];
        for (int i = 0; i < samples.length; ++i) {
            pcm[i] = (short) Math.round(Math.max(-1f, Math.min(1f, samples[i])) * 32767f);
        }
        return pcm;
    }

    @Override public void close() {
        if (engine != null) {
            engine.release();
            engine = null;
        }
    }
}
