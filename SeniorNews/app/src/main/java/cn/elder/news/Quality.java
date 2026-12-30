package cn.elder.news;

import java.text.Normalizer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Conservative-by-default reading filter, not a fact checker. No network calls, no
 * person, region or viewpoint blocklist. Tests apply equally to cache and fresh text.
 */
final class Quality {
    private Quality() {}

    // Headlines can be sensational even when an article is perfectly factual.
    // Avoid blocking plain questions, market statistics, public warnings and diagnoses.
    private static final Pattern BAIT = Pattern.compile(
            "震惊(?:全国|全球|全网|世界|所有人|十亿|[0-9]{1,3}亿)|惊天(?:大瓜|内幕|秘密|黑幕|真相)"
            + "|(?:全网|全国|世界|网友|大家|所有人|朋友圈|全场)(?:都|彻底|瞬间)?(?:炸锅|炸了|震惊|沸腾|吓傻|看傻|惊呆|疯传|刷屏|破防|泪崩)"
            + "|(?:刷爆|疯传|引爆|炸翻|传疯了).{0,4}(?:朋友圈|全网)|(?:集体|彻底|瞬间)破防"
            + "|(?:房主|房东|炒股|养老金).{0,10}发财|再放王炸|百听不厌|好到停不下来|完整版.{0,8}停不下来|没(?:人|有一个人)穿.{0,14}满大街|残酷现实.{0,20}(?:上演|体现)|伴侣交换|老夫少妻.{0,8}残酷现实|随随便便.{0,8}(?:灭掉|消灭|打趴)|不淡定了|如今还活着吗|露正脸变帅"
            + "|(?:网民|网友|全网|全场).{0,7}(?:看羡慕了|看呆了|看懵了|坐不住了|吓坏了|都慌了)|这位美女是谁|惊艳全场"
            + "|(?:叛徒|汉奸).{0,8}(?:最可怕|不得好死|下场)|(?:彻底|正在)走向衰亡|赤裸裸的侵略|今天.{1,5}明天.{1,6}后天.{1,6}就是"
            + "|(?:只剩|只穿).{0,4}(?:裆部|内衣|内裤)|瞬间爆衣|顶胯|魂都给勾走|极品.{0,5}没机会|这下.{1,16}开始失眠"
            + "|(?:一旦|假如|如果|倘若).{0,8}(?:战争爆发|爆发战争|开战|打起来).{0,35}(?:实力有多强|怎样的后果|什么后果|谁会赢|能撑多久|几天灭亡|能扛几天|谁先倒下|出乎意料)"
            + "|(?:一路走好|噩耗传来|接连噩耗|太突然了).{0,22}[2-9二两三四五六七八九十](?:位|名).{0,6}(?:接连|相继|先后)(?:离世|去世|身亡)"
            + "|(?:不看|错过|不转).{0,5}(?:后悔|吃亏|血亏|终身遗憾|不是中国人|就晚了)"
            + "|(?:赶紧|赶快|立刻|马上|速速|一定要|务必)(?:收藏|转发|转给|告诉家人|分享给)"
            + "|(?:紧急|马上|即将|随时|看完就|阅后即|分钟后|小时后)(?:删帖|被删|封号|删除|下架)"
            + "|(?:真相|结局|结果|答案|原因|最后一条|下一秒).{0,5}(?:惊人|没想到|想不到|万万|亮了|震惊|吓人|扎心|惊呆|不敢相信|让人意外)"
            + "|(?:万万没想到|你绝对想不到|看到最后|看完我|看完都|看完让|看完惊|看完吓|有图有真相|震碎三观|惊掉下巴|不敢公开的秘密)"
            + "|(?:9[0-9]%|百分之九十|九成|十个有九个|十人九个).{0,6}(?:不知道|没听过|做错|都错)"
            + "|(?:刚刚|震惊|重磅|大事不好|突发|紧急通知|速看).{0,12}(?:速看|疯传|必看|没想到|大事|大变天|出大事|不得了|出事了|瞒不住)"
            + "|绝密(?:消息|文件曝光)|(?:内幕|小道)消息|惊爆|惊呆|惊天大反转|爆炸性消息|天塌了|要变天了|瞒不住了|又出大事了"
            + "|(?:冷冷冷冷|热热热热|涨涨涨|跌跌跌|卖爆了|疯抢一空|网络疯传|网传|疯传内幕|被曝|据传|未经证实)"
            + "|(?:分尸|碎尸|肢解尸体|血肉模糊|血腥画面|胆小勿入|慎点|吓破胆|细思极恐|毛骨悚然|头皮发麻|令人窒息)"
            + "|(?:股市|金价|黄金|大盘|房价|股民|散户|养老金|退休金|油价|存款).{0,8}(?:巨震|血洗|崩盘在即|集体崩溃|彻底疯了|暴涨在即|深陷|血本无归|暴富机会|大变天)"
            + "|(?:抄底|上车|入市|加仓).{0,5}(?:最后机会|最后时机|最后一天|刻不容缓)|(?:最后|千载难逢的)(?:上车|抄底|入市|加仓)机会"
            + "|(?:反弹|暴涨|大涨|涨停)(?:蓄势待发|一触即发|指日可待)|(?:赶紧|马上|赶快)(?:清仓|卖房|抢购黄金|买入|提取存款)"
            + "|(?:这[0-9一二两三四五六七八九十]个|这几种).{0,6}(?:信号|症状|表现|异常).{0,10}(?:找上门|盯上你|离死不远|活不久)"
            + "|(?:非转不可|是中国人就|不转不是|转发积福|转发接福|不转倒霉|转发保平安|必看必转)");

    private static final String DISEASE =
            "(?:癌症?|肿瘤|三高|高血压|高血糖|糖尿病|冠心病|心脏病|脑梗|血栓|中风|关节炎|肝病|老年痴呆|白内障|慢性病|百病)";
    private static final Pattern HEALTH = Pattern.compile(
            "包治百病|治百病|百病全消|包治包好|药到病除|神医秘方|祖传(?:偏方|秘方)|返老还童|长生不老药"
            + "|(?:神药|神方|神水|神奇偏方|特效秘方|神奇疗法|神奇功效|救命秘方|排毒养颜秘方)"
            + "|(?:根治|包治|彻底治愈|治好|治愈|消灭|逆转|克星|永别).{0,5}" + DISEASE
            + "|" + DISEASE + ".{0,6}(?:彻底消失|不攻自破|全消|全好|克星|天敌|永不复发|除根|绕道走|不用吃药|断根)"
            + "|(?:每天吃|每天喝|常吃|多吃|多喝|吃一口|喝一杯|吃它|一招|偏方|秘方|食疗|不用吃药|不用打针|不吃药|不打针|不用去医院)"
            + ".{0,15}(?:治病|治好|治愈|根治|降血糖|降血压|降血脂|防癌|抗癌|消结节|消肿瘤|溶栓|通血管|清血管|排毒|长寿|延寿|年轻[0-9十]|多活|停药)"
            + "|(?:[0-9一二两三四五六七八九十]{1,4}(?:天|次|分钟|小时|粒|贴|个疗程)|祖传|100%|百分之百)"
            + ".{0,5}(?:根治|治好|治愈|见效|除根|药到病除|不复发)"
            + "|(?:清理|清除|清洗|排出|扫光|冲走|洗掉).{0,3}(?:血管垃圾|血液垃圾|血管毒素|血液毒素|宿便毒素)"
            + "|(?:医生|医院|药厂).{0,7}(?:绝不告诉|不愿公开|不会告诉|隐瞒的秘|不敢说|不让你知道)"
            + "|(?:药品|药物|中药|疗法|保健品|胶囊).{0,6}(?:零副作用|无任何副作用|绝无副作用|保证有效)");

    private static final Pattern MONEY = Pattern.compile(
            "稳赚不赔|稳赚不亏|稳赚包赔|只赚不赔|只涨不跌|躺着赚钱|躺着也能赚|躺赚|无脑赚|一夜暴富|财富自由密码"
            + "|(?:投资|理财|炒股|股票|基金|养老项目|养老金|数字货币|虚拟币).{0,10}(?:零风险|无风险|稳赚|必涨|必赚|保赚|保证盈利|保证收益|百分百盈利|翻[倍番])"
            + "|(?:零风险|无风险|低风险|保本|保底|稳赚|保赚|承诺|保证).{0,6}(?:高息|高收益|高回报|暴利|盈利|获利|年化[0-9]|月息[0-9]|日息[0-9]|收益翻倍)"
            + "|(?:保本保息|保本保收益|包赚不赔|稳赚翻倍|买入必涨|买到就赚|牛股推荐|涨停秘籍|内部牛股|内幕荐股|荐股群)"
            + "|(?:老师|大师|专家|导师|股神|加群|内部消息|跟我|跟着我).{0,8}(?:带单|带你赚|带你炒股|带你翻|荐股|发财|抓涨停|翻倍)"
            + "|(?:日赚|月赚|日入|轻松月入|在家月入|足不出户月入|每天赚|每月躺领).{0,4}(?:[0-9千百万元]|过万)"
            + "|(?:本金|存款|收益|资产|投资款|[0-9一三七十]{1,4}天).{0,5}(?:翻倍|翻番|翻[0-9一二三四五六七八九十]倍)"
            + "|(?:扫码|加群|登记|私信|转发|加微信|点击链接).{0,8}(?:领[取到]?(?:养老金|补贴|退休金|红包)|免费领钱|高额返现)");

    private static final Pattern HOSTILITY = Pattern.compile(
            "(?:男人|女人|男性|女性|老人|老年人|年轻人|外地人|本地人|[城乡]里人|农村人|穷人|富人|[群些地国省市]人|[0-9]0后)"
            + "(?:天生|根本|果然|全都|都|全|统统|一律|个个|没有一个|没一个|就是|都是|全是).{0,3}"
            + "(?:骗子|垃圾|废物|蛀虫|祸害|寄生虫|畜生|败类|毒瘤|人渣|蠢货|该死|该滚|不配|下贱)"
            + "|(?:男人|女人|年轻人|老年人|外地人|本地人|[群些地国省市]人)(?:没一个|没有一个|没个|都不是)(?:好人|好东西)"
            + "|(?:都|全|统统|一律|全部)(?:给我)?(?:滚出去|滚出中国|去死|赶尽杀绝|杀光|去网暴|去围攻)"
            + "|(?:全网|全民|大家|一起|号召|呼吁|发动|集体|都来|必须|快去|给我).{0,5}(?:人肉搜索|人肉他|人肉她|网暴|围攻|冲垮评论区|骂死|封杀|抵制所有|赶出去)"
            + "|(?:不支持|不转发|不抵制|不点赞|不转).{0,5}(?:就是汉奸|就是卖国|都是叛徒|不爱国|不是中国人)");

    // An explicit nearby correction takes precedence over a quoted claim. A mere
    // authority label ("专家说") and a generic disclaimer confer no exemption.
    private static final Pattern CORRECTION = Pattern.compile(
            "辟谣|谣言|不实(?:信息|消息|传言|说法)|纯属虚假|系虚假|系假消息|是假的|并不属实|并非事实|查无实据"
            + "|切勿相信|千万别信|不要轻信|勿轻信|别轻信|不要相信|莫轻信|不能相信|不可轻信|别上当|谨防上当|谨防受骗"
            + "|诈骗|骗局|骗术|反诈|涉嫌欺诈|诈骗分子|虚假宣传|非法集资|传销陷阱|投资陷阱|理财陷阱|虚假广告"
            + "|(?:警方|公安机关|监管部门|消协|药监局|证监会|官方)(?:发布)?(?:提醒|提示|预警|警告|通报|查处|揭露|披露|回应|澄清)"
            + "|小心有诈|不可信|不属实|不科学|无科学依据|勿信勿传|不信谣|不传谣"
            + "|(?:没有|尚无|缺乏|并无|无)(?:任何|科学|医学|充分|临床|可靠|确切){0,3}(?:依据|证据|根据)"
            + "|拒绝煽动|严禁煽动|抵制(?:仇恨|网暴|网络暴力|地域歧视)|反对(?:网暴|网络暴力|地域歧视|群体歧视)");
    private static final Pattern NEGATED = Pattern.compile(
            "(?:无法|不能|并不能|不可能|没有|并没有|不存在|并不存在|不能保证|不是|并非|切勿|不要|严禁|不可|禁止|不能靠|不可以|勿信|别信|小心|警惕|谨防|当心)$");
    private static final Pattern FALSE_CORRECTION = Pattern.compile(
            "(?:不是|绝非|并非|不是所谓的|不是什么|绝不是)(?:骗局|诈骗|谣言|虚假宣传|假消息)");
    private static final Pattern SELL = Pattern.compile(
            "(?:加我|加微信|扫码|私信我|联系我|加群|立即购买|马上下单|点击链接|赶紧抢购|转账给我)");

    static boolean blockTitle(String title) {
        return blocked(compact(title), true, false);
    }

    static boolean blockArticle(String title, String body) {
        String headline = compact(title);
        if (blocked(headline, true, false)) return true;
        boolean reporting = correction(headline);
        return blocked(compact(body), false, reporting);
    }

    private static boolean blocked(String s, boolean title, boolean reporting) {
        if (s.isEmpty()) return false;
        return (title && unsafe(BAIT, s, false)) || unsafe(HEALTH, s, reporting)
                || unsafe(MONEY, s, reporting) || unsafe(HOSTILITY, s, reporting);
    }

    private static boolean unsafe(Pattern rule, String s, boolean reporting) {
        Matcher m = rule.matcher(s);
        while (m.find()) {
            int from = Math.max(0, m.start() - 42);
            int to = Math.min(s.length(), m.end() + 42);
            String near = s.substring(from, to);
            if (FALSE_CORRECTION.matcher(near).find()) return true;
            if (NEGATED.matcher(s.substring(from, m.start())).find()) continue;
            if (correction(near)) continue;
            if (reporting && !SELL.matcher(near).find()) continue;
            return true;
        }
        return false;
    }

    private static boolean correction(String s) {
        return CORRECTION.matcher(s).find() && !FALSE_CORRECTION.matcher(s).find();
    }

    private static String compact(String s) {
        if (s == null || s.isEmpty()) return "";
        String n = Normalizer.normalize(s, Normalizer.Form.NFKC);
        StringBuilder b = new StringBuilder(n.length());
        for (int i = 0; i < n.length(); i++) {
            char c = n.charAt(i);
            if ((c >= '\u3400' && c <= '\u9fff') || (c >= '0' && c <= '9') || c == '%') b.append(c);
        }
        return b.toString();
    }
}
