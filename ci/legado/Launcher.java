package cn.twoplay.arcade;
public class Launcher extends android.app.Activity {
    @Override protected void onCreate(android.os.Bundle b) {
        super.onCreate(b);
        if(b==null) startActivity(new android.content.Intent().setClassName(getPackageName(),"io.legado.app.ui.main.MainActivity"));
    }
}
