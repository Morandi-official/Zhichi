package android.content;
public class Context {
 public android.app.ActivityManager am=new android.app.ActivityManager();
 public String getPackageName(){return "cn.test";}
 public <T>T getSystemService(Class<T> cls){return cls.cast(am);}
}
