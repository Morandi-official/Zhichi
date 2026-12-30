package cn.elder.news;

import org.junit.Test;
import static org.junit.Assert.*;

public class ScreeningTest {
    @Test public void termsAreLiteralAndNormalized(){
        Screening filter=new Screening(" 股 票， 球赛、ＡＩ\n[.*]；某明星\n");
        assertTrue(filter.excludes("明天的球赛延期"));
        assertTrue(filter.excludes("关闭AI功能"));
        assertTrue(filter.excludes("文章后段提到某\u200b明星"));
        assertTrue(filter.excludes("股　票"));
        assertFalse(filter.excludes("春晚分会场发布"));
        assertFalse(new Screening(" ,，;；　").excludes("天气预报"));
    }
    @Test public void focusOnPublicInformation(){
        assertTrue(Screening.unsuitable("新款羽绒服遭吐槽"));
        assertTrue(Screening.unsuitable("元旦将冷冷冷冷开场"));
        assertFalse(Screening.unsuitable("元旦出行注意降温"));
        assertTrue(Screening.rank(new Story("职工医保个人账户如何使用","","",""))<
                   Screening.rank(new Story("城市花展今日开幕","","","")));
    }
}
