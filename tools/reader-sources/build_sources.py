"""Build Legado 3.26 declarative sources using pinned GitHub data. Python 3.10+."""
from collections import Counter,defaultdict
from pathlib import Path
import json,re,hashlib,gzip,urllib.parse as url,urllib.request as req,sys
ROOT=Path(__file__).resolve().parent
PINS=json.loads((ROOT/'pinned.json').read_text())
CORE=('109','180','150')
ALL=(*CORE,'141','291')
REQUIRED={'ruleSearch':('bookList','name','bookUrl'),'ruleBookInfo':(),'ruleToc':('chapterList','chapterName','chapterUrl'),'ruleContent':('content',)}
OPTIONAL={'ruleSearch':('author','intro','kind','lastChapter','wordCount','coverUrl'),'ruleBookInfo':('name','author','intro','kind','lastChapter','wordCount','coverUrl','tocUrl','init'),'ruleToc':('nextTocUrl','isVolume','isVip','isPay','updateTime'),'ruleContent':('nextContentUrl','title')}
HOST=re.compile(r'(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,20}')
BAD_HOST=re.compile(r'(?:\.local|\.test|\.example|\.internal|\.localhost|\.invalid|\.onion|\.lan|\.corp|\.home|\.arpa|\.nip\.io|\.sslip\.io|\.localtest\.me|\.lvh\.me|\.pages\.dev|\.workers\.dev|\.github\.io|\.vercel\.app|\.ngrok\.io)$')
ADULT=re.compile(r'🔞|🌶|🍆|色情|色友|色欲|果露|肉色|腐文|腐书|鲤鱼乡|露露书|禁漫|萝莉|第二书包|十八书库|18书库|PO文学|第一版主|版主|寻欢|肉书|污书|禁文|小火车|盗文|成人|[Bb]anzhu|情色|黄书|皇叔|黄色|皇色|瑟瑟|涩涩|绅士|紳士|肉文|肉书|御书|御宅|肉宅|色文|污书|欲书|性事|淫|禁书|春色|福利|十八禁|18禁|18\+|海棠|桃色|辣文|龙腾|龙马|高H|特殊|[Rr]-?18|po[-_]?18|18po|18[rx]|hbook|yushuwu|yuzhai|roushu|rouzhai|porn|sex|erotic|seqing|haitang|adult|xvideos|xhamster|\.xxx|\.sex|\.porn|\.adult|黄站|禁忌|污污|羞涩|迷情|艳情|耽美肉|肉肉|狂野|爱爱',re.I)
INVALID=re.compile(r'失效|超时|不通过|修复|不可用|未完成|测试|废弃|报错|不可搜|图片正文|备用接口|漫画|有声|听书|视频|影视|音频|登录|登入|付费|破解|解锁|免[费]?VIP|去VIP|绕过|跳过验证|过验证|破防|备用网址|无法使用|验证码|失联|已停|失连|[撤停]用',re.I)
HAZARD=re.compile(r'(?i)(?:\b(?:javascript|vbscript|file|intent|content|data|ftp|ws|wss|blob|about):|http:|@(?:js|put|get)\s*:|<\s*/?\s*js\b|java\.|javax\.|\b(?:eval|fetch|load|require|ajax|function|import|while|send|XMLHttpRequest|setTimeout)\s*\(|webview|proxy\b|Authorization|user-agent|csrf|token|apikey|api_key|secret|passw|sess(?:ion)?id|bearer|cookie|\b(?:uid|auth|key|sig|sid|sign|appkey|access_key|hash)=[^{\s]|[a-f0-9]{24,}|[a-z0-9_-]{50,}|%0[ad]|%5c|%40|%7b|%7d|[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069])')
RISKY=re.compile(r'(?i)\b(?:login|logout|delete|purchase|register|reset|callback|install|remove|upload|subscribe|redirect|download|admin|billing|delete|pay|vip|checkout|oauth|bind|captcha|unlock|verify|subscribe)\b')
SCRIPT=re.compile(r'(?i)(?:<\s*/?\s*js\b|@js\s*:|java\.|eval\(|javascript:|webView|[\'"](?:js|bodyJs|webJs|dnsIp|serverID)[\'"]\s*:)')
JSON_VAR=re.compile(r'\{\{(?:\$\.[a-zA-Z][\w.]*|@json:[\w.]+)\}\}')
FORBIDDEN=('jsLib','loginUrl','loginUi','loginCheckJs','coverDecodeJs','eventListener','customButton')
BLOCK=set("nidedizhi1.com liyuxiangku.org tianmengwenku.info tmwk9.com jpxs123.cc jpxs123.top jpxs123.com aakkrr.com fu44.pw po5.net honeyhoneywedding.com seekchimp.com 890h.com mlshu.com maxreader.net".split())

def dump(obj):
    return json.dumps(obj,ensure_ascii=False,separators=(',',':'))

def load(i,path):
    info=PINS[i]
    f=ROOT/'cache'/(i+'-'+path.replace('/','-')+'.gz')
    if not f.exists():
        uri='https://raw.githubusercontent.com/{}/{}/{}'.format(info['repo'],info['commit'],url.quote(path))
        with req.urlopen(uri,timeout=120) as r:
            if url.urlsplit(r.url).hostname!='raw.githubusercontent.com':raise RuntimeError('Unexpected data origin')
            data=r.read(45000001)
        if hashlib.sha256(data).hexdigest()!=info['files'][path]:raise RuntimeError('Checksum mismatch')
    else:
        data=gzip.decompress(f.read_bytes())
        if hashlib.sha256(data).hexdigest()!=info['files'][path]:raise RuntimeError('Stale cache')
    return data.decode('utf-8-sig')

def host(u):
    try:return url.urlsplit(u).hostname or ''
    except ValueError:return ''

def domain(h):
    h=h.split('.')
    n=3 if len(h)>=3 and '.'.join(h[-2:]) in ('com.cn','net.cn','org.cn','com.tw','co.uk','co.jp','org.tw','com.hk') else 2
    return '.'.join(h[-n:])

def safeurl(u):
    if not u.startswith('https://') or re.search(r'[\s\\@"\'<>]',u) or HAZARD.search(u):return False
    h=host(u)
    return bool(HOST.fullmatch(h) and url.urlsplit(u).netloc.lower()==h and not BAD_HOST.search(h) and not ADULT.search(h) and len(h)<=110)

def request(s,base):
    if not isinstance(s,str) or not 1<=len(s)<=1400 or SCRIPT.search(s) or HAZARD.search(s):return
    s=re.sub(r'\{\{\s*(key|page)\s*}}',r'{{\1}}',s.strip())
    if '{{key}}' not in s or s.startswith('//'):return
    parts=re.split(r',\s*(?=\{(?!\{))',s,maxsplit=1)
    target=url.urljoin(base+'/',parts[0].strip())
    if re.search(r'\b(?:sign|sid|auth|login|user|uid|pass|pwd)=',target,re.I):return
    if not safeurl(target) or domain(host(target))!=domain(host(base)):return
    if '#' in target or '..' in target or re.search(r'[:\\/]{2}',target[8:]) or RISKY.search(url.unquote(target)[8:]):return
    opts={}
    if len(parts)==2:
        stmt=re.sub(r',\s*}',r'}',parts[1].replace("'",'"'))
        try:args=json.loads(stmt)
        except ValueError:return
        if not isinstance(args,dict) or set(args)-{'method','charset','body'}:return
        if not all(isinstance(v,str) for v in args.values()):return
        method=args.get('method','GET').upper()
        if method=='POST':
            body=args.get('body','').strip()
            if RISKY.search(url.unquote(body)) or re.search(r'\b(?:sign|sid|auth|login|user|uid|pass|pwd)=',body,re.I):return
            if not body or not re.fullmatch(r'[\w.\-%+&={}\[\]]+',body) or '{{key}}' not in body:return
            if not all(re.fullmatch(r'[\w.\-\[\]]{1,40}=[^=&]*',v) for v in body.strip('&').split('&')):return
            opts={'method':'POST','body':body}
        elif method!='GET' or args.get('body'):return
        charset=args.get('charset','').upper()
        if charset=='UTF8':charset='UTF-8'
        if charset not in ('','UTF-8','GBK','GB2312','GB18030','BIG5'):return
        if charset:opts['charset']=charset
    raw=target+opts.get('body','')
    if re.search(r'[{}\[\];\x60$()\\]',re.sub(r'\{\{(?:key|page)}}','',raw)):return
    return target+(','+dump(opts) if opts else '')

def rule(v,h,key):
    if not isinstance(v,str):return ''
    v=v.strip()
    if not 1<=len(v)<=1024 or SCRIPT.search(v) or HAZARD.search(v) or '<script' in v.lower():return ''
    rem=JSON_VAR.sub('',v)
    if '{{' in rem or '}}' in rem or re.search(r',[ \t]*[{}]|[\x00-\x1f\x60]|(?:^\s*[:;])|=>|@result|/\*.*\*/',rem):return ''
    for uri in re.findall(r'https://[a-zA-Z0-9._:@-]+',rem):
        if not safeurl(uri) or domain(host(uri))!=domain(h):return ''
    rem=re.sub(r'https://[a-zA-Z0-9._:@-]+','',rem)
    if '://' in rem or re.search(r'//(?:[A-Za-z0-9-]+\.)+[a-zA-Z]{2,}',rem):return ''
    if key.endswith('Url') and (RISKY.search(rem) or re.search(r'[,{}<>]',rem)):return ''
    if '##' in v and re.search('vip|script>',v.split('##',1)[1],re.I):v=v.split('##')[0]
    if len(v)>300 or re.search(r'\([^)]*[+*][^)]*\)[+*{]|\(\?[=!<]|\\[1-9]|\{\d{4,}|\.\*.*\.\*.*\.\*.*\.\*',v):
        v=v.split('##')[0] if not key.endswith('Url') else ''
    if not v or len(v)>300 or v.startswith('##'):return ''
    if key=='nextContentUrl' and ('下一章' in v or '下一节' in v):return ''
    return v

def name(s):
    s=s.split('#')[0].split('（优')[0].split('[无发现]')[0]
    s=re.sub(r'(?i)(?:https?://|www\.)\S+|[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+','',s)
    s=re.sub(r'[^a-zA-Z0-9\u3400-\u9fff·]+','',s)
    s=re.sub(r'^(?:正版|精品|推荐|优质|自用|小说源|书源|无发现|验证可用|校验可用|原创|官方|普通|备用)+','',s).strip('·')
    s=re.sub(r'^(?:出处源仓库|源社区出品)','',s)
    s=re.sub(r'(作者abyssesml|子魔法|幕惜|静白|辞晨|发现|com|jy|静白)$','',s)
    s=re.sub(r'(?<=[\u3400-\u9fff])[0-9]{1,3}$','',s)
    s=re.sub(r'(?<=阁)子$|(?<=客)子$|(?<=网)书$|(?<=吧)书$|(?<=网)小$|(?<=谷)小$|(?<=旗)阅$|(?<=党)阅$','',s)
    return s if 2<=len(s)<=20 and re.search(r'[\u3400-\u9fff]{2}',s) else ''

def normalize(r,bad):
    if not isinstance(r,dict) or r.get('bookSourceType',0)!=0 or r.get('enabled',True) is not True:return 'type/disabled'
    if any(r.get(k) for k in FORBIDDEN):return 'login/active'
    if any(not isinstance(r.get(k),dict) for k in REQUIRED):return 'missing rules'
    if any(r['ruleContent'].get(k) for k in ('sourceRegex','webJs','imageDecode','payAction')) or any(r['ruleToc'].get(k) for k in ('preUpdateJs','formatJs')):return 'active'
    ruletext=str([r[k] for k in REQUIRED]).lower()
    if any(x in ruletext for x in ('@js','<js','javascript:','java.','eval(')) or re.search(r'cookie|authorization|captcha|token|googlebot|baiduspider',str(r.get('header')),re.I):return 'js/credentials'
    raw=r.get('bookSourceUrl','').split('#')[0].strip().rstrip('/')
    if not safeurl(raw) or '?' in raw or url.urlsplit(raw).path:return 'address'
    h=host(raw)
    if domain(h) in bad:return 'ineligible domain'
    label=r.get('bookSourceName','')
    tags=label+' '+str(r.get('bookSourceGroup',''))
    if INVALID.search(tags) or ADULT.search(tags):return 'tags'
    title={'txt520.com':'TXT520小说','jnsxs.com':'吉内斯小说','biquge345.com':'顶点小说','17k.com':'17K小说网','zdic.net':'汉典古籍','jiugangbi.com':'旧钢笔','kakuyomu.jp':'Kakuyomu（日语）','alphapolis.co.jp':'AlphaPolis（日语）','xitongliu.cn':'系统流小说','truyenyy.pro':'TruyenYY（越语）','txt520.org':'TXT520小说','60xiaoshuo.org':'60小说网','dushu.com':'读书网','ihuaben.com':'话本小说','qishuxia.com':'奇书侠'}.get(domain(h),name(label))
    if not title:return 'name'
    target=request(r.get('searchUrl'),raw)
    if not target:return 'request'
    out={'bookSourceName':title,'bookSourceUrl':raw,'bookSourceType':0,'searchUrl':target,'enabledCookieJar':False,'enabledExplore':False}
    for section in REQUIRED:
        current=r[section]
        obj={}
        for k in REQUIRED[section]+OPTIONAL[section]:
            v=rule(current.get(k),h,k)
            if v:obj[k]=v
            elif k in REQUIRED[section] or (k in ('tocUrl','init','isVip','isPay') and current.get(k)):return 'selector '+k
        if section=='ruleBookInfo' and not obj:return 'details'
        out[section]=obj
    return out

def iscss(r):
    return not any(re.search(r'(?i)(?:@xpath:|@json:|\$[.\[]|^\s*[-+]?\s*/|//[^/]+/[^/]+/)',v.replace('https://','')) for k in REQUIRED for v in r[k].values())

def generate(core=False):
    dest=ROOT/('core' if core else 'bundle')
    dest.mkdir(exist_ok=True)
    inputs=CORE if core else ALL
    bad=set(BLOCK)
    checks=defaultdict(set)
    # Public reports only inform domain ranking. Never import any of their rules.
    for r in json.loads(load('203','data/report.json')):
        h=host(r.get('url',''))
        if r.get('adult'):bad.add(domain(h))
        checks[h].add(r.get('code'))
    for r in json.loads(load('57','sources/legado/main/working.json')):
        h=host(r.get('bookSourceUrl',''))
        if r.get('_adult_hit_reasons'):bad.add(domain(h))
        if r.get('_health',{}).get('status')=='valid':checks[h].add('VALID')
    totals=Counter()
    candidates=[]
    for i in inputs:
        for file in PINS[i]['files']:
            if file=='LICENSE':continue
            records=json.loads(load(i,file))
            totals['input']+=len(records)
            for row,r in enumerate(records):
                h=host(r.get('bookSourceUrl',''))
                if h and ADULT.search(' '.join([h,str(r.get('bookSourceGroup','')),str(r.get('bookSourceName',''))])):
                    bad.add(domain(h))
                candidates.append((i,file,row,r))
    available=[]
    for i,file,row,r in candidates:
        s=normalize(r,bad)
        if isinstance(s,str):
            totals[s]+=1
            continue
        h=host(s['bookSourceUrl'])
        html=iscss(s)
        status=checks[h]
        ranked=bool(status & {'OK','VALID'})
        if not ranked and status & {'DEAD','BLOCKED_CF','BLOCKED_LOGIN'}:
            totals['unavailable']+=1
            continue
        score=12*int('POST' not in s['searchUrl'])+(int('OK' in status)+int('VALID' in status))*1000
        score+=40*int(domain(h) in ('wtzw.com','faloo.com','ttshu8.com','auwxw.com'))
        score-=60*int(domain(h) in ('kxdu.net','bqg6.xyz','qbtr.cc','biquge99.cc'))
        score+=30*int('search' in s['searchUrl'].lower())+10*int(html)
        score+=10*int(not r.get('header'))+sum(len(s[k]) for k in REQUIRED)
        score+=20*int(i in CORE)
        score-=15*int(file=='shuyuans_data.json')
        score-=35*int(bool(status & {'NO_RESULT','RULE_STALE','SHORT'}))
        score+=20*int(i=='141')
        available.append((score,i,file,row,s,h,ranked))
    final={}
    origins=[]
    used=set()
    seen=set()
    for score,i,file,row,r,h,ranked in sorted(available,key=lambda item:(-item[0],item[5],item[1],item[3])):
        key=domain(h)
        if key in final:continue
        if r['bookSourceName'] in seen or r['bookSourceName'] in ('小说','小说网','免费小说'):r['bookSourceName']+=' · '+key
        seen.add(r['bookSourceName'])
        used.add(i)
        r['customOrder']=len(final)
        r['enabled']=ranked and len(final)<12
        r['bookSourceGroup']='常用' if r['enabled'] else ('备选' if ranked else '其他')
        r['bookSourceComment']=PINS[i]['repo']+' · '+PINS[i]['license']+' · '+PINS[i]['commit'][:10]
        final[key]=r
        origins.append([h,i,file,row,sorted(str(v) for v in checks[h])])
    data=list(final.values())
    assert len(data)==len(seen)
    buf=dump(data).encode()
    (dest/'bookSources.json.gz').write_bytes(gzip.compress(buf,mtime=0))
    (dest/'index.json').write_text(json.dumps({'repositories':{i:PINS[i] for i in inputs if i in used},'fields':['host','repository','file','zeroBasedRow','reportFlags'],'origins':origins},ensure_ascii=False,indent=1)+'\n')
    (dest/'names.txt').write_text('\n'.join(f'{s["bookSourceName"]} {s["bookSourceUrl"]}' for s in data)+'\n')
    post=[r for r in data if '"method":"POST"' in r['searchUrl']]
    summary={'input':totals['input'],'count':len(data),'enabled':sum(r['enabled'] for r in data),'post':len(post),'get':len(data)-len(post),'html_css_get':sum(iscss(r) and r not in post for r in data),'gbk_family':sum('"charset":"GB' in r['searchUrl'] for r in data),'health_favored':sum(bool(checks[host(r['bookSourceUrl'])]&{'OK','VALID'}) for r in data),'raw_bytes':len(buf),'gz_bytes':(dest/'bookSources.json.gz').stat().st_size,'sha256':hashlib.sha256(buf).hexdigest(),'byRepository':dict(Counter(PINS[k]['repo'] for _,k,*_ in origins))}
    print(summary)
    print(dict(totals))
    (dest/'stats.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
    notices=['阅读书源 · 第三方许可及来源','2026-12-27 更新。本包只含公开网站的检索地址和页面选择器，不含书籍、账户与授权凭据。规则已筛选、规范化、去重，移除了脚本、登录项、自定义请求头及发现页。网站内容归各权利人所有，使用时请遵守相关条款。上游维护者倡议尊重版权、支持正版。','本包内 GPL-3.0 书源的衍生规则依 GNU GPL 第 3 版提供，MIT 书源保留下列授权。本包不提供担保。此规则集以可编辑的 UTF-8 JSON 文本提供，使用 gzip 无损压缩，解压后即可取得相应源文件。书源注释注明对应仓库与版本。可用性随网站和网络变化。']
    for i in inputs:
        if i not in used:continue
        repo=PINS[i]['repo']
        notices+=['\n'+repo,'https://github.com/'+repo+'/tree/'+PINS[i]['commit']]
        if i=='141':notices.append('上游声明：本项目基于 MIT License 开源。书源数据来自公开渠道（yckceo.com 等），仅供学习交流使用，请遵守相关站点规则与法律法规。')
        if i=='291':notices.append('上游声明：本仓库所有内容均收集自互联网公开渠道，仅供学习交流使用。使用者应遵守所在国家/地区的法律法规，尊重知识产权。')
        notices.append(load(i,'LICENSE'))
    (dest/'bookSource-LICENSES.txt').write_text('\n'.join(notices))
    return data

if __name__=='__main__':
    generate('--core' in sys.argv)
