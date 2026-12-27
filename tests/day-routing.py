"""Exercise the Android WebView asset boundary on a desktop JVM, without networking.

Run from a source checkout using python3 -IB tests/day-routing.py. The real
LocalSite source handles each request. Stubs only supply the Android data types.
The profile-update emulator test additionally exercises MainActivity's client.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run
import shutil

src=Path(__file__).resolve().parents[1]
local=src/'android/src/cn/twoplay/arcade/LocalSite.java'
stubs={
'android/content/res/AssetManager.java':"""
package android.content.res;
public class AssetManager {
    public static final int ACCESS_STREAMING=2;
    public java.io.InputStream open(String name,int mode) throws java.io.IOException {
        if(!name.equals("index.html"))throw new java.io.IOException();
        return new java.io.ByteArrayInputStream(new byte[0]);
    }
}
""",
'android/net/Uri.java':"""
package android.net;
public class Uri {
    final java.net.URI u;
    public Uri(String url){u=java.net.URI.create(url);}
    public String getScheme(){return u.getScheme();}
    public String getEncodedAuthority(){return u.getRawAuthority();}
    public String getPath(){return u.getPath();}
    public String toString(){return u.toString();}
}
""",
'android/webkit/WebResourceRequest.java':"""
package android.webkit;
public class WebResourceRequest {
    final android.net.Uri target;
    final String method;
    final boolean main, redirect;
    public WebResourceRequest(String url,String method,boolean main,boolean redirect){
        this.target=new android.net.Uri(url);this.method=method;this.main=main;this.redirect=redirect;
    }
    public android.net.Uri getUrl(){return target;}
    public boolean isForMainFrame(){return main;}
    public boolean isRedirect(){return redirect;}
    public String getMethod(){return method;}
}
""",
'android/webkit/WebResourceResponse.java':"""
package android.webkit;
public class WebResourceResponse {
    public final int status;
    public final java.util.Map<String,String> headers;
    public WebResourceResponse(String type,String enc,int code,String reason,
            java.util.Map<String,String> headers,java.io.InputStream data){
        this.status=code; this.headers=headers;
    }
}
""",
'FeedRouting.java':"""
package cn.twoplay.arcade;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
public final class FeedRouting {
    private static final String FEED="https://192.0.2.33/v1/day/feed";
    private static WebResourceResponse check(String url,String method,boolean main,boolean redirect,int expected){
        WebResourceResponse res=LocalSite.open(new android.content.res.AssetManager(),
            new WebResourceRequest(url,method,main,redirect));
        int actual=res==null?0:res.status;
        if(actual!=expected)throw new AssertionError(method+" "+url+" expected "+
            (expected==0?"network":Integer.toString(expected))+" got "+actual);
        return res;
    }
    public static void main(String[] args){
        WebResourceResponse doc=check(LocalSite.START,"GET",true,false,200);
        String policy=doc.headers.get("Content-Security-Policy");
        if(!policy.contains(" "+FEED)||policy.contains("https://*"))throw new AssertionError("connect-src");
        for(String verb:new String[]{"POST","OPTIONS"}){
            check(FEED,verb,false,false,0);
            String saves=FEED.replace("day/feed","saves");
            if(!policy.contains(" "+saves))throw new AssertionError("connect-src saves");
            check(saves,verb,false,false,0);
            check(saves,verb,true,false,403);
            check(saves,verb,false,true,403);
            check(saves+"?x",verb,false,false,403);
            check(saves,"GET",false,false,403);
            check(FEED,verb,true,false,403);
            check(FEED,verb,false,true,403);
            for(String url:new String[]{
                FEED+"/", FEED+"?x", FEED+"#x", FEED+"/../feed", FEED.replace("feed","widget"),
                FEED.replace("feed","%66eed"), FEED.replace("https:","http:"),
                FEED.replace(".33",".33:8443"), FEED.replace(".33",".33.other.invalid"),
                FEED.replace(".33",".33@other.invalid"), LocalSite.START, LocalSite.SAND_EXIT
            })check(url,verb,false,false,403);
        }
        for(String verb:new String[]{"GET","PUT","PATCH","HEAD","DELETE"})check(FEED,verb,false,false,403);
        check("https://example.invalid/ui/index.html","GET",false,false,403);
        System.out.println("PASS Android LocalSite Day POST, policy, local assets and URL/method isolation");
    }
}
"""
}
with TemporaryDirectory() as tmp:
    root=Path(tmp)
    # Same substitution as the Android build, using a documentation-only host.
    files={**stubs,local.name:local.read_text().replace('games.example.invalid','192.0.2.33')}
    for name,text in files.items():
        target=root/name
        target.parent.mkdir(parents=True,exist_ok=True)
        target.write_text(text)
    javac=shutil.which('javac')
    compiler=[javac] if javac else ['java','-jar',str(src/'tools/ecj.jar'),'-17']
    run([*compiler,'-encoding','UTF-8','-d','.',*files],cwd=tmp,check=True)
    run(['java','-cp','.','cn.twoplay.arcade.FeedRouting'],cwd=tmp,check=True)
