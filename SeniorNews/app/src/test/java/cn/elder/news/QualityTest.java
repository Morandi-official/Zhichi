package cn.elder.news;

import org.junit.Test;
import static org.junit.Assert.*;

public class QualityTest {
    private static void reject(String... titles) {
        for (String title : titles) assertTrue(title, Quality.blockTitle(title));
    }

    private static void keep(String... titles) {
        for (String title : titles) assertFalse(title, Quality.blockTitle(title));
    }

    @Test public void filtersCoercionAndCuriosityGaps() {
        reject("震惊！全网炸锅，赶紧转给身边的人", "刚刚出大事了！速看！",
                "不看后悔一辈子，明天就要删掉", "这条消息，９９％ 的人都不知道",
                "重磅！养老金要大变天，老人必看", "万万没想到，最后一条亮了",
                "天大的秘密，转发保平安", "双腿出现这4个症状可能是心梗找上门",
                "这件事引发全民热议，结局你绝对想不到", "一条视频刷爆朋友圈");
    }

    @Test public void suppressesRumoursShockAndMarketPressure() {
        reject("金价巨震 各地黄金市场卖爆了", "2027年元旦将冷冷冷冷开场",
                "男子厕所剁雪被邻居误以为分尸", "网传养老金即将停止发放",
                "A股反弹蓄势待发，最后抄底机会", "热门股即将暴涨，赶快买入",
                "血腥画面，胆小勿入", "一条小道消息让所有退休人员彻夜难眠");
        keep("官方回应网传养老金停止发放：不属实", "黄金价格本月累计涨幅为2.5%",
                "警方回应网传案件告破", "识谣课堂：辟谣宣传活动走进社区");
    }

    @Test public void screenFearHooksWithoutHidingOrdinaryReporting(){
        reject("一旦战争爆发，中国实力有多强？美专家评价：简直让人出乎意料",
                "一旦战争爆发，敌方核弹轰炸三峡大坝，中国将面临怎样的后果呢？",
                "一路走好！离元旦仅剩最后几天，3位人物接连离世，有位是意外");
        keep("一旦战争爆发，海外公民如何联系使领馆",
                "假如战争爆发能撑多久？网传数据系谣言",
                "事故造成三名村民身亡，救援仍在进行",
                "一路走好，社区居民送别老校长",
                "三位老人先后去世，百年老店如何延续传统手艺");
    }

    @Test public void filtersMiracleCuresAndConcealedClaims() {
        reject("包·治 百\u200b病，这个祖传秘方别错过", "每天吃一勺，三天根治糖尿病",
                "高血压的克星终于来了", "医生绝不告诉你的秘方", "只需一招就能清除血管垃圾",
                "不用吃药，喝这个就能降血压", "常吃一种食物，癌症绕道走",
                "中药胶囊零副作用，七天见效", "三高全消，睡前多喝一杯水",
                "专家说：神药让您返老还童", "百病全消！只需喝它");
    }

    @Test public void filtersSpeculativePromises() {
        reject("炒股稳赚不赔，私信我领取资料", "投 资 🪙 零 风 险，收 益 翻 倍！",
                "在家躺赚养老金，每月过万", "只需登记，即可领取养老金",
                "股票买入必涨，大师带你炒股", "保本高收益，老师在线带单",
                "动动手就能日赚500元", "股神揭秘三天本金翻倍", "不是骗局：稳赚不赔，速来",
                "理财保证收益，名额有限", "抓住内幕牛股，错过就晚了");
    }

    @Test public void filtersIncitingGroupHostility() {
        reject("年轻人全是废物，都给我滚出去", "外地人都是骗子，快把他们赶出去",
                "男人没一个好东西", "女人天生都是垃圾", "不转发就是汉奸",
                "快去网暴他，大家一起人肉搜索", "一席话让对手集体破防",
                "农村人全是寄生虫", "这些人都该死", "不抵制就是不爱国");
    }

    @Test public void preservesPlainReportingAndDebunks() {
        keep("中国科研团队提炼出抗癌核药关键原料", "北京公布最新养老金调整方案",
                "我国自行研制新药进入临床试验", "健康提示：远离三高，从改变生活方式开始",
                "寿命长短与喝酒有很大关系吗", "高血压患者如何科学用药？",
                "吃大蒜能根治癌症？专家辟谣", "这些给老人推销的神药都是骗局",
                "误区解读：吃保健品不能治愈糖尿病", "医生提醒：没有包治百病的药物",
                "警方提醒：警惕高息理财、稳赚不赔的投资陷阱", "保本高收益？小心有诈",
                "反诈民警揭秘投资骗局", "证监会通报一起内幕交易案件",
                "全国股市收盘，创业板指上涨2.8%", "中国新闻网：年轻人都可以参与社区志愿服务",
                "老人都是好人吗？谈代际之间的相互信任", "反对网暴，严禁发动人肉搜索",
                "媒体：师生矛盾的规则失衡该正视了", "男子胸痛倒地，旁边一屋子医生",
                "气象台发布暴雨红色预警，请立即转移", "单抗类药物可用于治疗癌症",
                "中方强烈谴责美对古巴动武", "没有任何科学依据表明保健品能治愈糖尿病",
                "警方查处“保本保息”传销组织", "多家上市公司营业收入翻倍",
                "震惊全国的案件有了新进展，警方通报", "这条健康建议不科学，千万别信所谓神药",
                "警方回应网传案件告破的消息", "今年的农产品出口贸易再上新台阶");
    }

    @Test public void checksArticleIndependentlyFromTitle() {
        String neutral = "社区开展健康与理财讲座";
        assertTrue(Quality.blockArticle(neutral, "活动现场有很多居民。\n喝这款茶可以根治高血压。"));
        assertTrue(Quality.blockArticle(neutral, "现场赠送小礼物。加我微信，获得保 本 高 收 益。"));
        assertTrue(Quality.blockArticle(neutral, "本期讲述如何相处。\n大家一起网暴他！"));
        assertTrue(Quality.blockArticle("不看后悔终生", "居民们围坐在一起。"));
        assertFalse(Quality.blockArticle(neutral, "警方提醒：声称“稳赚不赔”的理财广告不可信。"));
        assertFalse(Quality.blockArticle("公安机关发布反诈提醒", "团伙诱导居民买入，承诺七天本金翻倍。"));
        assertFalse(Quality.blockArticle("医生介绍血糖管理方法", "目前尚无科学证据证明偏方能治愈糖尿病。"));
        assertFalse(Quality.blockArticle("辟谣：偏方能治愈糖尿病？", "网络上流传着一种说法，声称吃它根治糖尿病。"));
        assertTrue(Quality.blockArticle("辟谣专题", "加我微信，领取本周稳赚不赔的理财方案。"));
        assertTrue(Quality.blockArticle(neutral, "前文讨论如何辟谣。" +
                "这里有很多正常的文字用于隔开前后不同话题，在介绍社区各项活动的同时也吸引了不少居民前来参与。" +
                "加我微信，领取本周稳赚不赔的理财方案。"));
        assertFalse(Quality.blockArticle(neutral, "医生建议保持作息规律，按医嘱服药。"));
    }

    @Test public void longAndEmptyInput() {
        assertFalse(Quality.blockTitle(null));
        assertFalse(Quality.blockArticle(null, ""));
        StringBuilder body = new StringBuilder();
        for(int i=0;i<12000;i++) body.append('一');
        assertFalse(Quality.blockArticle("规范性文件", body.toString()));
        assertTrue(Quality.blockArticle("规范性文件", body.append("一天根治糖尿病。").toString()));
    }
}
