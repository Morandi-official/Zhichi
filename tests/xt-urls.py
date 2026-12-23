"""Exercise XT's actual media URL adapter, offline. Optional APK DEX check."""
from pathlib import Path
import subprocess
import sys
import tempfile
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
source = (ROOT/'tools/xt/XtRuntime.java').read_text()
methods = source[source.index('    private static final Pattern MEDIA_HOST'):
                 source.index('    public static File cache')]
check = r'''
import java.util.*;
import java.util.regex.Pattern;
public class CheckMedia {
''' + methods + r'''
    static void same(String x) { assert media(x)==x : x; }
    public static void main(String[] args) {
        String tail="/p/测试/a%20b!d?_token=X%3D%2F&part=1&part=2&p=+a%2bb#anchor";
        for (String host:new String[]{"sns-webpic-qc.xhscdn.com","sns-video-bd.xhscdn.com",
                "edith.xiaohongshu.com","www.rednote.com","fe-platform-s10.rednotecdn.com",
                "p11-novel-seo.byteimg.com","p3-novel-sign.byteimg.com","p6-novel.byteimg.com",
                "p3-reading-sign.fqnovelpic.com","lf-fe.fqnovelstatic.com","p11.douyinpic.com",
                "reading.snssdk.com","novel.snssdk.com","www.hongguoduanju.com"}) {
            String expected="https://"+host+tail;
            assert media("http://"+host+tail).equals(expected);
            assert media("//"+host+tail).equals(expected);
            assert media("HTTP://"+host+":80"+tail).equals(expected);
            same(expected);
        }
        assert media("//FOO.XhScdn.Com?a=1").equals("https://FOO.XhScdn.Com?a=1");
        same(null); same(""); same("content://xhscdn.com/a.jpg");
        same("file:///data/xt/p.mp4"); same("/storage/emulated/0/xhscdn.com/");
        same("data:image/png;base64,AAAA"); same("https://example.org");
        for (String host:new String[]{"unknown.test","xhscdn.com.evil.test","notxhscdn.com",
                "xhscdn.com@evil.test","evil.test@xhscdn.com","xhscdn.com:8080",
                "evil.test#xhscdn.com","evil.test?to=xhscdn.com","127.0.0.1","[::1]","localhost",
                "foo\\bar.xhscdn.com","a..xhscdn.com","-a.xhscdn.com","a%2Exhscdn.com",
                "a.\u017fhscdn.com","a\n.xhscdn.com","cdn.byteimg.com","p3-novel.byteimg.com.evil.test"}) {
            same("http://"+host+tail); same("//"+host+tail);
        }
        List<String> routes=Arrays.asList("http://p3-reading-sign.fqnovelpic.com"+tail,
            "https://v.fqnovel.com/a", "//alt.fqnovel.com/b", "http://unknown.test/1", "file:///data/a");
        List<String> secure=streams(routes);
        assert routes.get(0).startsWith("http://");
        assert secure.get(0).equals("https://p3-reading-sign.fqnovelpic.com"+tail);
        assert secure.get(2).equals("https://alt.fqnovel.com/b");
        for (int i:new int[]{1,3,4}) assert secure.get(i)==routes.get(i);
        System.out.println("XT media URLs: covers, video, fallback order, signed suffixes, local and unrelated hosts OK");
    }
}
'''

with tempfile.TemporaryDirectory() as work:
    path=Path(work)/'CheckMedia.java'
    path.write_text(check)
    subprocess.run(['java','-jar',ROOT/'tools/ecj.jar','-17','-proc:none','-encoding','UTF-8',
                    '-d',work,path],check=True)
    subprocess.run(['java','-ea','-cp',work,'CheckMedia'],check=True)
    if len(sys.argv)>1:
        with ZipFile(sys.argv[1]) as z:
            file=Path(work)/'xt.dex'
            file.write_bytes(z.read('classes4.dex'))
            assert b'XtRuntime;' not in z.read('classes2.dex')
            assert b'XtRuntime;' not in z.read('classes3.dex')
        methods={b'Xd':b'media',b'Wr':b'media',b'jl':b'media',b'bf':b'streams'}
        found=set()
        notice=set()
        current=None
        with subprocess.Popen(['dexdump','-d',file],stdout=subprocess.PIPE) as proc:
            for line in proc.stdout:
                if line.startswith(b'  Class descriptor  : '):
                    descriptor=line.split(b"'")[1]
                    current=descriptor[9:-1] if descriptor.startswith(b'Lxt164/a/') else None
                if current in (b'Nd',b'ju'):
                    assert b'.setFocusableInTouchMode:' not in line
                    if b'.setFocusable:(Z)V' in line: notice.add(current)
                if current==b'Af':
                    assert b'.finishAffinity:' not in line
                    if b'.finish:()V' in line: notice.add(current)
                if current not in methods:
                    continue
                if current==b'bf':
                    assert b'^https://' not in line
                if b'XtRuntime;.'+methods[current]+b':' in line:
                    found.add(current)
            assert proc.wait()==0
        assert found==set(methods),found
        assert notice=={b'Nd',b'ju',b'Af'},notice
        print('XT notice: single tap, exit scoped to the XT activity OK')
        print("XT DEX: all four XT call sites, no HTTP downgrade, BT untouched")
