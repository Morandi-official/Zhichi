package cn.elder.news;

import java.util.List;
import org.junit.Test;
import static org.junit.Assert.*;

public class SpeechTextTest {
    private static String spoken(String in) {
        return String.join("", SpeechText.split(in)).replaceAll("[，。！？]", "");
    }

    @Test public void datesAndTimes() {
        assertEquals("二零二六年八月十二日上午八点零五分", spoken("2026年08月12日上午08:05"));
        assertEquals("二零二六年十二月三十一日十八点整", spoken("2026-12-31 18:00"));
        assertEquals("二零二五至二零二六年度", spoken("2025—2026年度"));
        assertEquals("二零二四年一月一日", spoken("二〇二四年1月1日"));
        assertEquals("八点十五分零五秒", spoken("8:15:05"));
    }

    @Test public void groupedNumbers() {
        assertEquals("零点零五亿", spoken("0.05亿"));
        assertEquals("一万零三十元", spoken("10,030元"));
        assertEquals("十五亿零一万零一十", spoken("1,500,010,010"));
        assertEquals("一亿零一万零一", spoken("100010001"));
        assertEquals("十一万亿", spoken("11000000000000"));
        assertEquals("热线一三八零零一三八零零零", spoken("热线13800138000"));
    }

    @Test public void unitsAndPercentages() {
        assertEquals("上涨百分之三点一五", spoken("上涨３．１５％"));
        assertEquals("负三至十摄氏度", spoken("-3~10℃"));
        assertEquals("千分之二点五", spoken("2.5‰"));
        assertEquals("六十公里每小时", spoken("60 km/h"));
        assertEquals("二十平方公里", spoken("20 km²"));
        assertEquals("五千克", spoken("5kg"));
        assertEquals("三比二", spoken("3:2"));
        assertEquals("一千瓦时", spoken("1kWh"));
    }

    @Test public void acronymsAndNoUrls() {
        assertEquals("国内生产总值同比增长百分之五", spoken("GDP同比增长5%"));
        assertEquals("人工智能应用程序", spoken("AI APP"));
        assertEquals("新闻来源", spoken("新闻来源 https://example.org/news?id=34"));
        assertEquals("吉二十", spoken("G20"));
    }

    @Test public void preservesNewsTextWhenSplitting() {
        String part = "记者从当地有关部门了解到，湖畔公园新建的无障碍步道今天正式开放。";
        StringBuilder text = new StringBuilder(part);
        for (int i = 0; i < 13; ++i) text.append("湖边有一排新栽的柳树");
        text.append("。最后一句。");
        List<String> split = SpeechText.split(text.toString());
        assertEquals("记者从当地有关部门了解到，", split.get(0));
        assertEquals("最后一句。", split.get(split.size()-1));
        for (String phrase : split) {
            assertTrue(phrase.length() <= 35);
            assertTrue(phrase.matches(".*[\\u4e00-\\u9fff].*[，。？！]"));
        }
        assertEquals(text.toString().replaceAll("[。，]", ""), spoken(text.toString()));
    }

    @Test public void headlinesAndServiceNumbers() {
        assertEquals("二零一零至二零二六", spoken("2010-2026"));
        assertEquals("和谐使命二零一零", spoken("和谐使命-2010"));
        assertEquals("艾弗十六维", spoken("F-16V"));
        assertEquals("一二三六七服务热线", spoken("12367服务热线"));
        assertEquals("一万二千三百六十七人", spoken("12367人"));
        assertEquals("亚太经合组织会议", spoken("APEC会议"));
    }

    @Test public void skipsPunctuationAndEmptyStrings() {
        assertTrue(SpeechText.split(null).isEmpty());
        assertTrue(SpeechText.split("").isEmpty());
        assertTrue(SpeechText.split("，。！\n😀❄").isEmpty());
        assertEquals("听新闻", spoken("《听新闻》"));
    }
}
