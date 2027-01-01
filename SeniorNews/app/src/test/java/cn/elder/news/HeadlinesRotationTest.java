package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;

import java.util.HashSet;
import java.util.List;
import java.util.Set;

import static org.junit.Assert.*;

public class HeadlinesRotationTest {
    private static final long NOW=1798545600L;
    private static final String LOCAL="齐鲁频道";
    private static final String AUTH="山东广播电视台电视齐鲁频道官方账号";
    private static final long UID=4194259846L;

    @Test public void rotationsBoundTrafficAndCoverEveryDesk(){
        for(int count:new int[]{1,2,4,5}){
            Set<String> seen=new HashSet<>();
            for(int round=0;round<(count==1?Headlines.DESKS.size():12);round++){
                List<String> desks=Headlines.edition(round,count);
                assertEquals(count,desks.size());
                assertEquals(count,new HashSet<>(desks).size());
                seen.addAll(desks);
            }
            assertEquals(Headlines.DESKS.keySet(),seen);
        }
        assertEquals(Headlines.DESKS.size(),new HashSet<>(Headlines.DESKS.values()).size());
        assertEquals(5,Headlines.edition(Integer.MIN_VALUE,5).size());
        assertThrows(UnsupportedOperationException.class,()->Headlines.DESKS.clear());
    }

    private static JSONObject row(long timestamp)throws Exception{
        long gid=7724678185010479626L;
        JSONObject author=new JSONObject().put("user_id",UID).put("name",LOCAL)
                .put("user_verified",true).put("verified_content",AUTH);
        return new JSONObject().put("user_info",author).put("source",LOCAL)
                .put("title","济南发布元旦假期交通出行提示").put("publish_time",timestamp)
                .put("group_source",2).put("cell_type",0)
                .put("group_id",gid).put("item_id_str",Long.toString(gid));
    }

    private static String list(JSONObject row)throws Exception{
        JSONObject slot=new JSONObject().put("content",row.toString());
        return new JSONObject().put("message","success").put("data",new JSONArray().put(slot)).toString();
    }

    @Test public void localBrandRequiresItsOwnIdAndVerifiedPublisher()throws Exception{
        assertEquals(LOCAL,Headlines.parse(LOCAL,list(row(NOW)),NOW).get(0).source);
        JSONObject fake=row(NOW);
        fake.getJSONObject("user_info").put("user_id",4377795668L);
        assertTrue(Headlines.parse(LOCAL,list(fake),NOW).isEmpty());
        fake=row(NOW);
        fake.getJSONObject("user_info").put("verified_content","某商家官方账号");
        assertTrue(Headlines.parse(LOCAL,list(fake),NOW).isEmpty());
        assertTrue(Headlines.parse(LOCAL,list(row(NOW).put("is_promotion",true)),NOW).isEmpty());
        assertTrue(Headlines.parse(LOCAL,list(row(NOW).put("abstract","【赞助】点击购买")),NOW).isEmpty());
        assertTrue(Headlines.parse(LOCAL,list(row(NOW).put("title","劲爆！豪门恩怨引发骂战")),NOW).isEmpty());
    }

    @Test public void refreshExpiresOldNoticesWithoutInvalidatingOfflineParsing()throws Exception{
        long week=7*86400L;
        String old=list(row(NOW-week-1));
        assertTrue(Headlines.parse(LOCAL,old,NOW).isEmpty());
        assertEquals(1,Headlines.parse(LOCAL,old).size());
        assertEquals(1,Headlines.parse(LOCAL,list(row(NOW-week)),NOW).size());
        assertEquals(1,Headlines.parse(LOCAL,list(row(NOW+30)),NOW).size());
        assertTrue(Headlines.parse(LOCAL,list(row(NOW+601)),NOW).isEmpty());
    }
}
