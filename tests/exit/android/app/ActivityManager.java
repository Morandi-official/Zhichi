package android.app;
import java.util.*;
public class ActivityManager {
 public List<ApplicationExitInfo> rows=new ArrayList<>();
 public int calls;
 public boolean fail;
 public List<ApplicationExitInfo> getHistoricalProcessExitReasons(String pkg,int pid,int n){
  assert pkg.equals("cn.test")&&pid==0&&n<=64;
  calls++;if(fail)throw new SecurityException();return rows;
 }
}
