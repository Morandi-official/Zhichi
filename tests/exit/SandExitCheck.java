package cn.twoplay.arcade;
import android.app.*;
import android.content.Context;
import android.os.*;
import java.io.*;
import java.util.*;
public class SandExitCheck {
 static Context ctx=new Context();
 static byte[] v(long n){
    ByteArrayOutputStream b=new ByteArrayOutputStream();
    while(n>127){b.write(128|((int)n&127));n>>>=7;}
    b.write((int)n);
    return b.toByteArray();
 }
 static byte[] cat(byte[]... parts){ByteArrayOutputStream b=new ByteArrayOutputStream();for(byte[] p:parts)b.write(p,0,p.length);return b.toByteArray();}
 static byte[] f(int n,long x){return cat(v(n*8),v(x));}
 static byte[] f(int n,byte[] x){return cat(v(n*8+2),v(x.length),x);}
 static byte[] frame(long rel,String file){return f(4,cat(f(1,rel),f(2,0x7ffdeadbeefL),f(3,0x1234567800L),f(4,"PRIVATE_FUNC".getBytes()),f(6,file.getBytes())));}
 static byte[] thread(int tid,byte[]...frames){return f(16,cat(f(1,tid),f(2,cat(f(1,tid),f(2,"PRIVATE_THREAD".getBytes()),cat(frames)))));}
 static void test(String expected){
   String got=SandExit.previous(ctx);
   if(!expected.equals(got))throw new AssertionError(expected+" got "+got);
 }
 public static void main(String[] args){
   test("");
   ApplicationExitInfo e=new ApplicationExitInfo();ctx.am.rows.add(e);
   assert SandExit.previous(ctx,e.getTimestamp()+1).isEmpty();
   assert SandExit.previous(ctx,e.getTimestamp()).equals("R5S11");
   test("R5S11");e.trace=cat(f(6,43),f(10,cat(f(1,6),f(2,"SIGABRT".getBytes()))));
   test("R5S6");
   byte[] main=thread(43,
    frame(110,"/system/lib64/libc.so"),
    frame(0x1234,"/data/app/privateName/lib/arm64/libil2cpp.so"),
    frame(0x12564,"/system/lib64/fake_libunity.so"),
    frame(0x13854,"/data/app/privateName/base.apk!/lib/arm64-v8a/libunity.so"),
    frame(0x7ffdeadbeefL,"libunity.so"),
    frame(0xA3F7,"lib_burst_generated.so"),
    frame(0x4567,"libmain.so"));
   e.trace=cat(e.trace,f(14,new byte[45000]),thread(29,frame(101,"libmain.so")),main,f(18,"private_ignored".getBytes()));
   test("R5S6-I1234-U13854-BA3F7");
   e.trace=cat(f(6,64),thread(64,frame(0x848,"/app/arm64/libmain.so"),frame(0x12345,"libduo_sand.so")));
   test("R5S11-M848-D12345");
   byte[] base=e.trace;
   e.trace=cat(f(14,"JNI DETECTED ERROR IN APPLICATION: com/google/androidgamesdk/ChoreographerCallback PRIVATE".getBytes()),base);
   test("R5S11-M848-D12345-G1");
   e.trace=cat(base,f(14,"JNI DETECTED ERROR IN APPLICATION PRIVATE SwappyDisplayManager".getBytes()));
   test("R5S11-M848-D12345-G2");
   e.trace=cat(base,f(14,"FatalError in PRIVATE".getBytes()));test("R5S11-M848-D12345-G3");
   e.trace=cat(base,f(14,"JNI DETECTED ERROR IN APPLICATION (secret)".getBytes()));test("R5S11-M848-D12345-G3");
   e.trace=cat(base,f(14,"FatalError SwappyDisplayManager Lcom.google.androidgamesdk.ChoreographerCallback;".getBytes()));test("R5S11-M848-D12345-G1");
   e.trace=cat(f(10,f(1,6)),f(14,"SwappyDisplayManager FatalError".getBytes()));test("R5S6-G2");
   e.trace=cat(base,f(18,"JNI DETECTED ERROR IN APPLICATION".getBytes()),f(14,"private".getBytes()));test("R5S11-M848-D12345");
   e.trace=cat(base,f(14,cat(new byte[8190],"JNI DETECTED ERROR.IN APPLICATION".getBytes())));test("R5S11-M848-D12345-G3");
   byte[] unity=cat(f(10,f(1,6)),f(6,43),thread(43,frame(0x7123F8,"libunity.so"),
       frame(0x712114,"libunity.so"),frame(0x6EBF78,"libunity.so")));
   String pcs="R5S6-U7123F8-U712114-U6EBF78";
   String jni="JNI DETECTED ERROR IN APPLICATION: ";
   String pending="JNI CallNonvirtualObjectMethodV called with pending exception java.lang.";
   String[] cause={
       "can't call android.app.Activity.getPackageCodePath() on instance of android.content.ContextWrapper",
       "unsupported call to getPackageCodePath", "can't call getPackageCodePath on null object",
       "java_class == null", "jmethodID was NULL", "jfieldID was NULL",
       "can't call java.lang.String.length on instance of java.lang.Integer",
       "use of invalid jobject 0x1234567", "thread private using JNIEnv* from thread private",
       pending+"NoSuchMethodError: getPackageCodePath", pending+"NoClassDefFoundError: private",
       pending+"NullPointerException: attempt on a null object reference",
       pending+"ClassCastException: attempted android/app/Activity cast",pending+"SecurityException: private",
       pending+"IllegalArgumentException: private", "unknown\n    in call to CallNonvirtualObjectMethodV"};
   for(int i=0;i<cause.length;i++){
       e.trace=cat(unity,f(14,(jni+cause[i]+"\nPRIVATE").getBytes()));
       test(pcs+"-G"+(i+4));
   }
   e.trace=cat(unity,f(14,(jni+"java_object == null\n    in call to CallNonvirtualObjectMethodV").getBytes()));
   test(pcs+"-G6");
   e.trace=cat(unity,f(14,("JNI ERROR (app bug): accessed stale local reference 0x12345678").getBytes()));
   test(pcs+"-G11");
   e.trace=cat(unity,f(14,cat(new byte[8190],(jni+pending+"ClassNotFoundException").getBytes())));
   test(pcs+"-G14");
   e.trace=cat(unity,f(14,(jni+pending+"ClassNotFoundException: SwappyDisplayManager").getBytes()));
   test(pcs+"-G2");
   e.trace=cat(unity,f(14,(jni+"unknown\n    in call to test\n"+pending+"ClassCastException").getBytes()));
   test(pcs+"-G3");
   e.trace=cat(unity,f(14,cat(jni.getBytes(),new byte[3000],"java_class == null".getBytes())));
   test(pcs+"-G3");
   e.trace=cat(unity,f(14,(pending+"NoClassDefFoundError").getBytes()));test(pcs);
   e.trace=base;
   Build.VERSION.SDK_INT=30;int before=e.opened;test("R5S11");assert before==e.opened;
   Build.VERSION.SDK_INT=29;before=ctx.am.calls;test("");assert before==ctx.am.calls;
   Build.VERSION.SDK_INT=35;Looper.cur=Looper.main;test("");assert before==ctx.am.calls;Looper.cur=Looper.worker;
   e.name="cn.test";test("");e.name="other.name:sand";test("");e.name="cn.test:sand";
   e.uid=1221;test("");e.uid=2020;e.ts-=8*86400000L;test("");e.ts+=8*86400000L;
   ApplicationExitInfo e2=new ApplicationExitInfo();ctx.am.rows.add(e2);e2.why=4;
   test("R4S0");e2.why=3;test("R3S0");e2.why=2;test("R2S11");e2.why=16;test("R5S11-M848-D12345");
   e.fail=true;test("R5S11");e.fail=false;e.status=0;e.trace=cat(v(132),v(Integer.MAX_VALUE));test("R5S0");
   Random gen=new Random(5);
   for(int i=0;i<1000;i++){
      e.trace=new byte[gen.nextInt(8192)];gen.nextBytes(e.trace);
      assert SandExit.previous(ctx).matches("R5S[0-9]{1,2}");
   }
   ctx.am.fail=true;test("");
   System.out.println("Exit Summary API guards, age, process, exact UID, abnormal exit, status, missing trace, signal, relative offsets, JNI G1-G19 classification and precedence, library filter, thread map, privacy, 1000 malformed traces passed.");
 }
}
