package cn.twoplay.arcade;

import android.content.Context;
import android.net.Uri;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.Base64;
import javax.xml.parsers.SAXParserFactory;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;
import org.xml.sax.Attributes;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;
import org.xml.sax.helpers.DefaultHandler;

/** Sand 1.0.2: SaveSand -> JsonMapper.ToJson(UserRunData) -> PlayerPrefs
 * SetString("UserData") and Save(). Only that one string is transferable.
 * Never use the main process's SharedPreferences cache for Unity's file. */
final class SandArchive {
    static final int LIMIT=1024*1024;
    private static final int ENCODED=((LIMIT+2)/3)*4;
    private static RandomAccessFile player;
    private static FileLock lease;
    private static File lockPath(Context app){
        return new File(app.getNoBackupFilesDir(),"sand-archive.lock");
    }
    // Acquired before the FIRST UnityPlayer construction in :sand. The
    // service's onDestroy precedes native teardown and pending prefs writes.
    // Only process death releases this lease (also on forcible termination).
    static synchronized boolean beginPlayer(Context app){
        if(lease!=null)return lease.isValid();
        try{
            player=new RandomAccessFile(lockPath(app),"rw");
            lease=player.getChannel().lock();
            return true;
        }catch(IOException|RuntimeException e){
            try{if(player!=null)player.close();}catch(IOException ignored){}
            return false;
        }
    }

    private static final class Busy extends IOException {}
    private static final class Invalid extends IOException {}
    private static final class Record extends DefaultHandler {
        String xml,value;
        long at;
        int depth;
        boolean map,entries,version;
        StringBuilder string;
        @Override public void startElement(String ns,String local,String tag,Attributes attrs) throws SAXException {
            depth++;
            if(tag==null||tag.isEmpty())tag=local;
            if(depth>8||string!=null)throw new SAXException();
            if(depth==1){
                if(!"map".equals(tag)||map)throw new SAXException();
                map=true;
            }else if(depth==2){
                entries=true;
                String name=attrs.getValue("name");
                if(name==null)name=attrs.getValue("","name");
                if("__UNITY_PLAYERPREFS_VERSION__".equals(name))version=true;
                if("UserData".equals(name)){
                    if(!"string".equals(tag)||value!=null)throw new SAXException();
                    string=new StringBuilder();
                }
            }
        }
        @Override public void characters(char[] text,int start,int count){
            if(string!=null)string.append(text,start,count);
        }
        @Override public void endElement(String ns,String local,String tag){
            if(depth==2&&string!=null){value=string.toString();string=null;}
            depth--;
        }
        @Override public InputSource resolveEntity(String publicId,String systemId) throws SAXException {
            throw new SAXException();
        }
    }
    private static File prefs(Context app){
        return new File(new File(app.getDataDir(),"shared_prefs"),app.getPackageName()+".v2.playerprefs.xml");
    }
    private static String utf8(byte[] bytes) throws Invalid {
        try{return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();}
        catch(java.nio.charset.CharacterCodingException malformed){throw new Invalid();}
    }
    private static boolean exists(File f){return !Files.notExists(f.toPath(),LinkOption.NOFOLLOW_LINKS);}
    private static byte[] bytes(File f) throws IOException {
        if(!Files.isRegularFile(f.toPath(),LinkOption.NOFOLLOW_LINKS))throw new Invalid();
        long size=Files.size(f.toPath());
        if(size<1||size>6L*LIMIT)throw new Invalid();
        byte[] raw=new byte[(int)size];
        try(DataInputStream in=new DataInputStream(new FileInputStream(f))){
            in.readFully(raw);
            if(in.read()!=-1)throw new Busy();
        }catch(EOFException|FileNotFoundException changed){throw new Busy();}
        return raw;
    }
    private static Record load(File file) throws Exception {
        File bak=new File(file.getPath()+".bak");
        Record result=new Record();
        // Android renames the previous complete map to .bak for the entire
        // replacement write. Reject both this window and concurrent changes.
        if(exists(bak))throw new Busy();
        if(!exists(file)){
            if(exists(bak)||exists(file))throw new Busy();
            return result;
        }
        result.at=file.lastModified();
        byte[] first=bytes(file);
        if(exists(bak)||!Arrays.equals(first,bytes(file))||exists(bak)||result.at!=file.lastModified())throw new Busy();
        result.xml=utf8(first);
        if(result.xml.contains("<!DOCTYPE")||result.xml.contains("<!ENTITY"))throw new Invalid();
        SAXParserFactory factory=SAXParserFactory.newInstance();
        factory.setNamespaceAware(false);
        factory.newSAXParser().parse(new InputSource(new StringReader(result.xml)),result);
        if(!result.map||result.depth!=0)throw new Invalid();
        // The Android PlayerPrefs v2 backend URI-encodes string values before
        // SharedPreferences writes XML. Keep the original JSON bytes on the
        // wire, and decode once only. Never treat a literal '+' as whitespace.
        String stored=result.value;
        if(stored!=null&&stored.startsWith("%")){
            String raw=Uri.decode(stored);
            if(!Uri.encode(raw).equals(stored))throw new Invalid();
            result.value=raw;
        }
        return result;
    }
    private static JSONObject object(String input) throws Exception {
        // Bound depth before Android's recursive JSON parser sees remote data.
        int depth=0;
        boolean quote=false;
        for(int i=0;i<input.length();i++){
            char c=input.charAt(i);
            if(quote){
                if(c=='\\')i++;
                else if(c=='"')quote=false;
            }else if(c=='"')quote=true;
            else if(c=='{'||c=='['){if(++depth>16)throw new Invalid();}
            else if(c=='}'||c==']'){if(--depth<0)throw new Invalid();}
            else if(c=='\''||c=='/'||c=='#')throw new Invalid();
        }
        if(depth!=0||quote)throw new Invalid();
        JSONTokener in=new JSONTokener(input);
        Object data=in.nextValue();
        if(!(data instanceof JSONObject)||in.nextClean()!=0)throw new Invalid();
        return (JSONObject)data;
    }
    private static boolean count(Object n,int max){
        return n instanceof Integer&&(Integer)n>=0&&(Integer)n<=max;
    }
    private static void validate(byte[] data) throws Exception {
        if(data.length==0||data.length>LIMIT)throw new Invalid();
        JSONObject sand=object(utf8(data)).getJSONObject("sand");
        if(!count(sand.opt("gold"),9999999)||!count(sand.opt("curLevelId"),Integer.MAX_VALUE))throw new Invalid();
        JSONObject tools=sand.getJSONObject("props");
        for(String k:new String[]{"remove","refresh","magnet"})
            if(tools.has(k)&&!count(tools.opt(k),99999))throw new Invalid();
        for(String key:new String[]{"playedLevelIds","ownCollects"}){
            JSONArray ids=sand.getJSONArray(key);
            for(int i=0;i<ids.length();i++)if(!count(ids.opt(i),Integer.MAX_VALUE))throw new Invalid();
        }
        boolean initialized=false;
        for(String k:new String[]{"guideRecord","adRecord","localRecord"}){
            JSONObject records=sand.optJSONObject(k);
            if(records==null)continue;
            if(Integer.valueOf(1).equals(records.opt("zhichiWalletV2")))initialized=true;
            if(records.has("zhichiLevelPassV1")&&!count(records.opt("zhichiLevelPassV1"),10000))throw new Invalid();
            for(java.util.Iterator<String> it=records.keys();it.hasNext();){
                String name=it.next();
                if(name.startsWith("zhichiMail_")&&(!name.matches("zhichiMail_[0-9a-f]{32}")||
                    !Integer.valueOf(1).equals(records.opt(name))))throw new Invalid();
            }
        }
        // A launch may create an empty default profile before the first
        // successful initialization. Never back that up as a replacement.
        if(!initialized)throw new Invalid();
    }
    private static String hash(byte[] raw) throws Exception {
        String hex="0123456789abcdef";
        StringBuilder out=new StringBuilder(64);
        for(byte b:MessageDigest.getInstance("SHA-256").digest(raw)){
            out.append(hex.charAt((b>>>4)&15)).append(hex.charAt(b&15));
        }
        return out.toString();
    }
    private static String read(File f) throws Exception {
        Record r=load(f);
        JSONObject out=new JSONObject().put("ok",true).put("empty",r.value==null);
        if(r.value!=null){
            byte[] data=r.value.getBytes(StandardCharsets.UTF_8);
            validate(data);
            out.put("data",Base64.getEncoder().encodeToString(data)).put("sha256",hash(data))
               .put("size",data.length).put("at",r.at);
        }
        return out.toString();
    }
    private static String restore(Context app,File file,String body) throws Exception {
        if(body==null||body.length()>ENCODED+256)throw new Invalid();
        JSONObject b=object(body);
        if(!(b.opt("data") instanceof String)||!(b.opt("sha256") instanceof String))throw new Invalid();
        String txt=b.getString("data");
        if(txt.length()>ENCODED)throw new Invalid();
        byte[] data=Base64.getDecoder().decode(txt);
        if(!Base64.getEncoder().encodeToString(data).equals(txt)||!hash(data).equals(b.getString("sha256")))throw new Invalid();
        validate(data);
        String value=utf8(data);
        try(RandomAccessFile guard=new RandomAccessFile(lockPath(app),"rw");
                FileLock lock=guard.getChannel().tryLock()){
            if(lock==null)throw new Busy();
            Record current=load(file);
            if(value.equals(current.value))return "{\"ok\":true,\"restored\":false}";
            if(current.value!=null)return error("occupied");
            String xml=current.entries?current.xml:"<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<map>\n</map>\n";
            int end=xml.lastIndexOf("</map>");
            if(end<0)throw new Invalid();
            String marker=current.version?"":"    <int name=\"__UNITY_PLAYERPREFS_VERSION__\" value=\"1\" />\n";
            String merged=xml.substring(0,end)+marker+"    <string name=\"UserData\">"+
                    Uri.encode(value)+"</string>\n"+xml.substring(end);
            File dir=file.getParentFile();
            if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException();
            File tmp=File.createTempFile("sand-archive-",".tmp",dir);
            try{
                try(FileOutputStream out=new FileOutputStream(tmp)){
                    out.write(merged.getBytes(StandardCharsets.UTF_8));
                    out.getFD().sync();
                }
                if(!value.equals(load(tmp).value))throw new Invalid();
                Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
            }finally{if(tmp.exists())tmp.delete();}
            return "{\"ok\":true,\"restored\":true}";
        }
    }
    static String error(String code){return "{\"ok\":false,\"error\":\""+code+"\"}";}
    static synchronized String run(Context app,String op,String body){
        try{
            File f=prefs(app);
            if("read".equals(op))return read(f);
            if("restore".equals(op))return restore(app,f,body);
            return error("invalid");
        }catch(Busy|OverlappingFileLockException busy){return error("busy");}
        catch(Invalid|SAXException|IllegalArgumentException|org.json.JSONException bad){return error("invalid");}
        catch(Exception failure){return error("io");}
    }
}
