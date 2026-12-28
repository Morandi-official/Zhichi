package cn.twoplay.arcade;

import android.app.Activity;
import android.content.*;
import android.content.pm.*;
import android.database.Cursor;
import android.net.Uri;
import android.os.Process;
import android.provider.OpenableColumns;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.*;
import java.util.function.Consumer;
import javax.net.ssl.HttpsURLConnection;

/** No shared storage permissions, persistent login or browser access to API tokens. */
final class Station {
    private static final int PICK=27881, SAVE=27882, BLOCK=512*1024;
    private final Activity app;
    private final Consumer<JSONObject> event;
    private final ExecutorService jobs=Executors.newFixedThreadPool(3);
    private volatile String ticket="";
    private volatile JSONArray mounts;
    private volatile boolean closed;
    private volatile int aborted;
    private int transfer;
    private boolean committing;
    private HttpsURLConnection wire;
    private JSONObject picking;
    Station(Activity activity, Consumer<JSONObject> reply){app=activity;event=reply;}
    private static class Notice extends IOException {Notice(String s){super(s);}}
    private static JSONObject pair(String key,Object value){
        try{return new JSONObject().put(key,value);}catch(JSONException e){throw new AssertionError(e);}
    }
    private void emit(int seq,JSONObject out){
        if(closed)return;
        try{out.put("seq",seq);}catch(JSONException e){return;}
        app.runOnUiThread(()->{if(!closed)event.accept(out);});
    }
    private void error(int seq,String msg){
        release(seq);
        JSONObject out=pair("message",msg);
        try{out.put("signedOut",ticket.isEmpty());}catch(JSONException ignored){}
        emit(seq,out);
    }
    void close(){closed=true;ticket="";picking=null;jobs.shutdownNow();}
    private void alive(int seq)throws Notice{
        if(closed||seq==aborted||Thread.currentThread().isInterrupted())throw new Notice("传输已取消");
    }
    private synchronized boolean reserve(int seq){
        if(transfer!=0||seq<=0)return false;
        transfer=seq;committing=false;aborted=0;return true;
    }
    private synchronized void release(int seq){
        if(transfer==seq){transfer=0;wire=null;}
    }
    // Cancel an in-flight chunk or read promptly. Once the actual save has
    // started we must report its outcome, never suggest it can be undone.
    private void stop(int seq){
        HttpsURLConnection c;
        synchronized(this){
            if(seq<=0||seq!=transfer||committing)return;
            aborted=seq;c=wire;
        }
        if(c!=null)c.disconnect();
    }
    private synchronized void commit(int seq,int percent)throws Notice{
        alive(seq);committing=true;
        emit(seq,pair("progress",percent));
    }
    // Ordinary files and time-limited items use one installation-bound session.
    // Keep its value in this process. Neither scope can provide a remote URL,
    // choose a local path or silently open the Android document provider.
    void action(String raw,boolean gesture){
        jobs.execute(()->{
            try{
                JSONObject b=new JSONObject(raw);
                int seq=b.getInt("seq");
                String op=b.getString("op");
                switch(op){
                    case "status":
                        emit(seq,pair("ok",true).put("mounts",ticket.isEmpty()?null:mounts));return;
                    case "stop":stop(b.optInt("target"));return;
                    case "upload":case "download":
                        app.runOnUiThread(()->{
                            if(closed)return;
                            if(!gesture||!app.hasWindowFocus()||picking!=null){error(seq,"请再次轻点选择文件");return;}
                            boolean sending=op.equals("upload");
                            Intent i=new Intent(sending?Intent.ACTION_OPEN_DOCUMENT:Intent.ACTION_CREATE_DOCUMENT);
                            i.addCategory(Intent.CATEGORY_OPENABLE).setType(sending?"*/*":"application/octet-stream");
                            if(!sending)i.putExtra(Intent.EXTRA_TITLE,b.optString("name").replace('/','_').replace('\\','_'));
                            i.putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false);
                            if(!reserve(seq)){error(seq,"另有文件正在传输，请稍后重试");return;}
                            picking=b;
                            try{app.startActivityForResult(i,sending?PICK:SAVE);}
                            catch(Exception e){picking=null;error(seq,"无法打开系统文件选择器");}
                        });return;
                    case "driveMkdir":case "driveRename":case "driveMove":case "driveCopy":
                    case "driveRemove":case "driveShare":case "driveKeep":
                        if(!gesture){error(seq,"请在前台轻点确认操作");return;}
                        if("driveRemove".equals(op)&&!b.optBoolean("confirm",false)){
                            error(seq,"请确认删除");return;
                        }
                        run(b,null);return;
                    case "driveList":case "drivePreview":
                    case "login":case "list":case "read":case "text":case "logout":case "remove":
                        run(b,null);return;
                    default:error(seq,"此操作不可用");
                }
            }catch(Exception ignored){}
        });
    }
    boolean result(int code,int result,Intent data){
        if(code!=PICK&&code!=SAVE)return false;
        JSONObject b=picking;picking=null;
        if(b==null||closed)return true;
        Uri u=data==null?null:data.getData();
        if(result!=Activity.RESULT_OK||u==null)error(b.optInt("seq"),"已取消选择");
        else if((code==PICK)=="upload".equals(b.optString("op")))jobs.execute(()->run(b,u));
        else error(b.optInt("seq"),"文件选择已失效，请重试");
        return true;
    }
    private void run(JSONObject b,Uri doc){
        int seq=b.optInt("seq");
        String op=b.optString("op");
        boolean upload=op.equals("upload");
        try{
            if(doc!=null){
                alive(seq);
                int flag=upload?Intent.FLAG_GRANT_READ_URI_PERMISSION:Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
                if(!"content".equals(doc.getScheme())||doc.getAuthority()==null||
                    app.checkUriPermission(doc,Process.myPid(),Process.myUid(),flag)!=PackageManager.PERMISSION_GRANTED)
                    throw new Notice("未能获得文件授权，请重新选择");
                ProviderInfo info=app.getPackageManager().resolveContentProvider(doc.getAuthority(),0);
                if(info!=null&&info.applicationInfo.uid==Process.myUid())throw new Notice("请使用系统文件选择器");
            }
            JSONObject out=upload?upload(seq,b,doc):request(seq,b,doc,null,0,0);
            release(seq);
            if("logout".equals(op))ticket="";
            emit(seq,out);
        }catch(Exception e){
            if("logout".equals(op))ticket="";
            String message=seq==aborted?"传输已取消":e instanceof Notice?e.getMessage():
                    upload&&committing?"尚未确认写入结果，请刷新后再决定是否重试":
                    doc!=null?"传输中断，请检查文件和网络后重试":
                    op.startsWith("drive")&&!"driveList".equals(op)&&!"drivePreview".equals(op)?
                    "网盘操作结果未确认，请先刷新目录再决定是否重试":"未能连接网盘，请检查网络后重试";
            if(doc!=null&&!upload)message+="。目标位置可能有不完整文件，请检查后再重试";
            error(seq,message);
        }
    }
    private JSONObject upload(int seq,JSONObject b,Uri file)throws Exception{
        ContentResolver resolver=app.getContentResolver();
        long size=-1;String name=null;
        try(Cursor c=resolver.query(file,new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE},null,null,null)){
            if(c!=null&&c.moveToFirst()){name=c.getString(0);if(!c.isNull(1))size=c.getLong(1);}
        }
        if(name==null||name.getBytes(StandardCharsets.UTF_8).length>135)throw new Notice("请缩短文件名后再发送");
        if(size<=0||size>5120L*1024*1024)throw new Notice("请选择大小已知、非空且不超过 5 GB 的文件");
        alive(seq);
        String batch=request(seq,b.put("op","begin").put("size",size).put("name",name),null,null,0,0).getString("batch");
        boolean done=false;
        try(InputStream in=resolver.openInputStream(file)){
            DataInputStream stream=new DataInputStream(in);
            byte[] buf=new byte[BLOCK]; long offset=0;int previous=-1;
            while(offset<size){
                alive(seq);
                int n=(int)Math.min(size-offset,BLOCK);stream.readFully(buf,0,n);
                long next=request(seq,pair("batch",batch),null,buf,n,offset).getLong("written");
                if(next!=offset+n)throw new IOException();
                offset=next;
                int pct=Math.min(98,(int)(99*offset/size));
                if(pct!=previous){emit(seq,pair("progress",pct));previous=pct;}
            }
            if(stream.read()!=-1)throw new IOException();
            commit(seq,99);
            JSONObject out=request(seq,pair("op","finish").put("batch",batch),null,null,0,0);
            done=true;return out;
        }finally{
            if(!done&&!closed)try{request(seq,pair("op","cancel").put("batch",batch),null,null,0,0);}catch(Exception ignored){}
        }
    }
    private JSONObject request(int seq,JSONObject b,Uri save,byte[] block,int len,long offset)throws Exception{
        String op=b.optString("op"),sid=ticket;
        boolean login="login".equals(op);
        String path="/v1/station"+(login?"/login":block!=null?"/part":"");
        String device=app.getSharedPreferences("duo_install_v2",0).getString("credential","");
        if(!device.matches("[0-9a-f]{64}"))throw new Notice("请先完成智齿设备绑定");
        HttpsURLConnection c=(HttpsURLConnection)new URL(new URL(LocalSite.SAND_EXIT),path).openConnection();
        try{
            synchronized(this){
                if(seq==transfer&&!committing&&!op.equals("cancel")){alive(seq);wire=c;}
            }
            boolean serverCopy="driveShare".equals(op)||"driveKeep".equals(op);
            c.setConnectTimeout(8000);
            c.setReadTimeout(serverCopy?660000:op.equals("finish")?610000:45000);
            c.setRequestMethod("POST");c.setDoOutput(true);c.setUseCaches(false);c.setInstanceFollowRedirects(false);
            c.setRequestProperty("X-Zhichi-Install",device);
            if(!login)c.setRequestProperty("X-Station-Session",sid);
            if(block!=null){
                c.setRequestProperty("Content-Type","application/octet-stream");
                c.setRequestProperty("X-Batch",b.getString("batch"));
                c.setRequestProperty("X-Offset",Long.toString(offset));
            }else{
                c.setRequestProperty("Content-Type","application/json");
                block=b.toString().getBytes(StandardCharsets.UTF_8);len=block.length;
            }
            c.setFixedLengthStreamingMode(len);
            try(OutputStream out=c.getOutputStream()){out.write(block,0,len);}
            int code=c.getResponseCode();
            if((code==401||code==403)&&ticket.equals(sid))ticket="";
            try(InputStream in=code==200?c.getInputStream():c.getErrorStream()){
                if(in==null)throw new IOException();
                byte[] buf=new byte[64*1024];int n;
                if(save!=null&&code==200){
                    long size=b.getLong("size");
                    if(!"application/octet-stream".equals(c.getContentType())||size<=0||
                            !Long.toString(size).equals(c.getHeaderField("Content-Length")))throw new IOException();
                    long written=0;int previous=-1;
                    alive(seq);
                    try(OutputStream out=app.getContentResolver().openOutputStream(save,"wt")){
                        while((n=in.read(buf))!=-1){
                            alive(seq);
                            if((written+=n)>size)throw new IOException();
                            out.write(buf,0,n);
                            int pct=Math.min(99,(int)(written*100/size));
                            if(previous!=pct){emit(seq,pair("progress",pct));previous=pct;}
                        }
                        if(written!=size)throw new IOException();
                        commit(seq,100);
                    }
                    return pair("ok",true);
                }
                ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                while((n=in.read(buf))!=-1){
                    if(bytes.size()+n>7*1024*1024)throw new IOException();
                    bytes.write(buf,0,n);
                }
                JSONObject result=new JSONObject(bytes.toString("UTF-8"));
                if(code!=200||!result.optBoolean("ok"))throw new Notice(result.optString("message","网盘暂时不可用"));
                if(login){
                    String key=result.getString("session");
                    if(!key.matches("[0-9a-f]{48}"))throw new IOException();
                    mounts=result.getJSONArray("mounts");ticket=key;
                }
                result.remove("session");
                return result;
            }
        }finally{
            synchronized(this){if(wire==c)wire=null;}
            c.disconnect();
        }
    }
}
