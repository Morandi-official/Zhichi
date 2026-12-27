package cn.twoplay.arcade;

import android.app.AlertDialog;
import android.os.Build;
import android.system.Os;
import android.system.OsConstants;
import android.view.WindowManager;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONObject;

/** Previewed one-shot report for the private sand process. The web layer
 * cannot supply a URL or any of the fields, read the result or approve a send. */
final class SandReport {
    private final MainActivity home;
    private boolean busy;
    SandReport(MainActivity home){this.home=home;}
    private boolean visible(){
        return home.atHome()&&!home.isFinishing()&&!home.isDestroyed();
    }
    private static int page(){
        try{
            long kb=Os.sysconf(OsConstants._SC_PAGESIZE)/1024;
            if(kb==4||kb==16||kb==64)return (int)kb;
        }catch(RuntimeException ignored){}
        return 0;
    }
    private static String model(){
        String m=Build.MODEL;
        return m!=null&&m.matches("[a-zA-Z0-9_. +()-]{1,40}")?m:"Android";
    }
    private void result(String title,String text){result(title,text,"");}
    // These milestones stay local. The user may copy just the numeric
    // snapshot, without a model name, account, file path or system log.
    private void result(String title,String text,String snapshot){
        busy=false;
        if(!visible())return;
        try{
            AlertDialog.Builder panel=new AlertDialog.Builder(home).setTitle(title).setMessage(text)
                .setPositiveButton("知道了",null);
            if(!snapshot.isEmpty())panel.setNeutralButton("复制诊断码",(d,i)->{
                try{
                    home.getSystemService(android.content.ClipboardManager.class)
                        .setPrimaryClip(android.content.ClipData.newPlainText("沙画诊断",snapshot));
                }catch(RuntimeException denied){
                    result("请截屏保存诊断码",snapshot);
                }
            });
            panel.show();
        }catch(WindowManager.BadTokenException gone){}
    }
    void preview(int code){
        if(busy||!visible())return;
        busy=true;
        new Thread(()->{
            try{
                android.content.Context ctx=home.getApplicationContext();
                int api=Build.VERSION.SDK_INT,kb=page();
                android.content.pm.PackageInfo pkg=home.getPackageManager().getPackageInfo(home.getPackageName(),0);
                String exit=SandExit.previous(ctx,Math.max(pkg.lastUpdateTime,SandLaunch.recent(ctx)));
                @SuppressWarnings("deprecation")
                int version=Build.VERSION.SDK_INT>=28?(int)pkg.getLongVersionCode():pkg.versionCode;
                JSONObject data=new JSONObject().put("build",version).put("api",api)
                    .put("model",model()).put("page",kb).put("exit",exit).put("code",code);
                int local=SandLaunch.local(ctx);
                String detail=SandLaunch.describe(local);
                String snapshot="B"+version+" S"+code+(detail.isEmpty()?"":" W"+(local>>>8)+" R"+(local&7)+" T"+((local&255)>>>3));
                String info="智齿组合 · 构建 "+version+"\n"+model()+" · Android API "+api+
                    " · 内存页 "+(kb==0?"未知":kb+" KB")+"\n最近启动阶段或故障码  "+(code==0?"无":"S"+code)+
                    "\n最近启动后的异常退出（最多 7 天）  "+(exit.isEmpty()?"系统未提供":exit);
                home.runOnUiThread(()->{
                    if(!visible()||!home.hasWindowFocus()){busy=false;return;}
                    if(code==0&&exit.isEmpty()){
                        result("沙画启动诊断",info+"\n\n当前没有可发送的故障记录。若再次出现故障，可在重新打开应用后返回这里。");return;
                    }
                    String summary=info+"\n\n仅发送以上内容到智齿组合服务器，保留 7 天。不含系统日志、存档或账号。"+
                        (detail.isEmpty()?"":"\n\n"+detail+"（不上传）");
                    try{
                        AlertDialog.Builder panel=new AlertDialog.Builder(home).setTitle("沙画启动诊断")
                            .setMessage(summary)
                            .setNegativeButton("取消",(d,i)->busy=false)
                            .setOnCancelListener(d->busy=false)
                            .setPositiveButton("仅发送这一次",(d,i)->{
                                if(visible())send(data.toString(),snapshot);else busy=false;
                            });
                        if((local&0x10000)!=0&&code>=32&&code<=46){
                            panel.setNeutralButton("仅下次直连画面",(d,i)->{
                                if(visible())SandLaunch.requestDirect();
                                busy=false;
                            });
                        }
                        AlertDialog dialog=panel.show();
                        android.widget.TextView message=dialog.findViewById(android.R.id.message);
                        if(message!=null)message.setTextIsSelectable(true);
                        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setFilterTouchesWhenObscured(true);
                    }catch(WindowManager.BadTokenException gone){busy=false;}
                });
            }catch(Exception|LinkageError unavailable){
                home.runOnUiThread(()->result("暂时无法读取诊断","没有发送任何数据。"));
            }
        },"SandExitRead").start();
    }
    private void send(String body,String snapshot){
        new Thread(()->{
            HttpsURLConnection c=null;
            try{
                byte[] payload=body.getBytes(StandardCharsets.UTF_8);
                c=(HttpsURLConnection)new URL(LocalSite.SAND_EXIT).openConnection();
                c.setConnectTimeout(6000);c.setReadTimeout(6000);
                c.setInstanceFollowRedirects(false);c.setUseCaches(false);
                c.setRequestMethod("POST");c.setDoOutput(true);
                c.setRequestProperty("Content-Type","application/json");
                c.setRequestProperty("User-Agent","Zhichi-Sand");
                String device=home.getSharedPreferences("duo_install_v2",0).getString("credential","");
                if(device.matches("[a-f0-9]{64}"))c.setRequestProperty("X-Zhichi-Install",device);
                c.setFixedLengthStreamingMode(payload.length);
                try(OutputStream out=c.getOutputStream()){out.write(payload);}
                if(c.getResponseCode()==201){
                    byte[] bytes=new byte[8];
                    try(InputStream in=c.getInputStream()){
                        new java.io.DataInputStream(in).readFully(bytes);
                    }
                    String id=new String(bytes,StandardCharsets.US_ASCII);
                    if(id.matches("[0-9A-F]{8}")){
                        home.runOnUiThread(()->result("诊断已发送","回执号  "+id+"\n本机诊断码（未上传）\n"+snapshot,"回执 "+id+" "+snapshot));
                        return;
                    }
                }
            }catch(Exception ignored){}
            finally{if(c!=null)c.disconnect();}
            home.runOnUiThread(()->result("未收到回执","应用不会自动重传。可复制本机诊断码。\n"+snapshot,snapshot));
        },"SandExitSend").start();
    }
}
