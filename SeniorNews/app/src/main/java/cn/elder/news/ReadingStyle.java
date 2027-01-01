package cn.elder.news;

import android.content.SharedPreferences;
import android.graphics.Paint;
import android.graphics.Typeface;
import android.widget.TextView;

/** One local preference for text and controls across the reader and video screens. */
final class ReadingStyle {
    final int weight;
    final boolean contrast;
    final int PAPER,CREAM,PALE,INK,SUB,JADE,GOLD,EDGE,RULE;

    ReadingStyle(int weight,boolean contrast){
        this.weight=Math.max(0,Math.min(2,weight));
        this.contrast=contrast;
        PAPER=contrast?0xffffffff:0xfffffcf3;
        CREAM=contrast?0xfff5f7fa:0xfff0f4e9;
        PALE=contrast?0xffdeeafd:0xffd6ebe1;
        INK=contrast?0xff000000:0xff111c1a;
        SUB=contrast?0xff131d27:0xff344a43;
        JADE=contrast?0xff002a5b:0xff084c3f;
        GOLD=contrast?0xff502000:0xff673307;
        EDGE=contrast?0xff163355:0xff557368;
        RULE=contrast?0xff596b80:0xff94a59c;
    }
    static ReadingStyle load(SharedPreferences prefs){
        return new ReadingStyle(prefs.getInt("font.weight",1),prefs.getBoolean("font.contrast",false));
    }
    void save(SharedPreferences prefs,int size){
        prefs.edit().putInt("font",size).putInt("font.weight",weight)
            .putBoolean("font.contrast",contrast).apply();
    }
    void apply(TextView view,boolean emphasis){
        // Many system Chinese fonts only provide regular and bold. A small,
        // rounded outline keeps the third choice distinct on those devices.
        Typeface face=weight>0?Typeface.DEFAULT_BOLD:
            emphasis?Typeface.create("sans-serif-medium",Typeface.NORMAL):Typeface.SANS_SERIF;
        view.setTypeface(face,face.getStyle());
        Paint paint=view.getPaint();
        paint.setStyle(weight==2?Paint.Style.FILL_AND_STROKE:Paint.Style.FILL);
        paint.setStrokeJoin(Paint.Join.ROUND);
        paint.setStrokeWidth(weight==2?view.getResources().getDisplayMetrics().density*(emphasis?.50f:.42f):0);
        view.invalidate();
    }
}
