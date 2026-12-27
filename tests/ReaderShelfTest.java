package cn.twoplay.arcade;

/** Plain JVM regression cases. No reader app or device access. */
public final class ReaderShelfTest {
    private static int count;
    private static void run(String text, String query, int target, int targetPosition) {
        int p = text.indexOf(query);
        for (int n=0; n<target && p>=0; n++) p=text.indexOf(query,p+query.length());
        if(p<0||p!=targetPosition) throw new AssertionError("fixture position");
        ReaderShelf.Hit hit=new ReaderShelf.Hit("book-url","书名","章节",5,text,p,query.length());
        String snippet=hit.snippet;
        if(!snippet.substring(hit.start,hit.end).equals(query.replace('\n',' ').replace('\r',' ')))
            throw new AssertionError("highlight mismatch");
        if(hit.pos!=targetPosition || hit.index!=5 || !hit.url.equals("book-url")
                || !hit.book.equals("书名") || !hit.chapter.equals("章节"))
            throw new AssertionError("route mismatch");
        for (int i=0;i<snippet.length();i++) {
            char c=snippet.charAt(i);
            if (Character.isLowSurrogate(c)) throw new AssertionError("unpaired lower surrogate");
            if (Character.isHighSurrogate(c) && (i+1==snippet.length()||!Character.isLowSurrogate(snippet.charAt(++i))))
                throw new AssertionError("unpaired upper surrogate");
        }
        count++;
    }
    private static String seq(int n){
        StringBuilder s=new StringBuilder();
        for(int i=0;i<n;i++) s.append("字");
        return s.toString();
    }
    public static void main(String[] args) {
        run("章\n　　🌛夏天去看海。","夏天去看海。",0,6);
        run("夏天\n海面\n　　海风","海",1,8);
        run("星光照在窗台","星光",0,0);
        run("[🔥]*.?+","[🔥]*.?+",0,0);
        run("她走过\n\n河岸","过\n\n河",0,2);
        run(seq(100)+"💚"+seq(29)+"雨"+seq(51)+"🐝"+seq(100),"雨",0,131);
        run(seq(100)+"🌿"+seq(45)+"🌿"+seq(45)+"🐝"+seq(100),"🌿",1,147);
        run("a"+seq(256)+"z",seq(256),0,1);
        System.out.println("PASS "+count+" literal search/snippet cases");
    }
}
