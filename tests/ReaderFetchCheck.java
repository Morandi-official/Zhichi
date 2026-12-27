package cn.twoplay.arcade;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.zip.GZIPOutputStream;

/** Offline HTTP fixtures and address policy. Run with -ea and android.jar on the classpath. */
public final class ReaderFetchCheck {
    private interface Attempt { void run()throws Exception; }
    private static void reject(Attempt attempt)throws Exception{
        try{attempt.run();throw new AssertionError("untrusted input accepted");}
        catch(IOException | IllegalArgumentException expected){}
    }
    private static ReaderFetch.Response parse(String wire)throws IOException{
        return ReaderFetch.response(new ByteArrayInputStream(wire.getBytes(StandardCharsets.ISO_8859_1)));
    }
    private static String gzip(byte[] bytes)throws Exception{
        ByteArrayOutputStream packed=new ByteArrayOutputStream();
        try(GZIPOutputStream zip=new GZIPOutputStream(packed)){zip.write(bytes);}
        return packed.toString("ISO-8859-1");
    }
    public static void main(String[] args)throws Exception{
        for(String host:new String[]{"0.0.0.0","10.0.0.1","100.100.100.200","127.0.0.1","169.254.169.254",
                "172.31.255.255","192.168.1.1","192.0.2.2","198.18.1.1","203.0.113.1","224.0.0.1","255.255.255.255",
                "::","::1","::ffff:127.0.0.1","fc00::1","fe80::1","2001:db8::1","2002:7f00:1::1","64:ff9b::a00:1"})
            assert !ReaderFetch.isPublic(InetAddress.getByName(host)):host;
        assert ReaderFetch.isPublic(InetAddress.getByName("1.1.1.1"));
        assert ReaderFetch.isPublic(InetAddress.getByName("2606:4700:4700::1111"));
        URI base=ReaderFetch.checked("https://www.example.org:443/books/page?key=%BC%D7#tab");
        for(String bad:new String[]{"http://www.example.org","https://www.example.org:445/",
                "https://name:pass@www.example.org","//localhost/test","https://a.local",
                "https://127.0.0.1","https://[::1]/","file:///tmp/book","data:text/plain,abc",
                "/path\r\nCookie: test","https://example.org\\@127.0.0.1/"})
            reject(()->ReaderFetch.redirect(base,bad));
        assert ReaderFetch.redirect(base,"?page=2").toString().endsWith("/books/page?page=2");
        assert ReaderFetch.redirect(base,"../next").toString().endsWith("/next");
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        ReaderFetch.sendRequest(out,base,"key=%BC%D7","gbk");
        String wire=out.toString("US-ASCII");
        assert wire.startsWith("POST /books/page?key=%BC%D7 HTTP/1.1\r\nHost: www.example.org\r\n");
        assert wire.endsWith("Content-Length: 10\r\n\r\nkey=%BC%D7");
        assert !wire.contains("Cookie:") && !wire.contains("Authorization:");
        String ok="HTTP/1.1 200 OK\r\n";
        String chunked=ok+"Transfer-Encoding: chunked\r\n\r\n";
        assert "hello".equals(ReaderFetch.decode(parse(chunked+"2\r\nhe\r\n3;foo=1\r\nllo\r\n0\r\n\r\n"),""));
        String cn="<meta charset=gbk>第一章 你好";
        String gz=ok+"Content-Encoding: gzip\r\nContent-Type: text/html\r\n\r\n";
        assert cn.equals(ReaderFetch.decode(parse(gz+gzip(cn.getBytes("GBK"))),"utf-8"));
        assert cn.equals(ReaderFetch.decode(parse(ok+"\r\n"+new String(cn.getBytes("GBK"),"ISO-8859-1")),""));
        assert "/page".equals(parse("HTTP/1.1 302 Found\r\nLocation: /page\r\n\r\n").redirect);
        reject(()->parse(ok+"Content-Type: application/javascript\r\n\r\nalert(1)"));
        reject(()->parse(ok+"Content-Length: 9999999\r\n\r\n"));
        reject(()->parse(ok+"Content-Length: 20\r\n\r\ncut"));
        reject(()->parse(ok+"Content-Length: 1\r\nContent-Length: 1\r\n\r\na"));
        reject(()->parse(chunked+"oops\r\n"));
        reject(()->parse(chunked+"1000000\r\n"));
        reject(()->parse(gz+gzip(new byte[2*1024*1024+1])));
        System.out.println("ReaderFetchCheck passed");
    }
}
