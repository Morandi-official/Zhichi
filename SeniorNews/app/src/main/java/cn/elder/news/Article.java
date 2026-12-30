package cn.elder.news;

import java.util.*;
import org.json.*;
import java.io.IOException;

/** Plain reading text with editorial photos attached to UTF-16 text boundaries. */
final class Article {
    final String text;
    final List<Photo> photos;
    static final class Photo {
        final int offset;
        final String url,caption;
        Photo(int offset,String url,String caption){
            this.offset=offset;
            this.url=url==null?"":url;
            this.caption=caption==null?"":caption;
        }
    }
    Article(String text){this(text,Collections.emptyList());}
    Article(String text,List<Photo> photos){
        this.text=text==null?"":text;
        List<Photo> list=new ArrayList<>();
        Set<String> seen=new HashSet<>();
        for(Photo p:photos){
            if(p.offset<0||p.offset>this.text.length()||p.url.isEmpty()||p.url.length()>2048||!seen.add(p.url))continue;
            list.add(p);
        }
        list.sort(Comparator.comparingInt(p->p.offset));
        this.photos=Collections.unmodifiableList(list);
    }

    /** Reading order excludes image links, but includes captions in their original position. */
    String spoken(){
        StringBuilder reading=new StringBuilder();
        int from=0;
        for(Photo photo:photos){
            if(photo.caption.isEmpty())continue;
            reading.append(text,from,photo.offset).append("\n图注，").append(photo.caption).append('\n');
            from=photo.offset;
        }
        return reading.append(text,from,text.length()).toString();
    }
    private static final String FORMAT="NEWS3\n";
    String encode(){
        JSONArray pictures=new JSONArray();
        for(Photo p:photos)pictures.put(new JSONArray().put(p.offset).put(p.url).put(p.caption));
        return FORMAT+new JSONArray().put(text).put(pictures);
    }
    static Article decode(String cache)throws IOException{
        // Previous versions kept plain UTF-8 text in the same atomic files.
        if(!cache.startsWith(FORMAT))return new Article(cache);
        try{
            JSONArray a=new JSONArray(cache.substring(FORMAT.length())),pics=a.getJSONArray(1);
            List<Photo> photos=new ArrayList<>();
            for(int i=0;i<pics.length();i++){
                JSONArray row=pics.getJSONArray(i);
                photos.add(new Photo(row.getInt(0),row.getString(1),row.getString(2)));
            }
            return new Article(a.getString(0),photos);
        }catch(JSONException e){throw new IOException("缓存不可用",e);}
    }
}
