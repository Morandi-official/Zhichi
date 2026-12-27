package cn.twoplay.arcade;

import android.app.Activity;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import java.util.Locale;
import java.util.UUID;
import java.util.function.Consumer;
import org.json.JSONObject;

/** Only user-started speech. No background service, microphone or online voice. */
final class ReaderVoice {
    private final Activity activity;
    private final Consumer<JSONObject> reply;
    private TextToSpeech speaker;
    private String session;
    private String text;
    private int offset;
    private boolean initialized;
    ReaderVoice(Activity app,Consumer<JSONObject> callback){activity=app;reply=callback;}
    void stop(){
        session=null;text=null;
        if(speaker!=null){
            try{speaker.stop();speaker.shutdown();}catch(Exception ignored){}
            speaker=null;
        }
        initialized=false;
    }
    private void finish(String problem){
        stop();
        try{reply.accept(new JSONObject().put("type","speech").put("error",problem));}catch(Exception ignored){}
    }
    void speak(String value){
        stop();
        if(value.isEmpty())return;
        String expected=UUID.randomUUID().toString();
        session=expected;text=value;offset=0;
        try{
            speaker=new TextToSpeech(activity.getApplicationContext(),status->activity.runOnUiThread(()->{
                if(!expected.equals(session))return;
                try{
                    if(status!=TextToSpeech.SUCCESS||speaker.setLanguage(Locale.SIMPLIFIED_CHINESE)<0)
                        throw new IllegalStateException();
                    Voice best=speaker.getVoice();
                    if(best==null||best.isNetworkConnectionRequired()){
                        best=null;
                        for(Voice v:speaker.getVoices()){
                            if("zh".equals(v.getLocale().getLanguage())&&!v.isNetworkConnectionRequired()){best=v;break;}
                        }
                    }
                    if(best==null||speaker.setVoice(best)!=TextToSpeech.SUCCESS)throw new IllegalStateException();
                    speaker.setOnUtteranceProgressListener(new UtteranceProgressListener(){
                        @Override public void onStart(String id){}
                        @Override public void onDone(String id){
                            activity.runOnUiThread(()->{if(id.equals(session))next();});
                        }
                        @Override public void onError(String id){
                            activity.runOnUiThread(()->{if(id.equals(session))finish("朗读已中断，请检查离线语音包");});
                        }
                    });
                    initialized=true;next();
                }catch(Exception unavailable){finish("需要系统提供中文离线语音包");}
            }));
            activity.getWindow().getDecorView().postDelayed(()->{
                if(expected.equals(session)&&!initialized)finish("语音引擎未就绪，请检查系统朗读设置");
            },6500);
        }catch(Exception e){finish("此设备未提供朗读引擎");}
    }
    private void next(){
        if(offset>=text.length()){finish("");return;}
        int end=Math.min(offset+1800,text.length());
        if(end<text.length()){
            int p=Math.max(text.lastIndexOf('。',end-1),text.lastIndexOf('\n',end-1));
            if(p>offset+480)end=p+1;
            if(Character.isHighSurrogate(text.charAt(end-1)))end--;
        }
        String part=text.substring(offset,end);offset=end;
        try{
            if(speaker.speak(part,TextToSpeech.QUEUE_FLUSH,null,session)!=TextToSpeech.SUCCESS)
                finish("本章暂时无法朗读");
        }catch(Exception e){finish("本章暂时无法朗读");}
    }
}
