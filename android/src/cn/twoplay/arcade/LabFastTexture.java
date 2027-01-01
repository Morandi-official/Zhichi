package cn.twoplay.arcade;

import android.media.MediaCodec;
import android.os.Handler;
import android.view.Surface;

/** Exercise exactly the same hardware queue and timing as the camera. */
final class LabFastTexture extends RtcAvcTexture {
    LabFastTexture(Handler worker,MediaCodec input,Surface texture,int hz,boolean smooth,LabStats stats,Runnable error){
        super(worker,input,texture,hz,smooth,new Observer(){
            @Override public void configured(String name,int low,boolean paced){
                LabStats.line("PROBE kind=fastdecode impl="+LabStats.impl(name)+" hw=1 low="+low+" smooth="+(paced?1:0));
            }
            @Override public void decoded(){stats.fastDecoded.tick();}
            @Override public void output(){stats.fastRelease.tick();}
            @Override public void dropped(int count){LabStats.line("PROBE kind=faststop skipped="+count);}
        },error);
    }
}
