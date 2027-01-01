package cn.twoplay.arcade;

import android.app.Application;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStreamReader;
import java.lang.reflect.Method;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.Locale;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Legado 3.26.34, Room schema 137. Only used on the :reader worker thread.
 * No separate open of the database, table replacement, mirror deletes or network inside a transaction.
 */
final class ReaderLibrary {
    private ReaderLibrary(){}
    private static final String PUBLIC=" (type & 8)!=0 AND (type & 2020)=0 AND isPrivate=0 AND "
        +"NOT EXISTS (SELECT 1 FROM book_groups g WHERE g.isPrivate=1 AND g.groupId>0 AND (books.[group] & g.groupId)!=0)";
    private static final String[] RULES={"ruleSearch","ruleBookInfo","ruleToc","ruleContent"};
    private static final String[][] FIELDS={
        {"bookList","name","bookUrl","author"},{"name","author","tocUrl","init"},
        {"chapterList","chapterName","chapterUrl","nextTocUrl"},{"content","nextContentUrl"}};
    private static final Pattern ACTIVE=Pattern.compile("(?i)@(?:js|set|put|get|result|encode|decode)\\b|<[/]?(?:js|script)|javascript:|data:|file:|blob:|intent:|webview|java\\.|packages\\.|\\{\\{|\\}\\}|(?:bearer|authorization|cookie)[:=]|\\\\(?:u[0-9a-f]{4}|x[0-9a-f]{2})");
    private static final Pattern PRIVATE=Pattern.compile("(?i)(?:^|[/?&;=:_-])(?:login|signin|signout|signup|register|registration|logout|auth|oauth|admin|private|user|user[_-]?id|uid|account|password|passwd|secret|session|cookie|token|keytoken|api[_-]?(?:key|token)|access[_-]?key|auth[_-]?key|access[_-]?token|refresh[_-]?token|signature|sign|sig|ticket|pwd|sid|sessionid|jsessionid|phpsessid|target|redirect|redirect_uri|return|redir|callback|proxy|url|captcha|vip|pay|buy|payment|subscribe|subscription|paywall|checkout|recharge|cart|upload|delete|remove|update)(?=[./?&;=:_-]|$)");
    private static String key(String u){
        while(u.endsWith("/"))u=u.substring(0,u.length()-1);
        int n=u.indexOf('/',8);
        return n<0?u.toLowerCase(Locale.ROOT):u.substring(0,n).toLowerCase(Locale.ROOT)+u.substring(n);
    }
    private static String str(JSONObject obj,String k){
        Object value=obj.opt(k);
        return value instanceof String?(String)value:"";
    }
    private static String val(Cursor c,int n){return c.isNull(n)?"":c.getString(n);}
    private static String decoded(String s)throws Exception{
        for(int i=0;i<3&&s.contains("%");i++)s=URLDecoder.decode(s,"UTF-8");
        return s.replaceAll("\\s+","");
    }
    private static boolean clean(String s,boolean template){
        try{
            if(s.length()>8192)return false;
            String t=decoded(s);
            if(template)t=t.replace("{{key}}","").replace("{{page}}","");
            return !ACTIVE.matcher(t).find()&&!PRIVATE.matcher(t).find()&&t.indexOf('\0')<0;
        }catch(Exception e){return false;}
    }
    private static String host(String s){
        try{
            if(s.length()>3072 || !s.startsWith("https://") || !clean(s,false) || s.contains(",{"))return "";
            URI u=new URI(s);
            String h=u.getHost().toLowerCase(Locale.ROOT);
            String tail=decoded(s.substring(8));
            if(tail.contains("//")||tail.contains("/..")||tail.contains("/./")||tail.contains(",{")
               ||tail.matches(".*(?:[%][a-fA-F0-9]{2}|[\\x00-\\x1f\\x7f{}<>@#\\\\]).*")
               ||h.matches("^(?:localhost|metadata|local|intranet|internal)\\..*"))return "";
            if(!h.matches("[a-z0-9.-]+\\.[a-z]{2,63}") || h.matches(".*\\.(?:local|home|lan|localhost|internal|arpa|onion|invalid|corp|nip\\.io|sslip\\.io)")
               || u.getUserInfo()!=null || (u.getPort()!=-1&&u.getPort()!=443) || u.getFragment()!=null)return "";
            return h;
        }catch(Exception e){return "";}
    }
    private static boolean link(String origin,String url){
        String a=host(origin),b=host(url);
        if(a.isEmpty()||b.isEmpty())return false;
        if(a.equals(b))return true;
        switch(a){
            case "sudugu520.com": case "kanxiaoshuo.org":return b.equals("www."+a);
            case "www.x36sfw.com":return b.equals("wap.x36sfw.com");
            case "p.jiugangbi.com":return b.equals("z.jiugangbi.com");
            case "m.cuoceng.org":return b.equals("www.cuoceng.org");
            case "so.ihuaben.com":return b.equals("www.ihuaben.com");
            default:return false;
        }
    }
    private static boolean params(String query){
        if(query==null||query.isEmpty())return true;
        for(String pair:query.split("&")){
            int eq=pair.indexOf('=');
            if(eq<=0||!pair.substring(0,eq).toLowerCase(Locale.ROOT).matches(
                "q|query|key|keyword|keywords|kw|k|name|title|bookname|author|word|s|wd|w|text|search|searchkey|searchword|search_key|keyboard|content"
               +"|type|searchtype|search_type|field|classid|tbname|show|tempid|action|order|submit|page|p|pg|pn|pageno|pageindex|size|pagesize|limit|offset|mode|t|f|a|c|r|m|rd|entry|scope|from|by|sort|sorttype|channel"))return false;
            if(!pair.substring(eq+1).replace("{{key}}","search").replace("{{page}}","1").matches("[\\p{L}0-9_,.-]{0,32}"))return false;
        }
        return true;
    }
    private static boolean safeSearch(String origin,String query){
        try{
            if(!query.contains("{{key}}")||!clean(query,true)||query.contains("..")||query.startsWith("//")
                ||query.contains("%")||query.contains("@")||host(origin).isEmpty())return false;
            int split=query.indexOf(",{");
            String base=(split<0?query:query.substring(0,split)).replace("{{key}}","search").replace("{{page}}","1");
            URI target=new URI(origin+"/").resolve(base);
            if(!host(origin).equals(host(target.toString()))||!params(target.getRawQuery()))return false;
            if(split<0)return true;
            JSONObject opts=new JSONObject(query.substring(split+1));
            for(java.util.Iterator<?> it=opts.keys();it.hasNext();){
                String k=(String)it.next();
                if(!k.matches("method|charset|body")||!(opts.opt(k) instanceof String))return false;
            }
            return params(opts.optString("body",""))&&opts.optString("method","GET").matches("(?i)GET|POST")&&opts.optString("charset","utf-8").matches("(?i)utf-8|gbk|gb2312|gb18030|big5");
        }catch(Exception e){return false;}
    }
    // Project only plain text rules. Never export comments, headers, login state or executable options.
    private static JSONObject project(JSONObject row)throws JSONException{
        String url=key(str(row,"bookSourceUrl")),name=str(row,"bookSourceName"),search=str(row,"searchUrl");
        if(row.optInt("bookSourceType",0)!=0||host(url).isEmpty()||url.contains("?")||name.trim().isEmpty()||name.length()>160
            ||!clean(name,false)||!safeSearch(url,search))return null;
        JSONObject out=new JSONObject().put("bookSourceUrl",url).put("bookSourceName",name)
                .put("bookSourceType",0).put("searchUrl",search).put("enabled",row.optBoolean("enabled",true))
                .put("enabledCookieJar",false).put("enabledExplore",false);
        for(int i=0;i<RULES.length;i++){
            JSONObject spec=row.optJSONObject(RULES[i]),filtered=new JSONObject();
            if(spec!=null)for(String k:FIELDS[i]){
                String s=str(spec,k);
                if(s.isEmpty())continue;
                if(!clean(s,false)||s.contains("://"))return null;
                filtered.put(k,s);
            }
            if(i==0&&(!filtered.has("bookList")||!filtered.has("name")||!filtered.has("bookUrl"))
              ||i==2&&(!filtered.has("chapterList")||!filtered.has("chapterName")||!filtered.has("chapterUrl"))
              ||i==3&&!filtered.has("content"))return null;
            out.put(RULES[i],filtered);
        }
        return out;
    }
    private static boolean equal(JSONObject one,JSONObject two){
        for(String k:new String[]{"bookSourceName","searchUrl"})if(!str(one,k).equals(str(two,k)))return false;
        for(int i=0;i<RULES.length;i++){
            JSONObject a=one.optJSONObject(RULES[i]),b=two.optJSONObject(RULES[i]);
            for(String k:FIELDS[i])if(!(a==null?"":str(a,k)).equals(b==null?"":str(b,k)))return false;
        }
        return true;
    }
    private static final class Room {
        final Object room;
        final SQLiteDatabase db;
        Room(ClassLoader loader)throws Exception{
            room=loader.loadClass("yt.b").getMethod("a").invoke(null);
            Object helper=room.getClass().getMethod("g").invoke(room);
            Object support=loader.loadClass("oc.a").getMethod("G").invoke(helper);
            db=(SQLiteDatabase)loader.loadClass("pc.b").getField("i").get(support);
            if(!db.isOpen()||db.isReadOnly()||db.getVersion()!=137)throw new IllegalStateException();
        }
        void run(Runnable task)throws Exception{
            room.getClass().getMethod("o",Runnable.class).invoke(room,task);
        }
    }
    private static Map<String,JSONObject> seeds(Application app)throws Exception{
        JSONArray items=new JSONArray(new String(ReaderSeeds.read(app.getApplicationInfo().sourceDir),StandardCharsets.UTF_8));
        Map<String,JSONObject> rules=new HashMap<>();
        for(int i=0;i<items.length();i++){
            JSONObject v=items.getJSONObject(i);
            // Keep old origins for books, positions and bookmarks even when
            // a preset is no longer suggested for new searches.
            if(ReaderSeeds.retired(i+1))v.put("_retired",true);
            rules.put(key(v.getString("bookSourceUrl")),v);
        }
        return rules;
    }
    private static final String SOURCE_ROWS="SELECT bookSourceUrl,bookSourceName,searchUrl,ruleSearch,ruleBookInfo,ruleToc,ruleContent,enabled,"
            +"jsLib,header,loginUrl,loginUi,loginCheckJs,coverDecodeJs,exploreUrl,exploreScreen,ruleExplore,ruleReview,homepageModules,"
            +"eventListener,customButton,enabledCookieJar,enabledExplore,bookSourceGroup,bookSourceComment,variableComment,bookUrlPattern,"
            +"concurrentRate,customOrder,lastUpdateTime FROM book_sources WHERE bookSourceType=0 ORDER BY customOrder,bookSourceUrl";

    // A witness lives only for the duration of one request. It is never
    // serialized, persisted, added to the protocol or logged.
    static final class SourceGuard {
        final Set<String> observed=new HashSet<>();
        final Map<String,String[]> rows=new HashMap<>();
        private static boolean matches(Cursor c,JSONObject spec,JSONObject preset){
            // Login, headers and JS are already rejected by read(). Also
            // exclude active optional rules that the public projection omits.
            for(int k=14;k<=18;k++){
                String value=val(c,k).trim();
                if(!value.isEmpty()&&!value.equals("null")&&!value.equals("{}")&&!value.equals("[]"))return false;
            }
            if(c.getInt(19)!=0||c.getInt(20)!=0||c.getInt(21)!=0)return false;
            for(int k=25;k<=27;k++)if(!val(c,k).isEmpty())return false;
            if(preset!=null&&(preset.optBoolean("_retired")||c.getInt(22)!=0
                    ||!str(preset,"bookSourceGroup").equals(val(c,23))
                    ||!str(preset,"bookSourceComment").equals(val(c,24))))return false;
            for(int i=0;i<RULES.length;i++){
                String group=RULES[i];
                JSONObject actual=spec.optJSONObject(group);
                JSONObject expected=preset==null?null:preset.optJSONObject(group);
                if(actual!=null)for(java.util.Iterator<?> keys=actual.keys();keys.hasNext();){
                    String k=(String)keys.next();Object v=actual.opt(k);
                    if(actual.isNull(k)||"".equals(v)||Boolean.FALSE.equals(v))continue;
                    if(!(v instanceof String))return false;
                    if(preset==null){
                        boolean known=java.util.Arrays.asList(FIELDS[i]).contains(k);
                        if(!known&&!k.matches("intro|kind|wordCount|lastChapter|coverUrl|title|updateTime"))return false;
                        if(!clean((String)v,false))return false;
                    }else if(expected==null||!v.equals(expected.opt(k)))return false;
                }
                if(expected!=null)for(java.util.Iterator<?> keys=expected.keys();keys.hasNext();){
                    String k=(String)keys.next();
                    if(!str(expected,k).equals(actual==null?"":str(actual,k)))return false;
                }
            }
            return true;
        }
        void remember(Cursor c,String origin,JSONObject flags)throws JSONException{
            String[] row=new String[c.getColumnCount()];
            for(int j=0;j<row.length;j++)row[j]=c.getString(j);
            rows.put(origin,row);
            flags.put(origin,c.getInt(7)!=0);
        }
        void apply(SQLiteDatabase db,JSONObject before,JSONObject after){
            if(before==null||after==null||rows.isEmpty())return;
            Set<String> seen=new HashSet<>();
            Map<String,Boolean> change=new HashMap<>();
            try(Cursor c=db.rawQuery(SOURCE_ROWS,null)){
                while(c.moveToNext()){
                    String id=key(val(c,0));
                    if(!seen.add(id)){change.remove(id);continue;}
                    String[] row=rows.get(id);
                    Object next=after.opt(id),old=before.opt(id);
                    if(row==null||!(old instanceof Boolean)||!(next instanceof Boolean)||old.equals(next)
                            ||!old.equals(c.getInt(7)!=0)||row.length!=c.getColumnCount())continue;
                    // Same Room write transaction as the book merge. A changed
                    // selector, new secret, toggle, deletion or duplicate wins.
                    boolean same=true;
                    for(int j=0;j<row.length;j++)if(!java.util.Objects.equals(row[j],c.getString(j))){same=false;break;}
                    if(same)change.put(id,(Boolean)next);
                }
            }
            for(Map.Entry<String,Boolean> e:change.entrySet()){
                boolean enabled=e.getValue();
                db.execSQL("UPDATE book_sources SET enabled=? WHERE bookSourceUrl=? AND bookSourceType=0 AND enabled=?",
                        new Object[]{enabled?1:0,rows.get(e.getKey())[0],enabled?0:1});
            }
        }
    }

    static JSONObject snapshot(Application app,SourceGuard guard)throws Exception{
        ClassLoader loader=app.getClass().getClassLoader();
        Room r=new Room(loader);
        JSONObject result=read(r.db,seeds(app),guard);
        try{new Cache(loader,r.room).attach(result.getJSONArray("books"));}
        catch(ReflectiveOperationException|LinkageError ignored){/* character offsets remain usable */}
        return result;
    }
    static JSONObject read(SQLiteDatabase db,Map<String,JSONObject> known)throws JSONException{
        return read(db,known,new SourceGuard());
    }
    static JSONObject read(SQLiteDatabase db,Map<String,JSONObject> known,SourceGuard guard)throws JSONException{
        JSONObject flags=new JSONObject();
        JSONArray sources=new JSONArray(),books=new JSONArray();
        int skipped=0;
        Set<String> origins=new HashSet<>();
        try(Cursor c=db.rawQuery(SOURCE_ROWS,null)){
            while(c.moveToNext()){
                String origin=key(val(c,0));
                boolean unique=guard.observed.add(origin);
                if(!unique){guard.rows.remove(origin);flags.remove(origin);}
                JSONObject bundled=known.get(origin);
                if(bundled!=null)origins.add(origin);
                try{
                    boolean secrets=false;
                    for(int k=8;k<=13;k++)if(!val(c,k).trim().isEmpty())secrets=true;
                    if(secrets){skipped++;continue;}
                    JSONObject spec=new JSONObject().put("bookSourceUrl",origin).put("bookSourceName",val(c,1)).put("searchUrl",val(c,2)).put("enabled",c.getInt(7)!=0);
                    for(int i=0;i<RULES.length;i++){
                        String json=val(c,i+3);
                        if(!json.isEmpty()&&!"null".equals(json))spec.put(RULES[i],new JSONObject(json));
                    }
                    if(bundled!=null){
                        if(!equal(spec,bundled)){skipped++;continue;}
                        if(unique&&SourceGuard.matches(c,spec,bundled))guard.remember(c,origin,flags);
                        continue;
                    }
                    JSONObject safe=project(spec);
                    if(safe==null){skipped++;continue;}
                    if(unique&&SourceGuard.matches(c,spec,null))guard.remember(c,origin,flags);
                    sources.put(safe);
                    origins.add(origin);
                }catch(JSONException invalid){skipped++;}
            }
        }
        Map<String,JSONArray> byUrl=new HashMap<>(),byTitle=new HashMap<>();
        try(Cursor c=db.rawQuery("SELECT bookUrl,origin,name,author,tocUrl,durChapterIndex,durChapterTitle,totalChapterNum,"
                    +"durChapterPos,durChapterTime FROM books WHERE"+PUBLIC+" ORDER BY durChapterTime DESC,bookUrl",null)){
            while(c.moveToNext()){
                String url=val(c,0),origin=key(val(c,1)),name=val(c,2),author=val(c,3),toc=val(c,4);
                if(!origins.contains(origin)||!link(origin,url)||name.trim().isEmpty()){skipped++;continue;}
                JSONArray marks=new JSONArray();
                books.put(new JSONObject().put("url",url).put("origin",origin).put("name",name).put("author",author)
                    .put("tocUrl",link(origin,toc)?toc:"").put("chapter",Math.max(0,c.getInt(5))).put("title",val(c,6))
                    .put("total",Math.max(0,c.getInt(7))).put("position",Math.max(0,c.getInt(8))).put("updated",Math.max(0L,c.getLong(9))).put("bookmarks",marks));
                byUrl.put(url,marks);
                String id=name+'\0'+author;
                byTitle.put(id,byTitle.containsKey(id)?null:marks);
            }
        }
        try(Cursor c=db.rawQuery("SELECT bookUrl,bookName,bookAuthor,chapterIndex,chapterName,chapterPos,content,bookText,time FROM bookmarks ORDER BY time",null)){
            while(c.moveToNext()){
                String u=val(c,0);
                JSONArray marks=u.isEmpty()?byTitle.get(val(c,1)+'\0'+val(c,2)):byUrl.get(u);
                if(marks==null)continue;
                marks.put(new JSONObject().put("chapter",Math.max(0,c.getInt(3))).put("title",val(c,4))
                    .put("position",Math.max(0,c.getInt(5))).put("note",val(c,6)).put("excerpt",val(c,7)).put("updated",c.getLong(8)));
            }
        }
        return new JSONObject().put("books",books).put("sources",sources).put("sourceFlags",flags).put("skipped",skipped);
    }

    // Same native file lookup as BookHelp.getCachedContentLength. Never load from the network.
    private static final class Cache {
        final Object dao,chapters;
        final Method book,chapter,path;
        int budget=128;
        Cache(ClassLoader l,Object room)throws ReflectiveOperationException{
            dao=room.getClass().getMethod("A").invoke(room);
            chapters=room.getClass().getMethod("y").invoke(room);
            book=l.loadClass("zt.v0").getMethod("g",String.class);
            chapter=l.loadClass("zt.b0").getMethod("b",int.class,String.class);
            path=l.loadClass("mw.a0").getMethod("f",l.loadClass("io.legado.app.data.entities.Book"),l.loadClass("io.legado.app.data.entities.BookChapter"));
        }
        int count(String url,int index){
            if(budget--<=0)return 0;
            try{
                Object b=book.invoke(dao,url),c=chapter.invoke(chapters,index,url);
                if(b==null||c==null)return 0;
                File file=(File)path.invoke(null,b,c);
                if(file==null||!file.isFile()||file.length()>1024*1024)return 0;
                int length=0;
                try(InputStreamReader input=new InputStreamReader(new FileInputStream(file),StandardCharsets.UTF_8)){
                    char[] buf=new char[4096];
                    for(int n;(n=input.read(buf))!=-1;)length+=n;
                }
                return length;
            }catch(Exception ignored){return 0;}
        }
        void attach(JSONArray books)throws JSONException{
            for(int i=0;i<books.length()&&budget>0;i++){
                JSONObject b=books.getJSONObject(i);
                Map<Integer,Integer> sizes=new HashMap<>();
                JSONArray marks=b.getJSONArray("bookmarks");
                for(int m=-1;m<marks.length();m++){
                    JSONObject item=m<0?b:marks.getJSONObject(m);
                    int pos=item.getInt("position"),index=item.getInt("chapter");
                    if(pos==0)continue;
                    if(!sizes.containsKey(index))sizes.put(index,count(b.getString("url"),index));
                    int len=sizes.get(index);
                    if(len>0)item.put("progress",Math.min(1.0,(double)pos/len));
                }
            }
        }
    }
    static void merge(Application app,JSONObject prior,JSONObject response,SourceGuard guard)throws Exception{
        Room r=new Room(app.getClass().getClassLoader());
        r.run(new Runnable(){ public void run(){
            if(!r.db.inTransaction())throw new IllegalStateException();
            try{write(r.db,prior,response,guard);}
            catch(JSONException invalid){throw new IllegalArgumentException();}
        }
        });
    }
    private static boolean exists(SQLiteDatabase db,String q,String...args){
        try(Cursor c=db.rawQuery(q,args)){return c.moveToFirst();}
    }
    private static String encoded(JSONObject row,String field)throws JSONException{
        JSONObject o=row.getJSONObject(field);
        return o.length()==0?null:o.toString();
    }
    // A rule that can be stored in the web archive is not necessarily suitable for
    // native use. Only install the server-approved, simple GET / selector subset.
    private static boolean nativeRule(JSONObject row)throws JSONException{
        String search=row.getString("searchUrl");
        if(!search.startsWith("https://")||search.length()>1600||search.contains("%")||search.contains(".."))return false;
        int split=search.indexOf(",{");
        if(split>=0&&!search.substring(split+1).matches("(?i)\\{\"charset\":\"(gbk|gb18030|gb2312|utf-8)\"\\}"))return false;
        for(String group:RULES){
            JSONObject section=row.getJSONObject(group);
            for(java.util.Iterator<?> it=section.keys();it.hasNext();){
                String k=(String)it.next(),v=section.getString(k);
                if(k.equals("init")||v.length()>220||v.contains("||")||v.contains("##")||v.contains("//")
                    ||v.contains("..")||v.contains("@@")||v.toLowerCase(Locale.ROOT).contains("@css:")
                    ||!v.matches("[\\p{L}0-9_ .#@!+/>:=\\[\\]'^$*?\"-]+"))return false;
                if(k.endsWith("Url")&&!v.substring(v.lastIndexOf('@')+1).equals("href"))return false;
            }
        }
        return true;
    }
    private static void sources(SQLiteDatabase db,JSONArray rules,Map<String,String[]> origins,SourceGuard guard)throws JSONException{
        Set<Integer> used=new HashSet<>();
        int next=0;
        try(Cursor c=db.rawQuery("SELECT bookSourceUrl,bookSourceName,customOrder,bookSourceType FROM book_sources",null)){
            while(c.moveToNext()){
                String url=val(c,0);
                origins.put(key(url),c.getInt(3)==0?new String[]{url,val(c,1)}:null);
                int n=c.getInt(2);
                used.add(n);
                if(n>=next&&n<99999)next=n+1;
            }
        }
        if(rules==null)return;
        for(int i=0;i<rules.length();i++){
            JSONObject s=project(rules.getJSONObject(i));
            if(s==null||!nativeRule(s))continue;
            String url=s.getString("bookSourceUrl"),name=s.getString("bookSourceName");
            if(origins.containsKey(url)||guard.observed.contains(url))continue;
            if(used.size()>=199999)break;
            while(used.contains(next))next=next>=99999?-99999:next+1;
            used.add(next);
            db.execSQL("INSERT OR IGNORE INTO book_sources(bookSourceUrl,bookSourceName,bookSourceType,customOrder,enabled,enabledExplore,"
                 +"enabledCookieJar,lastUpdateTime,respondTime,weight,searchUrl,ruleSearch,ruleBookInfo,ruleToc,ruleContent) "
                 +"VALUES(?,?,0,?,?,0,0,?,180000,0,?,?,?,?,?)",
                 new Object[]{url,name,next,s.optBoolean("enabled",true)?1:0,System.currentTimeMillis(),s.getString("searchUrl"),
                         encoded(s,"ruleSearch"),encoded(s,"ruleBookInfo"),encoded(s,"ruleToc"),encoded(s,"ruleContent")});
            origins.put(url,new String[]{url,name});
        }
    }
    static void write(SQLiteDatabase db,JSONObject prior,JSONObject response)throws JSONException{
        write(db,prior,response,new SourceGuard());
    }
    static void write(SQLiteDatabase db,JSONObject prior,JSONObject response,SourceGuard guard)throws JSONException{
        guard.apply(db,prior.optJSONObject("sourceFlags"),response.optJSONObject("sourceFlags"));
        Map<String,String[]> origins=new HashMap<>();
        sources(db,response.optJSONArray("sources"),origins,guard);
        Map<String,JSONObject> previous=new HashMap<>();
        JSONArray before=prior.getJSONArray("books"),books=response.getJSONArray("books");
        for(int i=0;i<before.length();i++){
            JSONObject b=before.getJSONObject(i);
            previous.put(b.getString("url"),b);
        }
        for(int i=0;i<books.length();i++){
            JSONObject b=books.getJSONObject(i);
            String url=str(b,"url"),origin=key(str(b,"origin")),name=str(b,"name"),author=str(b,"author");
            String[] source=origins.get(origin);
            if(source==null||name.trim().isEmpty()||!link(origin,url))continue;
            int index=Math.max(0,b.optInt("chapter",0)),pos=Math.max(0,b.optInt("position",0)),total=Math.max(0,b.optInt("total",0));
            long when=Math.max(0L,b.optLong("updated",0));
            JSONObject old=previous.get(url);
            String title=str(b,"title");
            if(old==null){
                if(exists(db,"SELECT 1 FROM books WHERE bookUrl=?",url))continue;
                // A missing tocUrl deliberately triggers Legado's own book-info + chapter loading.
                String toc=str(b,"tocUrl");
                db.execSQL("INSERT OR IGNORE INTO books(bookUrl,origin,originName,name,author,tocUrl,type,totalChapterNum,"
                      +"durChapterIndex,durChapterPos,durChapterTitle,durChapterTime) VALUES(?,?,?,?,?,?,8,?,?,?,?,?)",
                      new Object[]{url,source[0],source[1],name,author,link(origin,toc)?toc:"",total,index,pos,title,when});
            }else{
                if(!key(str(old,"origin")).equals(origin))continue;
                name=old.getString("name");author=old.getString("author");
                String where="bookUrl=? AND name=? AND author=? AND origin=? AND durChapterTime=? AND durChapterIndex=? AND durChapterPos=? AND"+PUBLIC;
                String[] args={url,name,author,source[0],String.valueOf(old.getLong("updated")),String.valueOf(old.getInt("chapter")),String.valueOf(old.getInt("position"))};
                if(!exists(db,"SELECT 1 FROM books WHERE "+where,args))continue;
                // An unread placeholder may have a fresh import timestamp and even
                // a chapter title. Neither establishes real reading progress.
                boolean localRead=old.getInt("chapter")>0||old.getInt("position")>0;
                boolean remoteRead=index>0||pos>0;
                if(remoteRead&&(!localRead||when>old.getLong("updated"))
                        ||!remoteRead&&!localRead&&!title.isEmpty()&&when>old.getLong("updated")){
                    db.execSQL("UPDATE books SET durChapterIndex=?,durChapterPos=?,durChapterTitle=?,durChapterTime=? WHERE bookUrl=?",
                            new Object[]{index,pos,title,when,url});
                }
            }
            JSONArray marks=b.optJSONArray("bookmarks");
            if(marks!=null)for(int n=0;n<marks.length();n++)insertMark(db,url,name,author,marks.getJSONObject(n),old);
        }
    }
    private static void insertMark(SQLiteDatabase db,String url,String name,String author,JSONObject m,JSONObject old)throws JSONException{
        int index=Math.max(0,m.optInt("chapter",0)),position=Math.max(0,m.optInt("position",0));
        if(old!=null){
            JSONArray marks=old.optJSONArray("bookmarks");
            if(marks!=null)for(int n=0;n<marks.length();n++){
                JSONObject prev=marks.getJSONObject(n);
                if(index==prev.optInt("chapter")&&m.optLong("updated",0)>0&&m.optLong("updated")==prev.optLong("updated")){
                    // time is the immutable bookmark key in v137. Preserve any local
                    // edit, change of source, relocation or deletion made in flight.
                    if(m.has("note")&&!str(m,"note").equals(str(prev,"note"))){
                        db.execSQL("UPDATE bookmarks SET content=? WHERE time=? AND bookName=? AND bookAuthor=? "
                            +"AND (bookUrl=? OR bookUrl='') AND chapterIndex=? AND chapterPos=? AND chapterName=? AND content=? AND bookText=?",
                            new Object[]{str(m,"note"),prev.getLong("updated"),name,author,url,prev.getInt("chapter"),prev.getInt("position"),
                                str(prev,"title"),str(prev,"note"),str(prev,"excerpt")});
                    }
                    return;
                }
                if(index==prev.optInt("chapter")&&(position==prev.optInt("position")||
                      (m.has("progress")&&prev.has("progress")&&Math.abs(m.optDouble("progress")-prev.optDouble("progress"))<.0001)))return;
            }
        }
        if(exists(db,"SELECT 1 FROM bookmarks WHERE bookName=? AND bookAuthor=? AND chapterIndex=? AND chapterPos=?",
               name,author,String.valueOf(index),String.valueOf(position)))return;
        long time=m.optLong("updated",0);
        if(time<=0||time>253402300799999L)time=System.currentTimeMillis();
        while(exists(db,"SELECT 1 FROM bookmarks WHERE time=?",String.valueOf(time)))time++;
        db.execSQL("INSERT OR IGNORE INTO bookmarks(time,bookName,bookAuthor,bookUrl,chapterIndex,chapterPos,chapterName,bookText,content) "
              +"VALUES(?,?,?,?,?,?,?,?,?)",new Object[]{time,name,author,url,index,position,str(m,"title"),str(m,"excerpt"),str(m,"note")});
    }
}
