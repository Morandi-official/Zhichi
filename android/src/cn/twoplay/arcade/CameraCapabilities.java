package cn.twoplay.arcade;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.SurfaceTexture;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.util.Range;
import android.util.Size;

/** Read only capability metadata for the already granted camera. No device
 * is opened, and neither camera IDs nor a list of modes leave this class. */
final class CameraCapabilities {
    private CameraCapabilities() {}

    static int highRate(Context context, boolean front) {
        if (context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED)
            return 0;
        final int facing=front?CameraCharacteristics.LENS_FACING_FRONT:CameraCharacteristics.LENS_FACING_BACK;
        int best=0;
        boolean known=false;
        try {
            CameraManager manager=context.getSystemService(CameraManager.class);
            if(manager==null)return 0;
            for(String id:manager.getCameraIdList()){
                CameraCharacteristics c=manager.getCameraCharacteristics(id);
                Integer lens=c.get(CameraCharacteristics.LENS_FACING);
                if(lens==null||lens!=facing)continue;
                Range<Integer>[] rates=c.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES);
                if(rates==null||rates.length==0)continue;
                boolean normal=false;
                for(Range<Integer> rate:rates)
                    if(rate.getUpper()>=60&&rate.getLower()<=60){normal=true;break;}
                // High-speed-only sessions are not usable by WebView getUserMedia.
                if(!normal){known=true;continue;}
                StreamConfigurationMap map=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if(map==null)continue;
                for(boolean yuv:new boolean[]{true,false}){
                    Size[] sizes=yuv?map.getOutputSizes(ImageFormat.YUV_420_888):
                            map.getOutputSizes(SurfaceTexture.class);
                    if(sizes==null)continue;
                    for(Size size:sizes){
                        int h=size.getHeight();
                        if(h<=best||!((h==720&&size.getWidth()==1280)||
                                (h==1080&&size.getWidth()==1920)))continue;
                        long ns=yuv?map.getOutputMinFrameDuration(ImageFormat.YUV_420_888,size):
                                map.getOutputMinFrameDuration(SurfaceTexture.class,size);
                        if(ns>0)known=true;
                        if(ns>0&&ns<=16949153L)best=h; // tolerate nominal 59.94 Hz
                        if(best==1080)return best;
                    }
                }
            }
        } catch(CameraAccessException|RuntimeException unavailable) {
            return best;
        }
        return best>0?best:known?-1:0;
    }
}
