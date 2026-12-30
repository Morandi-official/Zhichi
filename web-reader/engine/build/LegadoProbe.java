/*
 * Declarative reader engine, based on the local interoperability probe.
 * Based on MD3 AnalyzeByJSoup, AnalyzeByXPath, AnalyzeRule, BookList, BookInfo,
 * BookChapterList. No network, JS, WebView, or app data. Use trusted rules only.
 */
import java.io.*;
import java.util.*;
import java.util.regex.*;
import com.google.gson.*;
import org.jsoup.Jsoup;
import org.jsoup.nodes.*;
import org.jsoup.select.*;
import org.seimicrawler.xpath.JXDocument;
import org.seimicrawler.xpath.JXNode;

public final class LegadoProbe {
    static final Gson JSON = new GsonBuilder().disableHtmlEscaping().create();
    static final Pattern INDEX = Pattern.compile("([!.])(-?\\d+(?::-?\\d+)*)$");
    static final Pattern MULTI = Pattern.compile("\\|\\||&&|%%");
    static String prop(JsonObject obj,String key) {
        return obj.has(key)&&!obj.get(key).isJsonNull()?obj.get(key).getAsString():"";
    }
    static Element element(Object input) {
        if(input instanceof Element e)return e;
        if(input instanceof JXNode n&&n.isElement())return n.asElement();
        return Jsoup.parse(input.toString());
    }
    static List<JXNode> path(Object input,String query) {
        if(input instanceof JXNode n)return n.sel(query);
        if(input instanceof Document d)return JXDocument.create(d).selN(query);
        return JXDocument.create(new Elements(element(input))).selN(query);
    }
    static Elements children(Element root,String token) {
        Matcher m=INDEX.matcher(token);
        boolean indexed=m.find();
        String q=indexed?token.substring(0,m.start()):token;
        String[] parts=q.split("\\.",-1);
        Elements out=switch(parts[0]){
            case "", "children" -> q.startsWith(".")?root.select(q):root.children();
            case "class" -> root.getElementsByClass(parts[1]);
            case "tag" -> root.getElementsByTag(parts[1]);
            case "id" -> Collector.collect(new Evaluator.Id(parts[1]),root);
            case "text" -> root.getElementsContainingOwnText(parts[1]);
            default -> root.select(q);
        };
        if(!indexed)return out;
        Set<Integer> indexes=new LinkedHashSet<>();
        for(String v:m.group(2).split(":")){
            int n=Integer.parseInt(v);
            if(n<0)n+=out.size();
            if(n>=0 && n<out.size())indexes.add(n);
        }
        Elements filtered=new Elements();
        if(m.group(1).equals("!")){
            for(int i=0;i<out.size();i++)if(!indexes.contains(i))filtered.add(out.get(i));
        }else for(int i:indexes)filtered.add(out.get(i));
        return filtered;
    }
    static Elements select(Element root,String chain){
        if(chain.regionMatches(true,0,"@css:",0,5))return root.select(chain.substring(5).trim());
        Elements matches=new Elements(root);
        for(String token:chain.split("@")){
            token=token.trim();
            if(token.isBlank())continue;
            Elements next=new Elements();
            for(Element e:matches)next.addAll(children(e,token));
            matches=next;
        }
        return matches;
    }
    static List<Object> multi(Object input,String chain,boolean scalar) {
        Matcher matcher=MULTI.matcher(chain);
        String separator=matcher.find()?matcher.group():"";
        List<List<Object>> results=new ArrayList<>();
        for(String item:separator.isEmpty()?new String[]{chain}:chain.split(Pattern.quote(separator))){
            item=item.trim();
            List<Object> found=new ArrayList<>();
            if(item.startsWith("/")){
                for(JXNode node:path(input,item))found.add(scalar?node.toString():node);
            }else if(!scalar)found.addAll(select(element(input),item));
            else{
                int split=item.lastIndexOf('@');
                Elements matches=select(element(input),split<1?"":item.substring(0,split));
                String field=item.substring(split+1);
                if(field.equals("html")||field.equals("all")){
                    if(field.equals("html"))matches.select("script,style").remove();
                    String markup=matches.outerHtml();
                    if(!markup.isEmpty())found.add(markup);
                }else for(Element e:matches){
                    String value=switch(field){
                        case "text" -> e.text();
                        case "ownText" -> e.ownText();
                        case "textNodes" -> String.join("\n",e.textNodes().stream().map(x->x.text().trim()).filter(x->!x.isEmpty()).toList());
                        default -> e.attr(field);
                    };
                    if(!value.isBlank())found.add(value);
                }
            }
            if(!found.isEmpty()){
                results.add(found);
                if(separator.equals("||"))break;
            }else if(!scalar)results.add(found);
        }
        List<Object> out=new ArrayList<>();
        if(separator.equals("%%")&&!results.isEmpty()){
            for(int i=0;i<results.get(0).size();i++)for(List<Object> r:results)if(i<r.size())out.add(r.get(i));
        }else for(List<Object> r:results)out.addAll(r);
        return out;
    }
    static String field(Object item,String expression,boolean url) {
        if(expression.isBlank()||expression.equals("@self"))return "";
        String[] p=expression.split("##",-1);
        List<Object> values=multi(item,p[0],true);
        if(values.isEmpty())return "";
        String result=url?values.get(0).toString():String.join("\n",values.stream().map(x->x.toString()).toList());
        if(p.length>1&&!p[1].isEmpty()){
            String replacement=p.length>2?p[2]:"";
            try{
                Pattern rx=Pattern.compile(p[1]);
                if(p.length>=4){
                    Matcher match=rx.matcher(result);
                    result=match.find()?rx.matcher(match.group()).replaceFirst(replacement):"";
                }else result=rx.matcher(result).replaceAll(replacement);
            }catch(IllegalArgumentException exc){ result=result.replace(p[1],replacement); }
        }
        return result.trim();
    }
    static Object detail(JsonObject block,Document doc){
        String init=prop(block,"init");
        if(init.isBlank())return doc;
        List<Object> items=multi(doc,init,false);
        if(items.size()==1)return items.get(0);
        return Jsoup.parse(String.join("\n",items.stream().map(x->x.toString()).toList()));
    }
    // Only use reviewed page selectors. Never interpret a "next chapter"
    // control as more text belonging to the current chapter.
    static List<String> pages(Document doc, String chain, boolean content){
        if(chain.isEmpty())return List.of();
        List<String> links=new ArrayList<>();
        for(String expression:chain.split("\\|\\|")){
            int split=expression.lastIndexOf('@');
            if(split<0)continue;
            String attr=expression.substring(split+1);
            Elements nodes=select(doc,expression.substring(0,split));
            int first=0;
            if(!nodes.isEmpty() && nodes.first().tagName().equals("option")){
                for(int i=0;i<nodes.size();i++)if(nodes.get(i).hasAttr("selected"))first=i+1;
            }
            for(int i=first;i<nodes.size();i++){
                Element e=nodes.get(i);
                String href=e.attr(attr).trim();
                if(href.isEmpty() || href.startsWith("#"))continue;
                if(content){
                    String label=e.text().replaceAll("\\s+","");
                    boolean nextPage=label.contains("下一页")||label.equals("下页")||label.equals("下一頁")
                       ||label.equals("下頁")||label.equals("下半章")||label.equals("继续阅读");
                    // Two pinned sites label all continuations as "下一章".
                    // Their reviewed rule matches a page-number suffix only.
                    if(!nextPage && !(chain.contains("href")&&
                            (chain.startsWith("a#next[")||chain.startsWith("#next["))))continue;
                }
                links.add(href);
                if(content||links.size()>=24)break;
            }
            if(!links.isEmpty())break;
        }
        return links;
    }
    static boolean locked(Object node){
        if(!(node instanceof Element e))return false;
        if(e.classNames().stream().anyMatch(c->c.equalsIgnoreCase("vip")||c.equalsIgnoreCase("locked")
                ||c.equalsIgnoreCase("is-vip")||c.equalsIgnoreCase("lock")))return true;
        if(e.hasAttr("disabled")||e.attr("aria-disabled").equals("true"))return true;
        return e.selectFirst(".vip,.locked,.lock,.icon-lock,.icon-vip,.icon_lock,.icon_vip")!=null;
    }
    static Object eval(JsonObject rule,String markup,String kind){
        Document doc=Jsoup.parse(markup);
        JsonObject info=rule.getAsJsonObject("ruleBookInfo");
        if(kind.equals("toc_url"))return field(detail(info,doc),prop(info,"tocUrl"),true);
        if(kind.equals("content")){
            JsonObject block=rule.getAsJsonObject("ruleContent");
            List<String> next=pages(doc,prop(block,"nextContentUrl"),true);
            String value=field(doc,prop(block,"content"),false);
            if(value.contains("<")){
                Document body=Jsoup.parseBodyFragment(value);
                body.select("style,script,noscript,iframe,form,svg,button,object").remove();
                value=body.body().wholeText().trim();
            }
            return Map.of("text",value,"next",next);
        }
        boolean books=kind.equals("search");
        JsonObject block=rule.getAsJsonObject(books?"ruleSearch":"ruleToc");
        String expression=prop(block,books?"bookList":"chapterList");
        List<String> next=books?List.of():pages(doc,prop(block,"nextTocUrl"),false);
        boolean reverse=expression.startsWith("-");
        if(reverse||expression.startsWith("+"))expression=expression.substring(1);
        List<Object> items=multi(doc,expression,false);
        List<Map<String,Object>> out=new ArrayList<>();
        if(items.isEmpty()&&books){
            Object node=detail(info,doc);
            String title=field(node,prop(info,"name"),false);
            if(!title.isBlank())out.add(Map.of("name",title,"current",true,"author",field(node,prop(info,"author"),false)));
            return Map.of("rows",out,"next",next);
        }
        if(reverse)Collections.reverse(items);
        String label=prop(block,books?"name":"chapterName");
        String urlExpr=prop(block,books?"bookUrl":"chapterUrl");
        for(Object node:items){
            if(!books && locked(node))continue;
            String title=field(node,label,false);
            if(title.isBlank())continue;
            String link=field(node,urlExpr,books);
            Map<String,Object> row=new LinkedHashMap<>();
            row.put("name",title);row.put("url",link);
            if(books){
                row.put("author",field(node,prop(block,"author"),false));
                if(link.isBlank())row.put("current",true);
            }
            out.add(row);
            if(out.size()>=(books?250:10000))break;
        }
        return Map.of("rows",out,"next",next);
    }
    public static void main(String[] args) throws IOException{
        BufferedReader input=new BufferedReader(new InputStreamReader(System.in));
        for(String line;(line=input.readLine())!=null;){
            try{
                JsonArray p=JsonParser.parseString(line).getAsJsonArray();
                System.out.println(JSON.toJson(eval(p.get(0).getAsJsonObject(),p.get(1).getAsString(),p.get(2).getAsString())));
            }catch(RuntimeException | StackOverflowError t){
                System.out.println(JSON.toJson(Map.of("error","parser")));
            }
        }
    }
}
