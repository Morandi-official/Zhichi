package cn.twoplay.arcade;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ProviderInfo;
import android.content.res.AssetFileDescriptor;
import android.database.Cursor;
import android.net.Uri;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;
import android.provider.OpenableColumns;

import org.json.JSONException;
import org.json.JSONObject;
import org.xml.sax.Attributes;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.helpers.DefaultHandler;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.function.Consumer;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import javax.xml.parsers.SAXParser;
import javax.xml.parsers.SAXParserFactory;

/** One user-selected book. No persistent grant or raw HTML crosses the WebView bridge. */
final class ReaderFiles {
    private static final int PICK=2987, MIB=1024*1024, MAX_CHARS=4000000;
    private final Handler main=new Handler(Looper.getMainLooper());
    private Activity host;
    private Consumer<JSONObject> reply;
    private boolean picking;
    private Thread worker;
    private CancellationSignal pending;

    ReaderFiles(Activity host,Consumer<JSONObject> reply){this.host=host;this.reply=reply;}

    void pick(){
        if(host==null || picking || pending!=null)return;
        picking=true;
        try{
            // Some document providers advertise EPUB files as ZIP or generic binary.
            host.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES,new String[]{"text/plain","application/json","application/epub+zip",
                            "application/zip","application/octet-stream"})
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION),PICK);
        }catch(RuntimeException unavailable){picking=false;error("无法打开文件选择器");}
    }

    boolean result(int code,int result,Intent data){
        if(!picking || code!=PICK)return false;
        picking=false;
        if(result!=Activity.RESULT_OK || data==null){error("已取消导入");return true;}
        final Uri uri;
        try{uri=data.getData();}
        catch(RuntimeException invalid){error("无法读取所选文件");return true;}
        final Context app=host.getApplicationContext();
        final CancellationSignal request=new CancellationSignal();
        pending=request;
        worker=new Thread(()->{
            try{
                Book book=read(app,uri,request);
                main.post(()->{
                    if(pending!=request)return;
                    main.removeCallbacksAndMessages(null);
                    worker=null;
                    deliver(book,0);
                });
            }catch(Exception | OutOfMemoryError failure){
                String message=failure instanceof Refused ? failure.getMessage() :
                        "无法导入，请选择有效的 TXT 或未加密的 EPUB";
                main.post(()->{if(pending==request)error(message);});
            }
        },"ReaderFile");
        main.postDelayed(()->{if(pending==request)error("读取超时，请下载到本机后重试");},60000);
        worker.start();
        return true;
    }

    private void clear(){
        main.removeCallbacksAndMessages(null);
        if(worker!=null)worker.interrupt();
        if(pending!=null)pending.cancel();
        worker=null;pending=null;
    }

    void destroy(){picking=false;host=null;reply=null;clear();}

    private void error(String message){
        clear();
        if(reply==null)return;
        try{reply.accept(new JSONObject().put("type","file").put("error",message));}
        catch(JSONException impossible){throw new AssertionError(impossible);}
    }

    // Even if each character needs a six-byte JSON escape, keep the event under 96 KiB.
    static int chunkEnd(String text,int from){
        int end=Math.min(text.length(),from+15*1024);
        if(end<text.length() && Character.isHighSurrogate(text.charAt(end-1)))end--;
        return end;
    }

    private void deliver(Book book,int from){
        if(reply==null || pending==null)return;
        int end=chunkEnd(book.text,from);
        boolean more=end<book.text.length();
        if(!more)pending=null;
        try{
            reply.accept(new JSONObject().put("type","file").put("name",book.name)
                    .put("text",book.text.substring(from,end)).put("more",more));
        }catch(JSONException impossible){throw new AssertionError(impossible);}
        if(more && reply!=null)main.post(()->deliver(book,end));
    }

    private static Book read(Context app,Uri uri,CancellationSignal request)throws Exception{
        if(uri==null || !"content".equals(uri.getScheme()) || uri.getAuthority()==null ||
                app.checkUriPermission(uri,Process.myPid(),Process.myUid(),Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        !=PackageManager.PERMISSION_GRANTED)throw new IOException();
        ProviderInfo info=app.getPackageManager().resolveContentProvider(uri.getAuthority(),0);
        if(info!=null && info.applicationInfo.uid==Process.myUid())throw new IOException();
        ContentResolver resolver=app.getContentResolver();
        String name="";
        try(Cursor c=resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null,request)){
            if(c!=null && c.moveToFirst() && !c.isNull(0))name=c.getString(0).trim();
        }
        String lower=name.toLowerCase(Locale.ROOT);
        boolean epub=lower.endsWith(".epub");
        if(lower.endsWith(".json"))name="sources.json";
        else if(!epub && !lower.endsWith(".txt")){
            String mime=resolver.getType(uri);
            epub="application/epub+zip".equals(mime);
            if(!epub && !"text/plain".equals(mime))throw new Refused("请选择 TXT 或 EPUB 文件");
        }else name=name.substring(0,name.lastIndexOf('.'));
        try(AssetFileDescriptor fd=resolver.openAssetFileDescriptor(uri,"r",request)){
            if(fd==null)throw new IOException();
            try(InputStream in=fd.createInputStream()){
                return epub?epub(in,app.getCacheDir(),name):txt(in,name);
            }
        }
    }

    static final class Refused extends IOException {
        private static final long serialVersionUID=1L;
        Refused(String message){super(message);}
    }

    static final class Book {
        final String name,text;
        Book(String title,String body)throws IOException{
            title=title.replaceAll("[\\p{Cntrl}\\u2028-\\u202E\\u2066-\\u2069]+"," ").trim();
            if(title.length()>120)title=title.substring(0,Character.isHighSurrogate(title.charAt(119))?119:120);
            name=title.isEmpty()?"未命名书籍":title;
            if(body.length()>MAX_CHARS)throw new Refused("正文超过 400 万字，请分卷导入");
            text=body.replace("\r\n","\n").replace('\r','\n').replace('\u2028','\n').replace('\u2029','\n').trim();
            if(text.isEmpty())throw new Refused("未找到可阅读的文字");
        }
    }

    private static void copy(InputStream in,OutputStream out,int limit)throws IOException{
        byte[] buf=new byte[16384];
        int n;
        while((n=in.read(buf))!=-1){
            if(Thread.currentThread().isInterrupted())throw new IOException();
            if((limit-=n)<0)throw new Refused("文件过大，请分卷导入");
            out.write(buf,0,n);
        }
    }

    private static String decode(InputStream in,int limit,boolean allowGbk)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        copy(in,out,limit);
        ByteBuffer bytes=ByteBuffer.wrap(out.toByteArray());
        if(bytes.remaining()>=2 && (bytes.getShort(0)==(short)0xfeff || bytes.getShort(0)==(short)0xfffe))
            return StandardCharsets.UTF_16.newDecoder().decode(bytes).toString();
        if(bytes.remaining()>=3 && bytes.getShort(0)==(short)0xefbb && bytes.get(2)==(byte)0xbf)
            bytes.position(3);
        try{return StandardCharsets.UTF_8.newDecoder().decode(bytes).toString();}
        catch(CharacterCodingException e){
            if(!allowGbk)throw e;
            bytes.rewind();
            return Charset.forName("GB18030").newDecoder().decode(bytes).toString();
        }
    }

    static Book txt(InputStream in,String title)throws IOException{
        String text=decode(in,12*MIB,true);
        for(int i=0;i<text.length();i++){
            char c=text.charAt(i);
            if(c<' ' && c!='\n' && c!='\r' && c!='\t' && c!='\f')throw new IOException();
        }
        return new Book(title,text);
    }

    // ZipFile lets us read only the spine, regardless of ZIP entry order. The private
    // temporary archive is unlinked on open. No path supplied by the book is extracted.
    static Book epub(InputStream in,File cache,String title)throws Exception{
        File tmp=File.createTempFile("reader-",".epub",cache);
        try{
            try(OutputStream out=new FileOutputStream(tmp)){copy(in,out,40*MIB);}
            try(ZipFile zip=new ZipFile(tmp,ZipFile.OPEN_READ|ZipFile.OPEN_DELETE)){
                return new Epub(zip).parse(title);
            }
        }finally{if(tmp.exists())tmp.delete();}
    }

    private static final class Epub extends DefaultHandler {
        private static final int CONTAINER=0,PACKAGE=1,CHAPTER=2;
        private final ZipFile zip;
        private final SAXParser parser;
        private final HashMap<String,String> items=new HashMap<>();
        private final ArrayList<String> spine=new ArrayList<>();
        private final StringBuilder title=new StringBuilder(),body=new StringBuilder();
        private String opf;
        private boolean inTitle,inBody;
        private int stage,depth,hidden,remaining=24*MIB;

        Epub(ZipFile zip)throws Exception{
            if(zip.size()>12000)throw new Refused("EPUB 文件条目过多");
            this.zip=zip;
            SAXParserFactory factory=SAXParserFactory.newInstance();
            factory.setNamespaceAware(true);
            parser=factory.newSAXParser();
        }

        Book parse(String fallback)throws Exception{
            document("META-INF/container.xml",CONTAINER,64*1024);
            if(opf==null)throw new IOException();
            document(opf,PACKAGE,2*MIB);
            for(String id:spine){
                String file=items.get(id);
                if(file==null)throw new IOException();
                if(!file.isEmpty())document(file,CHAPTER,4*MIB);
            }
            String name=title.toString().trim();
            return new Book(name.isEmpty()?fallback:name,body.toString());
        }

        private void document(String path,int stage,int limit)throws Exception{
            ZipEntry entry=zip.getEntry(path);
            if(entry==null || entry.isDirectory())throw new IOException();
            long size=entry.getSize();
            if(size<0 || size>Math.min(limit,remaining))throw new Refused("EPUB 章节过大，请分卷导入");
            remaining-=(int)size;
            String xml;
            try(InputStream in=zip.getInputStream(entry)){xml=decode(in,(int)size,false);}
            // Android's SAX providers do not all support the same security flags.
            // Remove ordinary EPUB 2 XHTML declarations before parsing. Reject
            // internal subsets and entity declarations, including local references.
            if(xml.contains("<!ENTITY"))throw new IOException();
            int start=xml.indexOf("<!DOCTYPE");
            if(start>=0){
                int end=xml.indexOf('>',start);
                if(end<0 || xml.substring(start,end).contains("["))throw new IOException();
                xml=xml.substring(0,start)+xml.substring(end+1);
                if(xml.contains("<!DOCTYPE"))throw new IOException();
            }
            this.stage=stage;
            depth=hidden=0;
            inBody=inTitle=false;
            xml=xml.replace("&nbsp;","&#160;").replace("&emsp;","&#8195;").replace("&ensp;","&#8194;");
            parser.parse(new InputSource(new StringReader(xml)),this);
        }

        @Override public InputSource resolveEntity(String publicId,String systemId)throws SAXException{
            throw new SAXException();
        }

        private String relative(String href)throws SAXException{
            if(href==null || href.isEmpty() || href.length()>2048)throw new SAXException();
            URI ref=URI.create(href.replace(" ","%20"));
            String path=ref.getPath();
            if(ref.isAbsolute() || ref.getAuthority()!=null || path==null || path.startsWith("/")
                    || path.indexOf('\\')>=0 || path.indexOf(0)>=0)throw new SAXException();
            String base=opf==null?"":opf.substring(0,opf.lastIndexOf('/')+1);
            ArrayList<String> parts=new ArrayList<>();
            for(String part:(base+path).split("/")){
                if(part.isEmpty() || ".".equals(part))continue;
                if("..".equals(part)){
                    if(parts.isEmpty())throw new SAXException();
                    parts.remove(parts.size()-1);
                }else parts.add(part);
            }
            return String.join("/",parts);
        }

        @Override public void startElement(String uri,String tag,String qName,Attributes attrs)throws SAXException{
            if(++depth>128 || Thread.currentThread().isInterrupted())throw new SAXException();
            if(stage==CONTAINER){
                if("rootfile".equals(tag) && opf==null)opf=relative(attrs.getValue("full-path"));
            }else if(stage==PACKAGE){
                if("title".equals(tag) && title.length()==0)inTitle=true;
                if("item".equals(tag)){
                    if(items.size()>=12000)throw new SAXException();
                    String media=attrs.getValue("media-type");
                    boolean html="application/xhtml+xml".equals(media) || "text/html".equals(media);
                    items.put(attrs.getValue("id"),html?relative(attrs.getValue("href")):"");
                }
                if("itemref".equals(tag) && !"no".equals(attrs.getValue("linear"))){
                    if(spine.size()>=6000)throw new SAXException();
                    spine.add(attrs.getValue("idref"));
                }
            }else if(hidden>0)hidden++;
            else switch(tag){
                case "body":inBody=true;break;
                case "script":case "style":case "svg":case "iframe":case "template":
                case "rt":case "rp":case "noscript":hidden=1;break;
                case "br":case "hr":line();break;
            }
        }

        private void line(){
            int n=body.length();
            if(n>0 && body.charAt(n-1)!='\n')body.append('\n');
        }

        @Override public void endElement(String uri,String tag,String qName){
            depth--;
            if(stage==PACKAGE && "title".equals(tag))inTitle=false;
            if(stage!=CHAPTER)return;
            if(hidden>0){hidden--;return;}
            switch(tag){
                case "body":inBody=false;line();break;
                case "p":case "div":case "li":case "blockquote":case "section":case "tr":
                case "h1":case "h2":case "h3":case "h4":case "h5":case "h6":line();break;
            }
        }

        @Override public void characters(char[] ch,int start,int count)throws SAXException{
            if(inTitle && title.length()<256)title.append(ch,start,Math.min(256-title.length(),count));
            if(!inBody || hidden>0)return;
            for(int i=start;i<start+count;i++){
                char c=ch[i];
                if(c<=' ' || c=='\u00a0'){
                    if(body.length()==0 || body.charAt(body.length()-1)<=' ')continue;
                    c=' ';
                }
                if(body.length()>=MAX_CHARS)throw new SAXException();
                body.append(c);
            }
        }
    }
}
