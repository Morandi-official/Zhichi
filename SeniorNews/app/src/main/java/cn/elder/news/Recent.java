package cn.elder.news;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Bounded, in-memory duplicate suppression for news, narration and video. */
final class Recent {
    private static final int LIMIT=512;
    private static final Pattern GROUP=Pattern.compile(
            "(?i)^https?://(?:(?:www|m)\\.)?toutiao\\.com/(?:article/|video/|group/|[iav])([1-9][0-9]{12,20})/?$");
    private static final Pattern TRACKING=Pattern.compile("(?i)^(?:utm_[a-z_]+|spm|fbclid|gclid)=");
    private static final Pattern SPACES=Pattern.compile("[\\p{Z}\\p{Cf}\\s]+");
    private static final Pattern MARKS=Pattern.compile("[\\p{P}]+");
    private static final String MEDIA="(?:[短小微]?视频|现场视频|视频版|视频报道|组图|多图|图集|图文|高清组图|实拍|附图|附视频|微头条)";
    private static final String LABEL="(?:"+MEDIA+"|新闻快讯|快讯|简讯|速报)";
    private static final Pattern LEAD=Pattern.compile("^(?:[【(\\[]"+LABEL+"[】)\\]](?:[:|·])?|"+LABEL+"[:|·])");
    private static final Pattern END=Pattern.compile("(?:[【(\\[]"+MEDIA+"[】)\\]]|[|·]"+MEDIA+")[!。?]*$");
    private static final Pattern PERIODIC=Pattern.compile("今天|今日|每日|明日|本周|每周|今晨|今夜|天气预报|早报|晚报");
    private static final Pattern DATE=Pattern.compile("^(?:20[0-9]{2}-)?[0-9]{2}-[0-9]{2}(?=\\s|T|$)");
    private final Set<String> urls=new LinkedHashSet<>(),titles=new LinkedHashSet<>(),videos=new LinkedHashSet<>();

    /** A comparison key only. Do not replace the original URL used for requests or safety checks. */
    static String normalizedUrl(Story s){
        String url=s.url==null?"":s.url.trim();
        int hash=url.indexOf('#');
        if(hash>=0)url=url.substring(0,hash);
        int query=url.indexOf('?');
        String path=query<0?url:url.substring(0,query);
        Matcher group=GROUP.matcher(path);
        if(group.matches())return "toutiao:"+group.group(1);
        if(query<0)return path;
        StringBuilder key=new StringBuilder(path);
        for(String part:url.substring(query+1).split("&")){
            if(!part.isEmpty()&&!TRACKING.matcher(part).find())
                key.append(key.length()==path.length()?'?':'&').append(part);
        }
        return key.toString();
    }

    private static String compact(String text){
        return SPACES.matcher(Normalizer.normalize(text,Normalizer.Form.NFKC)).replaceAll("");
    }

    // A score, decimal, negative temperature or percentage must not collapse into another number.
    private static String unpunctuate(String text){
        Matcher marks=MARKS.matcher(text);
        if(!marks.find())return text;
        int cursor=0;
        StringBuilder key=new StringBuilder(text.length());
        do{
            int start=marks.start(),end=marks.end();
            key.append(text,cursor,start);
            boolean left=start>0&&Character.isDigit(text.charAt(start-1));
            boolean right=end<text.length()&&Character.isDigit(text.charAt(end));
            if(left&&right)key.append(text,start,end);
            else if(right&&text.charAt(end-1)=='-')key.append('-');
            else if(left&&text.charAt(start)=='%')key.append('%');
            cursor=end;
        }while(marks.find());
        return key.append(text,cursor,text.length()).toString();
    }

    static String normalizedTitle(Story s){
        if(s.title==null||s.title.isEmpty())return "";
        String text=compact(s.title);
        // Only remove explicit editorial labels on long headlines. A changed place, name,
        // negation or episode number is sufficient evidence to keep a separate story.
        String body=LEAD.matcher(text).replaceFirst("");
        body=END.matcher(body).replaceFirst("");
        if(body.contains("来源:")&&s.source!=null&&!s.source.isEmpty()){
            String byline="来源:"+compact(s.source);
            for(String tail:new String[]{"("+byline+")","【"+byline+"】","|"+byline})
                if(body.endsWith(tail)){body=body.substring(0,body.length()-tail.length());break;}
        }
        String key=unpunctuate(body);
        if(key.length()<10&&!text.equals(body))key=unpunctuate(text);
        if(s.date!=null&&PERIODIC.matcher(key).find()){
            Matcher day=DATE.matcher(s.date);
            if(day.find())key+="@"+day.group();
        }
        return key.toLowerCase(Locale.ROOT);
    }

    synchronized boolean contains(Story s,String video){
        return video!=null&&videos.contains(video)||urls.contains(normalizedUrl(s))||titles.contains(normalizedTitle(s));
    }
    private void keep(Set<String> ids,String value){
        if(!value.isEmpty()&&ids.add(value)&&ids.size()>LIMIT)ids.remove(ids.iterator().next());
    }
    synchronized void add(Story s,String video){
        keep(urls,normalizedUrl(s));keep(titles,normalizedTitle(s));
        if(video!=null)keep(videos,video);
    }
    synchronized void clear(){urls.clear();titles.clear();videos.clear();}
}
