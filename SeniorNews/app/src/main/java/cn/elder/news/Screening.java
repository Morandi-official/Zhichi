package cn.elder.news;

import java.text.Normalizer;
import java.util.*;
import java.util.regex.Pattern;

/** Personal exclusions never leave this phone. Each entry is a literal phrase. */
final class Screening {
    private final List<String> terms = new ArrayList<>();
    private static final Pattern SPACE = Pattern.compile("[\\s\\p{Z}\\p{Cf}]+");
    // Public information is more useful here than click rankings or celebrity gossip.
    private static final Pattern PRIORITY = Pattern.compile(
        "医保|社保|养老金|退休|就医|公交|交通|出行|铁路|气象|天气|降温|预警|春运|春晚|辟谣|通报|警方|公安部|反诈|提醒|新规|民生|通知|开放时间");
    private static final Pattern LOW = Pattern.compile(
        "^曝|^网曝|^疑似|^传闻|^据说|遭吐槽|被吐槽|遭嘲讽|惊魂|分尸|猎奇|疑似出轨|绯闻|私生活|当众开撕|怒怼|隔空互怼|掀骂战|吵翻天|惨不忍睹|劲爆|自曝|爆料|豪门恩怨|人设崩塌|即将暴涨|涨停在即|抄底机会");
    private static final Pattern REPEATED = Pattern.compile("([\\u3400-\\u9fff])\\1{2,}");

    Screening(String input) {
        for (String term : input.split("[,，、;；\\n\\r]+")) {
            String word = normalize(term);
            if (!word.isEmpty() && !terms.contains(word)) terms.add(word);
        }
    }
    private static String normalize(String text) {
        return SPACE.matcher(Normalizer.normalize(text, Normalizer.Form.NFKC)).replaceAll("").toLowerCase(Locale.ROOT);
    }
    boolean excludes(String text) {
        if (terms.isEmpty()) return false;
        String value = normalize(text);
        for (String term : terms) if (value.contains(term)) return true;
        return false;
    }
    static boolean unsuitable(String title) {
        return LOW.matcher(title).find() || REPEATED.matcher(title).find() || Quality.blockTitle(title);
    }
    static int rank(Story story) {
        return PRIORITY.matcher(story.title).find() ? 0 : 1;
    }
}
