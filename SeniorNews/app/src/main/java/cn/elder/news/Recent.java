package cn.elder.news;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** Bounded, session-only duplicate suppression shared by successive pages. */
final class Recent {
    private static final Pattern MARKS=Pattern.compile("[\\p{P}\\p{Z}\\p{Cf}\\s]+");
    private final Set<String> urls=new LinkedHashSet<>(),titles=new LinkedHashSet<>(),videos=new LinkedHashSet<>();
    private static String title(Story s){
        return MARKS.matcher(Normalizer.normalize(s.title,Normalizer.Form.NFKC)).replaceAll("").toLowerCase(Locale.ROOT);
    }
    synchronized boolean contains(Story s,String video){
        return urls.contains(s.url)||titles.contains(title(s))||video!=null&&videos.contains(video);
    }
    private void keep(Set<String> ids,String value){
        if(ids.add(value)&&ids.size()>512)ids.remove(ids.iterator().next());
    }
    synchronized void add(Story s,String video){
        keep(urls,s.url);keep(titles,title(s));
        if(video!=null)keep(videos,video);
    }
    synchronized void clear(){urls.clear();titles.clear();videos.clear();}
}
