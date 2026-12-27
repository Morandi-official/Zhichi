package cn.twoplay.arcade;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.SequenceInputStream;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

/**
 * A private recovery copy for small lobby preferences. Never mirror the origin's
 * entire localStorage (it also contains room state, saves and unrelated data).
 * JavaScript interfaces are visible to all frames. Only the packaged start
 * document receives the one-shot read capability, before its deferred modules.
 */
public final class ProfileStore {
    private static final List<String> KEYS=Arrays.asList("self","life","favorites","prefs",
            "level-call","level-video","level-game","cinemaDock","callQuality","tracks","last_track");
    private final SharedPreferences preferences,installation;
    private final Context app;
    private String capability;
    private boolean opened;

    ProfileStore(Context app){
        this.app=app;
        installation=app.getSharedPreferences("duo_install_v2",Context.MODE_PRIVATE);
        preferences=app.getSharedPreferences("lobby_profile_v1",Context.MODE_PRIVATE);
    }

    synchronized WebResourceResponse attach(WebResourceRequest req, WebResourceResponse response){
        if(!req.isForMainFrame() || !"GET".equals(req.getMethod()) ||
                !LocalSite.isStart(req.getUrl().toString()) || response==null ||
                response.getStatusCode()!=200 || !"text/html".equals(response.getMimeType()))return response;
        capability=null;
        opened=false;
        InputStream source=response.getData();
        if(source==null)return response;
        // Preserve the local response's existing no-store, CSP and frame policy.
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try {
            byte[] chunk=new byte[1024];
            int n;
            while(bytes.size()<16384 && (n=source.read(chunk))>0)bytes.write(chunk,0,n);
            String html=bytes.toString("UTF-8");
            int pos=html.indexOf("</head>");
            if(pos>=0 && bytes.size()<16384){
                String token=UUID.randomUUID().toString();
                String meta="<meta name=\"duo-profile\" content=\""+token+"\">";
                response.setData(new ByteArrayInputStream(
                        (html.substring(0,pos)+meta+html.substring(pos)).getBytes(StandardCharsets.UTF_8)));
                capability=token;
                try{source.close();}catch(IOException ignored){}
                return response;
            }
        } catch(IOException | RuntimeException ignored){}
        response.setData(new SequenceInputStream(new ByteArrayInputStream(bytes.toByteArray()),source));
        return response;
    }

    @JavascriptInterface public synchronized String open(String token){
        if(opened || capability==null || !capability.equals(token))return "";
        opened=true;
        JSONObject snapshot=new JSONObject();
        for(String key:KEYS){
            try {
                String value=preferences.getString(key,null);
                if(value!=null && value.length()<=limit(key))snapshot.put(key,value);
                else if(value!=null && "self".equals(key))snapshot.put(key,JSONObject.NULL);
            } catch(JSONException | RuntimeException ignored){
                // A failed read must not look like a clean installation.
                if("self".equals(key))return "";
            }
        }
        return snapshot.toString();
    }

    synchronized boolean allows(String token){return opened && capability!=null && capability.equals(token);}

    // Separate, random per-installation credential. Only the bundled top document
    // can call this API. No account key or identifier comes from device hardware.
    @JavascriptInterface public synchronized String installation(String token,String op,String record){
        if(!allows(token))return "";
        synchronized(ProfileStore.class){
            try{
                String secret=installation.getString("credential","");
                if("open".equals(op)){
                    if(secret.isEmpty()){
                        secret=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","");
                        if(!installation.edit().putString("credential",secret).commit())return "";
                    }
                    if(!secret.matches("[0-9a-f]{64}"))return "";
                    String backup=installation.getString("owner",null);
                    return new JSONObject().put("device",secret).put("offline",installation.getBoolean("offline",false))
                        .put("restorePending",installation.getBoolean("restorePending",false))
                        .put("owner",owner(backup)==null?"":backup).toString();
                }
                if("deny".equals(op))return installation.edit().putBoolean("offline",false).commit()?"ok":"";
                boolean repair="repair".equals(op);
                if((!repair&&!"allow".equals(op))||secret.length()!=64||owner(record)==null)return "";
                if(!preferences.edit().putString("self",record).commit())return "";
                return installation.edit().putString("owner",record).putBoolean("offline",true)
                    .putBoolean("restorePending",repair).commit()?"ok":"";
            }catch(JSONException|RuntimeException invalid){return "";}
        }
    }

    private static int limit(String key){
        if("life".equals(key)||"prefs".equals(key))return 32768;
        if("tracks".equals(key)||"favorites".equals(key))return 4096;
        return 512;
    }

    // The capability belongs to this bundled top document. Match the same
    // previously authorized installation and current account as local saves.
    synchronized boolean memberAllows(String token){
        if(!allows(token))return false;
        synchronized(ProfileStore.class){
            try{return member();}catch(RuntimeException denied){return false;}
        }
    }
    private boolean member(){
        String authorized=owner(installation.getString("owner",null));
        return installation.getBoolean("offline",false)&&authorized!=null&&
                authorized.equals(owner(preferences.getString("self",null)));
    }

    @JavascriptInterface public synchronized String sandArchive(String token,String op,String body){
        if(!allows(token))return SandArchive.error("denied");
        synchronized(ProfileStore.class){
            try{
                if(!member())return SandArchive.error("denied");
                return SandArchive.run(app,op,body);
            }catch(RuntimeException ignored){return SandArchive.error("denied");}
        }
    }
    private static String owner(String row){
        if(row==null||row.length()<2||row.length()>limit("self")||
                (row.charAt(0)!='0'&&row.charAt(0)!='1'))return null;
        try {
            JSONObject identity=new JSONObject(row.substring(1));
            Object name=identity.opt("name"),avatar=identity.opt("avatar"),key=identity.opt("key");
            if(!(name instanceof String)||((String)name).trim().isEmpty()||((String)name).length()>80||
                    !(avatar instanceof Integer)||(Integer)avatar<0||(Integer)avatar>=20||
                    !(key instanceof String)||!((String)key).matches("[0-9a-f]{32}"))return null;
            return (String)key;
        } catch(JSONException invalid){return null;}
    }

    // The first character marks an outstanding WebView quota/write failure.
    // All updates are small. Persist identity before acknowledging a name change.
    @JavascriptInterface public synchronized boolean save(String token,String key,String record){
        if(!opened || capability==null || !capability.equals(token) || !KEYS.contains(key) ||
                record==null || record.length()<2 || record.length()>limit(key) ||
                (record.charAt(0)!='0' && record.charAt(0)!='1'))return false;
        try {
            if("self".equals(key)){
                synchronized(ProfileStore.class){
                    String next=owner(record),current=owner(preferences.getString(key,null));
                    if(next==null||(current!=null&&!current.equals(next)))return false;
                    if(!preferences.edit().putString(key,record).commit())return false;
                    if(next.equals(owner(installation.getString("owner",""))))installation.edit().putString("owner",record).apply();
                    return true;
                }
            }
            preferences.edit().putString(key,record).apply();
            return true;
        } catch(RuntimeException ignored){return false;}
    }
}
