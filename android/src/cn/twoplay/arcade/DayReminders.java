package cn.twoplay.arcade;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

/** One local alarm for the next event. Its intent never carries journal data. */
public final class DayReminders extends BroadcastReceiver {
    private static final String CHANNEL="day_reminders_v1";
    private static final int MORNING=27110, EVENING=27111, TASK=27112;
    private static final long MINUTE=60000L;
    private static SharedPreferences prefs(Context c){return c.getSharedPreferences(CHANNEL,Context.MODE_PRIVATE);}
    private static int lead(int value){
        return value==0||value==5||value==10||value==15||value==30 ? value : -1;
    }
    private static String time(String value){
        return value.matches("([01][0-9]|2[0-3]):[0-5][0-9]") ? value : "";
    }
    private static boolean exact(AlarmManager am){
        return am!=null&&(Build.VERSION.SDK_INT<31||am.canScheduleExactAlarms());
    }
    private static boolean granted(NotificationManager nm){
        if(nm==null||!nm.areNotificationsEnabled())return false;
        NotificationChannel ch=nm.getNotificationChannel(CHANNEL);
        return ch==null||ch.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    static JSONObject settings(Context c){
        SharedPreferences p=prefs(c);
        JSONObject config=new JSONObject();
        try{
            config.put("morning",p.getString("morning","")).put("evening",p.getString("evening",""))
                  .put("lead",p.getInt("lead",-1))
                  .put("granted",granted(c.getSystemService(NotificationManager.class)))
                  .put("exact",exact(c.getSystemService(AlarmManager.class)))
                  .put("muted",p.getInt("ignored",0)>=3);
        }catch(JSONException ignored){}
        return config;
    }
    static void configure(Context c,JSONObject config){
        SharedPreferences p=prefs(c);
        SharedPreferences.Editor e=p.edit();
        for(String key:new String[]{"morning","evening"}){
            if(!config.has(key))continue;
            String value=time(config.optString(key,""));
            if(!value.equals(p.getString(key,"")))e.putString(key,value).remove("ignored").remove("last");
        }
        if(config.has("lead"))e.putInt("lead",lead(config.optInt("lead",-1)));
        e.apply();
        rearm(c);
    }
    static void opened(Context c){
        SharedPreferences p=prefs(c);
        if(p.contains("ignored")){
            p.edit().remove("ignored").remove("last").apply();
            rearm(c);
        }
    }

    static final class Notice {
        final int kind;
        final String key,target,title,body;
        final long at;
        Notice(int kind,String key,String target,String title,String body,long at){
            this.kind=kind;this.key=key;this.target=target;this.title=title;this.body=body;this.at=at;
        }
    }
    // Pure scheduling rules. All local dates are recomputed on a timezone or clock change.
    static final class Plan {
        final LocalDate today;
        final ZoneId zone;
        final long now,firstAlarm;
        final Set<String> sent,valid=new HashSet<>();
        final ArrayList<Notice> due=new ArrayList<>();
        long next=Long.MAX_VALUE;
        Plan(long now,ZoneId zone,JSONArray rows,String am,String pm,int advance,
             long lastDay,int ignored,Set<String> sent,long firstAlarm){
            this.now=now; this.zone=zone; this.sent=sent; this.firstAlarm=firstAlarm;
            today=Instant.ofEpochMilli(now).atZone(zone).toLocalDate();
            boolean started=false,ended=false;
            for(int i=0;rows!=null&&i<rows.length();i++){
                JSONObject row=rows.optJSONObject(i);
                if(row==null||!row.optBoolean("mine"))continue;
                JSONObject entry=row.optJSONObject("entry");
                if(entry==null||!today.toString().equals(entry.optString("date")))continue;
                started=true;
                JSONArray after=entry.optJSONArray("after");
                ended=!entry.isNull("end")||(after!=null&&after.length()>0);
                JSONArray items=entry.optJSONArray("items");
                for(int j=0;advance>=0&&items!=null&&j<items.length();j++){
                    JSONObject item=items.optJSONObject(j);
                    if(item==null||item.optBoolean("done"))continue;
                    String clock=time(item.optString("time","")),text=item.optString("text","").trim();
                    if(clock.isEmpty()||text.isEmpty())continue;
                    long when=millis(today,clock);
                    // Reordering tasks must not cause a second alert. Keep text out of alarm IDs.
                    String id=today+"/t/"+UUID.nameUUIDFromBytes((clock+text).getBytes(StandardCharsets.UTF_8));
                    long at=when-advance*MINUTE;
                    offer(new Notice(TASK,id,today.toString(),clock+"  待办提醒",text,at),
                          when+(firstAlarm<=at?15:1)*MINUTE);
                }
                break; // The newest local snapshot is authoritative, including unsynced edits.
            }
            // Slow only the journaling prompts after three ignored days. A visit resets this.
            long gap=ignored>=3&&lastDay<today.toEpochDay()?Math.max(0,lastDay+3-today.toEpochDay()):0;
            if(!am.isEmpty())prompt(MORNING,am,started,gap);
            if(!pm.isEmpty())prompt(EVENING,pm,ended,gap);
        }
        private long millis(LocalDate date,String clock){
            return date.atTime(LocalTime.parse(clock)).atZone(zone).toInstant().toEpochMilli();
        }
        private void prompt(int kind,String clock,boolean skip,long gap){
            boolean morning=kind==MORNING;
            long at=millis(today,clock);
            if(gap==0&&!skip){
                offer(new Notice(kind,today+"/"+kind,morning?"compose":"evening",
                        morning?"早安，今天的心情如何？":"今天过得怎么样？",
                        morning?"分享一句话或一张照片":"把今天的瞬间记下来",at),
                        // Never revive an expired earlier prompt when a different alarm fires.
                        at+(firstAlarm<=at?45:0)*MINUTE);
            }
            // Do not add a fixed 24 hours across a daylight-saving boundary.
            next=Math.min(next,millis(today.plusDays(Math.max(1,gap)),clock));
        }
        private void offer(Notice n,long expiry){
            if(!valid.add(n.key)||sent.contains(n.key))return;
            if(n.at>now)next=Math.min(next,n.at);
            else if(now<=expiry)due.add(n);
        }
    }

    @Override public void onReceive(Context context,Intent intent){
        rearm(context);
        if(intent!=null&&intent.getAction()!=null&&intent.getAction().startsWith("android.intent.")){
            DayWidget.render(context);
            if(DayData.installed(context))DayData.schedule(context,true);
        }
    }
    static void rearm(Context context){
        Context c=context.getApplicationContext();
        SharedPreferences p=prefs(c);
        boolean enabled=!p.getString("morning","").isEmpty()||!p.getString("evening","").isEmpty()||p.getInt("lead",-1)>=0;
        if(!enabled&&!p.contains("next")&&!p.contains("shown"))return;
        // Snapshot before taking the scheduler lock: a widget can edit a task while rearming.
        JSONObject data=enabled?DayData.snapshot(c):null;
        JSONArray rows=data==null?null:data.optJSONArray("rows");
        JSONArray posts=data==null?null:data.optJSONArray("posts");
        if(posts!=null&&rows!=null){
            String today=LocalDate.now().toString();
            for(int i=0;i<posts.length();i++){
                JSONObject post=posts.optJSONObject(i);
                if(post==null||!post.optBoolean("mine"))continue;
                java.time.ZonedDateTime stamp=Instant.ofEpochMilli(post.optLong("at")).atZone(ZoneId.systemDefault());
                if(!today.equals(stamp.toLocalDate().toString()))continue;
                try{
                    JSONObject entry=null;
                    for(int j=0;j<rows.length();j++){
                        JSONObject r=rows.getJSONObject(j);
                        if(r.optBoolean("mine")&&today.equals(r.getJSONObject("entry").optString("date"))){
                            entry=r.getJSONObject("entry");break;
                        }
                    }
                    if(entry==null){
                        entry=new JSONObject().put("date",today);
                        rows.put(new JSONObject().put("mine",true).put("entry",entry));
                    }
                    if(stamp.getHour()>=18)entry.put("end",0);
                }catch(JSONException ignored){}
                break;
            }
        }
        update(c,p,enabled,rows);
    }
    private static synchronized void update(Context c,SharedPreferences p,boolean enabled,JSONArray rows){
        NotificationManager nm=c.getSystemService(NotificationManager.class);
        AlarmManager am=c.getSystemService(AlarmManager.class);
        if(nm==null||am==null)return;
        if(enabled&&nm.getNotificationChannel(CHANNEL)==null){
            NotificationChannel ch=new NotificationChannel(CHANNEL,"日常提醒",NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("晨间计划、晚间回顾和自己的定时待办");
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            nm.createNotificationChannel(ch);
        }
        PendingIntent wake=PendingIntent.getBroadcast(c,MORNING,new Intent(c,DayReminders.class),
                PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        Set<String> shown=p.getStringSet("shown",Collections.emptySet());
        if(!enabled||!granted(nm)){
            am.cancel(wake);
            for(int kind=MORNING;kind<=TASK;kind++)nm.cancel(CHANNEL,kind);
            p.edit().remove("next").remove("shown").apply();
            return;
        }
        long now=System.currentTimeMillis(),last=p.getLong("last",Long.MIN_VALUE);
        int ignored=p.getInt("ignored",0);
        Set<String> sent=new HashSet<>(p.getStringSet("sent",Collections.emptySet()));
        Plan plan=new Plan(now,ZoneId.systemDefault(),rows,p.getString("morning",""),p.getString("evening",""),
                p.getInt("lead",-1),last,ignored,sent,p.getLong("next",Long.MAX_VALUE));
        String cutoff=plan.today.minusDays(7).toString();
        sent.removeIf(key->key.compareTo(cutoff)<0);
        Set<String> active=new HashSet<>();
        for(String key:shown){
            if(plan.valid.contains(key))active.add(key);
            else nm.cancel(CHANNEL,kindFor(key));
        }
        SharedPreferences.Editor editor=p.edit();
        // Same-minute tasks share one notification and sound, even after Doze.
        StringBuilder tasks=new StringBuilder();
        int count=0;
        for(Notice n:plan.due)if(n.kind==TASK){
            if(count++>0)tasks.append('\n');
            tasks.append(n.title,0,5).append("  ").append(n.body);
        }
        boolean notified=false;
        for(Notice n:plan.due){
            if(n.kind==TASK&&notified){sent.add(n.key);active.add(n.key);continue;}
            String title=n.kind==TASK&&count>1?count+" 项待办提醒":n.title;
            String body=n.kind==TASK&&count>1?tasks.toString():n.body;
            try{
                PendingIntent open=DayData.open(c,n.target,n.kind);
                int icon=c.getResources().getIdentifier("day_reminder","drawable",c.getPackageName());
                Notification note=new Notification.Builder(c,CHANNEL)
                        .setSmallIcon(icon!=0?icon:android.R.drawable.ic_menu_today)
                        .setColor(0xff5879ce).setCategory(Notification.CATEGORY_REMINDER)
                        .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true)
                        .setTimeoutAfter((n.kind==TASK?120:180)*MINUTE)
                        .setContentTitle(title).setContentText(body)
                        .setStyle(new Notification.BigTextStyle().bigText(body))
                        .setContentIntent(open).build();
                nm.notify(CHANNEL,n.kind,note);
            }catch(SecurityException denied){continue;}
            if(n.kind==TASK)notified=true;
            sent.add(n.key);
            active.removeIf(key->kindFor(key)==n.kind);
            active.add(n.key);
            if(n.kind!=TASK&&last!=plan.today.toEpochDay()){
                last=plan.today.toEpochDay();
                editor.putLong("last",last).putInt("ignored",Math.min(3,ignored+1));
            }
        }
        editor.putStringSet("shown",active).putStringSet("sent",sent);
        if(plan.next==Long.MAX_VALUE){
            am.cancel(wake);
            editor.remove("next");
        }else{
            boolean precise=exact(am);
            if(precise){
                try{am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,plan.next,wake);}
                catch(SecurityException revoked){precise=false;}
            }
            if(!precise)am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,plan.next,wake);
            editor.putLong("next",plan.next);
        }
        editor.apply();
    }
    private static int kindFor(String key){
        return key.contains("/t/")?TASK:key.endsWith("/"+MORNING)?MORNING:EVENING;
    }
}
