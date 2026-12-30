package cn.elder.news;

/** Metadata only. An article is addressed by its full canonical HTTPS URL. */
public final class Story {
    public final String title, source, date, url, image, authorId;

    public Story(String title, String source, String date, String url) {
        this(title,source,date,url,"");
    }

    public Story(String title,String source,String date,String url,String image) {
        this(title,source,date,url,image,"");
    }

    public Story(String title,String source,String date,String url,String image,String authorId) {
        this.authorId=authorId==null?"":authorId;
        this.title = title;
        this.source = source;
        this.date = date;
        this.url = url;
        this.image = image==null||image.length()>2048?"":image;
    }
}
