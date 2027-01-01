package cn.elder.news;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Function;
import org.json.JSONArray;
import org.json.JSONException;

/** Short, local memory across refreshes. Entries only move down; never discard a last available item. */
final class SeenItems {
    private static final int LIMIT=120;
    private static final long MAX_AGE=72L*60*60*1000;
    private final long now;
    private final Map<String,Entry> entries=new LinkedHashMap<>();
    private static final class Entry {
        final String title,video;
        final long time;
        Entry(String title,String video,long time){this.title=title;this.video=video;this.time=time;}
    }
    SeenItems(String raw,long time){
        now=time;
        try{
            JSONArray data=new JSONArray(raw);
            for(int i=Math.max(0,data.length()-LIMIT);i<data.length();i++){
                JSONArray r=data.optJSONArray(i);
                if(r==null)continue;
                long t=r.optLong(3,0);
                String url=r.optString(0,""),title=r.optString(1,""),video=r.optString(2,"");
                if(t<=now-MAX_AGE||t>now||url.length()!=36||(!title.isEmpty()&&title.length()!=36)
                        ||(!video.isEmpty()&&video.length()!=36))continue;
                entries.put(url,new Entry(title,video,t));
            }
        }catch(JSONException ignored){/* Invalid local data need not block loading. */}
    }
    private static String hash(String s){
        return s==null||s.isEmpty()?"":UUID.nameUUIDFromBytes(s.getBytes(StandardCharsets.UTF_8)).toString();
    }
    boolean remember(Story s,String videoId){
        String key=hash(Recent.normalizedUrl(s));
        if(key.isEmpty())return false;
        String title=hash(Recent.normalizedTitle(s)),video=hash(videoId);
        Entry previous=entries.get(key);
        if(previous!=null){
            if(video.isEmpty())video=previous.video;
            if(now-previous.time<600_000&&previous.title.equals(title)&&previous.video.equals(video))return false;
            entries.remove(key);
        }
        entries.put(key,new Entry(title,video,now));
        if(entries.size()>LIMIT)entries.remove(entries.keySet().iterator().next());
        return true;
    }
    String encode(){
        JSONArray out=new JSONArray();
        for(Map.Entry<String,Entry> row:entries.entrySet()){
            Entry e=row.getValue();
            out.put(new JSONArray().put(row.getKey()).put(e.title).put(e.video).put(e.time));
        }
        return out.toString();
    }

    // Keep the relative personalized order within each group. A previously returned
    // page is weaker evidence than a real view and is never stored as a preference.
    <T> List<T> freshFirst(List<T> ranked,Function<T,Story> story,Function<T,String> video,Recent previous){
        if(entries.isEmpty()&&previous==null)return ranked;
        Set<String> titles=new HashSet<>(),ids=new HashSet<>();
        for(Entry e:entries.values()){
            if(!e.title.isEmpty())titles.add(e.title);
            if(!e.video.isEmpty())ids.add(e.video);
        }
        List<T> fresh=new ArrayList<>(ranked.size()),returned=new ArrayList<>(),seen=new ArrayList<>();
        for(T item:ranked){
            Story s=story.apply(item);
            String id=video.apply(item);
            if(!entries.isEmpty()&&(entries.containsKey(hash(Recent.normalizedUrl(s)))||
                    titles.contains(hash(Recent.normalizedTitle(s)))||ids.contains(hash(id))))seen.add(item);
            else if(previous!=null&&previous.contains(s,id))returned.add(item);
            else fresh.add(item);
        }
        fresh.addAll(returned);fresh.addAll(seen);
        return fresh;
    }
}
