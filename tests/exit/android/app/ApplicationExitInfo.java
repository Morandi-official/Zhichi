package android.app;
import java.io.*;
public class ApplicationExitInfo {
 public static final int REASON_SIGNALED=2,REASON_LOW_MEMORY=3,REASON_CRASH=4,REASON_CRASH_NATIVE=5,REASON_ANR=6,REASON_INITIALIZATION_FAILURE=7,REASON_EXCESSIVE_RESOURCE_USAGE=9,REASON_DEPENDENCY_DIED=12,REASON_FREEZER=14;
 public String name="cn.test:sand";
 public int uid=2020,why=5,status=11;
 public long ts=System.currentTimeMillis()-5000;
 public byte[] trace;
 public int opened;
 public boolean fail;
 public String getProcessName(){return name;}
 public long getTimestamp(){return ts;}
 public int getPackageUid(){return uid;}
 public int getStatus(){return status;}
 public int getReason(){return why;}
 public InputStream getTraceInputStream() throws IOException{
  opened++;
  if (fail)throw new IOException();
  if (trace==null)return null;
  return new ByteArrayInputStream(trace);
 }
}
