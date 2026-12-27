package cn.twoplay.sceneprobe;

import android.app.Instrumentation;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import java.util.UUID;

/** Only for empty profiles on fresh disposable emulators. Same scratch
 * signing key as the app under test. Never packaged with the client. */
public final class SandFixture extends Instrumentation {
    private boolean launchOnly;
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        launchOnly=args!=null && "launch".equals(args.getString("phase"));
        start();
    }
    @Override public void onStart(){
        Context c=getTargetContext();
        boolean ok=false;
        if (Build.VERSION.SDK_INT==35 && Build.HARDWARE.startsWith("ranchu")
                && "cn.twoplay.arcade.unity".equals(c.getPackageName())) {
            SharedPreferences prefs=c.getSharedPreferences("lobby_profile_v1",Context.MODE_PRIVATE);
            // These are scratch-key emulators only. Never install a credential,
            // server grant or owner. Cold-launch probes keep a blank profile.
            SharedPreferences access=c.getSharedPreferences("duo_install_v2",Context.MODE_PRIVATE);
            if(prefs.getAll().isEmpty() && access.getAll().isEmpty() &&
               access.edit().putBoolean("offline",true).commit() && access.getBoolean("offline",false)){
                if(launchOnly){
                    Bundle result=new Bundle();
                    result.putString("scene_fixture","empty-profile");
                    finish(-1,result);
                    return;
                }
                String id=UUID.randomUUID().toString().replace("-","");
                String name="莓果猫米露";
                String who="0{\"avatar\":7,\"name\":\""+name+"\",\"key\":\""+id+"\"}";
                String life="0{\"xp\":50,\"games\":{},\"duels\":0,\"online\":1,\"badges\":[],\"avatars\":[],"
                        +"\"bond\":{\"seconds\":120,\"by\":{\"watch\":120},\"days\":1,\"last\":\"2026-12-25\","
                        +"\"recent\":[{\"day\":\"2026-12-25\",\"id\":\"watch\",\"seconds\":120}]}}";
                ok=prefs.edit().putString("self",who).putString("life",life).commit();
            }
        }
        Bundle result=new Bundle();
        result.putString("scene_fixture",ok?"created":"refused");
        finish(ok?-1:0,result);
    }
}
