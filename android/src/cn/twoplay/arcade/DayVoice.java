package cn.twoplay.arcade;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;

/** UI-thread dictation for a single journal draft. No audio files or app network calls. */
final class DayVoice {
    private static final int PERMISSION=2901, RECOGNIZE=2902;
    private static final String MIC=Manifest.permission.RECORD_AUDIO;
    private final MainActivity activity;
    private final Handler main=new Handler(Looper.getMainLooper());
    private SpeechRecognizer engine;
    private String id;
    private boolean hold,stopping,destroyed;
    private volatile boolean permissionSheet,external;

    DayVoice(MainActivity activity){this.activity=activity;}
    boolean prompting(){return permissionSheet||external;}

    void action(String op,String token){
        if(destroyed)return;
        if("cancel".equals(op)){
            // Empty token is the host's cancellation when a call starts.
            if(id!=null&&(id.equals(token)||"".equals(token)))finish("cancel","");
            return;
        }
        if("stop".equals(op)){
            if(id==null||!id.equals(token)||stopping||external)return;
            if(engine==null){finish("cancel","");return;}
            stopping=true;
            send(id,"processing","");
            timeout(8000);
            try{engine.stopListening();}
            catch(RuntimeException e){finish("error","语音输入已中断，请重试");}
            return;
        }
        if(!"start".equals(op)&&!"hold".equals(op))return;
        if(token==null||!token.matches("[A-Za-z0-9_-]{1,64}"))return;
        if(prompting()||id!=null||!activity.dayVoiceAvailable()){
            send(token,"error","请在通话结束后或麦克风空闲时再试");
            return;
        }
        id=token;
        hold="hold".equals(op);
        stopping=false;
        boolean local=false,installed=false;
        try{
            local=Build.VERSION.SDK_INT>=31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(activity);
            installed=SpeechRecognizer.isRecognitionAvailable(activity);
        }catch(RuntimeException ignored){}
        if(!local&&!installed){fallback();return;}
        if(activity.checkSelfPermission(MIC)==PackageManager.PERMISSION_GRANTED){
            listen(local);return;
        }
        permissionSheet=true;
        send(id,"permission","");
        try{activity.requestPermissions(new String[]{MIC},PERMISSION);}
        catch(RuntimeException e){permissionSheet=false;finish("error","请在系统设置里允许麦克风权限");}
    }

    void permission(int code,int[] results){
        if(code!=PERMISSION||!permissionSheet)return;
        permissionSheet=false;
        if(id==null)return;
        if(results==null||results.length!=1||results[0]!=PackageManager.PERMISSION_GRANTED){
            finish("error","未获麦克风权限，可在系统设置里开启");return;
        }
        // A permission dialog interrupts the pointer stream. Never restart
        // a press-and-hold session after the user may have lifted a finger.
        if(hold){finish("error","已允许麦克风，请再次长按加号说话");return;}
        resumeTap(12);
    }

    private void resumeTap(int remaining){
        // Permission results can precede onResume and restored window focus.
        if(id==null||destroyed)return;
        if(!activity.dayVoiceAvailable()){
            if(remaining>0)main.postDelayed(()->resumeTap(remaining-1),80);
            else finish("cancel","");
            return;
        }
        boolean local=false;
        try{local=Build.VERSION.SDK_INT>=31&&SpeechRecognizer.isOnDeviceRecognitionAvailable(activity);}
        catch(RuntimeException ignored){}
        listen(local);
    }

    private Intent request(){
        Intent intent=new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE,"zh-CN")
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)
                .putExtra(RecognizerIntent.EXTRA_PROMPT,"说出今天的安排，用逗号分开");
        // Supported providers return the punctuated alternative first.
        // This optional hint is ignored by recognizers without formatting.
        if(Build.VERSION.SDK_INT>=33)intent.putExtra(RecognizerIntent.EXTRA_ENABLE_FORMATTING,
                RecognizerIntent.FORMATTING_OPTIMIZE_QUALITY);
        return intent;
    }

    private void listen(boolean local){
        if(id==null||!activity.dayVoiceAvailable()){finish("cancel","");return;}
        send(id,"starting","");
        try{
            engine=local&&Build.VERSION.SDK_INT>=31
                    ? SpeechRecognizer.createOnDeviceSpeechRecognizer(activity)
                    : SpeechRecognizer.createSpeechRecognizer(activity);
            engine.setRecognitionListener(new Listener(engine,local));
            timeout(10000);
            engine.startListening(request());
        }catch(RuntimeException e){
            release();
            if(local)listen(false);else fallback();
        }
    }

    private void fallback(){
        if(id==null||!activity.dayVoiceAvailable()){finish("cancel","");return;}
        // A system recognizer activity takes input focus. It cannot implement
        // push-to-talk or honour a slide-to-cancel gesture.
        if(hold){finish("error","此设备请轻点麦克风，使用系统语音输入");return;}
        external=true;
        send(id,"external","");
        try{
            activity.startActivityForResult(request(),RECOGNIZE);
        }catch(RuntimeException e){
            external=false;
            finish("error","设备未提供中文语音识别，可用输入法语音键录入");
        }
    }

    boolean result(int code,int result,Intent data){
        if(code!=RECOGNIZE||!external)return false;
        external=false;
        if(id!=null){
            if(result==Activity.RESULT_OK && data!=null){
                try{complete(data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS));}
                catch(RuntimeException e){finish("error","无法读取识别结果，请重试");}
            }else finish("cancel","");
        }
        return true;
    }

    private void complete(ArrayList<String> alternatives){
        String text=first(alternatives);
        if(text.isEmpty())finish("error","没听清，请再说一次");
        else if(text.length()>3000)finish("error","内容较长，请分几次说");
        else finish("result",text);
    }
    private static String first(ArrayList<String> values){
        return values==null||values.isEmpty()||values.get(0)==null?"":values.get(0).trim();
    }

    private final class Listener implements RecognitionListener {
        final SpeechRecognizer source;
        final boolean local;
        boolean started;
        Listener(SpeechRecognizer source,boolean local){this.source=source;this.local=local;}
        boolean current(){return source==engine&&id!=null;}
        @Override public void onReadyForSpeech(Bundle params){
            if(!current()||stopping)return;
            started=true;
            timeout(45000);
            send(id,"listening","");
        }
        @Override public void onBeginningOfSpeech(){started=true;}
        @Override public void onPartialResults(Bundle data){
            if(!current()||stopping||data==null)return;
            started=true;
            String s=first(data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION));
            if(!s.isEmpty())send(id,"partial",s.substring(0,Math.min(140,s.length())));
        }
        @Override public void onEndOfSpeech(){
            if(!current()||stopping)return;
            stopping=true;
            timeout(8000);
            send(id,"processing","");
        }
        @Override public void onResults(Bundle data){
            if(current())complete(data==null?null:data.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION));
        }
        @Override public void onError(int code){
            if(!current())return;
            // Some on-device engines exist but have no Chinese model. Fall
            // back only before speech and only while the original gesture is active.
            if(!started&&!stopping&&(code==SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED
                    ||code==SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE
                    ||code==SpeechRecognizer.ERROR_CLIENT||code==SpeechRecognizer.ERROR_SERVER_DISCONNECTED)){
                release();
                if(local)listen(false);else fallback();
                return;
            }
            String message;
            switch(code){
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:message="没听清，请再说一次";break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:message="请在系统设置里允许麦克风权限";break;
                case SpeechRecognizer.ERROR_AUDIO:
                case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:message="麦克风正忙，请稍后再试";break;
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_NETWORK:message="系统语音服务需要联网，请检查网络";break;
                default:message="语音输入暂不可用，请重试或使用键盘";
            }
            finish("error",message);
        }
        @Override public void onRmsChanged(float rms){}
        @Override public void onBufferReceived(byte[] bytes){}
        @Override public void onEvent(int type,Bundle params){}
    }

    private void timeout(long ms){
        main.removeCallbacksAndMessages(null);
        main.postDelayed(()->finish("error","语音识别超时，请重试"),ms);
    }
    private void release(){
        main.removeCallbacksAndMessages(null);
        SpeechRecognizer old=engine;
        engine=null;
        if(old!=null){
            try{old.cancel();}catch(RuntimeException ignored){}
            try{old.destroy();}catch(RuntimeException ignored){}
        }
    }
    private void finish(String state,String text){
        String token=id;
        id=null;
        release();
        if(token!=null)send(token,state,text);
    }
    private void send(String token,String state,String text){
        if(destroyed)return;
        try{
            activity.dayEvent(new JSONObject().put("type","voice").put("id",token)
                    .put("state",state).put("text",text).toString());
        }catch(JSONException ignored){}
    }
    void pause(){if(!prompting())finish("cancel","");}
    void destroy(){destroyed=true;finish("cancel","");}
}
