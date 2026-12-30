package cn.elder.news;

import java.text.BreakIterator;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** News text → short Mandarin phrases. This affects synthesis only, never the displayed article. */
final class SpeechText {
    private static final String DIGITS = "零一二三四五六七八九";
    private static final String[] UNITS = {"", "十", "百", "千"};
    private static final String[] GROUPS = {"", "万", "亿", "万亿"};
    private static final String[] ALPHABET = {
        "诶","比","西","迪","伊","艾弗","吉","艾尺","艾","杰","凯","艾勒","艾姆",
        "恩","欧","皮","丘","阿尔","艾斯","提","优","维","达不溜","艾克斯","歪","贼德"
    };
    private static final Pattern DATE = Pattern.compile(
            "(?<![0-9])([12][0-9]{3})[-./](0?[1-9]|1[012])[-./](0?[1-9]|[12][0-9]|3[01])(?![0-9])");
    private static final Pattern YEAR_RANGE = Pattern.compile(
            "(?<![0-9])((?:19|20)[0-9]{2}) *[-—~–至] *((?:19|20)[0-9]{2})(?![0-9])");
    private static final Pattern YEAR = Pattern.compile("(?<![0-9])[12][0-9]{3}(?=年)");
    private static final Pattern EVENT_YEAR = Pattern.compile("(?<=[\\u4e00-\\u9fff])-(20[0-9]{2})(?![0-9年])");
    private static final Pattern TIME = Pattern.compile(
            "(?<![0-9])([01]?[0-9]|2[0-3]):([0-5][0-9])(?::([0-5][0-9]))?(?![0-9])");
    private static final Pattern TOKEN = Pattern.compile(
            "-?[0-9]+(?:\\.[0-9]+)?[%‰]?|[a-zA-Z]+");
    private static final Pattern GROUPED = Pattern.compile(
            "(?<![0-9])[0-9]{1,3}(?:,[0-9]{3})++(?![0-9])");
    private static final Pattern UNIT = Pattern.compile(
            "(?i)(?<=[0-9]) *(km/h|m/s|km2|m2|km|mm|cm|kg|ml|mg|mw|kw|kwh|hz|g|m|l)(?![a-z])");
    private static final Pattern PHONE = Pattern.compile("(?<![0-9])1[3-9][0-9]{9}(?![0-9])");
    private static final Pattern HOTLINE = Pattern.compile(
            "(?<![0-9])(?:1[012][0-9]{1,3}|[0-9]{5,11})(?=服务|热线|电话|专线|咨询|报警|急救|求助|投诉)");
    private static final Pattern MONTH_DAY = Pattern.compile("(?<![0-9])0([1-9])(?=[月日号])");
    private static final String STOPS = "。！？";
    private static final String PAUSES = "，、；：";

    private SpeechText() {}

    private interface Replacement { String value(Matcher match); }

    private static String replace(String text, Pattern pattern, Replacement replacement) {
        Matcher m = pattern.matcher(text);
        StringBuffer b = new StringBuffer();
        while (m.find()) m.appendReplacement(b, Matcher.quoteReplacement(replacement.value(m)));
        return m.appendTail(b).toString();
    }

    private static String digits(String s) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); ++i) b.append(DIGITS.charAt(s.charAt(i) - '0'));
        return b.toString();
    }

    /** Group by four digits and carry zero across empty or partially filled groups. */
    private static String integer(String s) {
        if (s.equals("0")) return "零";
        if (s.startsWith("0") || s.length() > 16) return digits(s);
        StringBuilder b = new StringBuilder();
        boolean zero = false, hasGroup = false;
        for (int i = 0; i < s.length(); ++i) {
            int n = s.charAt(i) - '0';
            int remaining = s.length() - i - 1;
            int place = remaining % 4;
            if (n == 0) {
                zero = true;
            } else {
                if (zero) b.append('零');
                if (place != 1 || n != 1 || b.length() > 0) b.append(DIGITS.charAt(n));
                b.append(UNITS[place]);
                zero = false;
                hasGroup = true;
            }
            if (place == 0 && hasGroup) {
                b.append(GROUPS[remaining / 4]);
                hasGroup = false;
            }
        }
        return b.toString();
    }

    private static String number(String raw) {
        String sign = raw.startsWith("-") ? "负" : "";
        String unit = raw.endsWith("%") ? "百分之" : raw.endsWith("‰") ? "千分之" : "";
        String n = raw.substring(sign.isEmpty() ? 0 : 1, raw.length() - (unit.isEmpty() ? 0 : 1));
        int point = n.indexOf('.');
        return sign + unit + (point < 0 ? integer(n)
                : integer(n.substring(0, point)) + "点" + digits(n.substring(point + 1)));
    }

    private static String unit(String s) {
        if (s.equals("G")) return "吉"; // e.g. 5G
        switch (s.toLowerCase(Locale.ROOT)) {
            case "km/h": return "公里每小时";
            case "m/s": return "米每秒";
            case "km2": return "平方公里";
            case "m2": return "平方米";
            case "km": return "公里";
            case "m": return "米";
            case "cm": return "厘米";
            case "mm": return "毫米";
            case "kg": return "千克";
            case "g": return "克";
            case "mg": return "毫克";
            case "ml": return "毫升";
            case "l": return "升";
            case "mw": return "兆瓦";
            case "kw": return "千瓦";
            case "kwh": return "千瓦时";
            case "hz": return "赫兹";
            default: return s;
        }
    }

    private static String letters(String s) {
        s = s.toUpperCase(Locale.ROOT);
        switch (s) {
            case "AI": return "人工智能";
            case "GDP": return "国内生产总值";
            case "CPI": return "居民消费价格指数";
            case "APP": return "应用程序";
            case "CCTV": return "央视";
            case "NBA": return "美职篮";
            case "APEC": return "亚太经合组织";
            case "BGM": return "背景音乐";
            case "OA": return "办公自动化";
            case "ERP": return "企业资源计划";
            case "WIFI": return "无线网络";
            case "USD": return "美元";
            case "RMB": return "人民币";
            case "WHO": return "世界卫生组织";
            default:
                StringBuilder b = new StringBuilder();
                for (int i = 0; i < s.length(); ++i) b.append(ALPHABET[s.charAt(i) - 'A']);
                return b.toString();
        }
    }

    private static String normalize(String text) {
        String s = Normalizer.normalize(text, Normalizer.Form.NFKC)
                .replace('〇','零').replace("°C", "摄氏度").replace("°F","华氏度")
                .replace("°","度").replace("¥","人民币").replace("$","美元")
                .replaceAll("(?i)https?://[a-z0-9/._?=&#%:+-]+", "")
                .replaceAll("(?i)wi-fi", "无线网络")
                .replaceAll("([0-9]) +([%‰])", "$1$2")
                .replaceAll("([0-9]) *([年月日号])", "$1$2");
        s = replace(s, DATE, m -> digits(m.group(1)) + "年" + integer(m.group(2).replaceFirst("^0", ""))
                + "月" + integer(m.group(3).replaceFirst("^0", "")) + "日");
        s = replace(s, YEAR_RANGE, m -> digits(m.group(1)) + "至" + digits(m.group(2)));
        s = replace(s, EVENT_YEAR, m -> digits(m.group(1)));
        s = replace(s, YEAR, m -> digits(m.group()));
        s = replace(s, TIME, m -> integer(Integer.toString(Integer.parseInt(m.group(1)))) + "点"
                + (m.group(2).equals("00") && m.group(3) == null ? "整" : integer(m.group(2)) + "分")
                + (m.group(3) == null ? "" : integer(m.group(3)) + "秒"));
        s = replace(s, GROUPED, m -> m.group().replace(",", ""));
        s = replace(s, PHONE, m -> digits(m.group()));
        s = replace(s, HOTLINE, m -> digits(m.group()));
        s = replace(s, MONTH_DAY, m -> integer(m.group(1)));
        s = replace(s, UNIT, m -> unit(m.group(1)));
        s = s.replaceAll("([0-9%‰年零一二三四五六七八九]) *[-—~–] *(?=[0-9零一二三四五六七八九])", "$1至")
                .replaceAll("(?<=[a-zA-Z])-(?=[0-9])", "")
                .replaceAll("(?<=[0-9]):(?=[0-9])", "比").replace('−','-');
        s = replace(s, TOKEN, m -> Character.isLetter(m.group().charAt(0)) ? letters(m.group()) : number(m.group()));
        return s.replaceAll("[\\r\\n]+", "。").replaceAll("[，,、；;：:()【】—…]+", "，")
                .replace('.', '。').replace('?', '？').replace('!', '！')
                .replaceAll("[^\\u4e00-\\u9fff，。！？]", "")
                .replaceAll("，*([。！？])[，。！？]*", "$1")
                .replaceAll("，+", "，").replaceAll("^[，。！？]+", "");
    }

    private static boolean isPunctuation(char c) {
        return STOPS.indexOf(c) >= 0 || PAUSES.indexOf(c) >= 0;
    }

    /** Preserve natural stops; prefer commas to arbitrary breaks in long sentences. */
    static List<String> split(String text) {
        List<String> parts = new ArrayList<>();
        if (text == null || text.trim().isEmpty()) return parts;
        String s = normalize(text);
        // Android ICU can suggest word boundaries even for unspaced Chinese.
        BreakIterator words = BreakIterator.getWordInstance(Locale.CHINA);
        words.setText(s);
        int begin = 0;
        while (begin < s.length()) {
            int limit = Math.min(s.length(), begin + (parts.isEmpty() ? 22 : 34));
            int end = limit, pause = -1;
            for (int i = begin; i < limit; ++i) {
                char c = s.charAt(i);
                if (STOPS.indexOf(c) >= 0) {
                    end = i + 1;
                    pause = -1;
                    break;
                }
                if (PAUSES.indexOf(c) >= 0 && i - begin >= 7) {
                    pause = i + 1;
                    if (parts.isEmpty()) {
                        end = pause;
                        break;
                    }
                }
            }
            if (pause > begin && end == limit && end < s.length()) end = pause;
            if (end == limit && limit < s.length() && !isPunctuation(s.charAt(end - 1))) {
                int target = limit;
                // Do not leave just one or two words dangling before the next stop.
                for (int n = limit; n < Math.min(s.length(), limit + 8); ++n) {
                    if (STOPS.indexOf(s.charAt(n)) >= 0) {
                        target = Math.min(target, n - 8);
                        break;
                    }
                }
                if (s.length() - limit < 8) target = Math.min(target, s.length() - 8);
                int boundary = words.preceding(target + 1);
                end = boundary >= begin + 10 ? boundary : target;
            }
            String part = s.substring(begin, end);
            if (!isPunctuation(part.charAt(part.length() - 1))) {
                part += end == s.length() ? "。" : "，";
            }
            parts.add(part);
            begin = end;
            while (begin < s.length() && isPunctuation(s.charAt(begin))) ++begin;
        }
        return parts;
    }
}
