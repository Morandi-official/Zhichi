package cn.twoplay.arcade;

import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.UUID;
import javax.net.ssl.HttpsURLConnection;
import org.json.JSONArray;
import org.json.JSONObject;

/** Bounded, device-private projection. WebView owns journal text and sharing.
 * A checkbox write survives Android killing the process between the two stores. */
final class DayData {
    private static final int PERIODIC=31491, QUICK=31492;
    private static final Handler main=new Handler(Looper.getMainLooper());
    private static Runnable render;
    private static final String ROUTE="cn.twoplay.arcade.OPEN_DAY.";
    private static final String CACHE="day_widget_v1";

    private static SharedPreferences prefs(Context c){return c.getSharedPreferences(CACHE,0);}
    private static JSONObject identity(Context c)throws Exception{
        String s=c.getSharedPreferences("lobby_profile_v1",0).getString("self","");
        JSONObject me=new JSONObject(s.substring(1));
        if(!me.getString("key").matches("[a-f0-9]{32}"))throw new IllegalStateException();
        return me;
    }
    private static String digest(String s)throws Exception{
        return Base64.encodeToString(MessageDigest.getInstance("SHA-256")
            .digest(s.getBytes(StandardCharsets.UTF_8)),Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
    }
    private static JSONObject data(Context c)throws Exception{
        JSONObject me=identity(c);
        String owner=digest(me.getString("key"));
        JSONObject s=new JSONObject(prefs(c).getString("frame","{}"));
        if(!owner.equals(s.optString("owner")))s=new JSONObject().put("owner",owner)
            .put("pair","").put("rows",new JSONArray()).put("edits",new JSONArray());
        me.remove("key");
        return s.put("me",me);
    }
    private static boolean commit(Context c,JSONObject s){
        return prefs(c).edit().putString("frame",s.toString()).commit();
    }
    static synchronized JSONObject snapshot(Context c){
        try{return data(c);}catch(Exception e){return new JSONObject();}
    }
    static synchronized JSONArray pending(Context c){
        try{return data(c).getJSONArray("edits");}catch(Exception e){return new JSONArray();}
    }
    static String tag(JSONObject row,int i){
        try{
            // Include completion and revision: a duplicate delivery cannot undo a tap.
            return digest(row.getBoolean("mine")+"|"+row.getLong("at")+"|"+
                row.getJSONObject("entry").getString("date")+"|"+i+"|"+
                row.getJSONObject("entry").getJSONArray("items").getJSONObject(i).toString());
        }catch(Exception ignored){return "";}
    }
    private static JSONObject find(JSONArray rows,String date)throws Exception{
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            if(row.optBoolean("mine")&&date.equals(row.getJSONObject("entry").getString("date")))return row;
        }
        return null;
    }
    private static void sort(JSONObject frame,JSONArray rows)throws Exception{
        ArrayList<JSONObject> out=new ArrayList<>();
        for(int i=0;i<rows.length();i++)out.add(rows.getJSONObject(i));
        out.sort((a,b)->Long.compare(b.optLong("at"),a.optLong("at")));
        frame.put("rows",new JSONArray(out));
    }
    private static void repaint(Context c){
        Context app=c.getApplicationContext();
        synchronized(DayData.class){
            if(render!=null)main.removeCallbacks(render);
            render=()->{DayReminders.rearm(app);DayWidget.render(app);};
            main.postDelayed(render,80);
        }
    }
    static synchronized boolean posts(Context c,JSONObject incoming)throws Exception{
        JSONObject s=data(c);
        if(!s.getString("owner").equals(digest(incoming.getString("owner")))||
           !s.getString("pair").equals(incoming.getString("pair")))return false;
        JSONArray posts=incoming.getJSONArray("posts");
        if(posts.length()>15)return false;
        if(!commit(c,s.put("posts",posts).put("synced",System.currentTimeMillis())))return false;
        repaint(c);
        return true;
    }
    static synchronized boolean mirror(Context c,JSONObject incoming)throws Exception{
        JSONObject s=data(c);
        if(!s.getString("owner").equals(digest(incoming.getString("owner"))))return false;
        String pair=incoming.getString("pair");
        boolean fresh=incoming.getBoolean("fresh"),same=pair.equals(s.optString("pair"));
        JSONArray rows=incoming.getJSONArray("rows");
        if(rows.length()>28)return false;
        if(!same)s.remove("posts");
        if(fresh||!same||pair.isEmpty()){
            s.put("pair",pair).put("peer",fresh?incoming.opt("peer"):JSONObject.NULL)
                .put("synced",fresh?System.currentTimeMillis():0);
        }else{
            JSONArray old=s.getJSONArray("rows");
            for(int i=0;i<old.length();i++)if(!old.getJSONObject(i).optBoolean("mine"))rows.put(old.get(i));
        }
        // Remove only writes WebView positively consumed. Overlay taps made
        // between its pending() read and this mirror commit on top of the new snapshot.
        HashSet<String> ack=new HashSet<>();
        JSONArray a=incoming.getJSONArray("ack");
        for(int i=0;i<a.length();i++)ack.add(a.getString(i));
        JSONArray edits=s.getJSONArray("edits"),left=new JSONArray();
        for(int i=0;i<edits.length();i++){
            JSONObject p=edits.getJSONObject(i);
            if(ack.contains(p.getString("id")))continue;
            JSONObject r=find(rows,p.getString("date"));
            if(r==null)continue;
            JSONObject item=r.getJSONObject("entry").getJSONArray("items").optJSONObject(p.getInt("index"));
            if(item==null||!matches(p,item))continue;
            item.put("done",p.getBoolean("done"));
            if(!same||!r.optBoolean("shared"))p.put("send",false);
            left.put(p);
        }
        sort(s,rows);
        if(!commit(c,s.put("edits",left)))return false;
        repaint(c);
        return true;
    }
    private static boolean matches(JSONObject p,JSONObject item){
        return p.optString("text").equals(item.optString("text"))&&
            p.optString("time").equals(item.optString("time"))&&p.optBoolean("keep")==item.optBoolean("keep");
    }
    static synchronized boolean toggle(Context c,String date,int index,String version){
        try{
            LocalDate now=LocalDate.now();
            if(index<0||index>=16||!now.toString().equals(date)&&!now.minusDays(1).toString().equals(date))return false;
            JSONObject s=data(c),row=find(s.getJSONArray("rows"),date);
            if(row==null||version==null||version.isEmpty()||!version.equals(tag(row,index)))return false;
            JSONObject t=row.getJSONObject("entry").getJSONArray("items").getJSONObject(index);
            boolean done=!t.getBoolean("done");
            t.put("done",done);
            boolean send=row.optBoolean("shared")&&!row.optBoolean("pending")&&!s.optString("pair").isEmpty();
            JSONArray edits=s.getJSONArray("edits");
            for(int i=edits.length()-1;i>=0;i--){
                JSONObject p=edits.getJSONObject(i);
                if(date.equals(p.getString("date"))&&index==p.getInt("index"))edits.remove(i);
            }
            edits.put(new JSONObject(t.toString()).put("index",index).put("date",date)
                .put("send",send).put("id",UUID.randomUUID().toString()));
            if(!commit(c,s))return false;
            repaint(c);
            if(send)refresh(c);
            return true;
        }catch(Exception e){return false;}
    }
    static PendingIntent open(Context c,String target,int id){
        Intent i=new Intent(c,MainActivity.class).setAction(ROUTE+target)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c,id,i,PendingIntent.FLAG_UPDATE_CURRENT|PendingIntent.FLAG_IMMUTABLE);
    }
    static String route(Intent intent){
        String a=intent==null?null:intent.getAction();
        if(a==null||!a.startsWith(ROUTE))return "";
        String name=a.substring(ROUTE.length());
        return name.matches("day|compose|evening|sky[0-6]|20[0-9]{2}-[01][0-9]-[0-3][0-9]")?name:"";
    }
    static boolean installed(Context c){
        return AppWidgetManager.getInstance(c).getAppWidgetIds(new ComponentName(c,DayWidget.class)).length!=0;
    }
    static void schedule(Context c,boolean enabled){
        try{
            JobScheduler jobs=c.getSystemService(JobScheduler.class);
            if(!enabled){jobs.cancel(PERIODIC);return;}
            if(jobs.getPendingJob(PERIODIC)==null)jobs.schedule(new JobInfo.Builder(PERIODIC,new ComponentName(c,DaySync.class))
                .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPeriodic(15*60000L).setPersisted(true).build());
        }catch(RuntimeException ignored){}
    }
    static void refresh(Context c){
        try{
            if(snapshot(c).optString("pair").isEmpty())return;
            c.getSystemService(JobScheduler.class).schedule(new JobInfo.Builder(QUICK,new ComponentName(c,DaySync.class))
                .setMinimumLatency(250).setPersisted(true).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).build());
        }catch(RuntimeException ignored){}
    }
    static JSONObject request(JSONObject s)throws Exception{
        JSONArray patches=new JSONArray(),edits=s.getJSONArray("edits");
        for(int i=0;i<edits.length()&&patches.length()<32;i++){
            JSONObject p=edits.getJSONObject(i);
            if(!p.optBoolean("send"))continue;
            JSONObject r=find(s.getJSONArray("rows"),p.getString("date"));
            if(r==null||!r.optBoolean("shared")||r.optBoolean("pending"))continue;
            patches.put(new JSONObject().put("date",p.getString("date")).put("index",p.getInt("index"))
                .put("at",r.getLong("at")).put("done",p.getBoolean("done")));
        }
        return new JSONObject().put("pair",s.getString("pair")).put("patches",patches);
    }
    static void sync(Context c)throws Exception{
        JSONObject before=snapshot(c);
        String pair=before.optString("pair");
        if(pair.isEmpty())return;
        String key=identity(c).getString("key");
        if(!digest(key).equals(before.getString("owner")))return;
        JSONObject payload=request(before).put("key",key);
        String credential=c.getSharedPreferences("duo_install_v2",0).getString("credential","");
        if(credential.length()==64)payload.put("device",credential);
        byte[] body=payload.toString().getBytes(StandardCharsets.UTF_8);
        HttpsURLConnection h=(HttpsURLConnection)new URL(new URL(LocalSite.SAND_EXIT),"/v1/day/widget").openConnection();
        JSONObject res;
        try{
            h.setRequestMethod("POST");h.setConnectTimeout(6500);h.setReadTimeout(8000);
            h.setUseCaches(false);h.setInstanceFollowRedirects(false);h.setDoOutput(true);
            h.setRequestProperty("Content-Type","application/json");
            h.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=h.getOutputStream()){out.write(body);}
            if(h.getResponseCode()!=200)throw new java.io.IOException();
            try(InputStream in=h.getInputStream()){
                ByteArrayOutputStream data=new ByteArrayOutputStream();
                byte[] b=new byte[4096];int n;
                while((n=in.read(b))!=-1){
                    if(data.size()+n>512*1024)throw new java.io.IOException();
                    data.write(b,0,n);
                }
                res=new JSONObject(data.toString("UTF-8"));
            }
        }finally{h.disconnect();}
        accept(c,before,res);
    }
    private static synchronized void accept(Context c,JSONObject before,JSONObject res)throws Exception{
        JSONObject s=data(c);
        if(!before.getString("owner").equals(s.getString("owner"))||
           !before.getString("pair").equals(s.getString("pair"))||
           before.optLong("synced")!=s.optLong("synced"))return;
        boolean linked=s.getString("pair").equals(res.getString("pair"));
        s.put("posts",linked?res.optJSONArray("posts"):null);
        JSONArray rows=linked?res.getJSONArray("rows"):new JSONArray();
        JSONArray old=s.getJSONArray("rows"),edits=s.getJSONArray("edits");
        for(int i=0;i<old.length();i++){
            JSONObject r=old.getJSONObject(i);
            if(!r.getBoolean("mine"))continue;
            if(!linked)r.put("shared",false).put("pending",false);
            rows.put(r);
        }
        if(!linked){
            s.put("pair","");
            for(int i=0;i<edits.length();i++)edits.getJSONObject(i).put("send",false);
        }else{
            JSONArray applied=res.getJSONArray("applied"),sent=before.getJSONArray("edits");
            for(int i=0;i<applied.length();i++){
                JSONObject a=applied.getJSONObject(i);
                String date=a.getString("date");
                JSONObject r=find(rows,date);
                if(r==null)continue;
                r.put("at",a.getLong("at"));
                for(int j=0;j<edits.length();j++){
                    JSONObject p=edits.getJSONObject(j);
                    if(date.equals(p.getString("date")))for(int k=0;k<sent.length();k++)
                        if(p.getString("id").equals(sent.getJSONObject(k).getString("id")))p.put("send",false);
                }
            }
        }
        sort(s,rows);
        if(!commit(c,s.put("synced",System.currentTimeMillis()).put("peer",linked?res.getJSONObject("peer"):JSONObject.NULL)))
            throw new java.io.IOException();
        repaint(c);
    }
}
