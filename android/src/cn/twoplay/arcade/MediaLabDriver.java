package cn.twoplay.arcade;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;

/** Only the test build contains this instrumentation and its private activity. */
public final class MediaLabDriver extends Instrumentation {
    private Bundle options;
    static MediaLabDriver active;
    @Override public void onCreate(Bundle args){
        super.onCreate(args);
        options=args==null?new Bundle():args;
        active=this;
        start();
    }
    @Override public void onStart(){
        try{
            Intent i=new Intent(getTargetContext(),MediaLabActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            for(String k:new String[]{"mode","size","rate","seconds","host","stamp","profile","load","refresh","path","seed","preview"})
                i.putExtra(k,options.getString(k,""));
            startActivitySync(i);
        }catch(RuntimeException e){
            LabStats.line("FAIL code=launch");
            done(false);
        }
    }
    void done(boolean ok){
        if(active!=this)return;
        active=null;
        Bundle result=new Bundle();
        result.putString("status",ok?"complete":"incomplete");
        finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
    }
}
