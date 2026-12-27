package cn.twoplay.arcade;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;
import org.xml.sax.SAXException;

/** Host check. Run with -ea, android.jar and a writable temporary directory. */
public final class ReaderFilesCheck {
    private interface Attempt { void run()throws Exception; }
    private static void reject(Attempt attempt)throws Exception{
        try{attempt.run();throw new AssertionError("book should have been rejected");}
        catch(IOException | SAXException expected){}
    }

    private static void entry(ZipOutputStream zip,String path,String data)throws Exception{
        zip.putNextEntry(new ZipEntry(path));
        zip.write(data.getBytes(StandardCharsets.UTF_8));
        zip.closeEntry();
    }

    private static ReaderFiles.Book epub(File cache,String href,String first)throws Exception{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(bytes)){
            // Deliberately out of order. The OPF spine determines reading order.
            entry(zip,"Text/2.xhtml","<html><body><h2>第二章</h2><p>乙</p></body></html>");
            entry(zip,"Text/1 甲.xhtml",first);
            entry(zip,"OEBPS/main.opf",
                    "<package xmlns=\"http://www.idpf.org/2007/opf\"><metadata>"
                    +"<dc:title xmlns:dc=\"http://purl.org/dc/elements/1.1/\"> 风与云 </dc:title>"
                    +"</metadata><manifest>"
                    +"<item id=\"two\" href=\"../Text/2.xhtml\" media-type=\"application/xhtml+xml\"/>"
                    +"<item id=\"one\" href=\""+href+"\" media-type=\"application/xhtml+xml\"/>"
                    +"<item id=\"skip\" href=\"unused.xhtml\" media-type=\"application/xhtml+xml\"/>"
                    +"</manifest><spine><itemref idref=\"one\"/><itemref idref=\"skip\" linear=\"no\"/>"
                    +"<itemref idref=\"two\"/></spine></package>");
            entry(zip,"META-INF/container.xml",
                    "<container><rootfiles><rootfile full-path=\"OEBPS/main.opf\"/></rootfiles></container>");
        }
        try{return ReaderFiles.epub(new ByteArrayInputStream(bytes.toByteArray()),cache,"备用");}
        finally{assert cache.list().length==0:"temporary archive leaked";}
    }

    public static void main(String[] args)throws Exception{
        for(String enc:new String[]{"UTF-8","UTF-16","GBK"}){
            byte[] source="第一章\r\n你好\r第二章".getBytes(enc);
            ReaderFiles.Book book=ReaderFiles.txt(new ByteArrayInputStream(source),"  小说\u202e ");
            assert book.text.equals("第一章\n你好\n第二章") && book.name.equals("小说");
        }
        assert ReaderFiles.txt(new ByteArrayInputStream("\ufeff序章".getBytes("UTF-8")),"").text.equals("序章");
        reject(()->ReaderFiles.txt(new ByteArrayInputStream(new byte[]{0,1,2,3}),"binary"));
        reject(()->ReaderFiles.txt(new ByteArrayInputStream(new byte[0]),"blank"));
        char[] many=new char[4000001];
        Arrays.fill(many,'书');
        reject(()->new ReaderFiles.Book("长篇",new String(many)));
        String all=new String(many,0,15*1024-1)+"📚"+new String(many,0,60000);
        StringBuilder joined=new StringBuilder();
        for(int i=0;i<all.length();){
            int next=ReaderFiles.chunkEnd(all,i);
            assert next>i && (next-i)*6+1024<96*1024;
            assert !Character.isHighSurrogate(all.charAt(next-1));
            joined.append(all,i,next);
            i=next;
        }
        assert all.contentEquals(joined);
        File cache=Files.createTempDirectory("reader-test-").toFile();
        try{
            String href="../Text/1%20%E7%94%B2.xhtml#intro";
            String chapter="<!DOCTYPE html PUBLIC \"-//W3C//DTD XHTML 1.1//EN\" \"https://example.invalid/x.dtd\">"
                    +"<html xmlns=\"http://www.w3.org/1999/xhtml\"><head><title>忽略</title></head>"
                    +"<body><h1>第一章</h1><script>不可执行</script><style>忽略</style>"
                    +"<p>甲<em>乙</em>&nbsp;丙<br/>丁&amp;戊</p></body></html>";
            ReaderFiles.Book book=epub(cache,href,chapter);
            assert book.name.equals("风与云");
            assert book.text.equals("第一章\n甲乙 丙\n丁&戊\n第二章\n乙"):book.text;
            reject(()->epub(cache,"../../Text/2.xhtml",chapter));
            reject(()->epub(cache,"https://example.invalid/2.xhtml",chapter));
            reject(()->epub(cache,"missing.xhtml",chapter));
            reject(()->epub(cache,href,"<!DOCTYPE html [<!ENTITY leak SYSTEM \"file:///missing\">]>"
                    +"<html><body>&leak;</body></html>"));
            reject(()->epub(cache,href,"<html><body><p></body></html>"));
            reject(()->epub(cache,href,"<html><body>"+new String(many,0,1500000)+"</body></html>"));
        }finally{Files.delete(cache.toPath());}
        System.out.println("ReaderFilesCheck passed");
    }
}
