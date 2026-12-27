package cn.twoplay.arcade;

import java.util.Random;

/** Pure JVM parity check against Legado's full rendered text, without reader files. */
public final class ReaderShelfSearchTest {
    private static int cases, hits;
    private static String legacy(String header, String body){
        int end=body.length();
        while(end>0 && body.charAt(end-1)=='\n')end--;
        String visible=body.substring(0,end);
        return header==null ? visible : visible.isEmpty()?header:header+"\n"+visible;
    }
    private static void compare(String header,String body,String token){
        String query=token.trim();
        if(query.length()==0)return;
        String ref=legacy(header,body);
        String text=ReaderShelf.matchingText(header,body,query);
        int first=ref.indexOf(query);
        if(text==null){
            if(first!=-1)throw new AssertionError("missed visible text");
        }else{
            if(!text.equals(ref))throw new AssertionError("text mismatch");
            for(int at=text.indexOf(query);at>=0;at=text.indexOf(query,at+query.length())){
                ReaderShelf.Hit h=new ReaderShelf.Hit("local","书","章",1,text,at,query.length());
                if(!ref.startsWith(query,h.pos) || !h.snippet.substring(h.start,h.end)
                        .equals(query.replace('\n',' ').replace('\r',' ')))
                    throw new AssertionError("UTF-16 route/highlight mismatch");
                hits++;
            }
        }
        cases++;
    }
    private static String rand(Random rand,int words){
        String[] parts={"一","🪷","绘本","故事","本章","阅读","🌲","🏞","\r","\n","\n\n","。","b","Aa","\t","　"};
        StringBuilder text=new StringBuilder();
        for(int i=0;i<words;i++)text.append(parts[rand.nextInt(parts.length)]);
        return text.toString();
    }
    public static void main(String[] args){
        compare("本章","开头。\n\n","章\n开头");
        compare("有标题","\n\n","标题");
        compare(null,"\n　第一节\n","标题");
        compare("","🦋甲\n乙\n","甲\n乙");
        compare("小院","拂晓\r\n露珠。\n\n","晓\r\n露珠");
        compare("第十七章","日出月落\n月色入户","日出");
        if(ReaderShelf.matchingText("章","可见正文\n","不在这里")!=null)throw new AssertionError("copy on miss");
        Random r=new Random(157);
        for(int n=0;n<3000;n++){
            String header=n%3==0?null:rand(r,r.nextInt(9));
            String body=rand(r,r.nextInt(50))+"\n\n";
            compare(header,body,rand(r,1+r.nextInt(3)));
            compare(header,body,"不在这里");
            compare(header,body,"阅读");
            if(header!=null)compare(header,body,header+"\n"+body);
        }
        System.out.println("PASS "+cases+" rendered-text cases and "+hits+" native offsets/highlights");
    }
}
