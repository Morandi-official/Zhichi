package cn.twoplay.arcade;

import android.app.ActivityManager;
import android.app.ApplicationExitInfo;
import android.content.Context;
import android.os.Build;
import android.os.Looper;
import android.os.SystemClock;
import java.io.BufferedInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Optional, on-device summary of an abnormal exit of our private Unity process.
 * Never return Android descriptions, logs, paths, device IDs, PIDs or absolute PCs. */
final class SandExit {
    private SandExit() {}
    private static final long WEEK = 7L*24*60*60*1000;

    static String previous(Context ctx) {
        if(Build.VERSION.SDK_INT<30 || Looper.myLooper()==Looper.getMainLooper())return "";
        try{return Recent.find(ctx);}
        catch(RuntimeException|LinkageError unavailable){return "";}
    }

    // Keep references to ApplicationExitInfo out of pre-Android 11 class loading.
    private static final class Recent {
        static String find(Context ctx) {
            ActivityManager am=ctx.getSystemService(ActivityManager.class);
            String pkg=ctx.getPackageName(), process=pkg+":sand";
            long now=System.currentTimeMillis();
            ApplicationExitInfo last=null;
            for(ApplicationExitInfo e:am.getHistoricalProcessExitReasons(pkg,0,64)){
                if(e==null||!process.equals(e.getProcessName())||e.getPackageUid()!=android.os.Process.myUid())continue;
                long when=e.getTimestamp();
                if(when>now||when<now-WEEK||last!=null&&last.getTimestamp()>=when)continue;
                switch(e.getReason()){
                    case ApplicationExitInfo.REASON_SIGNALED:
                    case ApplicationExitInfo.REASON_CRASH_NATIVE:
                    case ApplicationExitInfo.REASON_CRASH:
                    case ApplicationExitInfo.REASON_ANR:
                    case ApplicationExitInfo.REASON_LOW_MEMORY:
                    case ApplicationExitInfo.REASON_INITIALIZATION_FAILURE:
                    case ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE:
                    case ApplicationExitInfo.REASON_DEPENDENCY_DIED:
                    case ApplicationExitInfo.REASON_FREEZER:
                        last=e;
                }
            }
            if(last==null)return "";
            int why=last.getReason(),sig=0;
            String frames="";
            if(why==ApplicationExitInfo.REASON_SIGNALED||why==ApplicationExitInfo.REASON_CRASH_NATIVE){
                int status=last.getStatus();
                if(status>0&&status<=64)sig=status;
            }
            if(Build.VERSION.SDK_INT>=31&&why==ApplicationExitInfo.REASON_CRASH_NATIVE){
                try(InputStream in=last.getTraceInputStream()){
                    if(in!=null){
                        Trace data=new Trace(in);
                        try{data.scan();}
                        catch(IOException truncated){/* Preserve completed fields only. */}
                        if(data.signal>0)sig=data.signal;
                        frames=data.frames.toString();
                        if(data.hint!=0)frames+="-G"+data.hint;
                    }
                }catch(IOException|RuntimeException missing){/* Reason remains available. */}
            }
            return "R"+why+"S"+sig+frames;
        }
    }

    // AOSP debuggerd/proto/tombstone.proto, Android 12+. Stream only signal_info
    // and the crashing thread's current_backtrace, and classify known aborts.
    // Fixed nesting and bounded reads. Abort text never becomes a String.
    private static final class Trace {
        static final int LIMIT=4*1024*1024;
        final BufferedInputStream in;
        final long deadline=SystemClock.elapsedRealtime()+650;
        final StringBuilder frames=new StringBuilder();
        int pos,count,signal,hint;
        Trace(InputStream raw){in=new BufferedInputStream(raw,8192);}

        void scan() throws IOException {
            long tid=0;
            boolean foundThread=false,foundAbort=false;
            while(pos<LIMIT){
                in.mark(1);
                if(in.read()<0)return;
                in.reset();
                int field=tag(LIMIT);
                if(field==48)tid=number(LIMIT); // Tombstone.tid
                else if(field==82){
                    int end=bound(LIMIT);
                    while(pos<end){
                        int key=tag(end);
                        if(key==8){
                            long n=number(end);
                            if(n>0&&n<=64)signal=(int)n;
                        }else skip(key,end);
                    }
                }else if(field==114){ // Tombstone.abort_message (field 14)
                    classify(bound(LIMIT));foundAbort=true;
                }else if(field==130&&tid>0&&!foundThread){ // map<uint32, Thread> threads
                    int end=bound(LIMIT);
                    boolean match=false;
                    while(pos<end){
                        int key=tag(end);
                        if(key==8)match=number(end)==tid;
                        else if(key==18&&match){
                            thread(bound(end));
                            foundThread=true;
                            advance(end);
                        }
                        else skip(key,end);
                    }
                }else skip(field,LIMIT);
                if(foundThread&&foundAbort&&signal>0)return;
            }
        }
        private static final String[] PATTERNS={
            "com/google/androidgamesdk/ChoreographerCallback","SwappyDisplayManager",
            "JNI DETECTED ERROR","FatalError"
        };
        // Cases G1 and G2 identify missing Game SDK callbacks. Prefer them
        // over a generic JNI failure, regardless of their order in the message.
        void classify(int end) throws IOException {
            int[] matched=new int[PATTERNS.length];
            while(pos<end&&hint!=1){
                if((pos&4095)==0&&SystemClock.elapsedRealtime()>deadline)throw new IOException();
                int b=one(end);
                if(b=='.')b='/';
                for(int i=0;i<matched.length;i++){
                    String word=PATTERNS[i];
                    int j=matched[i];
                    matched[i]=word.charAt(j)==b?j+1:word.charAt(0)==b?1:0;
                    if(matched[i]==word.length()){
                        int code=Math.min(i+1,3);
                        if(hint==0||code<hint)hint=code;
                        matched[i]=0;
                    }
                }
            }
            advance(end);
        }
        void thread(int end) throws IOException {
            while(pos<end&&count<3){
                int field=tag(end);
                if(field==34)frame(bound(end));
                else skip(field,end);
            }
        }
        void frame(int end) throws IOException {
            long relative=0;
            char lib=0;
            while(pos<end){
                int field=tag(end);
                if(field==8)relative=number(end); // rel_pc only. Never use pc or sp.
                else if(field==50)lib=library(bound(end));
                else skip(field,end);
            }
            if(lib!=0&&relative>0&&relative<0x8000000){
                frames.append('-').append(lib).append(Long.toHexString(relative).toUpperCase(Locale.ROOT));
                count++;
            }
        }
        char library(int end) throws IOException {
            // Match a fixed basename using only the final bytes of the field.
            byte[] tail=new byte[Math.min(24,end-pos)];
            advance(end-tail.length);
            int start=0;
            for(int i=0;i<tail.length;i++){
                tail[i]=(byte)one(end);
                if(tail[i]=='/'||tail[i]=='!')start=i+1;
            }
            switch(new String(tail,start,tail.length-start,StandardCharsets.US_ASCII)){
                case "libunity.so":return 'U';
                case "libil2cpp.so":return 'I';
                case "libmain.so":return 'M';
                case "lib_burst_generated.so":return 'B';
                case "libduo_sand.so":return 'D';
                default:return 0;
            }
        }
        int one(int end) throws IOException {
            if(pos>=end)throw new IOException();
            int b=in.read();
            if(b<0)throw new IOException();
            pos++;
            return b;
        }
        long number(int end) throws IOException {
            long result=0;
            for(int i=0;i<=63;i+=7){
                int b=one(end);
                if(i==63&&b>1)throw new IOException();
                result|=(long)(b&127)<<i;
                if(b<128)return result;
            }
            throw new IOException();
        }
        int tag(int end) throws IOException {
            if(SystemClock.elapsedRealtime()>deadline)throw new IOException();
            long value=number(end);
            if(value<8||value>Integer.MAX_VALUE)throw new IOException();
            return (int)value;
        }
        int bound(int end) throws IOException {
            long n=number(end);
            if(n<0||n>end-pos)throw new IOException();
            return pos+(int)n;
        }
        void advance(int end) throws IOException {
            while(pos<end){
                long n=in.skip(end-pos);
                if(n<=0)one(end);
                else pos+=(int)n;
            }
        }
        void skip(int field,int end) throws IOException {
            switch(field&7){
                case 0:number(end);return;
                case 2:advance(bound(end));return;
                case 1:case 5:
                    int to=pos+((field&7)==1?8:4);
                    if(to>end)throw new IOException();
                    advance(to);return;
                default:throw new IOException();
            }
        }
    }
}
