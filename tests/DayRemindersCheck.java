package cn.twoplay.arcade;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Collections;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

import cn.twoplay.arcade.DayReminders.Plan;

/** Run with -ea, an org.json implementation and the Android API jar on the classpath. */
public final class DayRemindersCheck {
    private static final ZoneId CN=ZoneId.of("Asia/Shanghai");
    private static final LocalDate DAY=LocalDate.of(2026,12,26);
    private static final Set<String> NONE=Collections.emptySet();
    private static long at(String time){
        return LocalDateTime.parse(DAY+"T"+time).atZone(CN).toInstant().toEpochMilli();
    }
    private static Plan prompts(String clock,JSONArray rows,boolean catchUp){
        return new Plan(at(clock),CN,rows,"07:30","21:30",-1,0,0,NONE,catchUp?0:Long.MAX_VALUE);
    }
    private static Plan tasks(String clock,JSONArray rows,Set<String> sent){
        return new Plan(at(clock),CN,rows,"","",10,0,0,sent,0);
    }
    private static JSONObject row(boolean mine,String date,JSONArray items) throws Exception {
        return new JSONObject().put("mine",mine).put("entry",new JSONObject()
            .put("date",date).put("sky",1).put("end",JSONObject.NULL).put("after",new JSONArray()).put("items",items));
    }
    private static JSONObject item(String text,String time) throws Exception {
        return new JSONObject().put("text",text).put("time",time).put("done",false).put("keep",false);
    }
    public static void main(String[] args) throws Exception {
        long tomorrow=at("07:30")+86400000L;
        JSONObject first=item("散步","15:10"),second=item("读书","18:30");
        JSONArray items=new JSONArray().put(first).put(second).put(item("未定","")).put(item("错误","25:00"));
        JSONArray rows=new JSONArray().put(row(false,DAY.toString(),items)).put(row(true,DAY.minusDays(1).toString(),items));
        assert tasks("15:00",rows,NONE).due.isEmpty();
        assert tasks("13:00",rows,NONE).next==Long.MAX_VALUE;
        assert prompts("06:45",rows,false).next==at("07:30");
        assert prompts("07:35",rows,true).due.get(0).target.equals("compose");
        assert prompts("07:35",rows,false).due.isEmpty();
        Plan later=new Plan(at("07:45"),CN,null,"07:30","07:45",-1,0,0,NONE,at("07:45"));
        assert later.due.size()==1&&later.due.get(0).target.equals("evening");
        assert prompts("11:35",rows,true).due.isEmpty();
        JSONObject mine=row(true,DAY.toString(),items),entry=mine.getJSONObject("entry");
        rows.put(mine);
        assert prompts("07:30",rows,true).due.isEmpty();
        assert prompts("07:30",rows,true).next==at("21:30");
        assert prompts("21:30",rows,true).due.get(0).target.equals("evening");
        entry.put("end",0);
        assert prompts("21:30",rows,true).due.isEmpty();
        assert prompts("06:30",rows,false).next==tomorrow;
        entry.put("end",JSONObject.NULL).getJSONArray("after").put(new JSONObject().put("text","安好"));
        assert prompts("21:30",rows,true).due.isEmpty();
        assert tasks("14:59",rows,NONE).next==at("15:00");
        Plan due=tasks("15:00",rows,NONE);
        assert due.due.size()==1&&due.due.get(0).target.equals(DAY.toString());
        assert due.next==at("18:20");
        Set<String> sent=Collections.singleton(due.due.get(0).key);
        assert tasks("15:00",rows,sent).due.isEmpty();
        first.put("done",true);
        assert tasks("14:59",rows,NONE).next==at("18:20");
        assert !tasks("15:00",rows,sent).valid.containsAll(sent);
        first.put("done",false).put("time","16:25");
        assert tasks("15:00",rows,sent).next==at("16:15");
        assert tasks("16:17",rows,sent).due.size()==1;
        assert tasks("16:55",rows,sent).due.isEmpty();
        assert new Plan(at("15:00"),CN,rows,"","",-1,0,0,NONE,0).next==Long.MAX_VALUE;
        assert new Plan(at("15:00"),CN,rows,"","",0,0,0,NONE,0).next==at("16:25");
        Plan quiet=new Plan(at("06:00"),CN,null,"07:30","21:30",10,DAY.toEpochDay()-1,3,NONE,Long.MAX_VALUE);
        assert quiet.next==tomorrow+86400000L;
        assert new Plan(at("06:00"),CN,rows,"07:30","21:30",10,DAY.toEpochDay()-1,3,NONE,Long.MAX_VALUE).next==at("16:15");
        ZoneId ny=ZoneId.of("America/New_York");
        long dst=LocalDateTime.parse("2026-03-07T07:30").atZone(ny).toInstant().toEpochMilli();
        assert new Plan(dst,ny,null,"07:30","",-1,0,0,NONE,0).next==dst+23*3600000L;
        System.out.println("DayRemindersCheck passed");
    }
}
