package cn.elder.news;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.TreeMap;

/** One independent set of server-provided positions per reading or video queue. */
final class FeedPages {
    private final Map<String,Long> positions=new TreeMap<>();
    private final Map<String,Page> pending=new HashMap<>();

    FeedPages(){}

    FeedPages(String encoded){
        if(encoded==null||encoded.length()>4096)return;
        for(String pair:encoded.split(";")){
            int split=pair.indexOf('=');
            if(split<=0)continue;
            String key=pair.substring(0,split);
            if(!known(key))continue;
            long value=number(pair.substring(split+1),key.startsWith("desk."));
            if(value>0)positions.put(key,value);
        }
    }

    // The only persisted fields are fixed channel names (or public newsroom
    // IDs) and decimal cursors. Never persist server extras or playback links.
    synchronized String encode(){
        StringBuilder encoded=new StringBuilder();
        for(Map.Entry<String,Long> e:positions.entrySet()){
            if(encoded.length()>0)encoded.append(';');
            encoded.append(e.getKey()).append('=').append(e.getValue());
        }
        return encoded.toString();
    }

    private static boolean known(String key){
        return PublicFeed.categories().contains(key)||OpenVideos.categories().contains(key)
                ||(key!=null&&key.startsWith("desk.")&&Headlines.DESKS.containsValue(key.substring(5)));
    }

    // A newsroom returns a millisecond offset. The public feed instead
    // expects the last row's ranking time in seconds, never its publish time.
    private static long number(String raw,boolean desk){
        if(raw==null||raw.length()!=(desk?13:10))return 0;
        long n=0;
        for(int i=0;i<raw.length();i++){
            char c=raw.charAt(i);
            if(c<'0'||c>'9')return 0;
            n=n*10+(c-'0');
        }
        long unit=desk?1000L:1L;
        return n>=1000000000L*unit&&n<=4102444800L*unit?n:0;
    }

    private static long lastTime(JSONArray cards){
        for(int i=Math.min(cards.length(),32)-1;i>=0;i--){
            JSONObject card=cards.optJSONObject(i);
            if(card==null)continue;
            JSONObject slot=card.optJSONObject("assembleCell");
            if(slot!=null){
                long stamp=number(slot.optString("behotTime",""),false);
                if(stamp>0)return stamp;
            }else if(!card.has("assembleCell")&&!card.isNull("content")){
                try{
                    JSONObject legacy=card.optJSONObject("content");
                    if(legacy==null)legacy=new JSONObject(card.getString("content"));
                    long stamp=number(legacy.optString("behot_time",""),false);
                    if(stamp>0)return stamp;
                }catch(JSONException ignored){/* Try an earlier card in this page. */}
            }
        }
        return 0;
    }

    synchronized Page begin(String key){
        if(!known(key))throw new IllegalArgumentException("未知频道");
        Page page=new Page(key,positions.getOrDefault(key,0L));
        pending.put(key,page);
        return page;
    }

    final class Page {
        private final String key;
        private final long cursor;
        private final boolean desk;

        private Page(String key,long cursor){
            this.key=key;
            this.cursor=cursor;
            this.desk=key.startsWith("desk.");
        }

        String origin(){return cursor==0?"":key+"="+cursor;}

        String query(){
            return cursor==0?"":(desk?"&offset=":"&max_behot_time=")+cursor;
        }

        // Commit after parsing a valid response, even when all cards were
        // filtered out. A failed request leaves the previous position intact.
        void accept(JSONObject root){
            int status=root.optInt("errno",0);
            JSONArray cards=root.optJSONArray("data");
            if(cards==null||!"success".equals(root.optString("message"))||(status!=0&&status!=20100))return;
            long next=0;
            if(cards.length()>0&&(root.optBoolean("has_more")||root.optInt("has_more")==1)){
                next=desk?number(root.optString("offset",""),true):lastTime(cards);
            }
            synchronized(FeedPages.this){
                // Ignore a response superseded by a newer request on this channel.
                if(pending.get(key)!=this)return;
                pending.remove(key);
                if(next>0&&(cursor==0||next<cursor))positions.put(key,next);
                else positions.remove(key);
            }
        }
    }
}
