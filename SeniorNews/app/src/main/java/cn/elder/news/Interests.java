package cn.elder.news;

import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Function;
import org.json.JSONArray;
import org.json.JSONException;

/** Local-only ranking. The candidate set and all policy decisions belong to the caller. */
final class Interests {
    static final int SKIP=-1, PREVIOUS=1, AUTO=2, LIGHT=2, ENGAGED=4, FINISHED=6, SAVED=6;
    static final long READ_MS=8000;
    private static final int LIMIT=120, SKIP_LIMIT=32, SKIP_RESERVE=8;
    private static final long DAY=86400000L;
    // Append new topics at the end: these bits are persisted, not their labels or the input text.
    private static final String[][] TOPICS={
        {"足球","篮球","排球","网球","乒乓","羽毛球","国足","比赛","联赛","冠军","夺冠","奥运","运动员","女足","男足","世界杯","中超","体育","决赛","马拉松","球迷","游泳"},
        {"美食","菜谱","家常菜","下厨","做饭","小吃","包子","面条","厨房","炖","饺子","烹饪","早餐","餐桌","年夜饭","蒸鱼","炒菜","烘焙"},
        {"乡村","农村","村民","农民","种植","养殖","农田","春耕","丰收","庄稼","农家","麦收","粮食","农产品","蔬菜","果园","水稻","三农","返乡","大棚"},
        {"旅游","旅行","景区","景点","风光","风景","游客","文旅","古镇","自驾","打卡","赏花","度假","雪景","山水","美景","古城","公园","徒步"},
        {"邻里","社区","街坊","小区","市民","居民","物业","街道","志愿者","好人","暖心","帮助","救人","走失","寻亲","便民","民生","善举","老人","大爷","大妈"},
        {"退休","养老金","养老","医保","社保","补贴","老年","银发","低保","报销","敬老","适老"},
        {"医生","健康","医院","保健","医学","养生","就诊","疾病","睡眠","血压","血糖","营养","患者","疫苗","药品","医疗","流感","急救","健身","锻炼","太极"},
        {"历史","考古","博物馆","文物","古代","遗址","故宫","王朝","古迹","抗战","年代","老照片","回忆","往事","红军","朝代","长征"},
        {"戏曲","京剧","越剧","豫剧","黄梅戏","演出","演唱","民歌","歌手","文艺","舞蹈","广场舞","音乐","合唱","相声","小品","二胡","戏迷","歌声","春晚"},
        {"影视","演员","导演","电影","电视剧","剧组","影院","综艺","明星","新剧","票房","主演","短剧"},
        {"文化","读书","阅读","书法","绘画","诗词","文学","非遗","民俗","传统","手艺","手工","剪纸","摄影","艺术","展览","收藏","书画"},
        {"天气","气温","气象","降温","降雨","寒潮","暴雨","暴雪","台风","高温","降雪","天气预报","气候","冷空气"},
        {"自然","动物","大熊猫","野生","生态","候鸟","森林","宠物","小猫","小狗","鹦鹉","钓鱼","养花","盆栽","花草","园艺","植物","观鸟","鱼塘"},
        {"孩子","父母","儿女","母亲","父亲","夫妻","家庭","家人","爷爷","奶奶","孙子","孙女","亲情","婚姻","婚礼","妈妈","爸爸","兄弟","姐妹","团聚"},
        {"学校","校园","教育","学生","老师","教师","大学","小学","中学","高考","中考","开学","招生","幼儿园","毕业"},
        {"科学","科技","航天","卫星","太空","火箭","探月","空间站","机器人","手机","人工智能","芯片","互联网","数字化","研发","天文","电脑","北斗"},
        {"国际","外交","全球","联合国","欧洲","美国","日本","俄罗斯","中东","韩国","总统","总理","外长","海外","英国","德国","法国","乌克兰","印度","非洲","东盟"},
        {"军事","军人","解放军","部队","海军","空军","军舰","航母","导弹","老兵","军演","战机","战士","退伍","国防","边防","练兵"},
        {"经济","金融","银行","存款","利率","股市","股价","财政","金价","物价","人民币","消费","企业","就业","工资","外贸","产业","房价","楼市","市场监管"},
        {"汽车","车主","新能源车","驾驶","电动车","新车","油价","电动汽车","二手车","充电桩","轿车","车展"},
        {"交通","公交","高铁","地铁","铁路","航班","出行","火车","高速","乘客","客运","航线","通车","机场","大桥","隧道","春运","道路"},
        {"公安","警方","反诈","诈骗","法院","民警","判决","案件","法律","法治","纠纷","消防","救援","安全","事故","辟谣"},
        {"生活","家居","装修","妙招","清洗","清洁","收纳","家具","家电","阳台","修理","维修","供暖","供水","供电","水电","超市","菜市场","穿搭"},
        {"赶集","集市","市集","街巷","老街","早市","夜市","商户","小摊","老字号","庙会","大集","早茶"},
        {"赶海","捕鱼","采摘","山村","乡亲","家乡","村里","新农人","老家","田间","大集","菜园","养蜂","秋收"},
        {"旧物","修复","匠人","木工","裁缝","编织","织毛衣","钩针","绣花","手艺人","老物件","老行当"},
        {"家常饭","家常味","腌菜","年糕","馒头","面食","馄饨","煲汤","烧菜","厨房","菜谱","地方菜","老味道"},
        {"花卉","兰花","月季","多肉","盆景","花园","花鸟","鱼缸","栽培","垂钓","观赏鱼"},
        {"象棋","围棋","棋牌","健步走","合唱团","老年大学","戏曲","曲艺","评书","秦腔","京韵","秧歌","评弹"},
        {"身边事","邻居","街坊","街头","邻里","乡音","老乡","见义勇为","老城区","村民","百姓故事","志愿服务"},
        {"县志","文史","地方志","老建筑","旧址","老照片","老城","古村","岁月","老厂","古街","老城墙","故居"}
    };
    static long topics(String title){
        long bits=0;
        for(int i=0;i<TOPICS.length;i++)for(String word:TOPICS[i]){
            if(title.contains(word)){bits|=1L<<i;break;}
        }
        return bits;
    }
    private static String id(String value){
        return UUID.nameUUIDFromBytes(value.getBytes(StandardCharsets.UTF_8)).toString();
    }
    private static String author(Story s){
        if(!s.authorId.isEmpty())return id(s.authorId);
        if(s.url.startsWith("https://www.toutiao.com/")){
            String uid=Headlines.DESKS.get(s.source);
            if(uid==null)uid=Clips.DESKS.get(s.source);
            if(uid!=null)return id(uid);
        }
        return "";
    }
    private static final class Signal{
        final String author;
        final long bits,when;
        final int strength;
        Signal(String a,long b,long t,int w){author=a;bits=b;when=t;strength=w;}
    }
    private final Map<String,Signal> records=new LinkedHashMap<>();
    private final long now;
    Interests(String encoded,long now){
        this.now=now;
        try{
            JSONArray data=new JSONArray(encoded);
            for(int i=Math.max(0,data.length()-LIMIT);i<data.length();i++){
                JSONArray row=data.optJSONArray(i);
                if(row==null)continue;
                long t=row.optLong(3,0);
                int w=row.optInt(4,0);
                String key=row.optString(0,""),a=row.optString(1,"");
                if(t<=now-30*DAY||t>now||key.length()!=36||(!a.isEmpty()&&a.length()!=36)
                        ||(w==SKIP?t<=now-7*DAY:w<1||w>SAVED))continue;
                records.put(key,new Signal(a,row.optLong(2,0),t,w));
            }
        }catch(JSONException ignored){/* Corrupt local state starts empty. */}
    }
    String encode(){
        JSONArray data=new JSONArray();
        for(Map.Entry<String,Signal> entry:records.entrySet()){
            Signal e=entry.getValue();
            data.put(new JSONArray().put(entry.getKey()).put(e.author).put(e.bits).put(e.when).put(e.strength));
        }
        return data.toString();
    }
    void add(Story s,int strength){
        if(strength!=SKIP&&(strength<1||strength>SAVED))return;
        String key=id(s.url);
        Signal old=records.get(key);
        // A re-open or skip cannot renew an older, stronger preference.
        if(old!=null&&strength<=old.strength)return;
        if(strength==SKIP){
            int skipped=0;
            String oldest=null;
            for(Map.Entry<String,Signal> e:records.entrySet()){
                if(e.getValue().strength!=SKIP)continue;
                if(oldest==null)oldest=e.getKey();
                skipped++;
            }
            // Keep accepting feedback even with 120 positive records. At capacity,
            // a burst may displace at most eight old positives, then only other skips.
            if(skipped>=SKIP_LIMIT||(records.size()>=LIMIT&&skipped>=SKIP_RESERVE))
                records.remove(oldest);
        }
        records.remove(key);
        records.put(key,new Signal(author(s),topics(s.title),now,strength));
        if(records.size()>LIMIT)records.remove(records.keySet().iterator().next());
    }
    private static final class Candidate<T>{
        final T item;final String author;final double score;
        Candidate(T item,String author,double score){this.item=item;this.author=author;this.score=score;}
    }
    <T> List<T> rank(List<T> input,Function<T,Story> story){
        if(input.size()<2||records.isEmpty())return new ArrayList<>(input);
        double[] scores=new double[TOPICS.length],skips=new double[TOPICS.length];
        Map<String,Double> authors=new HashMap<>(),skippedAuthors=new HashMap<>();
        for(Signal e:records.values()){
            boolean skip=e.strength==SKIP;
            double value=Math.abs(e.strength)*Math.pow(0.5,(now-e.when)/((skip?2.0:7.0)*DAY));
            Map<String,Double> byAuthor=skip?skippedAuthors:authors;
            if(!e.author.isEmpty())byAuthor.put(e.author,byAuthor.getOrDefault(e.author,0.0)+value);
            double[] byTopic=skip?skips:scores;
            for(int i=0;i<scores.length;i++)if((e.bits&(1L<<i))!=0)byTopic[i]+=value;
        }
        List<Candidate<T>> fresh=new ArrayList<>();
        List<T> seen=new ArrayList<>();
        boolean match=false;
        for(T item:input){
            Story s=story.apply(item);
            if(records.containsKey(id(s.url))){seen.add(item);continue;}
            String a=author(s);
            long bits=topics(s.title);
            double best=0,avoid=0;
            for(int i=0;i<scores.length;i++)if((bits&(1L<<i))!=0){
                best=Math.max(best,scores[i]);
                avoid=Math.max(avoid,skips[i]);
            }
            // A weak, bounded penalty. One positive engagement outweighs many skips.
            double penalty=Math.min(0.85,0.22*avoid+0.12*skippedAuthors.getOrDefault(a,0.0));
            double score=Math.log1p(best)+0.5*Math.log1p(authors.getOrDefault(a,0.0))-penalty;
            fresh.add(new Candidate<>(item,a,score));
            if(score!=0)match=true;
        }
        List<T> out=new ArrayList<>();
        if(match)fresh.sort((x,y)->Double.compare(y.score,x.score));
        // Keep a discovery slot in every four, where possible. Preserve provider order on ties.
        String last="";
        while(!fresh.isEmpty()){
            int pick=0;
            if(match&&out.size()%4==3){
                for(int i=0;i<fresh.size();i++)if(fresh.get(i).score==0){pick=i;break;}
            }
            if(match&&!last.isEmpty()&&fresh.get(pick).author.equals(last)){
                for(int i=pick+1;i<fresh.size();i++){
                    if(fresh.get(i).score<0&&fresh.get(pick).score>=0)break;
                    if(!fresh.get(i).author.equals(last)){pick=i;break;}
                }
            }
            Candidate<T> c=fresh.remove(pick);
            out.add(c.item);last=c.author;
        }
        out.addAll(seen);
        return out;
    }
}
