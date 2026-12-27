export default [
 {
  "bookSourceName": "梧桐中文",
  "bookSourceUrl": "https://www.wtzw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.wtzw.com/search-{{key}}.html?p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".w_picTxt_lr li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.1@textNodes",
   "intro": "span.6@text",
   "kind": "span.4:2@textNodes",
   "lastChapter": "a.2@text##\\s..:.*",
   "wordCount": "span.3@textNodes",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".li_tit a@text",
   "author": ".sName@text",
   "kind": ".w_txt li.1@textNodes&&.li_tit i@text&&.li_upDate@textNodes##\\s..:.*",
   "lastChapter": ".li_upDate a.0@text",
   "wordCount": ".w_txt li.2@textNodes",
   "coverUrl": ".w_pic@img@src"
  },
  "ruleToc": {
   "chapterList": ".w_ulTxt li a",
   "chapterName": "textNodes",
   "chapterUrl": "href",
   "isVip": "i@text"
  },
  "ruleContent": {
   "content": ".article@html"
  },
  "customOrder": 0,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁",
  "bookSourceUrl": "https://www.biquges123.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquges123.com/search?keyword={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.hot_4@tag.li",
   "name": ".hot_name@text",
   "bookUrl": "class.hot_4_item@tag.a@href",
   "author": ".author@text",
   "intro": "class.hot_des@text",
   "coverUrl": "class.cover@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.info_title@text",
   "author": "class.info_ct@tag.div.2@text",
   "intro": "class.des@tag.span@text",
   "kind": "class.bread@tag.a.1@text",
   "lastChapter": "class.ud@tag.a@text",
   "coverUrl": "class.info_lt@tag.img@src",
   "init": "tag.main"
  },
  "ruleToc": {
   "chapterList": "class.list@tag.li",
   "chapterName": "tag.a@title",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.article@html",
   "nextContentUrl": "class.text_btn@tag.a.2@href",
   "title": "class.text@tag.h1@text"
  },
  "customOrder": 1,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "速读谷",
  "bookSourceUrl": "https://sudugu520.com",
  "bookSourceType": 0,
  "searchUrl": "https://sudugu520.com/i/sor.aspx?key={{key}}&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.item",
   "name": "class.itemtxt@tag.h3@tag.a@text",
   "bookUrl": "class.itemtxt@tag.h3@tag.a@href",
   "author": "class.itemtxt@tag.p.1@tag.a@text##作者：",
   "kind": "class.itemtxt@tag.p.0@tag.span.1@text",
   "lastChapter": "class.itemtxt@tag.ul@tag.li.0@tag.a@text",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.itemtxt@tag.h1@tag.a@text",
   "author": "class.itemtxt@tag.p.1@tag.a@text##作者：",
   "intro": "class.des bb@tag.p@text",
   "kind": "class.itemtxt@tag.p.0@tag.span.0@text&&class.itemtxt@tag.p.0@tag.span.1@text",
   "lastChapter": "class.itemtxt@tag.ul@tag.li.0@tag.a@text",
   "coverUrl": "class.item@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "class.gr@href"
  },
  "ruleContent": {
   "content": "class.con@html",
   "nextContentUrl": "class.prenext@tag.a@text.下一页@href"
  },
  "customOrder": 2,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "书满屋网",
  "bookSourceUrl": "https://mip.shumw.com",
  "bookSourceType": 0,
  "searchUrl": "https://mip.shumw.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".line",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@h2@text",
   "author": ".block_txt2@p.2@a@text",
   "intro": ".intro_info@text##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".block_txt2@p.3:4:5@text##.*：|\\s..:.*",
   "lastChapter": "id.zuixin@a@text",
   "coverUrl": ".block_img2@img@src",
   "tocUrl": ".ablum_read@a.1@href"
  },
  "ruleToc": {
   "chapterList": ".lie@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": ".page@a.-2@href"
  },
  "ruleContent": {
   "content": "id.nr1@textNodes",
   "nextContentUrl": "id.next_url@href"
  },
  "customOrder": 3,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "飞卢小说",
  "bookSourceUrl": "https://b.faloo.com",
  "bookSourceType": 0,
  "searchUrl": "https://b.faloo.com/l/0/1.html?t=1&k={{key}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.TwoBox02_02",
   "name": "class.TwoBox02_08@tag.a.0@text",
   "bookUrl": "class.TwoBox02_03@tag.a.0@href",
   "author": "class.TwoBox02_09@tag.a.0@text",
   "intro": "class.TwoBox02_06@tag.a.0@text",
   "kind": "class.TwoBox02_05.1@tag.a.0@text",
   "lastChapter": "class.TwoBox02_05.2@tag.a.0@text",
   "wordCount": "class.TwoBox02_05@tag.span.4@text##字数：",
   "coverUrl": "class.TYImg@tag.img.0@data-original"
  },
  "ruleBookInfo": {
   "name": "id.novelName@text",
   "author": "class.colorQianHui.1@text",
   "intro": ".fs14.1@text&&class.T-L-T-C-Box1@text",
   "kind": "clasd.T-R-T-B2-Box1@text",
   "lastChapter": "class.T-L-Th-Box1@text##.*?》",
   "coverUrl": "class.T-L-T-Img@tag.img.0@src"
  },
  "ruleToc": {
   "chapterList": "#mulu > div.DivTable > div > div > a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.noveContent@html"
  },
  "customOrder": 4,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "看小说网",
  "bookSourceUrl": "https://kanxiaoshuo.org",
  "bookSourceType": 0,
  "searchUrl": "https://kanxiaoshuo.org/search?keywords={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list2",
   "name": "h3@text",
   "bookUrl": "meta@content",
   "author": "p.0@text",
   "intro": "p.1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".flex@.flex-1@h1@text",
   "author": ".flex@.flex-1@.mb-4.0@text",
   "intro": ".text-gray-600.-1@text",
   "kind": ".flex@.flex-1@.mb-4.1@text",
   "coverUrl": ".relative@img@src",
   "tocUrl": ".novel-actions@a.1@href"
  },
  "ruleToc": {
   "chapterList": "id.chapter-ul@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".reading-container@html"
  },
  "customOrder": 5,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "天天书吧",
  "bookSourceUrl": "https://m.ttshu8.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.ttshu8.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list li",
   "name": "a.1@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "intro": "p.-2@text",
   "kind": "span@text",
   "lastChapter": "a.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".name@text",
   "author": ".author@text",
   "intro": ".intro p.0@text",
   "kind": ".detail a.1@text&&.detail span.0@text&&.detail p.-1@text",
   "lastChapter": ".detail a.-1@text",
   "wordCount": ".detail span.1@text",
   "coverUrl": ".detail img@src",
   "tocUrl": ".now a@href"
  },
  "ruleToc": {
   "chapterList": ".read li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value||text.下一页@href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "text.下一@href"
  },
  "customOrder": 6,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "哎呦文学",
  "bookSourceUrl": "https://www.auwxw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.auwxw.com/aulist/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#ListContents > div:nth-child(n+1)",
   "name": ".right_wid .fonttext@text",
   "bookUrl": "a@href",
   "author": ".right_wid a:nth-child(2)@text",
   "intro": ".neirongh5 > a@text",
   "kind": ".right_wid > .biaoqian > a@text",
   "lastChapter": "div:nth-child(4) > a@text##最新章节",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content",
   "tocUrl": "text.阅读目录@href"
  },
  "ruleToc": {
   "chapterList": "div:nth-child(n+5) > span:nth-child(n+1) > a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#Lab_Contents@html"
  },
  "customOrder": 7,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "奇书侠",
  "bookSourceUrl": "https://www.qishuxia.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.qishuxia.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.txt-list-row5@tag.li",
   "name": "class.s2@tag.a@text",
   "bookUrl": "class.s2@tag.a@href",
   "author": "class.s4@text",
   "kind": "class.s1@text##\\[|\\]",
   "lastChapter": "class.s3@tag.a@text"
  },
  "ruleBookInfo": {
   "name": "class.detail-box@class.info@class.top@tag.h1@text",
   "author": "class.detail-box@class.info@class.top@class.fix@tag.p.0@text##作者：",
   "intro": "class.detail-box@class.info@class.desc@text",
   "kind": "class.detail-box@class.info@class.top@class.fix@tag.p.1@text##类别：",
   "lastChapter": "class.section-list.0@tag.li.0@tag.a@text",
   "coverUrl": "class.detail-box@class.imgbox@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.section-list@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@html##&nbsp;##"
  },
  "customOrder": 8,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "TXT520小说",
  "bookSourceUrl": "https://www.txt520.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.txt520.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list@li",
   "name": ".title@text##\\[(.*)\\]",
   "bookUrl": "a@href",
   "author": ".bookWriter@span.0@text",
   "intro": ".desc@html",
   "kind": ".title@text##\\[|\\](.*)",
   "lastChapter": ".pubdate@text"
  },
  "ruleBookInfo": {
   "wordCount": ".nav_time.0@text##状态：",
   "tocUrl": ".readnow@href",
   "init": ".nav_wapper"
  },
  "ruleToc": {
   "chapterList": ".list@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 9,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "开心文学网",
  "bookSourceUrl": "https://www.kxwx.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.kxwx.org/search/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".grid@tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "kind": "td.-1:-2@text",
   "lastChapter": "a.1@text",
   "wordCount": "td.-3@text"
  },
  "ruleBookInfo": {
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterNum@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".mainContenr@p@text"
  },
  "customOrder": 10,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "顶点小说",
  "bookSourceUrl": "https://www.biquge345.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquge345.com/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}&submit=\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search@li!0",
   "name": ".name@a@text",
   "bookUrl": ".name@a@href",
   "author": ".zuo@a@text",
   "kind": ".lei@a@text",
   "lastChapter": ".jie@a@text"
  },
  "ruleBookInfo": {
   "name": "[property~=title]@content",
   "author": "[property~=author]@content",
   "intro": "[property~=desc]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=chapter_name]@content",
   "tocUrl": "text.全部章节目录@href"
  },
  "ruleToc": {
   "chapterList": ".info@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".txt@textNodes"
  },
  "customOrder": 11,
  "enabled": true,
  "bookSourceGroup": "常用",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "无奈书库",
  "bookSourceUrl": "https://www.52shuku123.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.52shuku123.cc/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "h4@text",
   "bookUrl": "a.0@href",
   "author": ".author.0@text",
   "intro": ".update@ownText",
   "kind": "span.0@text",
   "lastChapter": "a.1@text",
   "wordCount": ".author.1@text##字数：|字"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "a.0@text",
   "intro": ".bookintro@text",
   "lastChapter": "a.-1@text",
   "wordCount": "span.0@text",
   "coverUrl": "img@src",
   "init": ".book"
  },
  "ruleToc": {
   "chapterList": "#list-chapterAll dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".readcontent@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 12,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "万相书城",
  "bookSourceUrl": "https://www.wxsck.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.wxsck.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody@tr",
   "name": "a.0@text##《|》",
   "bookUrl": "a.0@href",
   "author": "td.1@text",
   "coverUrl": "a.0@href##(\\d+)##/uploads/cover/pic$1.jpg###"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.目录@href"
  },
  "ruleToc": {
   "chapterList": "#all-chapter@.item@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#cont-body@p@html",
   "nextContentUrl": ".text-center@a.-1@href"
  },
  "customOrder": 13,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔仙阁",
  "bookSourceUrl": "https://www.bixiange.top",
  "bookSourceType": 0,
  "searchUrl": "https://www.bixiange.top/e/search/indexpage.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".clearfix li",
   "name": "img@alt",
   "bookUrl": ".cover a@href",
   "intro": ".descript a@html",
   "kind": ".tips span.1@text##大小：|时间：",
   "wordCount": ".tips span.0@text##大小：|时间：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".info-right@h1@text",
   "author": ".descTip@p.1@span@text##作者：",
   "intro": ".descInfo@p.0@html",
   "kind": ".descTip@span.0:3@text##.*：",
   "lastChapter": ".catalog@.clearfix@li.-1@a@text",
   "wordCount": ".descTip@p.0@span.1@text##.*：",
   "coverUrl": ".info-left@img.0@src"
  },
  "ruleToc": {
   "chapterList": "[class=\"clearfix\"]@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 14,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "圣武书屋",
  "bookSourceUrl": "https://www.sswsk.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.sswsk.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "table@tbody@tr",
   "name": "a.0@text##.*《|》",
   "bookUrl": "a.0@href",
   "author": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "wordCount": "[property$=status]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".row@.col-md-6",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#cont-body@html",
   "nextContentUrl": "class.col-md-6 text-center@tag.a.2@href"
  },
  "customOrder": 15,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "爱下书",
  "bookSourceUrl": "https://www.aixiawx.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.aixiawx.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 16,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "搜书网",
  "bookSourceUrl": "https://www.soshuw.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.soshuw.net/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": ".bookname@a@text",
   "bookUrl": ".bookname@a@href",
   "author": ".author.0@text##作者：",
   "kind": ".update@textNodes&&.author.2@text",
   "lastChapter": ".cat@a@text",
   "wordCount": ".author.1@text##字数："
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "id.chapterlist@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 17,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "手机看书",
  "bookSourceUrl": "https://sjks8.cc",
  "bookSourceType": 0,
  "searchUrl": "https://sjks8.cc/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".box@ul@li",
   "name": "a.0@text##（.*|\\(.*",
   "bookUrl": "a.0@href",
   "intro": "p@text##\\u3000{2}##<br>",
   "kind": "a.1@text&&span@textNodes"
  },
  "ruleBookInfo": {
   "name": ".box-artic@h1@text##（.*|\\(.*",
   "author": ".autor2[0]@text",
   "intro": ".desc@html",
   "kind": ".autor2[2:1]@text##.*："
  },
  "ruleToc": {
   "chapterList": ".list@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 18,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · biquge5200.cc",
  "bookSourceUrl": "https://www.biquge5200.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquge5200.cc/modules/article/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr",
   "name": "class.odd.0@tag.a.0@text",
   "bookUrl": "class.odd.0@tag.a.0@href",
   "author": "class.odd.1@text",
   "lastChapter": "class.even.0@tag.a.0@text"
  },
  "ruleBookInfo": {
   "intro": "id.intro.0@tag.p.0@text",
   "coverUrl": "id.fmimg.0@tag.img.0@src"
  },
  "ruleToc": {
   "chapterList": "class.box_con@tag.dd!0:1:2:3:4:5:6:7:8",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@tag.p@text"
  },
  "customOrder": 19,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "手机看书 · sjks88.com",
  "bookSourceUrl": "https://www.sjks88.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.sjks88.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".box ul li",
   "name": "a.0@text##（.*|\\(.*",
   "bookUrl": "a.0@href",
   "intro": "p@text",
   "kind": "a.1@text&&span@textNodes"
  },
  "ruleBookInfo": {
   "name": ".box-artic h1@text##（.*|\\(.*",
   "author": ".box-artic div.0@text##\\_.*",
   "intro": ".desc@html",
   "kind": ".box-artic div.2:1@text##.*："
  },
  "ruleToc": {
   "chapterList": ".list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 20,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "非凡看书",
  "bookSourceUrl": "https://www.feifanks.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.feifanks.com/search,{\"method\":\"POST\",\"body\":\"keyword={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".column-2",
   "name": ".name@text",
   "bookUrl": ".name@href",
   "author": ".author@text",
   "lastChapter": ".update > a@text"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "intro": ".book-intro > .bd@text"
  },
  "ruleToc": {
   "chapterList": ".mod:nth-child(6) li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#chapter-content@html"
  },
  "customOrder": 21,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "小说旗",
  "bookSourceUrl": "https://m.xs7.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.xs7.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list@li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": ".intro@text",
   "kind": "span@text",
   "lastChapter": "a.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".name@text",
   "author": ".author.0@text",
   "kind": "p.2@a@text&&span.0@text",
   "lastChapter": "a.-1@text",
   "wordCount": "span.-1@text",
   "coverUrl": "img@src",
   "init": ".detail"
  },
  "ruleToc": {
   "chapterList": ".read@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "option@value||text.下一页@href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 22,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "错层小说网",
  "bookSourceUrl": "https://m.cuoceng.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.cuoceng.com/book/so/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": ".bookname a@text",
   "bookUrl": ".bookname a@href",
   "author": ".author@text##作者：",
   "intro": ".update@text##简介：",
   "lastChapter": ".cat a@text",
   "wordCount": ".author@text##字数："
  },
  "ruleBookInfo": {
   "name": ".booktitle@text",
   "author": ".booktag a.red@text",
   "intro": ".bookintro@text",
   "kind": ".booktag a.blue.0@text",
   "lastChapter": ".bookchapter@text",
   "wordCount": ".booktag span.0@text",
   "coverUrl": ".bookcover img@src",
   "tocUrl": "text.查看全部章节@href"
  },
  "ruleToc": {
   "chapterList": "#allchapter dd a[title]",
   "chapterName": "@text",
   "chapterUrl": "@href",
   "nextTocUrl": "#linkNext@href"
  },
  "ruleContent": {
   "content": "#content@html##错层小说网|cuoceng\\.com",
   "nextContentUrl": "#linkNext@href"
  },
  "customOrder": 23,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "台湾小说",
  "bookSourceUrl": "https://twshux.cc",
  "bookSourceType": 0,
  "searchUrl": "https://twshux.cc/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all&Submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "li.searchresult",
   "name": "h3@text",
   "bookUrl": "a.1@href",
   "intro": "p.1@text",
   "kind": "a.0@text&&p.0@text",
   "lastChapter": "p.2@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:status\"]@content&&[property=\"og:novel:category\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property$=\"chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "ul#ul_all_chapters li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#article@html",
   "nextContentUrl": "#next_url@href"
  },
  "customOrder": 24,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "万象书城",
  "bookSourceUrl": "https://www.wxscs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.wxscs.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody@tr",
   "name": "td.0@text##《|》",
   "bookUrl": "td.0@a@href",
   "author": "td.1@text",
   "coverUrl": "td.0@a@href##(\\d+)\\/##/uploads/cover/pic$1.jpg###"
  },
  "ruleBookInfo": {
   "name": ".book-name.0@text",
   "author": ".dark.0@a.0@text",
   "intro": ".book-detail@text",
   "lastChapter": ".dark.2@a@text",
   "coverUrl": "img.0@src"
  },
  "ruleToc": {
   "chapterList": ".panel-body.2@.item",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#cont-body@p@html",
   "nextContentUrl": ".page@li@a@href"
  },
  "customOrder": 25,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "落霞小说",
  "bookSourceUrl": "https://luoxiadushu.com",
  "bookSourceType": 0,
  "searchUrl": "https://luoxiadushu.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.cat-search-item",
   "name": "tag.a@text",
   "bookUrl": "tag.a@href"
  },
  "ruleBookInfo": {
   "name": "class.book-describe@tag.h1@text",
   "intro": ".describe-html@tag.p@textNodes",
   "kind": "class.book-describe@tag.p.1@text&&class.book-describe@tag.p.2@text##类型.|状态.",
   "lastChapter": "class.book-describe@tag.a.0@text",
   "coverUrl": "class.book-img@tag.img@src",
   "init": "id.content-list"
  },
  "ruleToc": {
   "chapterList": "class.book-list@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "class.next@tag.a@href"
  },
  "customOrder": 26,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · bqquge.com",
  "bookSourceUrl": "https://www.bqquge.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqquge.com/so/{{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": ".itemtxt h3 a@text",
   "bookUrl": ".itemtxt h3 a@href",
   "author": ".itemtxt p a@text##作者：",
   "kind": ".itemtxt p span.1@text",
   "lastChapter": ".itemtxt ul li.-1 a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".booktxt h1@text",
   "author": ".booktxt p a@text##作者：",
   "intro": ".des p@text",
   "kind": ".booktxt p.1@text##类别：",
   "lastChapter": ".newest h3 a@text",
   "wordCount": ".booktxt p.3@text##字数：",
   "coverUrl": ".bookdetail img@src"
  },
  "ruleToc": {
   "chapterList": "#list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".con@html##<h1[^>]*>[\\s\\S]*?</h1>##",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 27,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · bqquge.org",
  "bookSourceUrl": "https://www.bqquge.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqquge.org/so/{{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": ".itemtxt h3 a@text",
   "bookUrl": ".itemtxt h3 a@href",
   "author": ".itemtxt p a@text##作者：",
   "kind": ".itemtxt p span.1@text",
   "lastChapter": ".itemtxt ul li.-1 a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".booktxt h1@text",
   "author": ".booktxt p a@text##作者：",
   "intro": ".des p@text",
   "kind": ".booktxt p.1@text##类别：",
   "lastChapter": ".newest h3 a@text",
   "wordCount": ".booktxt p.3@text##字数：",
   "coverUrl": ".bookdetail img@src"
  },
  "ruleToc": {
   "chapterList": "#list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".con@html##<h1[^>]*>[\\s\\S]*?</h1>##",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 28,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "得奇小说",
  "bookSourceUrl": "https://www.deqitxt.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.deqitxt.com/so/so.aspx?key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "@css:div.container div.item",
   "name": "tag.h3@tag.a@text",
   "bookUrl": "tag.h3@tag.a@href",
   "author": "tag.p.1@tag.a@text##作者：",
   "kind": "tag.p.0@tag.span.1@text",
   "lastChapter": "tag.ul@tag.li.0@tag.a@text",
   "coverUrl": "tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.itemtxt@tag.h1@tag.a@text",
   "author": "class.itemtxt@tag.p.1@tag.a@text##作者：",
   "intro": "class.des@text",
   "kind": "class.itemtxt@tag.p.0@tag.span.1@text",
   "lastChapter": "class.itemtxt@tag.ul.0@tag.li.0@tag.a@text",
   "coverUrl": "class.item@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "@css:div.con p@text",
   "nextContentUrl": "@css:div.prenext a:contains(下一页)@href"
  },
  "customOrder": 29,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "红叶书斋",
  "bookSourceUrl": "https://m.shufahouse.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.shufahouse.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".line",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "textNodes##.*/",
   "kind": "a.0@text##\\[|\\]|小说"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@h2@text",
   "author": ".block_txt2@p.2@text",
   "intro": ".intro_info@html##免费阅读|最新更新",
   "kind": ".block_txt2@p.3:4:5@text##.*：|小说|\\s..:.*",
   "lastChapter": ".block_txt2@a.3@text",
   "coverUrl": ".block_img2@img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 30,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · qbiqus.com",
  "bookSourceUrl": "https://m.qbiqus.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.qbiqus.com/s.php,{\"method\":\"POST\",\"body\":\"type=author&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "p.line",
   "name": ".blue@text",
   "bookUrl": ".blue@href",
   "author": "p.line@a.-1@text"
  },
  "ruleBookInfo": {
   "name": "h2@tag.a@text",
   "author": "a.9@text",
   "intro": ".intro_info@text",
   "kind": "a.10@text",
   "lastChapter": "a.11@text",
   "coverUrl": "img@onerror",
   "tocUrl": "text.开始阅读@href"
  },
  "ruleToc": {
   "chapterList": "ul.chapter@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.nr1@html"
  },
  "customOrder": 31,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · bqg6.xyz",
  "bookSourceUrl": "https://m.bqg6.xyz",
  "bookSourceType": 0,
  "searchUrl": "https://m.bqg6.xyz/modules/article/waps.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.cover@tag.p",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "tag.a.2@text",
   "kind": "tag.a.0@text##\\[|\\]",
   "lastChapter": "class.even.0@tag.a.0@text"
  },
  "ruleBookInfo": {
   "name": "class.block_txt2@tag.a.1@text",
   "author": "class.block_txt2@tag.a.2@text",
   "intro": "class.intro_info@text",
   "kind": "class.block_txt2@tag.a.3@text",
   "lastChapter": "class.block_txt2@tag.a.4@text",
   "coverUrl": "class.block_img2@tag.img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": "-class.chapter@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "div.text@html"
  },
  "customOrder": 32,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "顶点小说 · dingdian888.com",
  "bookSourceUrl": "https://www.dingdian888.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.dingdian888.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.lastupdate@tag.li",
   "name": "class.name@text",
   "bookUrl": "class.name@a.0@href",
   "author": "class.zuo@text",
   "kind": "class.lei@text",
   "lastChapter": "class.jie@text"
  },
  "ruleBookInfo": {
   "intro": "class.hang_3@text",
   "coverUrl": "class.border_left_a@img@src"
  },
  "ruleToc": {
   "chapterList": "class.fen_4@li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.neirong@div.4@textNodes"
  },
  "customOrder": 33,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "开心文学",
  "bookSourceUrl": "https://www.kxdu.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.kxdu.net/search/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".grid@tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "kind": "td.-1:-2@text",
   "lastChapter": "a.1@text",
   "wordCount": "td.-3@text"
  },
  "ruleBookInfo": {
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterNum@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".mainContenr@p@text"
  },
  "customOrder": 34,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · biquge99.cc",
  "bookSourceUrl": "https://www.biquge99.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquge99.cc/s.php?ie=gbk&q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.bookbox",
   "name": "class.bookname@tag.a@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节|笔趣阁|小说",
   "bookUrl": "class.bookname@tag.a@href",
   "author": "class.author@text##作者：|<",
   "intro": "class.bookinfo@p@text",
   "kind": "class.cat@text##分类：",
   "lastChapter": "class.update@tag.a@text",
   "coverUrl": "class.bookimg@tag.img.0@src"
  },
  "ruleBookInfo": {
   "name": "class.info@h1@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节|笔趣阁|小说",
   "author": "class.info@class.small@tag.span.0@text##作者：",
   "intro": "class.intro@text##简介：",
   "lastChapter": "class.info@class.small@tag.span.5@a@text",
   "coverUrl": "class.cover@img@src"
  },
  "ruleToc": {
   "chapterList": "class.listmain@tag.dd@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@textNodes##请记住本书.*cc"
  },
  "customOrder": 35,
  "enabled": false,
  "bookSourceGroup": "备选",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "黑洞小说",
  "bookSourceUrl": "https://2cxo.com",
  "bookSourceType": 0,
  "searchUrl": "https://2cxo.com/so/search.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".library li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.1@text",
   "kind": "span.0@text&&a.3@text&&p.0@textNodes##.*\\s",
   "lastChapter": "a.4@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".action a.-1@href"
  },
  "ruleToc": {
   "chapterList": ".read dd a",
   "chapterName": "ownText",
   "chapterUrl": "href",
   "updateTime": "span@text"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 36,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "天籁小说",
  "bookSourceUrl": "https://m.23sk.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.23sk.com/search.php?q={{key}}&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".result-item",
   "name": "h3@text",
   "bookUrl": "a.1@href",
   "author": "span.2@text",
   "intro": "p.0@text",
   "kind": "span.4:6@text##小说|\\s.*",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=og:description]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "div.intro:matches(正文)~ul.chapter a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 37,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "69书吧",
  "bookSourceUrl": "https://www.69shuba.info",
  "bookSourceType": 0,
  "searchUrl": "https://www.69shuba.info/ss/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.hotcontent@class.item",
   "name": "dl@dt@a@text",
   "bookUrl": "dl@dt@a@href",
   "author": "class.btm@a@text",
   "intro": "dl@dd@text##.*简介：",
   "kind": "class.btm@em.0@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "class.btm@em.1@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "id.info@h1",
   "author": "id.info@p.0@text",
   "intro": "id.intro@text",
   "kind": "id.info@p.1@text##状态：",
   "lastChapter": "id.info@p.2@a@text",
   "wordCount": "id.info@p.3@text##最后更新："
  },
  "ruleToc": {
   "chapterList": "id.list@dl@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 38,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "傲世中文",
  "bookSourceUrl": "https://www.auzw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.auzw.com/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".p-2||.p-3||.pt-2",
   "name": "h2 a@text||strong@text##《|》",
   "bookUrl": "h2 a@href||dt a.0@href",
   "author": "a.2@text||dd.3@text",
   "intro": "a.3@text",
   "kind": "p.1@text&&dd.1:2:4@text##更新.",
   "lastChapter": "span.0@text||dt a.1@text",
   "coverUrl": "img@data-src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".novel-list dd a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": ".page-item a@href"
  },
  "ruleContent": {
   "content": ".chapter-content@p@text"
  },
  "customOrder": 39,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "精华书阁",
  "bookSourceUrl": "https://m.babahome.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.babahome.net/search.html?ie=utf-8&word={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".searchbook",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".author@text",
   "kind": ".cat@text##.*：|小说",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@a.1@text",
   "author": ".block_txt2@p.2@text",
   "intro": ".intro_info@ownText##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".block_txt2@a.2@text&&.block_txt2@p.4:5@text##.*：|小说|\\s..:.*",
   "lastChapter": ".block_txt2@a.3@text",
   "coverUrl": ".block_img2@img@src"
  },
  "ruleToc": {
   "chapterList": ".chapter@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "id.pb_next@href"
  },
  "customOrder": 40,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "吞噬小说",
  "bookSourceUrl": "https://m.tszw.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.tszw.org/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list-item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*:",
   "intro": "span.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".info strong@text",
   "author": ".info a.0@text",
   "intro": ".content_detail@html##简介.|各位书友要.*",
   "kind": ".info a.1@text&&.info p.3:4@text##.*：|\\s.*",
   "lastChapter": ".info a.2@text",
   "coverUrl": "tbody.0@img@src",
   "tocUrl": "text.章节目录@href"
  },
  "ruleToc": {
   "chapterList": ".last9 li a",
   "chapterName": "text##返回.*简介",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "#pb_next@href"
  },
  "customOrder": 41,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "就爱言情",
  "bookSourceUrl": "https://www.92yanqing.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.92yanqing.com/s/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.content@dl",
   "name": "dl@dt@a@text",
   "bookUrl": "a@href",
   "author": "dl@dd@a@text",
   "intro": "dd@text",
   "kind": "tag.span.0@text",
   "wordCount": "tag.span.1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": "class.all@ul@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#booktxt@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 42,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "书本网",
  "bookSourceUrl": "https://www.bookben.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.bookben.net/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "dd@text",
   "kind": "em.1@text",
   "wordCount": "em.0@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:lastest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#booktxt@html",
   "nextContentUrl": "#next_url@href"
  },
  "customOrder": 43,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "天命皆烬小说",
  "bookSourceUrl": "https://www.genwohua.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.genwohua.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "table.table tr:nth-child(n+2)",
   "name": "td:nth-child(2) a@text",
   "bookUrl": "td:nth-child(2) a@href",
   "author": "td:nth-child(4)@text",
   "kind": "td:nth-child(1)@text",
   "lastChapter": "td:nth-child(3) a@text"
  },
  "ruleBookInfo": {
   "name": "h1.bookTitle@text",
   "author": "a.red@text",
   "intro": "#bookIntro@text",
   "lastChapter": ".panel-chapterlist > dd:first-child a@text",
   "wordCount": "span:nth-child(2)@text",
   "coverUrl": "img.img-thumbnail@src",
   "tocUrl": "@self"
  },
  "ruleToc": {
   "chapterList": ".panel-chapterlist dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#booktxt > div:first-child@html",
   "nextContentUrl": "#linkNext@href",
   "title": "h1.readTitle@text"
  },
  "customOrder": 44,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "看书室",
  "bookSourceUrl": "https://www.kanshushi.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.kanshushi.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".movlist1_ul li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "li.1@text##.*\\:\\s",
   "intro": "li.5@text",
   "kind": "li.2:3@text##状态.\\s|时间.\\s|\\s.*",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".book_intro@html##简介.|如果您觉得(.|\\n)*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.阅读进入目录@href"
  },
  "ruleToc": {
   "chapterList": ".ListChapter li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#chapter_content@html"
  },
  "customOrder": 45,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "豆腐",
  "bookSourceUrl": "https://www.doufu.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.doufu.la/search?kd={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".book-base",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".book_author@text##\\s.*",
   "intro": ".book_ct@text##\\s",
   "kind": "span@text##\\[|\\]",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".list-inline-3 li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "isVip": "i@text##^##🔒"
  },
  "ruleContent": {
   "content": "#J_chapterContent@p@textNodes"
  },
  "customOrder": 46,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "飞速中文",
  "bookSourceUrl": "https://www.feiszw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.feiszw.com/book/search.aspx?SearchKey={{key}}&SearchClass=1&SeaButton=,{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".book",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "div.0@text##.*\\[|\\|.*|\\s",
   "intro": "#CListText@text",
   "kind": "a.1:2@text&&div.0@text##小说|.*\\||\\s|\\].*",
   "lastChapter": "a.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro@html##\\【作品简介\\】|最新章节.*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterlist li a",
   "chapterName": "text##.*\\.",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@p@textNodes",
   "nextContentUrl": "#next@href"
  },
  "customOrder": 47,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "梦远书城",
  "bookSourceUrl": "https://www.mengyuanshuchengcn.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.mengyuanshuchengcn.com/search/result.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "ul.clearfix@li",
   "name": "h5@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*：",
   "intro": "p.intro@text",
   "kind": "span.1@text##.*：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "id.newlist@div.newrap@a.0@href"
  },
  "ruleToc": {
   "chapterList": "dd",
   "chapterName": "a.0@text",
   "chapterUrl": "a.0@href"
  },
  "ruleContent": {
   "content": ".art_cnt@p@text"
  },
  "customOrder": 48,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "思路客",
  "bookSourceUrl": "https://www.silukew.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.silukew.com/search.php?q={{key}}&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".result-item",
   "name": "span.0@text",
   "bookUrl": "a.1@href",
   "author": "span.2@text",
   "intro": "p.0@text",
   "kind": "span.4:6@text##小说|\\s.*",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 49,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "天翼文学",
  "bookSourceUrl": "https://www.tywxw.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.tywxw.la/book/Search.aspx?key={{key}}&searchtype=articlename",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text##小说|\\s.*",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list@dd!0:1:2:3:4:5:6:7:8@a",
   "chapterName": "text##正文",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html",
   "nextContentUrl": ".bottem2 a.2@href"
  },
  "customOrder": 50,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "第一小说",
  "bookSourceUrl": "https://m.01xs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.01xs.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search-list dl",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "dd.0@text##.*：|\\s.*",
   "kind": "dd.0:1@text##.*\\s",
   "lastChapter": "a.1@text"
  },
  "ruleBookInfo": {
   "name": ".xx h1@text",
   "author": ".xx li.0@text##.*：",
   "intro": ".jianjie@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".xx li.1:2@text&&.biaoti@text##.*：|\\s.*",
   "lastChapter": ".wk a.0@text",
   "coverUrl": ".xsfm img@src",
   "tocUrl": "text.章节目录@href"
  },
  "ruleToc": {
   "chapterList": ".zjlb li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr@html"
  },
  "customOrder": 51,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "逐浪小说",
  "bookSourceUrl": "https://m.zhulang.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.zhulang.com/search/index.html?k={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.ret-list@li",
   "name": "h3@text",
   "bookUrl": "a@href",
   "author": "h4@text",
   "coverUrl": "img@data-src"
  },
  "ruleBookInfo": {
   "name": "tag.h3.0@text",
   "author": "class.yellow@text",
   "intro": "id.bk-brief@p@text",
   "kind": ".tags@tag.a.0:1@text&&.btm-link@em@text##更新",
   "wordCount": ".bk-info@tag.p.3@text",
   "coverUrl": "class.bk-info@img@data-src",
   "tocUrl": "text.开始阅读@href"
  },
  "ruleToc": {
   "chapterList": "class.idx-ol@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "class.blue.0@option!0@value"
  },
  "ruleContent": {
   "content": "class.rd-txt@p@text"
  },
  "customOrder": 52,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "零点看书",
  "bookSourceUrl": "https://m.00ksw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.00ksw.com/search.php?keyword={{key}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href##www##m",
   "author": "td.2@text",
   "kind": "td.4:3@text",
   "lastChapter": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "tocUrl": ".gochapter a@href"
  },
  "ruleToc": {
   "chapterList": ".list_xm li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".novelcontent@p@html"
  },
  "customOrder": 53,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔趣阁 · boquge.com",
  "bookSourceUrl": "https://m.boquge.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.boquge.com/search.htm?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.book_textList2@li",
   "name": "tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "textNodes##/",
   "kind": "tag.i.0@text",
   "lastChapter": "tag.a.1@text"
  },
  "ruleBookInfo": {
   "name": "class.space@text",
   "intro": "class.summary.1@text##简介：",
   "lastChapter": "class.info@tag.p.3@a@text",
   "coverUrl": "class.img@img@src",
   "tocUrl": "text.查看全部章节@href"
  },
  "ruleToc": {
   "chapterList": "class.book_textList@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.cContent@html"
  },
  "customOrder": 54,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "快眼看书",
  "bookSourceUrl": "https://www.ibotaodz.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.ibotaodz.org/modules/article/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.librarylist@tag.li",
   "name": "class.info@tag.span.0@tag.a@text",
   "bookUrl": "class.info@tag.span.0@tag.a@href",
   "author": "class.info@tag.span.1@text",
   "lastChapter": "class.last@tag.a@text",
   "coverUrl": "class.pt-ll-l@tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.w-left@tag.h1@text",
   "author": "class.novelinfo-l@tag.li.0@text##作者：",
   "intro": "class.novelintro@text##各位书友要是.*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "class.novelinfo-l@li@a@text",
   "coverUrl": "class.novelinfo-r@tag.a@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.fulldir@tag.ul@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@html"
  },
  "customOrder": 55,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "独步小说",
  "bookSourceUrl": "https://www.dubu123.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.dubu123.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr",
   "name": "td.0@text##《|》",
   "bookUrl": "a.0@href",
   "author": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".row a.0@text",
   "intro": ".book-detail@html",
   "kind": ".row .dark.1@text&&.row .dark.3@text##.*：|\\s.*",
   "lastChapter": ".row a.1@text",
   "coverUrl": ".book-img-middel@src"
  },
  "ruleToc": {
   "chapterList": ".col-md-6 a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".cont-body@p@html",
   "nextContentUrl": ".page a@href"
  },
  "customOrder": 56,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "快眼看书 · ibotaodz.com",
  "bookSourceUrl": "https://www.ibotaodz.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.ibotaodz.com/modules/article/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.librarylist@tag.li",
   "name": "class.info@tag.span.0@tag.a@text",
   "bookUrl": "class.info@tag.span.0@tag.a@href",
   "author": "class.info@tag.span.1@text",
   "lastChapter": "class.last@tag.a@text",
   "coverUrl": "class.pt-ll-l@tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.w-left@tag.h1@text",
   "author": "class.novelinfo-l@tag.li.0@text##作者：",
   "intro": "class.novelintro@text##各位书友要是.*",
   "lastChapter": "class.novelinfo-l@li@a@text",
   "coverUrl": "class.novelinfo-r@tag.a@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.fulldir@tag.ul@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@textNodes"
  },
  "customOrder": 57,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "精彩东方",
  "bookSourceUrl": "https://www.jcdf99.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.jcdf99.com/modules/article/search.php?searchkey={{key}}&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.content@tag.tr!0",
   "name": "tag.td.0@tag.a@text",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text##\\/免费阅读",
   "lastChapter": "tag.td.1@tag.a@text",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "intro": "id.intro@text||class.info_contentl@text",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "class.info_img@tag.img@src",
   "tocUrl": "class.readnow@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "class.jcdf_box@tag.dd@tag.a",
   "chapterName": "text",
   "chapterUrl": "href##^##https://www.jcdf99.com"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 58,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "爱上中文",
  "bookSourceUrl": "https://www.23zw.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.23zw.net/modules/article/search.php?searchkey={{key}}&page=1,{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tag.tbody@tag.td",
   "name": "class.odd.0@text",
   "bookUrl": "class.odd.0@tag.a.0@href",
   "author": "class.odd.1@text",
   "kind": "class.even.2@text",
   "lastChapter": "class.even.0@text"
  },
  "ruleBookInfo": {
   "intro": "id.intro@tag.p@text",
   "lastChapter": "class.news@class.fl@a@text",
   "coverUrl": "id.fmimg@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.dd@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 59,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔翠小说",
  "bookSourceUrl": "https://www.bicuix.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.bicuix.com/modules/article/search.php?searchkey={{key}}&searchtype=articlename&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#nr",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "tag.td.2@text",
   "intro": "dd@text##最新章节地址：.*",
   "kind": "tag.td.4@text",
   "lastChapter": "a.1@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "coverUrl": "#fmimg@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "#list@dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 60,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "汉典古籍",
  "bookSourceUrl": "https://gj.zdic.net",
  "bookSourceType": 0,
  "searchUrl": "https://gj.zdic.net/so/?title=subject&searchword={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".ul_b_list li",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "p.0@text##作者.|\\s.*",
   "intro": "p.1@text##简介.",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "intro": "#jj_2@html"
  },
  "ruleToc": {
   "chapterList": ".mls li a||tag.html",
   "chapterName": "text##\\【.*",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#jj_2@html||#snr2@html"
  },
  "customOrder": 61,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "启迪小说",
  "bookSourceUrl": "https://m.11889.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.11889.net/search.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "section&&.pt-card li",
   "name": "class.pt-name.0@text",
   "bookUrl": "class.pt-name.0@a@href",
   "author": "class.pt-info.0@a.0@text",
   "intro": ".pt-desc@text",
   "kind": "class.pt-info.0@a.1@text&&class.pt-info.1@a@text&&class.pt-info.3@text##更新.",
   "lastChapter": ".lastchapter a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".pt-novel a.0@text",
   "author": ".pt-novel a.1@text",
   "intro": ".intro@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".pt-novel a.2@text&&class.pt-info.2@text##更新.",
   "lastChapter": ".ptm-list-view a.0@text",
   "coverUrl": ".baseinfo img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".ptm-list-view li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": ".chaptercontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 62,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "话本小说",
  "bookSourceUrl": "https://so.ihuaben.com",
  "bookSourceType": 0,
  "searchUrl": "https://so.ihuaben.com/search?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".searchresult",
   "name": "h2@text",
   "bookUrl": "h2 a@href",
   "author": "a.text-muted@text"
  },
  "ruleBookInfo": {
   "tocUrl": "text.章节目录@href"
  },
  "ruleToc": {
   "chapterList": "-.chapters p",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": ".pagination a@href",
   "updateTime": ".updateTime@text"
  },
  "ruleContent": {
   "content": "#contentsource@html"
  },
  "customOrder": 63,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "星星小说",
  "bookSourceUrl": "https://www.zbcxw.cn",
  "bookSourceType": 0,
  "searchUrl": "https://www.zbcxw.cn/search.php?key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tag.li",
   "name": "class.top clearfix@tag.h1@tag.a@text",
   "bookUrl": "class.sCboxBookParL left@tag.a@href",
   "author": "class.top clearfix@class.s2@text",
   "intro": "class.c@html",
   "kind": "class.tips clearfix@tag.a@text",
   "lastChapter": "class.bottom clearfix@tag.a@text",
   "wordCount": "class.top clearfix@class.s4@text",
   "coverUrl": "class.sCboxBookParL left@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.other right@class.left@text",
   "author": "class.other right@class.s2@tag.a@text",
   "intro": "class.brief@html",
   "kind": "class.tips clearfix@tag.a.0@text",
   "lastChapter": "class.news clearfix@tag.a@text",
   "wordCount": "class.other right@class.s4@text",
   "coverUrl": "class.imgBox left@tag.img@src",
   "tocUrl": "class.button clearfix@tag.a.0@href"
  },
  "ruleToc": {
   "chapterList": "id.chapter",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.txt@html"
  },
  "customOrder": 64,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "书仓网",
  "bookSourceUrl": "https://m.shucang.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.shucang.cc/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list li",
   "name": "a.1@text##最新.*|更新.*|全文.*|免费|全集|笔趣阁",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.2@text",
   "kind": "span@text",
   "lastChapter": "a.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content##最新.*|更新.*|全文.*|免费|全集|笔趣阁",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro p.0@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##T.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".read li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".pshucang_content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 65,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "追呦文学",
  "bookSourceUrl": "https://m.zhuiyo.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.zhuiyo.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.2@text",
   "kind": "span.0:1@text",
   "lastChapter": "a.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro p.0:1@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##T.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".read li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".pzhuiyocom_content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 66,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "斋书苑",
  "bookSourceUrl": "https://www.zhaishuyuan.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.zhaishuyuan.org/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#sitembox dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "dd.2@text",
   "kind": "span.2:3:5@text##小说|\\s.*",
   "lastChapter": "a.3@text",
   "wordCount": "span.4@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".booktitle h1@text",
   "author": "#author a@text",
   "intro": "#bookintro@html##各位书友要.*",
   "kind": ".count span.0:1@text&&.uptime span@text##小说|\\s.*",
   "lastChapter": "#readerlist a.-1@text##\\s-|正文.",
   "wordCount": ".count span.3@text",
   "coverUrl": "#bookimg img@src"
  },
  "ruleToc": {
   "chapterList": "#readerlist li a",
   "chapterName": "text##\\s-|正文.",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@p@text",
   "nextContentUrl": "#next_url@href"
  },
  "customOrder": 67,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "360小说",
  "bookSourceUrl": "https://www.360xs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.360xs.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=articlename&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#article_info",
   "name": "h1@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "intro": "a.-3@title##简介.|各位书友.*",
   "kind": "a.3@text&&li.4:3@text##小说|.*：",
   "lastChapter": "a.4@text##.*\\.",
   "wordCount": "li.2@text##字|.*：",
   "coverUrl": "img.1@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##简介.|各位书友.*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content##.*\\.|正文.",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[name=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": "#index_list!-1@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#read_content@textNodes"
  },
  "customOrder": 68,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "骑士小说",
  "bookSourceUrl": "https://www.74txts.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.74txts.com/so/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.book-coverlist",
   "name": "tag.h4@tag.a.0@text",
   "bookUrl": "tag.h4@tag.a.0@href",
   "author": "tag.small@text",
   "intro": "tag.p.0@text",
   "coverUrl": "tag.a.0@style##background-image:url\\(|\\)"
  },
  "ruleBookInfo": {
   "name": "class.bookTitle@text",
   "author": "class.booktag@tag.a.0@text",
   "intro": "id.bookIntro@textNodes",
   "kind": "class.breadcrumb@tag.li.1@tag.a.0@text",
   "lastChapter": "text.最新章节@tag.a.0@text",
   "wordCount": "class.booktag@tag.span.0@text",
   "coverUrl": "class.img-thumbnail@src"
  },
  "ruleToc": {
   "chapterList": "id.newlist@tag.dd",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.booktxt@tag.p@textNodes##如遇到章节错误，请关闭浏览器的阅读/畅读/小说模式并且关闭广告屏蔽过滤功能，稍后尝试刷新。|章未完，点击下一页继续阅读。|[(本章完)]",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 69,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "起舞中文",
  "bookSourceUrl": "https://www.75zhongwen.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.75zhongwen.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#sitembox dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text",
   "intro": "dd.2@text",
   "kind": "span.1:2:4@text##\\s.*",
   "lastChapter": "a.2@text",
   "wordCount": "span.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro p.0@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 70,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "七界小说",
  "bookSourceUrl": "https://www.7jie.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.7jie.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#sitembox dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text",
   "intro": "dd.2@text",
   "kind": "span.1:2:4@text##\\s.*",
   "lastChapter": "a.2@text",
   "wordCount": "span.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro p.0@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 71,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "九桃小说",
  "bookSourceUrl": "https://www.9txs.org",
  "bookSourceType": 0,
  "searchUrl": "https://so.9txs.org/www/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".library li",
   "name": "a.1@text##全文.*|免费.*|最新.*",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.1@text",
   "kind": "a.3@text&&span@text",
   "lastChapter": "a.4@text##.*：",
   "wordCount": "p.0@text##.*\\|",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content##全文.*|免费.*|最新.*",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".read dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 72,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "巴巴鱼",
  "bookSourceUrl": "https://www.babayu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.babayu.com/search.html,{\"method\":\"POST\",\"body\":\"wd={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "p.0@textNodes",
   "intro": "p.1@textNodes",
   "kind": "span.0@text&&p.2@textNodes##\\s.*",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".book-intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".catalogbtn@href"
  },
  "ruleToc": {
   "chapterList": "-.chapter-list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#BookText@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 73,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "奇书网",
  "bookSourceUrl": "https://www.suyingwang.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.suyingwang.net/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#sitembox dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text",
   "intro": "dd.2@text",
   "kind": "span.1:2:4@text##\\s.*",
   "lastChapter": "a.2@text",
   "wordCount": "span.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro p.0@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 74,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "千千小说",
  "bookSourceUrl": "https://www.xqqxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xqqxs.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".c_row",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.3@text",
   "intro": "div.5@text",
   "kind": "span.5:9:-1@text",
   "lastChapter": "a.3@text##正正文\\s|正文\\s|正一文\\s|正六文\\s",
   "wordCount": "span.7@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content##正正文\\s|正文\\s|正一文\\s|正六文\\s",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".box_info a.-1@href"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text##正正文\\s|正文\\s|正一文\\s|正六文\\s",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#booktext@textNodes"
  },
  "customOrder": 75,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "2K中文",
  "bookSourceUrl": "https://m.2kzw.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.2kzw.cc/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list-item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*:",
   "intro": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:lastest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".more a@href"
  },
  "ruleToc": {
   "chapterList": ".last9 li a",
   "chapterName": "text##返回.*简介",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "#pb_next@href"
  },
  "customOrder": 76,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "乐文小说",
  "bookSourceUrl": "https://m.lwlewen.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.lwlewen.net/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list-item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*:",
   "intro": "span.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".info strong@text",
   "author": ".info a.0@text",
   "intro": ".intro@html##简介.",
   "kind": ".info a.1@text&&.info p.3:4@text##.*：|\\s.*",
   "lastChapter": ".info a.2@text",
   "coverUrl": "tbody.0@img@src",
   "tocUrl": "text.章节目录@href"
  },
  "ruleToc": {
   "chapterList": ".last9 li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "#pb_next@href"
  },
  "customOrder": 77,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔下文学",
  "bookSourceUrl": "https://www.99bxwx.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.99bxwx.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#sitembox dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text",
   "intro": "dd.2@text",
   "kind": "span.1:2:-1@text##\\s.*",
   "lastChapter": "a.-1@text",
   "wordCount": "span.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro p.0@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 78,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "飞速中文 · feibzw.com",
  "bookSourceUrl": "https://www.feibzw.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.feibzw.com/search.aspx?s={{key}}&submit=",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".nlist",
   "name": "h3 a@text",
   "bookUrl": "h3 a@href##(\\d+)##https://www.feibzw.com/Html/$1/index.html###",
   "author": ".author@text",
   "intro": ".nintro@text",
   "kind": ".ncate@text&&.nstate@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:title\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterlist ul li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "updateTime": "title##更新字数:"
  },
  "ruleContent": {
   "content": "#content>p@html"
  },
  "customOrder": 79,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "yolo52/Yuedu · GPL-3.0 · 9e9eb4ec08"
 },
 {
  "bookSourceName": "宁一中文",
  "bookSourceUrl": "https://www.ningyi.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.ningyi.org/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".mySearch ul",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "li.2@text##.*：",
   "kind": "li.5:4@text##.*：",
   "lastChapter": "a.1@text",
   "wordCount": "li.3@text##.*："
  },
  "ruleBookInfo": {
   "name": ".bookTitle@text",
   "author": ".col-md-10 a.0@text",
   "intro": "#bookIntro@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".col-md-10 a.1@text&&.col-md-10 p.3@text##.*：|小说|\\s.*",
   "lastChapter": ".col-md-10 a.2@text",
   "wordCount": ".col-md-10 span.0@text##.*：",
   "coverUrl": "#bookIntro img@src"
  },
  "ruleToc": {
   "chapterList": ".panel-chapterlist!0@dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@textNodes",
   "nextContentUrl": "#linkNext@href"
  },
  "customOrder": 80,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "第九中文",
  "bookSourceUrl": "https://m.dijiubook.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.dijiubook.net/search/,{\"method\":\"POST\",\"body\":\"name=searchtype&submit=&searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".SHsectionThree-middle p",
   "name": "a.1@text##免费.*",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "a.0@text"
  },
  "ruleBookInfo": {
   "name": ".block h2@text##免费.*",
   "author": ".block a.2@text",
   "intro": ".intro_info p@html",
   "kind": ".block a.3@text&&.block p.4:5@text##小说|.*：|\\s.*",
   "lastChapter": ".block a.4@text",
   "coverUrl": ".block img@src",
   "tocUrl": ".chapter@a.-1@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li",
   "chapterName": "a@text##返回书籍.*",
   "chapterUrl": "a@href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#neirong@html",
   "nextContentUrl": "#pb_next@href"
  },
  "customOrder": 81,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "格格党",
  "bookSourceUrl": "https://m.ggdang.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.ggdang.cc/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".clearfix",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".info h1@text",
   "author": ".info a.0@text",
   "intro": ".intro@html##各位书友要.*",
   "kind": ".info span.1:2:3@text##.*：|小说|\\s.*",
   "lastChapter": ".info a.2@text",
   "coverUrl": "img@src",
   "tocUrl": ".read-link a.1@href"
  },
  "ruleToc": {
   "chapterList": ".chapter-list li a",
   "chapterName": "text##返回.*简介|[wW][\\w\\.]*[mM]",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": ".next@href"
  },
  "customOrder": 82,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "台灣小說",
  "bookSourceUrl": "https://m.xsw.tw",
  "bookSourceType": 0,
  "searchUrl": "https://m.xsw.tw/modules/article/wap_search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=all\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": ".bookname@text",
   "bookUrl": ".bookname a@href",
   "author": ".author@text",
   "intro": ".intro_line@text",
   "lastChapter": ".update a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@text",
   "author": ".block tag.a.0@text",
   "intro": ".intro_info@text",
   "kind": "tag.p.-4@text&&tag.p.-3@text&&tag.p.-2@text##更新：|0:00:00|分類：|狀態：",
   "lastChapter": ".block tag.a.2@text",
   "coverUrl": ".block_img2 img@src"
  },
  "ruleToc": {
   "chapterList": "-.chapter li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": ".book_more a@href||.next@href##page-1.html##page-1-1.html"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 83,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "同人圈",
  "bookSourceUrl": "https://tongrenquan.org",
  "bookSourceType": 0,
  "searchUrl": "https://tongrenquan.org/e/search/indexstart.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bk",
   "name": "h3@text##\\(\\S+",
   "bookUrl": "a.0@href",
   "author": ".booknews@ownText##.*：",
   "intro": "p@text##简介.",
   "kind": "label@text",
   "lastChapter": "h3@text##\\S+\\(|\\)",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".infos h1@text##\\(\\S+",
   "author": ".date span@text##.*：",
   "intro": ".infos p@html",
   "kind": ".menNav a.1@text&&.date@textNodes##.*：|小说",
   "lastChapter": ".book_list a.-1@text",
   "coverUrl": ".pic img@src"
  },
  "ruleToc": {
   "chapterList": ".book_list a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".read_chapterDetail@html"
  },
  "customOrder": 84,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "圣武书库",
  "bookSourceUrl": "https://www.swskw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.swskw.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "table@tbody@tr",
   "name": "a.0@text##.*《|》",
   "bookUrl": "a.0@href",
   "author": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "wordCount": "[property$=status]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".row@.col-md-6",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#cont-body@html",
   "nextContentUrl": "class.col-md-6 text-center@tag.a.2@href"
  },
  "customOrder": 85,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "百合小说",
  "bookSourceUrl": "https://m.baihexs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.baihexs.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".cover p",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "textNodes##\\/|\\s",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2 a.1@text",
   "author": ".block_txt2 p.2@text##.*：",
   "intro": ".intro_info@html",
   "kind": ".block_txt2 p.3:4:5@text##.*：",
   "lastChapter": ".block_txt2 a.3@text",
   "coverUrl": ".block_img2 img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@textNodes"
  },
  "customOrder": 86,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "果冻小说",
  "bookSourceUrl": "https://m.guodongxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.guodongxs.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".line",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "textNodes##\\/|\\s",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2 a.1@text",
   "author": ".block_txt2 p.2@text##.*：",
   "intro": ".intro_info@html",
   "kind": ".block_txt2 p.3:4:5@text##.*：",
   "lastChapter": ".block_txt2 a.3@text",
   "coverUrl": ".block_img2 img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 87,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "薯条小说",
  "bookSourceUrl": "https://m.shutiaoxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.shutiaoxs.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".cover p",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "textNodes##\\/|\\s",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2 a.1@text",
   "author": ".block_txt2 p.2@text##.*：",
   "intro": ".intro_info@html",
   "kind": ".block_txt2 p.3:4:5@text##.*：",
   "lastChapter": ".block_txt2 a.3@text",
   "coverUrl": ".block_img2 img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@textNodes"
  },
  "customOrder": 88,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "33言情",
  "bookSourceUrl": "https://www.33yq.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.33yq.org/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#alistbox",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*：",
   "intro": ".intro@text",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "#info p.1:3@text##.*：|\\(.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content p@html"
  },
  "customOrder": 89,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "风雨小说",
  "bookSourceUrl": "https://www.44pq.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.44pq.org/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 90,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "武林中文",
  "bookSourceUrl": "https://www.50zw.co",
  "bookSourceType": 0,
  "searchUrl": "https://www.50zw.co/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 91,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "武林中文 · 50zw.com",
  "bookSourceUrl": "https://www.50zw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.50zw.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".bookinfo_intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.chapterlist.1@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 92,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "69书吧 · 69book.net",
  "bookSourceUrl": "https://www.69book.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.69book.net/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "tag.td.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.5:4@text",
   "lastChapter": "tag.td.1@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".bookinfo_intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterlist li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 93,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "69书吧 · 69shu.io",
  "bookSourceUrl": "https://www.69shu.io",
  "bookSourceType": 0,
  "searchUrl": "https://www.69shu.io/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".bookinfo_intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterlist li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 94,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "69中文网",
  "bookSourceUrl": "https://www.69zww.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.69zww.cc/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 95,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "八一中文",
  "bookSourceUrl": "https://www.81zw.io",
  "bookSourceType": 0,
  "searchUrl": "https://www.81zw.io/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 96,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔趣阁 · bqg34.net",
  "bookSourceUrl": "https://www.bqg34.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqg34.net/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".mulu_list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 97,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "风雨小说 · fengyu.la",
  "bookSourceUrl": "https://www.fengyu.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.fengyu.la/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 98,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "给力文学",
  "bookSourceUrl": "https://www.geilwx.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.geilwx.cc/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".book-coverlist",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "small@text##\\s.*",
   "intro": "p@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#bookIntro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".panel-chapterlist dd a",
   "chapterName": "text##查看全部.*",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@textNodes",
   "nextContentUrl": "#linkNext@href"
  },
  "customOrder": 99,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "红莲相依",
  "bookSourceUrl": "https://www.hlxyxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.hlxyxs.com/search.php,{\"method\":\"POST\",\"body\":\"search={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.3@text",
   "lastChapter": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro@html##简介.|各位书友要.*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.list-group.1@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 100,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "卡门小说",
  "bookSourceUrl": "https://www.kmzjw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.kmzjw.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".category-div",
   "name": "h3@text",
   "bookUrl": "a.1@href",
   "author": "span@text",
   "intro": ".intro@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".info-main a.0@text",
   "intro": ".info-main-intro@html",
   "kind": ".info-title a.1@text&&.info-main span.1@text##.*：|小说|\\s.*",
   "lastChapter": ".info-main a.4@text##.*：",
   "coverUrl": ".info-main img@data-original"
  },
  "ruleToc": {
   "chapterList": ".info-chapters a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@p@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 101,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "落秋中文",
  "bookSourceUrl": "https://www.lqbook.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.lqbook.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": ".update a@text",
   "coverUrl": ".img_in img@src"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 102,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "梅雨小说",
  "bookSourceUrl": "https://www.meiyuxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.meiyuxs.com/search.php,{\"method\":\"POST\",\"body\":\"search={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.3@text",
   "lastChapter": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".intro@html##简介.|各位书友要.*",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.list-group.1@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 103,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "千千小说 · qqxs.la",
  "bookSourceUrl": "https://www.qqxs.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.qqxs.la/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapterlist li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 104,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "燃文小说",
  "bookSourceUrl": "https://www.ranwen8.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.ranwen8.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".bookinfo_intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.chapterlist.1@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 105,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "下书网",
  "bookSourceUrl": "https://www.shutxt.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.shutxt.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&keyboard={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".sbintro",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "intro": "div.1@text##简介.",
   "kind": "div.2@text##.*状态.",
   "wordCount": "div.2@text##.*更新.|\\s.*"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".neirong@html##分享到.",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "wordCount": ".xinxi li.2@text##字数.",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#yuedu td.0@li%%td.1@li%%td.2@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".zw@html"
  },
  "customOrder": 106,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "小说旗 · xiaoshuo7.net",
  "bookSourceUrl": "https://www.xiaoshuo7.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.xiaoshuo7.net/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".zjlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 107,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "小说天堂",
  "bookSourceUrl": "https://www.xstt5.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xstt5.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&keyboard={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".sbintro",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "intro": "div.1@text##简介.|\\s",
   "kind": "div.2@text##.*状态.",
   "wordCount": "div.2@text##.*更新.|状态.*"
  },
  "ruleBookInfo": {
   "name": "h1@text##txt.*",
   "author": "a.0@text",
   "intro": "p@html",
   "kind": "a.1@text&&li.3:5@text##写作进程.|更新时间.|小说",
   "lastChapter": "tbody a.-1@text",
   "coverUrl": "img.0@src",
   "init": "#zuo"
  },
  "ruleToc": {
   "chapterList": "tbody@td.0@li%%tbody@td.1@li%%tbody@td.2@li",
   "chapterName": "a@text##正文.",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".zw@html"
  },
  "customOrder": 108,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "泽夜书吧",
  "bookSourceUrl": "https://www.yeshuba.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.yeshuba.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.nr||id.sitebox@tag.dl",
   "name": "tag.h3@tag.a.-1@text",
   "bookUrl": "tag.h3@tag.a@href",
   "intro": "class.book_des@text",
   "kind": "tag.span.0@text&&tag.span.1@text",
   "lastChapter": "tag.a.-1@text",
   "coverUrl": "tag.img@_src"
  },
  "ruleBookInfo": {
   "name": "class.d_title@tag.h1@text",
   "author": "class.p_author@text",
   "intro": "id.bookintro@text",
   "lastChapter": "id.uptime@tag.span@text",
   "coverUrl": "tag.img@src",
   "tocUrl": "text.更多目录@href"
  },
  "ruleToc": {
   "chapterList": "class.chaw_c@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.TextContent@html"
  },
  "customOrder": 109,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "苍穹小说",
  "bookSourceUrl": "https://m.doupocangqiong1.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.doupocangqiong1.com/search.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.pt-card pt-card-3@tag.li",
   "name": "class.pt-name@tag.a@text",
   "bookUrl": "class.pt-name@tag.a@href",
   "author": "class.pt-author@text",
   "lastChapter": "class.pt-author ptm-text-cut@tag.a@text",
   "coverUrl": "class.pt-cover@tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.baseinfo@class.pt-novel@class.pt-name@tag.a@text",
   "author": "class.baseinfo@class.pt-novel@class.pt-info.0@tag.a@text",
   "intro": "class.intro@text",
   "kind": "class.baseinfo@class.pt-novel@class.pt-info.1@tag.a@text",
   "lastChapter": "class.ptm-card-content pt-dir@class.ptm-list-view@tag.li.0@tag.a@text",
   "coverUrl": "class.baseinfo@tag.img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": "class.ptm-list-view@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "class.pt-dir-sel@tag.ul@tag.li@tag.a@href"
  },
  "ruleContent": {
   "content": "id.articlecon@tag.p!0:-1@text",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 110,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "2K小说",
  "bookSourceUrl": "https://m.fpzw.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.fpzw.org/modules/article/so.php,{\"method\":\"POST\",\"body\":\"searchtype=keywords&searchkey={{key}}&submit=&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".hot_sale",
   "name": "p.0@text",
   "bookUrl": "a@href",
   "author": "p.1@text##.*：",
   "intro": "p.2@text##简介.|\\s",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "-class.chapter@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 111,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "言情中文",
  "bookSourceUrl": "https://www.17zw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.17zw.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".novelslistss li||.l li",
   "name": ".s2@text",
   "bookUrl": "a.0@href",
   "author": ".s4@text",
   "kind": ".s1@text&&.s5@text##\\[|\\]|小说|\\s.*",
   "lastChapter": ".s3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 112,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔下文学 · bixia66.com",
  "bookSourceUrl": "https://www.bixia66.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.bixia66.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.1@text",
   "kind": "p.3:2@text"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "h3 a@text",
   "intro": ".info2 p@html##重要通知.*|各位书友要(.|\\n)*",
   "kind": ".info3 p.0@ownText&&.info3 span@text##.*类别.|小说.*|\\/.*|\\s",
   "lastChapter": ".info3 a.-1@text",
   "coverUrl": ".info1 img@src"
  },
  "ruleToc": {
   "chapterList": "class.list-charts.1@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content-ext@textNodes",
   "nextContentUrl": ".next a@href"
  },
  "customOrder": 113,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔下文学 · bxwx.io",
  "bookSourceUrl": "https://www.bxwx.io",
  "bookSourceType": 0,
  "searchUrl": "https://www.bxwx.io/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".novelslistss li||.l li",
   "name": ".s2@text",
   "bookUrl": "a.0@href",
   "author": ".s4@text",
   "kind": ".s1@text&&.s5@text##小说|\\[|\\]|\\s.*",
   "lastChapter": ".s3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@html",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 114,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "书包网",
  "bookSourceUrl": "https://www.ebookbao.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.ebookbao.net/index.php?s=/web/index/search,{\"method\":\"POST\",\"body\":\"name={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".novelslist2 li!0",
   "name": ".s2@text",
   "bookUrl": "a.0@href",
   "author": ".s4@text",
   "kind": ".s6@text",
   "lastChapter": ".s3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 115,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "书快小说",
  "bookSourceUrl": "https://www.shukuai.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.shukuai.net/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list_ul li",
   "name": ".p2@text##全文.*",
   "bookUrl": "a.0@href",
   "author": ".p3@text",
   "kind": ".p6@text&&.p5@text",
   "lastChapter": ".p4@text"
  },
  "ruleBookInfo": {
   "name": "h3@text##全文.*",
   "author": ".wenzhang a.0@text",
   "intro": ".wenzhang@.p5@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".wenzhang@.p1@text&&.wenzhang@.p2@text&&.wenzhang font@text##.*：|小说|\\s.*",
   "lastChapter": ".wenzhang@.p6 a@text",
   "coverUrl": ".zhutu img@src"
  },
  "ruleToc": {
   "chapterList": "class.list.0@li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr_content@textNodes"
  },
  "customOrder": 116,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "选书网",
  "bookSourceUrl": "https://www.xuanshu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xuanshu.com/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "td.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.3@text",
   "lastChapter": "td.1@text"
  },
  "ruleBookInfo": {
   "name": ".info_des h1@text",
   "author": ".info_des dl.0@text##.*：",
   "intro": ".intro@html",
   "kind": "#info dd a.1@text&&.info_des dl.2@text##.*：|\\s.*",
   "lastChapter": ".info_des dl.3@a@text",
   "coverUrl": ".tupian img@src"
  },
  "ruleToc": {
   "chapterList": ".pc_list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content1@html"
  },
  "customOrder": 117,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "同人小说",
  "bookSourceUrl": "https://tongrenshe.cc",
  "bookSourceType": 0,
  "searchUrl": "https://tongrenshe.cc/e/search/indexsearch.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bk",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "intro": "p@text##简介.|\\s",
   "kind": "label@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".infos h1@text",
   "author": ".date a@text",
   "intro": ".infos p@html",
   "lastChapter": ".book_list tag.a.-1@text",
   "coverUrl": ".pic img@src"
  },
  "ruleToc": {
   "chapterList": ".clearfix li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".read_chapterDetail@html"
  },
  "customOrder": 118,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "三三言情",
  "bookSourceUrl": "https://www.sansanyanqing.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.sansanyanqing.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&Submit=搜索\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".row li!0",
   "name": ".s2@text",
   "bookUrl": "a.0@href",
   "author": ".s4@text",
   "kind": ".s1,.s5@text",
   "lastChapter": ".s3@text"
  },
  "ruleBookInfo": {
   "intro": ".m-desc@html",
   "kind": ".fix@p.2:1:4@text##.*?：",
   "wordCount": ".fix@p.-1@span@text",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "h2:contains(正文)+div li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#content@p@html"
  },
  "customOrder": 119,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "读乐星空",
  "bookSourceUrl": "https://z.dlxk.com",
  "bookSourceType": 0,
  "searchUrl": "https://z.dlxk.com/search?k={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "li",
   "name": "a.ba@text",
   "bookUrl": "a.ba@href",
   "author": "a.book-author@text",
   "intro": "p.list-intro@text",
   "kind": ".list-tags i@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".book-info .author a@text",
   "intro": "div.intro@html&&.tags a@text",
   "kind": "a.category@text",
   "lastChapter": ".directory a@text",
   "wordCount": "p.status@text",
   "tocUrl": ".directory a@href"
  },
  "ruleToc": {
   "chapterList": ".border-t a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "p:nth-of-type(n+2)@text##章节评论(.*)|点击加载下一章"
  },
  "customOrder": 120,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "可能世界",
  "bookSourceUrl": "https://wenxue.bkneng.com",
  "bookSourceType": 0,
  "searchUrl": "https://wenxue.bkneng.com/www/search?keyword={{key}}&filter=0&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.clearfix results_details1",
   "name": "class.left results_del_R_book@tag.a@tag.span@text",
   "bookUrl": "class.left results_del_L@tag.a@href",
   "author": "class.left results_del_R_writer@tag.a@text",
   "intro": "class.left results_del_R@class.results_del_R_text@textNodes##←←←请点击收藏，谢谢！！",
   "kind": "class.clearfix results_del_R_name.1@class.left results_del_R_book@tag.span.0@ownText##\\[|\\]",
   "lastChapter": "class.left results_del_R_time@text",
   "wordCount": "class.clearfix results_del_R_name.2@class.left results_del_R_book@text##字数：",
   "coverUrl": "class.left results_del_L@tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.left bookContain_l_conh2@tag.h2@text",
   "author": "class.bookContain_l_conul1@tag.li.0@text",
   "intro": "class.bookIntroduction@textNodes##←←←请点击收藏，谢谢！！",
   "kind": "class.bookInfoNum.0@class.imformPopularity@text",
   "lastChapter": "class.left bookContain_l_conh2@class.right@tag.a@text",
   "wordCount": "class.bookInfoNum.1@class.imformPopularity@text",
   "coverUrl": "class.left bookContainImgBox@tag.img@src",
   "tocUrl": "class.lookingHot nolooking"
  },
  "ruleToc": {
   "chapterList": "class.lookingHot nolooking",
   "chapterName": "@tag.a@class.left ListName@text",
   "chapterUrl": "@tag.a@href",
   "updateTime": "class.left bookWorksClass_Main@tag.ul@tag.li.1@text"
  },
  "ruleContent": {
   "content": "class.myContent@html"
  },
  "customOrder": 121,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "鬼书集",
  "bookSourceUrl": "https://www.guishuji.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.guishuji.cc/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&tempid=1&keyboard={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#searchText li",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "lastChapter": "a.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".status@text&&[property=\"og:novel:category\"]@content##小说|.*：|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "tbody li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#BookText@html"
  },
  "customOrder": 122,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "少数派",
  "bookSourceUrl": "https://sspwenku.com",
  "bookSourceType": 0,
  "searchUrl": "https://sspwenku.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&keyboard={{key}}&page={{page}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bd dd",
   "name": "a@text",
   "bookUrl": "a@href",
   "author": "a@text",
   "intro": "p@text##.*简介.|.*文案.|\\s"
  },
  "ruleBookInfo": {
   "intro": ".article-content p.2@text&&.article-content@textNodes##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "time@text##\\s.*",
   "lastChapter": ".list a.-1@text"
  },
  "ruleToc": {
   "chapterList": ".list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 123,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "八零小说",
  "bookSourceUrl": "https://www.80xs.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.80xs.la/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=articlename\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".storelistbt5",
   "name": "a.1@text##\\《|\\》.*",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.1@text",
   "kind": "p.0@textNodes&&span.1@text&&p.2@text##.*更新.|最新.*|.*：|\\s",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "lastChapter": ".soft_info_r li.9@textNodes",
   "tocUrl": "text.在线阅读_目录@href"
  },
  "ruleToc": {
   "chapterList": "#yulan li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@textNodes"
  },
  "customOrder": 124,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "爱下电子书",
  "bookSourceUrl": "https://www.aixdzs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.aixdzs.com/bsearch?q={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".box_k li",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "tag.a.2@text",
   "intro": "tag.p.1@text",
   "kind": "i@text##\\s.*",
   "lastChapter": "tag.a.3@text",
   "wordCount": "tag.span.1@text##.*：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".d_co@html##.*简介.",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##更新到.*",
   "lastChapter": ".d_ac@tag.li.4@a@text",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".catalog li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "updateTime": "title"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 125,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "赤壁小说",
  "bookSourceUrl": "https://www.cbxs.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.cbxs.net/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&tempid=1&keyboard={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".newslist li",
   "name": "a!0@text",
   "bookUrl": "a!0@href",
   "kind": "a!1@text"
  },
  "ruleBookInfo": {
   "name": "h1!0@text",
   "author": ".authorbooks@text##作品集.+",
   "intro": ".m-bkcont p@html",
   "lastChapter": ".book-list a.-1@text",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "+dl@dd a||h1",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr1@p@text"
  },
  "customOrder": 126,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "搜猫小说",
  "bookSourceUrl": "https://www.soumal.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.soumal.com/search.html?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.secd-rank-list",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": "p.1@text",
   "kind": "a.3@text&&p.0@textNodes&&span.1@text##\\||\\s\\d+:.*|\\s",
   "lastChapter": "a.4@text##最近更新\\s|[\\(（【].*?[求更票谢乐发订合补加K].*?[】）\\)]",
   "wordCount": "em.0@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": ".name@text",
   "author": ".title .author@text",
   "intro": "pre@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".tags@a.1:0@text&&span.updatetime.fr@text##更新时间\\s:\\s",
   "lastChapter": ".cate-list a.-1@.chapter_name@text##[\\(（【].*?[求更票谢乐发订合补加K].*?[】）\\)]",
   "wordCount": ".hits span.0@text##\\s",
   "coverUrl": ".pic img.0@src"
  },
  "ruleToc": {
   "chapterList": ".cate-list li a",
   "chapterName": ".chapter_name@text##[\\(（【].*?[求更票谢乐发订合补加K].*?[】）\\)]",
   "chapterUrl": "href",
   "updateTime": ".chapter_date@text"
  },
  "ruleContent": {
   "content": ".read-content@html"
  },
  "customOrder": 127,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "三九书本网",
  "bookSourceUrl": "https://m.39ben.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.39ben.com/search/,{\"method\":\"POST\",\"body\":\"keyword={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.container search-card",
   "name": "class.sc-title@span.-2@text",
   "bookUrl": "class.sc-title@span.-2@a@href",
   "author": "class.sc-title@span.-1@text",
   "lastChapter": "class.sc-time@span.0@text"
  },
  "ruleBookInfo": {
   "tocUrl": "class.text-center book-actions@a.2@href"
  },
  "ruleToc": {
   "chapterList": "class.BGsectionThree-content@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "class.CGsectionTwo-right-bottom-page@a.1@href"
  },
  "ruleContent": {
   "content": "id.chapter-content@html",
   "nextContentUrl": "class.next@href"
  },
  "customOrder": 128,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔仙阁 · bixiange.me",
  "bookSourceUrl": "https://m.bixiange.me",
  "bookSourceType": 0,
  "searchUrl": "https://m.bixiange.me/e/search/indexpage.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list@ul@li",
   "name": "strong@a@text##\\(\\d+\\-\\d+\\)|\\(全本\\)",
   "bookUrl": "a@href##$##/",
   "intro": ".descript@a@html",
   "kind": ".tips@span.-2:-1@text##.*：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".desc@h1@text##\\(\\d+\\-\\d+\\)|\\(全本\\)",
   "coverUrl": ".cover@img@src"
  },
  "ruleToc": {
   "chapterList": ".catalog@ul@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#mycontent@p@html"
  },
  "customOrder": 129,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "御龙小说网",
  "bookSourceUrl": "https://m.dmxso.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.dmxso.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".clearfix li",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "span@textNodes",
   "intro": ".intro@text",
   "kind": "em.1:2@text",
   "wordCount": "em.0@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "kind": "[property~=(og:novel:category|og:novel:status|og:novel:update_time)]@content",
   "lastChapter": "[property=og:novel:lastest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": "#chapter-list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#chapterContent@p@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 130,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "第四小说网",
  "bookSourceUrl": "https://www.04xiaoshuo.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.04xiaoshuo.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.item",
   "name": "tag.dt.0@a@text",
   "bookUrl": "tag.dt.0@a@href",
   "author": "class.btm@a@text",
   "intro": "tag.dd@text",
   "kind": "class.btm@em@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "id.info@h1@text",
   "author": "id.info@tag.p.0@a@text",
   "intro": "id.intro@text",
   "kind": "id.info@tag.p.6@text##最后更新：",
   "lastChapter": "id.info@tag.p.5@a@text",
   "coverUrl": "id.fmimg@img@data-original",
   "tocUrl": "class.chapterlist@href"
  },
  "ruleToc": {
   "chapterList": "id.content_1@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "id.indexselect@option!0@value"
  },
  "ruleContent": {
   "content": "id.booktxt@p@html##.*准备有声小说在线收听",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 131,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "雅楠文藏",
  "bookSourceUrl": "https://www.hycmds.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.hycmds.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//div[@class=\"item\"]",
   "name": "//dl/dt/a/text()",
   "bookUrl": "a@href",
   "author": "//dl/div[@class=\"btm\"]/a/text()",
   "intro": "dd@text##\\&\\#;\\&\\#;",
   "kind": "//em[@class=\"blue visible-xs\"]/text()",
   "wordCount": "//em[@class=\"orange visible-xs\"]/text()",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:title\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##\\&\\#;\\&\\#;",
   "kind": "[property=\"og:novel:category\"]@content",
   "lastChapter": "[property=\"og:novel:lastest_chapter_name\"]@content",
   "wordCount": "p@text##(\\w+)万?字##$1字###",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#newlist dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.booktxt@p@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 132,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "yolo52/Yuedu · GPL-3.0 · 9e9eb4ec08"
 },
 {
  "bookSourceName": "旧时光文学",
  "bookSourceUrl": "https://www.oldtimescc.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.oldtimescc.net/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.l rank@class.item",
   "name": "dt@a@text",
   "bookUrl": "dt@a@href",
   "author": "class.item@class.btm@tag.a@text",
   "intro": "dd@text",
   "coverUrl": "class.item@class.image@tag.img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=chapter_name]@content",
   "wordCount": "id.info@.visible-xs.1@text##字数：|\\s",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.章节目录@href"
  },
  "ruleToc": {
   "chapterList": "#content_1@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#booktxt@p!0@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 133,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "御龙小说",
  "bookSourceUrl": "https://www.ylcjw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.ylcjw.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search-list .clearfix||.clearfix li",
   "name": "h3@text||.text@text",
   "bookUrl": "a.0@href",
   "author": ".author.1@textNodes||.author@a@textNodes",
   "intro": ".intro@textNodes",
   "kind": ".author.0@textNodes",
   "lastChapter": ".latest@textNodes",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=og:novel:lastest_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter-list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#BookText@p@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 134,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "妙镜小说",
  "bookSourceUrl": "https://esnta.com",
  "bookSourceType": 0,
  "searchUrl": "https://esnta.com/Search/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": "dl@dt@a@text",
   "bookUrl": "dl@dt@a@href",
   "author": ".btm@a.0@text",
   "intro": "dl@dd@text",
   "kind": "class.blue visible-xs@text",
   "coverUrl": ".image@a@img@src"
  },
  "ruleBookInfo": {
   "name": "#info@h1@text",
   "author": "#info@p.0@a@text",
   "intro": "#intro@text",
   "kind": ".sort@text&&.wppc@p.1@text##类别：|状态：",
   "lastChapter": "dl.0@dd.0@text",
   "coverUrl": "#fmimg@img@data-original"
  },
  "ruleToc": {
   "chapterList": "dl.1@a!0",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#booktxt@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 135,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "天籁小说 · 23sk.net",
  "bookSourceUrl": "https://m.23sk.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.23sk.net/search.php?keyword={{key}}&submit=",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".author@text",
   "intro": ".intro_line@textNodes",
   "lastChapter": "a.2@text##[\\(（【].*?[求更票谢乐发订合补加架字修Kk].*?[】）\\)]",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".block_txt2 a.1@text",
   "author": ".block_txt2 p.2@text",
   "intro": ".intro_info@html",
   "kind": ".block_txt2 p.3:4:5@text##.*：|小说|\\s.*",
   "lastChapter": ".block_txt2 a.3@text",
   "coverUrl": ".block_img2 img@src"
  },
  "ruleToc": {
   "chapterList": "div.intro:matches(正文)~ul.chapter a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 136,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "精华书阁 · richvv.com",
  "bookSourceUrl": "https://m.richvv.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.richvv.com/search.html?ie=utf-8&word={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".searchbook",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".author@text",
   "kind": ".cat@text##.*：|小说",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property~=category|status|update_time]@content##\\s..:.*|小说",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".chapter@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 137,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "望书阁",
  "bookSourceUrl": "https://m.wangshuge.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.wangshuge.com/search.php?searchkey={{key}}&submit",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".block",
   "name": "a.2@text",
   "bookUrl": "a.2@href",
   "author": "p.3@text",
   "kind": "p.2@text##.*：|小说",
   "lastChapter": "a.3@text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".block_txt2 a.1@text",
   "author": ".block_txt2 p.2@text",
   "intro": ".intro_info@html##各位书友.*|最新章节.*",
   "kind": ".block_txt2 p.3:4:5@text##.*：|小说|T.*",
   "lastChapter": ".block_txt2 a.3@text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "coverUrl": ".block_img2 img@src"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 138,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "耽美站",
  "bookSourceUrl": "https://www.aishu9999.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.aishu9999.com/search.php?kw={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "td@a",
   "name": "text##《|》|作者.*|.txt",
   "bookUrl": "href",
   "author": "text##.*作者：|.txt"
  },
  "ruleBookInfo": {
   "tocUrl": ".elsetext@a.1@href##\\.txt"
  },
  "ruleToc": {
   "chapterList": ".pagination@a!0",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content-box@html"
  },
  "customOrder": 139,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁 · biqugl.com",
  "bookSourceUrl": "https://www.biqugl.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.biqugl.com/modules/article/search.php?searchkey={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#jieqi_page_contents .c_row",
   "name": ".c_subject a.-2@text||a.1@text",
   "bookUrl": "a.0@href",
   "author": ".c_value.0@text",
   "intro": ".c_description@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property~=category|status|update_time]@content##小说|\\s\\d.*",
   "wordCount": "text.全文字数@text##全文字数：",
   "coverUrl": "[property$=image]@content",
   "tocUrl": "text.点击阅读@href"
  },
  "ruleToc": {
   "chapterList": ".index dd a",
   "chapterName": "text",
   "chapterUrl": "href",
   "updateTime": "title##，共字"
  },
  "ruleContent": {
   "content": "#acontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 140,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "喜纯",
  "bookSourceUrl": "https://www.xichubao.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xichubao.com/search?keywords={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#main@.item||.blockcontent",
   "name": "dt@text||text##错误原因：对不起，.*##搜索间隔 30 s",
   "bookUrl": "a.0@href",
   "author": ".btm@a@text",
   "intro": "dd@html",
   "kind": ".btm@em@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "#info@a.0@text",
   "intro": "#intro@html",
   "kind": "[property~=category|update_time]@content",
   "lastChapter": "#info@a.1@text",
   "wordCount": "[property$=status]@content",
   "coverUrl": "img@data-original"
  },
  "ruleToc": {
   "chapterList": "#list@a[rel=\"chapter\"]",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@p!-1@text",
   "nextContentUrl": "#next_url@href"
  },
  "customOrder": 141,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "追书帮",
  "bookSourceUrl": "https://www.zhuishubox.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.zhuishubox.com/modules/article/search.php?searchkey={{key}}&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr!0",
   "name": "class.odd.0@tag.a.0@text",
   "bookUrl": "class.odd.0@tag.a.0@href",
   "author": "class.odd.1@text",
   "kind": "class.even.2@text",
   "lastChapter": "class.even.0@tag.a.0@text",
   "wordCount": "class.even.1@text"
  },
  "ruleBookInfo": {
   "name": "class.bookPhr@tag.h2@text",
   "author": "class.bookPhr@tag.dd.0@text##作者：",
   "intro": "class.introCon@tag.p@text",
   "kind": "class.bookPhr@tag.dd.1@text##类型：|小说",
   "lastChapter": "class.renew@tag.a.0@texr#最新章节：",
   "wordCount": "class.bookPhr@tag.dd.2@text##字数：",
   "coverUrl": "class.bookImg@tag.img@src",
   "init": "class.detail@tag.div.1"
  },
  "ruleToc": {
   "chapterList": "-class.chapterCon@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.articleCon@tag.p@textNodes##一秒记住.*"
  },
  "customOrder": 142,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "乐文小说 · ilwxs.com",
  "bookSourceUrl": "https://m.ilwxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.ilwxs.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".main@ul@li",
   "name": ".bookname@text",
   "bookUrl": "a@href",
   "author": ".data.0@a.0@text",
   "intro": ".intro@text",
   "kind": "span.0@text",
   "lastChapter": "p.-1@a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##乐文小说.*观看小说\\:",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".title@a@href"
  },
  "ruleToc": {
   "chapterList": ".read@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".content@p@html##最新最快阅读.*"
  },
  "customOrder": 143,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "17K小说网",
  "bookSourceUrl": "https://search.17k.com",
  "bookSourceType": 0,
  "searchUrl": "https://search.17k.com/search.xhtml?c.q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.textlist!0",
   "name": "class.textmiddle@tag.a.0@text",
   "bookUrl": "class.textmiddle@tag.a.0@href",
   "author": "class.ls@tag.a.0@text",
   "kind": "class.bq@tag.span.1@tag.a@text",
   "coverUrl": "class.textleft@tag.img.0@src"
  },
  "ruleBookInfo": {
   "intro": "class.intro@html",
   "lastChapter": "class.NewsChapter@tag.a.-1@text",
   "tocUrl": "class.read@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "class.Volume@tag.a!0",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.p@tag.p!-1@html"
  },
  "customOrder": 144,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "芊芊小说",
  "bookSourceUrl": "https://www.qqxsqqxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.qqxsqqxs.com/search.php?keyword={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.result-item",
   "name": "h3@a@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "bookUrl": "h3@a@href",
   "author": "class.result-game-item-info-tag.0@tag.span.1@text",
   "intro": "class.result-game-item-desc@text",
   "kind": "class.result-game-item-info-tag.2@tag.span.1@text",
   "lastChapter": "class.result-game-item-info-tag.3@tag.a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "@id.info@h1@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "author": "id.info@tag.p.0@text",
   "intro": "id.intro@text",
   "kind": "id.info@tag.p.2@text##最后更新：",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "id.fmimg@img@src"
  },
  "ruleToc": {
   "chapterList": "id.list@dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 145,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "手心看书",
  "bookSourceUrl": "https://www.sxkszsw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.sxkszsw.com/search?keywords={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "intro": ".book_des@text",
   "kind": "span.0:3:1@text",
   "lastChapter": "a.-1@text",
   "wordCount": "span.4@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "#bookintro@html",
   "kind": "[property~=category|status|update_time]@content##\\s\\d.*",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".chaw_c@li",
   "chapterName": "text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.booktxt@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 146,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "笔趣阁 · ybiquge.net",
  "bookSourceUrl": "https://www.ybiquge.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.ybiquge.net/search.php?keyword={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.result-item",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "tag.p.1@text##作者.",
   "intro": "tag.p.0@text",
   "kind": "tag.p.2@text##类型.",
   "lastChapter": "tag.a.-1@text&&tag.p.-2@tag.span.1@text##..\\:.*",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "name": "id.info@tag.h1@text",
   "author": "id.info@tag.p.0@text##作.*者.",
   "intro": "id.intro@text",
   "kind": "class.con_top@tag.a.1@text",
   "lastChapter": "id.info@tag.a.-1@text&&id.info@tag.p.-2@text##最后更新.|..\\:.*",
   "coverUrl": "id.fmimg@tag.img.0@src"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.dd",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 147,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "追更人",
  "bookSourceUrl": "https://www.zhuigengren.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.zhuigengren.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search-list ul li || .book-list ul li || .clearfix.1@li",
   "name": "a@text",
   "bookUrl": "a@href",
   "author": ".info@span@text",
   "intro": ".intro@text",
   "kind": "em@text",
   "coverUrl": "mip-img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content##\\s.*",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "coverUrl": "[property$=image]@content",
   "tocUrl": ".review-more@a@href"
  },
  "ruleToc": {
   "chapterList": ".attentions ul a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "#indexselect option@value"
  },
  "ruleContent": {
   "content": "#articlecon@p@text",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 148,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "22笔趣阁",
  "bookSourceUrl": "https://m.22biqu.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.22biqu.net/ss/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": ".bookname@text",
   "bookUrl": "a@href",
   "author": "class.author.0@text##类型：.*|作者：",
   "kind": "class.author.1@text##作者：.*|类型：",
   "lastChapter": ".update a@text",
   "coverUrl": "a@img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".directoryArea:eq(1)@p@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#chaptercontent@p@html##本章未完.*",
   "nextContentUrl": "#pt_next@href"
  },
  "customOrder": 149,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "新笔趣阁",
  "bookSourceUrl": "https://m.bqg369.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.bqg369.com/Search/{{key}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "ol@class.book-li",
   "name": "class.book-title@text",
   "bookUrl": "a.0@href",
   "author": "class.book-author@text",
   "intro": "class.book-desc@text",
   "kind": "class.book-meta-r@em[0,1]@text",
   "coverUrl": "a.0@img@crs"
  },
  "ruleBookInfo": {
   "name": "h1.book-title@text##\\(.*\\)",
   "author": "class.book-meta a@a.1@text",
   "kind": "class.book-meta a@a.0@text&&#newtime@a@text##【|】",
   "lastChapter": "#newchapter@a@text",
   "coverUrl": "class.book-layout.0@img@src"
  },
  "ruleToc": {
   "chapterList": "class.novel-text-list.1@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#bodybox@p@textNodes"
  },
  "customOrder": 150,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "实验小说",
  "bookSourceUrl": "https://m.shankeruisi.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.shankeruisi.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.hot_sale",
   "name": "tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "class.author.0@text",
   "lastChapter": "class.author.1@text"
  },
  "ruleBookInfo": {
   "name": "class.title@text",
   "author": "id.book_info@li.0@text",
   "intro": "class.review@text",
   "kind": "id.book_info@li.1@text",
   "lastChapter": "id.book_info@li.3@text",
   "coverUrl": "img@src",
   "tocUrl": "text.查看完整目录@href"
  },
  "ruleToc": {
   "chapterList": "id.chapterlist@p!0",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 151,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "读书阁",
  "bookSourceUrl": "https://stxt.top",
  "bookSourceType": 0,
  "searchUrl": "https://stxt.top/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.item",
   "name": "dt@a@text",
   "bookUrl": "dt@a@href",
   "intro": "dd@textNodes",
   "coverUrl": "img.lazy@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "div#info@p.0@a@text",
   "intro": "div#intro@html",
   "kind": "p.hidden-xs.2@text##最后更新：",
   "lastChapter": "#info@.hidden-xs@a@text",
   "wordCount": "p.visible-xs.1@text##字数：",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "#newlist@dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#booktxt@p@text",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 152,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "7017k小说",
  "bookSourceUrl": "https://www.7017k.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.7017k.net/plus/search.php?kwtype=0&searchtype=&q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".ul_b_list li",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.3@text",
   "intro": "p.2@text",
   "kind": "span.0@text&&p.0@text&&.arcurl@ownText",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property~=category|status|update_time]@content##\\s.*",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".list_box li a",
   "chapterName": "text##[\\(（【].*?[求更票谢乐发订合补加K].*?[】）\\)]",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".box_box@textNodes"
  },
  "customOrder": 153,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "xx笔趣读",
  "bookSourceUrl": "https://m.xxbiqudu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xxbiqudu.com/modules/article/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "dd@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 154,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "乐文小说 · 365xs.la",
  "bookSourceUrl": "https://www.365xs.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.365xs.la/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#alistbox",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "span.0@text##.*：",
   "intro": ".intro@text",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@ownText",
   "author": "h1 em@text##作者.",
   "intro": ".intro@html",
   "kind": ".bread-crumbs a.1@text&&.top span.1@textNodes##\\s.*",
   "lastChapter": ".last a@text",
   "coverUrl": ".pic img@src",
   "tocUrl": ".btopt a@href"
  },
  "ruleToc": {
   "chapterList": ".link_14 dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@p@text"
  },
  "customOrder": 155,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔趣阁 · bqg.fun",
  "bookSourceUrl": "https://www.bqg.fun",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqg.fun/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.4@text",
   "coverUrl": "a.0@href##(\\d+)##https://images.bqg.fun/novel_$1/ncs_$1.jpg###"
  },
  "ruleBookInfo": {
   "name": "#info h1@text",
   "author": "#info p.0@text##.*：",
   "intro": "#list p@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "#info p.2@text##.*：|小说.*",
   "lastChapter": "#info a.2@text",
   "coverUrl": "#fmimg img@src"
  },
  "ruleToc": {
   "chapterList": "#list dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#booktext@html"
  },
  "customOrder": 156,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "品书客",
  "bookSourceUrl": "https://www.pinshuke.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.pinshuke.org/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.novelslist2@tag.li!0",
   "name": "class.s2@tag.a@text",
   "bookUrl": "class.s2@tag.a@href",
   "author": "class.s4@text",
   "kind": "class.s6@text",
   "lastChapter": "class.s3@tag.a@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.dd!0:1:2:3:4:5:6:7:8",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@html##天才一秒记住.*无广告！|章节错误.*"
  },
  "customOrder": 157,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "四三中文",
  "bookSourceUrl": "https://www.zw43.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.zw43.com/modules/article/search.php?searchkey={{key}}&submit=%CB%D1%CB%F7&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr",
   "name": "tag.td.0@tag.a@text##\\（+.*",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.4@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content"
  },
  "ruleToc": {
   "chapterList": "class.zjlist@tag.dd@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html##一秒记住.*无弹窗免费阅读！|四三中文.*最新章节！"
  },
  "customOrder": 158,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "99藏书",
  "bookSourceUrl": "https://99csw.com",
  "bookSourceType": 0,
  "searchUrl": "https://99csw.com/book/search.php?s=13139900387823019677&type=站内&q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.list_box@tag.li",
   "name": "tag.h2@tag.a@text",
   "bookUrl": "tag.h2@tag.a@href",
   "author": "tag.h4.0@tag.a@text",
   "kind": "tag.h4.1@tag.a@text",
   "lastChapter": "@css:h4:contains(标签:) a@text##^|\\s+## \\#",
   "coverUrl": "tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "id.book_info@tag.h2@text",
   "author": "id.book_info@tag.h4.0@tag.a@text",
   "intro": "class.intro@tag.p@text",
   "coverUrl": "id.book_info@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.dir@tag.dd",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@children@html"
  },
  "customOrder": 159,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "乐阅读",
  "bookSourceUrl": "https://www.27k.net",
  "bookSourceType": 0,
  "searchUrl": "https://so.27k.net/search/,{\"method\":\"POST\",\"body\":\"searchtype=all&searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".newbox li",
   "name": "h3 a@text",
   "bookUrl": "h3 a@href",
   "author": "label.0@text",
   "intro": "ol@text",
   "kind": "label.1:2@text&&span.1@text##小说",
   "lastChapter": ".zxzj a@text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "wordCount": ".piaos@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".booknav2 a.0@text",
   "author": ".booknav2 a.1@text",
   "intro": ".navtxt p.0@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".booknav2 a.2@text&&.booknav2 p.2@text&&.booknav2 p.3@text##.*：|小说|.*\\s",
   "lastChapter": ".catalog a@text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "wordCount": ".booknav2 p.2@text##\\s.*",
   "coverUrl": ".bookimg2 img@src",
   "tocUrl": "text.完整目录@href"
  },
  "ruleToc": {
   "chapterList": "#chapterList li a",
   "chapterName": "text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".txtnav p!-1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 160,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "求小说网",
  "bookSourceUrl": "https://www.qiuxiaoshuo.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.qiuxiaoshuo.org/search.htm?keyword={{key}}&pn={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.panel-body@li!0",
   "name": "class.col-xs-3@a@text",
   "bookUrl": "class.col-xs-3@a@href",
   "author": "class.col-xs-2.0@text",
   "lastChapter": "class.col-xs-4@a@text"
  },
  "ruleBookInfo": {
   "name": "h1@text##作者.*",
   "author": "h1@small@text",
   "intro": "id.shot@text",
   "lastChapter": "class.list-group.0@tag.li.4@a@text",
   "coverUrl": "class.img-thumbnail@src",
   "tocUrl": "text.开始阅读@href"
  },
  "ruleToc": {
   "chapterList": "@css:#chapters-list a",
   "chapterName": "text##(正文)?(\\s+|_)|[\\(（【].*[求更谢乐发推].*[】）\\)]",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.txtContent@html"
  },
  "customOrder": 161,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "2k2k小说",
  "bookSourceUrl": "https://wwww.2kxs.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.2kxs.org/modules/article/search.php?searchkey={{key}}&submit=搜索",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.bookcon@tr",
   "name": "tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "id.booklast@text",
   "kind": "tag.p.3@text",
   "lastChapter": "tag.p.2@text",
   "coverUrl": "tag.a.0@href##/(\\d+)_(\\d+)/##/files/article/image/$1/$2/$2s.jpg"
  },
  "ruleBookInfo": {
   "intro": "class.info2@p@text",
   "lastChapter": "class.panel-body text-center info3@a@text",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "class.list-group.1@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.content-body@html##.*?\\(第\\d+\\/\\d+页\\)|.*?本章未完.*",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 162,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "书房网吧",
  "bookSourceUrl": "https://www.x36sfw.com",
  "bookSourceType": 0,
  "searchUrl": "https://wap.x36sfw.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.slide-item list1@class.hot_sale",
   "name": ".title@text",
   "bookUrl": "a.0@href",
   "author": ".author@a.1@text",
   "lastChapter": ".author.1@a@textNodes"
  },
  "ruleBookInfo": {
   "intro": "class.review@textNodes",
   "kind": ".sort@span@text",
   "coverUrl": "id.bookdetail@tag.img@src",
   "tocUrl": ".recommend@h2.1@a@href"
  },
  "ruleToc": {
   "chapterList": "id.chapterlist@p!0:-1",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@textNodes",
   "nextContentUrl": "class.Readpage@text.下一页@href"
  },
  "customOrder": 163,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "渣渣小说",
  "bookSourceUrl": "https://www.zztxt.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.zztxt.net/home/search,{\"method\":\"POST\",\"body\":\"action=search&q={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.fengtui_top@tag.dl",
   "name": "h3@text",
   "bookUrl": "h3@a@href",
   "author": "span@text",
   "intro": "p@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".jieshao@.rt.0@h1@text",
   "author": ".jieshao@.msg.0@a.0@text",
   "intro": ".jieshao@.intro@textNodes##简介：|关键词：|、",
   "kind": ".place@a.1@text&&.msg@em.1@text&&.jieshao@.msg.0@em.2@text##.*：",
   "lastChapter": "class.msg@tag.em.3@text##最新章节：",
   "coverUrl": ".jieshao@.lf.0@img@src"
  },
  "ruleToc": {
   "chapterList": "class.mulu.1@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 164,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "换源小说网",
  "bookSourceUrl": "https://www.huanyuan.app",
  "bookSourceType": 0,
  "searchUrl": "https://www.huanyuan.app/so/search.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.library.0@tag.li",
   "name": "class.bookname.0@text",
   "bookUrl": "class.bookname.0@href",
   "author": "class.author.0@text",
   "intro": "class.intro.0@text",
   "lastChapter": "class.chapter.0@text",
   "coverUrl": "class.bookimg.0@tag.img.0@src"
  },
  "ruleBookInfo": {
   "tocUrl": "class.more.1@tag.a.0@href"
  },
  "ruleToc": {
   "chapterList": "tag.dd",
   "chapterName": "tag.a.0@ownText",
   "chapterUrl": "tag.a.0@href",
   "nextTocUrl": "tag.a.0@tag.span.0@text"
  },
  "ruleContent": {
   "content": "id.bodybox.0@html"
  },
  "customOrder": 165,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "中意文学",
  "bookSourceUrl": "https://www.zhongyi6.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.zhongyi6.com/books/search/{{key}}/page_{{page}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "li.clearfix2",
   "name": "h5@text",
   "bookUrl": "a.0@href",
   "author": ".text_m@text",
   "intro": ".t_c.1@text",
   "kind": ".t_t@a.-1@text&&.m_l_b@text",
   "wordCount": ".t_c.0@text##字",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": "#chapterDirectory@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#body@html"
  },
  "customOrder": 166,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "全本窝",
  "bookSourceUrl": "https://m.quanbenwo.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.quanbenwo.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "h3@a@text",
   "bookUrl": "tag.a.0@href",
   "author": "class.book_other@text##连载|完结",
   "intro": "class.book_des@text",
   "kind": "class.book_other@tag.span@text"
  },
  "ruleBookInfo": {
   "name": "tag.em@text",
   "author": "class.xq_bookne@tag.div.2@text##作者：",
   "intro": "class.bookintro@textNodes##  |文案：##<br>",
   "kind": "class.xq_bookne@tag.div.3@text&&class.xq_bookne@tag.div.4@text##类别：|状态：",
   "lastChapter": "id.newlist@tag.li.0@text##-\\W?0*(\\d+)-\\W?0*(\\d+)##•$1-$1",
   "wordCount": "class.xq_bookne@tag.div.5@text##字数：",
   "tocUrl": "class.btn_book@tag.a.-1@href"
  },
  "ruleToc": {
   "chapterList": "id.readerlist@tag.li",
   "chapterName": "tag.a@text##-.*",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@href",
   "updateTime": "a@text##.*-\\s"
  },
  "ruleContent": {
   "content": "id.YiJianZhan@textNodes"
  },
  "customOrder": 167,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "手机小说下载",
  "bookSourceUrl": "https://www.xsjtxt.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xsjtxt.com/search.php?s=&searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.list@tag.li",
   "name": "tag.a@text##\\《|\\》.*",
   "bookUrl": "tag.a@href",
   "author": "class.s@text##连载.*",
   "kind": "text.连载@text##.*连载.|更新.*",
   "lastChapter": "class.s@text##.*更新.",
   "coverUrl": "tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "tocUrl": "text.在线阅读@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "class.pc_list.1@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content1@html"
  },
  "customOrder": 168,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "新笔趣阁 · xinbiquge.org",
  "bookSourceUrl": "https://wap.xinbiquge.org",
  "bookSourceType": 0,
  "searchUrl": "https://wap2.xinbiquge.org/book/search.aspx?ie=utf-8&siteid=xinbiquge.org&s=000&key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.hot_sale hot_saleEm",
   "name": "class.title@text",
   "bookUrl": "a@href",
   "author": "class.author@span@text"
  },
  "ruleBookInfo": {
   "name": "class.name@text",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "wordCount": "class.dd_box.1@span.1@text##字数：",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.book_last.2@dl@dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@html",
   "nextContentUrl": "text.下一@href"
  },
  "customOrder": 169,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "鸟书网吧",
  "bookSourceUrl": "https://m.99mk.la",
  "bookSourceType": 0,
  "searchUrl": "https://m.99mk.la/search.php?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.bookbox",
   "name": "class.bookname@tag.a@text",
   "bookUrl": "class.bookname@tag.a@href",
   "author": "class.author@text",
   "kind": "class.cat@text##分类：",
   "lastChapter": "class.update@a@text",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.name@text",
   "author": "class.dd_box.0@span.0@text",
   "intro": "class.book_about@dd@text",
   "kind": "class.dd_box.0@span.1@text##分类：",
   "lastChapter": "class.viewinfo book_last@tag.a.0@text",
   "wordCount": "class.dd_box.1@span.1@text##字数：",
   "coverUrl": "tag.img@src",
   "tocUrl": "class.book_more@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "class.book_last@dd",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 170,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "耽美小说",
  "bookSourceUrl": "https://m.dmxsw.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.dmxsw.org/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bk@a",
   "name": "a@text",
   "bookUrl": "a@href",
   "author": ".autor@text##作者：",
   "kind": ".date@text"
  },
  "ruleBookInfo": {
   "name": "h1text",
   "intro": "@p@html",
   "kind": ".tags@a@text&&.date@span.1@text##时间："
  },
  "ruleToc": {
   "chapterList": ".clearfix@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".read_article@p@html"
  },
  "customOrder": 171,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "三九书屋",
  "bookSourceUrl": "https://m.sanjiushuwu.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.sanjiushuwu.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "h3@tag.a.0@text",
   "bookUrl": "tag.a@href",
   "author": "class.book_other@textNodes",
   "intro": "class.book_des@text",
   "kind": "class.book_other@span@text##\\|",
   "wordCount": "class.tag-small blue@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "class.one@text",
   "author": "class.xq_bookne@tag.div.2@text",
   "intro": "class.bookintro@text",
   "kind": "class.xq_bookne@tag.div.3@text&&class.xq_bookne@tag.div.4@text##类别：|状态：",
   "lastChapter": "id.newlist@tag.ul@tag.li.0@tag.a@text",
   "wordCount": "class.xq_bookne@tag.div.5@text##字数：",
   "coverUrl": "class.bookimg@img@src",
   "tocUrl": "class.btn_book@tag.a.3@href"
  },
  "ruleToc": {
   "chapterList": "id.readerlist@tag.ul@tag.li",
   "chapterName": "a@text##\\>",
   "chapterUrl": "a@href",
   "nextTocUrl": "text.下一页@href||option@value"
  },
  "ruleContent": {
   "content": "id.YiJianZhan@html##本章未完.*继续阅读|上一章|目录|下一页|上一页|下一章",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 172,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "冬日小说",
  "bookSourceUrl": "https://www.drxsw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.drxsw.com/zh_hant/s.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=articlename\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "intro": "dd.2@text",
   "kind": "span@text&&dd.1@text##小.*|.*：",
   "lastChapter": "a.2@text",
   "coverUrl": "img@data-src"
  },
  "ruleBookInfo": {
   "name": ".d_title@h1@text",
   "author": ".p_author@text",
   "intro": "id.bookintro@p@html",
   "kind": "id.count@span@text",
   "coverUrl": "id.bookimg@img@src"
  },
  "ruleToc": {
   "chapterList": "id.chapterList@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.TextContent@html",
   "title": "id.mlfy_main_text@h1@text"
  },
  "customOrder": 173,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "千凡小说",
  "bookSourceUrl": "https://www.qfxs123.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.qfxs123.com/search/dosearch.html,{\"method\":\"POST\",\"body\":\"q={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.jieshao",
   "name": "class.rt@h1@a@text",
   "bookUrl": ".rt@h1@a@href",
   "author": "class.msg@em@text",
   "intro": "class.intro@text",
   "kind": "class.msg@em@text",
   "coverUrl": ".lf@img@src"
  },
  "ruleBookInfo": {
   "coverUrl": ".lf@img@src"
  },
  "ruleToc": {
   "chapterList": ".mulu@tag.li",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".yd_text2@textNodes"
  },
  "customOrder": 174,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁 · quge7.com",
  "bookSourceUrl": "https://m.quge7.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.quge7.com/s?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "h4@text",
   "bookUrl": "a.1@href",
   "author": ".author@text",
   "kind": ".cat@text&&.uptime@text##.*：|\\s.*",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": ".book_more a@href"
  },
  "ruleToc": {
   "chapterList": ".book_last dd a",
   "chapterName": "text##.*页面底部",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#chaptercontent@textNodes",
   "nextContentUrl": "#pb_next@href"
  },
  "customOrder": 175,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔趣阁 · ymmzb.com",
  "bookSourceUrl": "https://m.ymmzb.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.ymmzb.com/book/Search.aspx?key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#result@li",
   "name": "h1@text",
   "bookUrl": "a.0@href",
   "intro": "p.0@text",
   "kind": "span@text",
   "lastChapter": "a.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1.1@text",
   "author": "p.0@text##.*：",
   "intro": "#_intro@text",
   "kind": "p.1:3@text##.*：",
   "lastChapter": "p.2@a@text",
   "coverUrl": ".lf2@img@src",
   "tocUrl": ".statebtn@a@href"
  },
  "ruleToc": {
   "chapterList": ".borderbom@a",
   "chapterName": "span.0@text",
   "chapterUrl": "href",
   "updateTime": "span.1@text"
  },
  "ruleContent": {
   "content": ".rdtext@html"
  },
  "customOrder": 176,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "唉中文网",
  "bookSourceUrl": "https://www.83zwz.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.83zwz.com/ss/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": "dt.0@text",
   "bookUrl": "a@href",
   "author": ".btm a@text",
   "intro": "dd@text",
   "kind": "em.1@text",
   "wordCount": "em.0@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "#info@text",
   "author": "p a.0@text",
   "intro": "#intro@text##.*精心创作的.*",
   "kind": "text.状态@text&&p.2@text&&text.最后更新@text##状态：",
   "lastChapter": "p a.1@text",
   "wordCount": "text.字数@text##字数：",
   "coverUrl": "img@data-original",
   "tocUrl": ".readbtn a.1@href"
  },
  "ruleToc": {
   "chapterList": "#list dl>a:gt(8)",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#booktxt@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 177,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "快书网",
  "bookSourceUrl": "https://www.kuaishu5.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.kuaishu5.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.item",
   "name": "tag.h3.0@tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "tag.p.1@tag.a.0@text##作者：",
   "kind": "tag.p.0@tag.span[0:1]@text",
   "lastChapter": "tag.li.0@tag.a.0@text",
   "coverUrl": "tag.img.0@src"
  },
  "ruleBookInfo": {
   "name": "//meta[@property='og:novel:book_name']/@content",
   "author": "//meta[@property='og:novel:author']/@content",
   "intro": "//meta[@property='og:description']/@content",
   "kind": "//meta[@property='og:novel:category']/@content&&//meta[@property='og:novel:status']/@content",
   "lastChapter": "//meta[@property='og:novel:latest_chapter_name']/@content",
   "wordCount": "id.info.0@tag.p.4@text##连载 \\|",
   "coverUrl": "//meta[@property='og:image']/@content"
  },
  "ruleToc": {
   "chapterList": "id.content_1.0@tag.a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "class.index-container-btn.1@href"
  },
  "ruleContent": {
   "content": "id.booktxt.0@tag.p@text"
  },
  "customOrder": 178,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "奇书中文",
  "bookSourceUrl": "https://www.qishuzw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.qishuzw.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "class.book_other@tag.span.0@text",
   "intro": "class.book_des@text",
   "kind": "class.book_other@tag.span.1@text",
   "lastChapter": "tag.a.-1@text",
   "wordCount": "class.book_other@tag.span.2@text",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.d_title@tag.h1@text",
   "author": "class.p_author@tag.a@text",
   "intro": "id.bookintro@text",
   "kind": "id.count@tag.li.0@text##分类：",
   "lastChapter": "class.chaw@tag.li.0@text",
   "wordCount": "id.count@tag.li.1@text##字数：",
   "coverUrl": "id.bookimg@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "id.chapterList@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.TextContent@html",
   "nextContentUrl": "id.next_url@href"
  },
  "customOrder": 179,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "02书屋",
  "bookSourceUrl": "https://www.02shu.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.02shu.cc/s123.php?ie=gbk&q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".author@text##.*：",
   "intro": "p@text",
   "kind": ".cat@text##.*：|小说",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "#fmimg img@src"
  },
  "ruleToc": {
   "chapterList": ".listmain dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 180,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "笔趣阁 · bqg.lol",
  "bookSourceUrl": "https://www.bqg.lol",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqg.lol/ar.php?keyWord={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".txt-list-row5 li!0",
   "name": ".s2@text",
   "bookUrl": ".s2 a@href",
   "author": ".s4@text",
   "kind": ".s1@text&&.s5@text##\\[|\\]",
   "lastChapter": ".s3@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".section-list li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".content@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 181,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "红本小说",
  "bookSourceUrl": "https://www.hbzxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.hbzxs.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.flex@tag.li",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "tag.p.0@text##\\s.*",
   "intro": "tag.p.1@text",
   "kind": "tag.span.0@text",
   "lastChapter": "tag.a.2@text",
   "wordCount": "tag.span.2@text",
   "coverUrl": "tag.img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "class.intro@textNodes",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:lastest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "id.ul_all_chapters@tag.li",
   "chapterName": "tag.a@text##正文.",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.article@tag.p@text",
   "nextContentUrl": "id.next_url@tag.a@href"
  },
  "customOrder": 182,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "下书久久",
  "bookSourceUrl": "https://www.xiashu99.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xiashu99.com/s.php?ie=gbk&q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": ".author@text##.*：",
   "intro": "p@text",
   "kind": ".cat@text##小说|.*：",
   "lastChapter": "a.2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "#intro@p!-1@html##\\+.*m",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##小说|\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".listmain dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 183,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "耽美小说 · blxsw.cc",
  "bookSourceUrl": "https://m.blxsw.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.blxsw.cc/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&tempid=1&tbname=article\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//h2",
   "name": "//h2/a//text()",
   "bookUrl": "//h2/a//@href",
   "author": "//h2/span[2]/text()"
  },
  "ruleBookInfo": {
   "kind": "//td[@class='info_text']/text()"
  },
  "ruleToc": {
   "chapterList": "//option",
   "chapterName": "/text()",
   "chapterUrl": "/@value"
  },
  "ruleContent": {
   "content": "//td[@id='text']/p[position() < last()-1]"
  },
  "customOrder": 184,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "系统流小说",
  "bookSourceUrl": "https://m.xitongliu.cn",
  "bookSourceType": 0,
  "searchUrl": "https://m.xitongliu.cn/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#nr||#sitebox dl",
   "name": "dd a.0@text",
   "bookUrl": "a.0@href",
   "author": "dd span.1@text",
   "intro": ".book_des@text",
   "kind": "dd span.2:0@text",
   "lastChapter": "dd a.1@text",
   "wordCount": "dd span.3@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:lastest_chapter_name\"]@content",
   "wordCount": "#count span.1@text",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "#chapterList li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#TextContent p@html"
  },
  "customOrder": 185,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "CP文库",
  "bookSourceUrl": "https://www.cpwenku.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.cpwenku.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": ".author!1:2@text##.*：",
   "intro": ".update@textNodes",
   "lastChapter": "a.1@text",
   "wordCount": ".author!0:2@text##.*：|字"
  },
  "ruleBookInfo": {
   "name": ".booktitle@text",
   "author": ".booktag a.0@text",
   "intro": ".bookintro@html",
   "kind": ".breadcrumb a.1@text&&.booktag span.2@text&&.booktime@text##.*：|\\s.*",
   "lastChapter": ".bookinfo p.2@a@text",
   "wordCount": ".booktag span.0@text",
   "coverUrl": ".bookcover img@src"
  },
  "ruleToc": {
   "chapterList": "#list-chapterAll dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".readcontent@html",
   "nextContentUrl": "#linkNext@href"
  },
  "customOrder": 186,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "墨语小说",
  "bookSourceUrl": "https://www.mys8.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.mys8.net/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "td.2@text",
   "kind": "td.5:4@text",
   "lastChapter": "a.1@text",
   "wordCount": "td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": ".introtxt@html",
   "kind": "[property~=status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "wordCount": ".infobarl i.2@text",
   "coverUrl": ".coverbox img@src",
   "tocUrl": ".opendir a@href"
  },
  "ruleToc": {
   "chapterList": ".box li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#htmlContent@html"
  },
  "customOrder": 187,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "腰果树",
  "bookSourceUrl": "https://www.yaoguoshu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.yaoguoshu.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.bookinfo",
   "name": "class.bookname@text",
   "bookUrl": "class.bookinfo@tag.a@href",
   "author": "class.author.0@text",
   "intro": "class.update@textNodes##\\简介：",
   "kind": "tag.td.4@text",
   "lastChapter": "class.cat@text##\\更新到："
  },
  "ruleBookInfo": {
   "name": "class.booktitle@text",
   "author": "class.red.0@text",
   "intro": "class.bookintro@text",
   "lastChapter": "class.book chapterlist@dd.0@text",
   "coverUrl": "tag.img@src",
   "tocUrl": "h2@tag.a.0@href"
  },
  "ruleToc": {
   "chapterList": "id.list-chapterAll@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "class.readcontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 188,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "书书小说",
  "bookSourceUrl": "https://m.1pwx.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.1pwx.com/bookso.php?searchtype=book&so={{key}}&fromwap=1&p={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".msearch",
   "name": "a@text",
   "bookUrl": "a@href",
   "author": "span.0@text##作者：",
   "kind": "span.0@text"
  },
  "ruleBookInfo": {
   "name": "class.lb_fm@td.1@div.0@text",
   "author": "class.lb_fm@td.1@div.1@a@text",
   "intro": "class.intro@text",
   "lastChapter": "class.lb_fm@td.1@div.2@a@text",
   "coverUrl": "td@img@src",
   "tocUrl": "text.全部章节@href"
  },
  "ruleToc": {
   "chapterList": ".chapter9@.zhang0@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下页@href"
  },
  "ruleContent": {
   "content": "#content@html"
  },
  "customOrder": 189,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "下书网 · xiashuyun.com",
  "bookSourceUrl": "https://m.xiashuyun.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.xiashuyun.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.module mt10.0&&class.module mt10.1@li",
   "name": "class.title@text&&class.book_title@text",
   "bookUrl": "class.pic@tag.a@href&&tag.li@tag.a@href",
   "author": "class.mt5 gray@tag.a@text&&tag.li@tag.p.1@text##连载|完本|作者：",
   "intro": "class.intro@text",
   "kind": "class.gray.1@text&&class.gray.4@text&&tag.li@tag.p.3@text##分类：|更新：",
   "wordCount": "class.gray.3@text&&class.module mt10.1@tag.li@tag.p.1@text##进度：|作者：.*",
   "coverUrl": "tag.img@src&&tag.li@tag.img@src"
  },
  "ruleBookInfo": {
   "intro": "class.bookintro mt20@class.con@textNodes",
   "lastChapter": "class.cataloglist@tag.li.-1@text",
   "coverUrl": "class.pic@tag.img@src",
   "tocUrl": "class.content@class.module mt10.0@class.bookbutton mt10@tag.a.0@href"
  },
  "ruleToc": {
   "chapterList": "class.module mt10@class.cataloglist@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "class.articlecon font-normal@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 190,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "七三中文",
  "bookSourceUrl": "https://www.73zw8.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.73zw8.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.novelslist2@ul@li",
   "name": "class.s2@a@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "bookUrl": "class.s2@a@href",
   "author": "class.s4@a@text",
   "kind": "class.s6@text",
   "lastChapter": "class.s3@a@text"
  },
  "ruleBookInfo": {
   "name": "id.bookdetail@id.info@h1@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "author": "id.info@tag.p.0@a@text",
   "intro": "id.intro@text",
   "kind": "id.info@tag.p.2@text##最后更新：",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "id.fmimg@img@src"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 191,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "全免小说",
  "bookSourceUrl": "https://www.quanmianxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.quanmianxs.com/modules/article/search.php?searchkey={{key}}&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr!0",
   "name": "tag.td.0@tag.a@text##\\（+.*",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.4@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 192,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "潇湘书院",
  "bookSourceUrl": "https://www.xxsy.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.xxsy.net/search/{{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.result-list@ul@li",
   "name": "class.info@h4@a.0@text",
   "bookUrl": "class.info@h4@a.0@href",
   "author": "class.info@h4@a.1@textNodes",
   "intro": "class.info@p.0@text",
   "kind": "class.info@h4@span.1@text",
   "wordCount": "class.number@text",
   "coverUrl": "class.book-cover@img@src"
  },
  "ruleBookInfo": {
   "name": "class.title@h1@text",
   "author": "class.title@span@text##.*作者",
   "intro": "id.book_intro@text",
   "kind": "class.sub-cols@span.2@text",
   "lastChapter": "class.sub-newest@p.1@a@text",
   "wordCount": "em@text",
   "coverUrl": "class.bookprofile@dt@div@img@src",
   "tocUrl": "text.作品目录@href"
  },
  "ruleToc": {
   "chapterList": "class.profile-main@ul@li!0",
   "chapterName": "a@text##(第(.*)章)，##$1",
   "chapterUrl": "a@href",
   "isVip": "tag.em"
  },
  "ruleContent": {
   "content": "html"
  },
  "customOrder": 193,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "下书网 · dayuzc.com",
  "bookSourceUrl": "https://m.dayuzc.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.dayuzc.com/sdfgsdyugfsdugf.html?ie=gbk&s=5256649918672294880&q={{key}},{\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.bookbox",
   "name": ".bookname a@text",
   "bookUrl": ".bookname a@href##^##https://www.dayuzc.com/",
   "author": ".author a@text",
   "kind": ".cat@text##分类：",
   "lastChapter": ".update a@text##【(.*)】##$1",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "p.2@text",
   "lastChapter": "p.4@text##最新章节：【（.*）】##$1",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "dl dd a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".showtxt@html"
  },
  "customOrder": 194,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "果冻小说 · guodongxsw.com",
  "bookSourceUrl": "https://m.guodongxsw.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.guodongxsw.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".line",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "textNodes##\\/",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@a.1@text",
   "author": ".block_txt2@p.2@text",
   "intro": ".intro_info@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": ".block_txt2@p.3:4:5@text##.*：",
   "lastChapter": ".block_txt2@a.3@text",
   "coverUrl": ".block_img2@img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 195,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "一世书城",
  "bookSourceUrl": "https://www.1114txt.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.1114txt.net/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.novelslist2@ul@li",
   "name": "class.s2@a@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "bookUrl": "class.s2@a@href",
   "author": "class.s4@a@text",
   "kind": "class.s6@text",
   "lastChapter": "class.s3@a@text"
  },
  "ruleBookInfo": {
   "name": "id.bookdetail@id.info@h1@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "author": "id.info@tag.p.0@a@text",
   "intro": "id.intro@text",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "id.fmimg@img@src"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html##天才一秒记住.*无广告！|章节错误.*"
  },
  "customOrder": 196,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "你看书网",
  "bookSourceUrl": "https://www.13800100.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.13800100.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.novelslist2@ul@li",
   "name": "class.s2@a@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "bookUrl": "class.s2@a@href",
   "author": "class.s4@a@text",
   "kind": "class.s6@text",
   "lastChapter": "class.s3@a@text"
  },
  "ruleBookInfo": {
   "name": "id.bookdetail@id.info@h1@text##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节",
   "author": "id.info@tag.p.0@a@text",
   "intro": "id.intro@text",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "id.fmimg@img@src"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@textNodes"
  },
  "customOrder": 197,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "一七小说",
  "bookSourceUrl": "https://www.1qxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.1qxs.com/search.html?kw={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".result_list li||.list li",
   "name": ".name@text",
   "bookUrl": "a.1@href",
   "author": ".author@text",
   "intro": ".desc@text",
   "kind": ".type@text&&.serial@text",
   "wordCount": ".count@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property~=category|status|update_time]@content##小说|\\s.*",
   "lastChapter": "[property$=latest_chapter_name]@content##[\\(（【].*?[求更票谢乐发订合补加架字Kk].*?[】）\\)]",
   "coverUrl": "[property$=image]@content",
   "tocUrl": "text.查看完整目录@href"
  },
  "ruleToc": {
   "chapterList": ".list li a",
   "chapterName": "text##[\\(（【].*?[求更票谢乐发订合补加架字Kk].*?[】）\\)]",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "#next@href"
  },
  "customOrder": 198,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "铅笔小说",
  "bookSourceUrl": "https://www.qianbiwx.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.qianbiwx.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox@dl",
   "name": "h3@a@text",
   "bookUrl": "a@href",
   "intro": "class.book_des@textNodes",
   "kind": "tag.span.0@text&&tag.span.3@text",
   "lastChapter": "class.book_other.1@a@text",
   "coverUrl": "img@_src"
  },
  "ruleBookInfo": {
   "name": "tag.h1.1@text",
   "author": "class.p_author@a@text",
   "intro": "id.bookintro@p@textNodes",
   "kind": "id.count@span.0:2:3@text##.*：",
   "lastChapter": "class.chaw@tag.li.0@a@text",
   "coverUrl": "id.bookimg@img@src"
  },
  "ruleToc": {
   "chapterList": "class.chaw_c@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.TextContent@html"
  },
  "customOrder": 199,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "青豆小说",
  "bookSourceUrl": "https://www.qingdou.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.qingdou.la/modules/article/search.php?searchkey={{key}}&submit=%CB%D1%CB%F7&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tr||tag.html",
   "name": "tag.td.0@tag.a@text||[property=og:novel:book_name]@content##\\（.*|\\(.*|免费阅读|全文.*阅读|最新章节|小说|笔趣阁",
   "bookUrl": "tag.td.0@tag.a.0@href",
   "author": "tag.td.2@text||[property=og:novel:author]@content",
   "lastChapter": "tag.td.1@a@text||[property=og:novel:latest_chapter_name]@content"
  },
  "ruleBookInfo": {
   "name": "[property=og:title]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content"
  },
  "ruleToc": {
   "chapterList": "class.zjlist@dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 200,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "元宝小说",
  "bookSourceUrl": "https://www.ybwzx9.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.ybwzx9.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "[class=\"novelslist2\"]@ul@li!0",
   "name": "[class=\"s2\"]@a@text",
   "bookUrl": "[class=\"s2\"]@a@href",
   "author": "[class=\"s4\"]@text",
   "lastChapter": "[class=\"s3\"]@a@text"
  },
  "ruleBookInfo": {
   "author": "[property=\"og:novel:author\"]@content||[name=\"og:novel:author\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[name=\"og:novel:category\"]@content&&[name=\"og:novel:status\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content||[name=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "//div[@id=\"list\"]/dl/dt[2]/following-sibling::dd",
   "chapterName": "a.0@text",
   "chapterUrl": "a.0@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "[id=\"content\"]@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 201,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "望书阁书",
  "bookSourceUrl": "https://m.wangshugu.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.wangshugu.com/search.php?searchkey={{key}}&submit",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.block",
   "name": "class.block_txt@tag.h2@tag.a@text",
   "bookUrl": "class.block_txt@tag.h2@tag.a@href",
   "author": "class.block_txt@tag.p.3@text",
   "kind": "class.block_txt@tag.p.2@text",
   "lastChapter": "class.block_txt@tag.p.4@tag.a@text",
   "coverUrl": "class.block_img@tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.block_txt2@tag.h2@tag.a@text",
   "author": "class.block_txt2@tag.p.2@text",
   "intro": "class.intro_info@text##最新章节.*",
   "kind": "class.block_txt2@tag.p.3@tag.a@text",
   "lastChapter": "class.block_txt2@tag.p.6@tag.a@text",
   "coverUrl": "class.block_img2@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.chapter.1@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 202,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "书趣阁",
  "bookSourceUrl": "https://wap.ishuquge.la",
  "bookSourceType": 0,
  "searchUrl": "https://wap.ishuquge.la/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.read_book@class.bookbox",
   "name": "class.bookinfo.0@tag.h4.0@tag.i.0@tag.a.0@text",
   "bookUrl": "class.bookinfo.0@tag.h4.0@tag.i.0@tag.a.0@href",
   "author": "class.bookinfo.0@class.author.0@textNodes",
   "lastChapter": "class.bookinfo.0@class.updatelast.0@tag.a.0@textNodes",
   "coverUrl": "class.bookimg@tag.a.0@tag.img.0@src"
  },
  "ruleBookInfo": {
   "name": "class.cover@class.bolck_txt2@class.bolck_txt2@tag.h2@tag.a@textNodes",
   "intro": "[property$=\"og:novel:latest_chapter_name\"]@content&&class.cover@class.intro_info@text##(.*)(\\n)##最新章节 $1$2",
   "lastChapter": "[property$=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property$=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "class.cover@class.chapter@tag.li",
   "chapterName": "a.0@textNodes",
   "chapterUrl": "a.0@href",
   "nextTocUrl": "class.cover@class.listpage@class.right@tag.a@href"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 203,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "言情小筑",
  "bookSourceUrl": "https://www.yqxz.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.yqxz.org/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "@css:.bk a",
   "name": "tag.h3@text",
   "bookUrl": "href",
   "author": "class.autor@text",
   "intro": "tag.p@textNodes",
   "kind": "class.date@text##日期\\:\\s",
   "wordCount": "class.size@text##大小\\:\\s"
  },
  "ruleBookInfo": {
   "name": ".infos@h1@text",
   "author": ".infos@span.0@a@text",
   "intro": "class.infos@tag.p@textNodes##^##<br>",
   "kind": "class.tags@tag.a.0@text&&class.date@tag.span.2:1@text##.*：|\\s",
   "lastChapter": ".book_list.clearfix@ul@li.-1@a@text"
  },
  "ruleToc": {
   "chapterList": "@css:.book_list li a",
   "chapterName": "text##章##节",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.read_chapterDetail@html"
  },
  "customOrder": 204,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "69小说吧",
  "bookSourceUrl": "https://www.69xsb.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.69xsb.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all&Submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.bookbox",
   "name": "h4 a@text",
   "bookUrl": "h4 a@href",
   "author": "class.author.0@text##作者：",
   "intro": ".update@text",
   "kind": ".img_span span@text&&.s_gray@text##\\s*\\/\\s*|.*字\\s*##,",
   "lastChapter": "tag.a.1@text",
   "wordCount": ".orange@text"
  },
  "ruleBookInfo": {
   "name": "meta[property=og:novel:book_name]@content",
   "author": "meta[property=og:novel:author]@content",
   "intro": ".intro p@text",
   "kind": "meta[property=og:novel:category]@content",
   "lastChapter": "meta[property=og:novel:lastest_chapter_name]@content",
   "wordCount": ".novel_info_title p@text##(\\d+)\\s*万字##$1万字",
   "coverUrl": "p.bookintro img@src",
   "tocUrl": "meta[property=og:novel:read_url]@content"
  },
  "ruleToc": {
   "chapterList": "#list-chapterAll dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#rtext p@text"
  },
  "customOrder": 205,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁 · bbiquge.com",
  "bookSourceUrl": "https://www.bbiquge.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.bbiquge.com/modules/article/search.php?searchkey={{key}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.novelslistss@tag.li||id.info",
   "name": "class.s2@tag.a@text||tag.h1@text",
   "bookUrl": "class.s2@tag.a.0@href",
   "author": "class.s4@text||tag.p.0@tag.a@text",
   "kind": "class.s1@text##\\[||\\]",
   "lastChapter": "class.s3@tag.a.0@text||tag.p.3@tag.a@text"
  },
  "ruleBookInfo": {
   "intro": "id.intro@textNodes",
   "lastChapter": "id.info@tag.p.3@a@text##正文",
   "coverUrl": "id.fmimg@tag.img.0@src"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.dd",
   "chapterName": "tag.a.0@text",
   "chapterUrl": "tag.a.0@href"
  },
  "ruleContent": {
   "content": "id.content@textNodes##一秒记住【.*窗免费阅读！"
  },
  "customOrder": 206,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "长夜余火小说网",
  "bookSourceUrl": "https://www.changyeyuhuo.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.changyeyuhuo.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.txt-list txt-list-row5@li!0",
   "name": "class.s2@a@text##《|》",
   "bookUrl": "a@href",
   "author": "class.s1@text",
   "lastChapter": "class.s3@a@text"
  },
  "ruleBookInfo": {
   "intro": "class.m-desc xs-show@p@textNodes",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content",
   "lastChapter": "class.fix@tag.p.5@a@text",
   "coverUrl": "class.imgbox@img@src"
  },
  "ruleToc": {
   "chapterList": "class.section-list fix.1@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "class.content@p@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 207,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "豆花文学",
  "bookSourceUrl": "https://www.douhuawenxue.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.douhuawenxue.com/search?kd={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".book-base",
   "name": "h3@a@text",
   "bookUrl": "a.0@href",
   "author": ".book_author@text##_ 著",
   "intro": ".book_ct@text",
   "kind": ".book_tag.0:1:2@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&.book_tag.0:1:2@text",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "wordCount": ".text-md@text",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".list-inline-3@.list_item@a",
   "chapterName": "text",
   "chapterUrl": "href##$##"
  },
  "ruleContent": {
   "content": "id.J_chapterContent@p@textNodes"
  },
  "customOrder": 208,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "若晨文学",
  "bookSourceUrl": "https://m.ruochenwenxue.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.ruochenwenxue.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchtype=all&searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.c_row",
   "name": "h4@text",
   "bookUrl": "tag.a.0@href",
   "author": "class.gray@text##\\s*\\|.*",
   "intro": "class.gray@html##.*<br>",
   "coverUrl": "tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.mbs@ownText##《|》",
   "intro": "class.introa@html",
   "lastChapter": "class.c_row nw@a@text",
   "tocUrl": "text.目录@href##index/(\\d+)##https://www.ruochenwenxue.com/index/$1###"
  },
  "ruleToc": {
   "chapterList": "class.index@dd@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.acontent@html"
  },
  "customOrder": 209,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "伴侣中文网",
  "bookSourceUrl": "https://www.blzw.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.blzw.cc/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&page={{page}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody@tr!0",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "td.-2@text",
   "lastChapter": "a.-1@text",
   "wordCount": "td.0@text"
  },
  "ruleBookInfo": {
   "intro": "p.-1@text",
   "kind": ".booktag@span@text"
  },
  "ruleToc": {
   "chapterList": ".col-md-3 a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "select@option@value!0"
  },
  "ruleContent": {
   "content": "id.htmlContent@textNodes##.*?全文免费阅读！|伴侣中文网.*",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 210,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "东方阅读",
  "bookSourceUrl": "https://www.lnwow.co",
  "bookSourceType": 0,
  "searchUrl": "https://www.lnwow.co/search.aspx,{\"method\":\"POST\",\"body\":\"q={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.book_list@li",
   "name": "a@text",
   "bookUrl": "a@href"
  },
  "ruleBookInfo": {
   "name": "class.booktitle@text",
   "author": "class.author@a@text",
   "intro": "class.intro@div@textNodes##.*无弹窗.*",
   "kind": "class.sort@a@text",
   "lastChapter": "class.index@tag.li.0@a@text",
   "coverUrl": "class.img@img@src",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": "class.index@li!0:1:2:3:4:5",
   "chapterName": "@a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@p!-1@textNodes"
  },
  "customOrder": 211,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "全本同人小说",
  "bookSourceUrl": "https://qbtr.me",
  "bookSourceType": 0,
  "searchUrl": "https://qbtr.me/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GB2312\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.bk",
   "name": "h3 a@text",
   "bookUrl": "h3 a@href",
   "author": "div.booknews@textNodes",
   "intro": "p@all##简介：",
   "kind": "label@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".date span@text##作者：",
   "intro": "p@text",
   "kind": "div.date@textNodes##日期：",
   "coverUrl": ".pic img@src",
   "tocUrl": ".clearfix@li@tag.a"
  },
  "ruleToc": {
   "chapterList": ".clearfix@li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".read_chapterDetail p@all"
  },
  "customOrder": 212,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "二三中文",
  "bookSourceUrl": "https://www.23uswx.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.23uswx.net/modules/article/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.checkform@id.nr",
   "name": "td.0@text",
   "bookUrl": "td.0@tag.a@href",
   "author": "td.2@text"
  },
  "ruleBookInfo": {
   "name": "id.info@tag.h1@text",
   "author": "id.info@tag.p.0@tag.a@text"
  },
  "ruleToc": {
   "chapterList": "id.list@tag.dd",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 213,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "免费小说 · quanwenyuedu.io",
  "bookSourceUrl": "https://www.quanwenyuedu.io",
  "bookSourceType": 0,
  "searchUrl": "https://www.quanwenyuedu.io/index.php?c=xs&a=search&keywords={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".box .top",
   "name": "h3@text",
   "bookUrl": "a@href",
   "author": "p span@text",
   "intro": "p.1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".title@text",
   "author": "p.1@span@text",
   "intro": ".description@text",
   "kind": "p[2,3]@span@text",
   "tocUrl": "text.目录@href"
  },
  "ruleToc": {
   "chapterList": ".list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#content p@textNodes"
  },
  "customOrder": 214,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "蚂蚁文学",
  "bookSourceUrl": "https://m.myxzm.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.myxzm.com/search/?q={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.clearfix@li",
   "name": "class.tit@text",
   "bookUrl": "class.tit@href",
   "author": "class.info@span@text",
   "intro": "class.intro@text",
   "kind": "class.serial@text&&class.type@text",
   "coverUrl": "class.pic lazy@img@src"
  },
  "ruleBookInfo": {
   "name": "class.base clearfix@dd@h2@text",
   "author": "class.info@tag.span.3@tag.a@text",
   "intro": "class.intro@tag.p@text"
  },
  "ruleToc": {
   "chapterList": "class.attentions@class.clearfix@li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.content@html##《.*》 第.*章 .*免费试读"
  },
  "customOrder": 215,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "三月天",
  "bookSourceUrl": "https://m.3yt.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.3yt.org/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tag.li",
   "name": "class.bookname@text",
   "bookUrl": "a@href",
   "author": "class.layui-bg-cyan@text",
   "intro": "class.intro@text",
   "kind": "span.layui-btn-radius@text&&span.class.layui-btn-normal@text",
   "lastChapter": "class.data.1@text##最新：",
   "coverUrl": "a@img@src"
  },
  "ruleBookInfo": {
   "name": "class.name@strong@text",
   "author": "class.author@a@text",
   "kind": "class.layui-btn-radius.0@text&&@class.layui-btn-normal.0@text&&[property~=og:novel:update_time]@content",
   "wordCount": "class.layui-bg-red@text",
   "coverUrl": "class.detail@img@src",
   "tocUrl": "class.now@a@href"
  },
  "ruleToc": {
   "chapterList": "class.read@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "class.content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 216,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "八一中文 · 81zw.com",
  "bookSourceUrl": "https://www.81zw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.81zw.com/search.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.result-item",
   "name": "class.result-game-item-title-link.0@text",
   "bookUrl": "class.result-game-item-title-link.0@href",
   "author": "class.result-game-item-info-tag.0@tag.span.1@text",
   "intro": "class.result-game-item-desc.0@text",
   "kind": "class.result-game-item-info-tag.1@tag.span.1@text",
   "lastChapter": "class.result-game-item-info-tag.3@tag.a.0@text",
   "coverUrl": "tag.img.0@src"
  },
  "ruleBookInfo": {
   "name": "//meta[@property='og:novel:book_name']/@content",
   "author": "//meta[@property='og:novel:author']/@content",
   "intro": "//meta[@property='og:description']/@content",
   "kind": "//meta[@property='og:novel:category']/@content",
   "lastChapter": "//meta[@property='og:novel:latest_chapter_name']/@content",
   "coverUrl": "//meta[@property='og:image']/@content"
  },
  "ruleToc": {
   "chapterList": "id.list.0@tag.dd",
   "chapterName": "tag.a.0@text",
   "chapterUrl": "tag.a.0@href"
  },
  "ruleContent": {
   "content": "id.content.0@html##(请退出转码|八一中文).+"
  },
  "customOrder": 217,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "经典书库",
  "bookSourceUrl": "https://www.jingdianbook.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.jingdianbook.com/search/?keywords={{key}},{\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.search-result@dl@dt",
   "name": "a@text##《|》",
   "bookUrl": "a@href",
   "kind": "class.sort-name@text"
  },
  "ruleBookInfo": {
   "name": "h2@text",
   "author": "class.author@a@text##作品",
   "intro": "dd.0@textNodes",
   "lastChapter": "dt.-1@a@text",
   "coverUrl": "id.coverphoto@a@img@src"
  },
  "ruleToc": {
   "chapterList": "id.book-index@dl@dt",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 218,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "天籁小说网",
  "bookSourceUrl": "https://www.tianlai01.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.tianlai01.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".flex li",
   "name": "h3@text",
   "bookUrl": "a.1@href",
   "author": "p.0@textNodes",
   "intro": "p.1@text",
   "kind": "span.0@text##\\/##,",
   "lastChapter": "a.-1@text",
   "wordCount": "span.2@text",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=lastest_chapter_name]@content",
   "wordCount": ".novel_info_title span.1@text",
   "coverUrl": ".novel_info_main img@src"
  },
  "ruleToc": {
   "chapterList": "#ul_all_chapters li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html"
  },
  "customOrder": 219,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "造化图小说网",
  "bookSourceUrl": "https://z.zaohuatu.org",
  "bookSourceType": 0,
  "searchUrl": "https://z.zaohuatu.org/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.ser-ret lh1d5@li",
   "name": "h3@text",
   "bookUrl": "h3@a@href",
   "author": "class.vam mr10:eq(1)@text",
   "intro": "class.fs16 mb10 c_strong g_ells@text",
   "kind": "class.vam mr10:eq(0)@text",
   "lastChapter": "class.vam.3@text",
   "coverUrl": "class.g_thumb pa l0 oh@img@src"
  },
  "ruleBookInfo": {
   "name": ".lh1d2@text",
   "author": ".ttl@a@text"
  },
  "ruleToc": {
   "chapterList": "class.w33p",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.TextContent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 220,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "耽美小说 · 88danmei.net",
  "bookSourceUrl": "https://m.88danmei.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.88danmei.net/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&submit=&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".block",
   "name": "a.2@text",
   "bookUrl": "a.2@href",
   "author": "a.3@text",
   "kind": "a.4@text",
   "lastChapter": "a.5@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.查看目录@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 221,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "读康阁",
  "bookSourceUrl": "https://m.dukangge.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.dukangge.com/search/,{\"method\":\"POST\",\"body\":\"keyword={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//div[@class=\"container search-card\"]",
   "name": "//div[@class=\"sc-title\"]/span[@class=\"\"][1]/a/text()",
   "bookUrl": "//div[@class=\"sc-nav\"]/a[2]/@href",
   "author": "//div[@class=\"sc-title\"]/span[@class=\"\"][2]/a/text()",
   "intro": "//div[@class='search-bold sc-content']/text()",
   "lastChapter": "//div[@class='sc-time']/span[1]/text()"
  },
  "ruleBookInfo": {
   "name": "//div[@class='title text-hide']/text()",
   "author": "//div[@class='author text-hide']/span/a/text()",
   "intro": "//section[@id='intro']/div[@class='sectionTwo-content']//text()",
   "kind": "//a[@class='green link-instanted']/text() || //div[@class='channel text-hide']/span/text() || //div[@class='long text-hide']/span/text()",
   "lastChapter": "//div[@class='row text-hide'][1]/a[@class='link-instanted']/text()",
   "coverUrl": "//div[@class='BGsectionOne-top-left']/img/@src",
   "tocUrl": "//a[text()=\"进入目录\"]/@href"
  },
  "ruleToc": {
   "chapterList": "//ul[@class='BGsectionThree-content chapter-list']/li",
   "chapterName": "/a/text()",
   "chapterUrl": "/a/@href",
   "nextTocUrl": "//a[text()=\"下页\"]/@href"
  },
  "ruleContent": {
   "content": "//div[@id='chapter-content']//text()",
   "nextContentUrl": "//div[@class='pages']/a[@class='next']/@href"
  },
  "customOrder": 222,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "笔趣阁 · biquge7.top",
  "bookSourceUrl": "https://www.biquge7.top",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquge7.top/search?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.tui_1_item",
   "name": "class.tui_1_item@a@text",
   "bookUrl": "class.tui_1_item@a@href",
   "coverUrl": "class.tui_1_item@img@src"
  },
  "ruleBookInfo": {
   "author": "class.up@span.0@text",
   "intro": "p.0@text",
   "lastChapter": "class.upd@a@text"
  },
  "ruleToc": {
   "chapterList": "class.list@li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.text@textNodes",
   "nextContentUrl": "class.mulu@a.2@href"
  },
  "customOrder": 223,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "Kakuyomu（日语）",
  "bookSourceUrl": "https://kakuyomu.jp",
  "bookSourceType": 0,
  "searchUrl": "https://kakuyomu.jp/search?q={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.NewBox_borderSize-bb-m__wEqyb",
   "name": "class. Gap_size-4s__F67Nf Gap_direction-x__RsHk8@text",
   "bookUrl": "class. Gap_size-4s__F67Nf Gap_direction-x__RsHk8@tag.a@href",
   "author": "class.WorkTitle_workLabelAuthor__Kxy5E@children@text",
   "kind": "class.Meta_metaTruncatedItem__X_PoQ@text",
   "wordCount": "class.WorkMetaBasicInformation_bg-none__s41TO@children@children@class.Meta_metaItemWrapper__JzV2P.3@children@text"
  },
  "ruleBookInfo": {
   "intro": "class.CollapseTextWithKakuyomuLinks_lineHeight-m__sr9Tu@text"
  },
  "ruleToc": {
   "chapterList": "class.WorkTocSection_link__ocg9K",
   "chapterName": "class.WorkTocSection_title__H2007@text##《　|　》",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.widget-episode-inner@tag.p@text"
  },
  "customOrder": 224,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "黄金屋中文",
  "bookSourceUrl": "https://tw.hjwzw.com",
  "bookSourceType": 0,
  "searchUrl": "https://tw.hjwzw.com/List/{{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//table[@height=\"128px\"]/tbody",
   "name": "class.wd10.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "class.wd7.0@a@text",
   "intro": "class.wd9@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": "//div[@style=\"height: 300px; overflow: hidden;\"]/a[1]/text()",
   "intro": "//div[@style=\"height: 300px; overflow: hidden;\"]/p[2]/text()",
   "kind": "//div[@style=\"height: 300px; overflow: hidden;\"]/p[1]/a[1]/text()",
   "coverUrl": "//div[@style=\"margin-top: 20px;\"]/img/@src",
   "tocUrl": "text.【目錄】@href"
  },
  "ruleToc": {
   "chapterList": "id.tbchapterlist@td@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "//div[@style=\"font-size: 20px; line-height: 30px; word-wrap: break-word; table-layout: fixed; word-break: break-all; width: 750px; margin: 0 auto; text-indent: 2em;\"]##請記住本站域名:|黃金屋"
  },
  "customOrder": 225,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁 · biquge365.net",
  "bookSourceUrl": "https://www.biquge365.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquge365.net/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}&submit=\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search@li!0&&.gengxin@li&&.wanben@li",
   "name": ".name@a@text||.p2@a@text",
   "bookUrl": ".name@a@href",
   "author": ".zuo@a@text||.zuo@text",
   "kind": ".lei@a@text&&.time@text##\\[|\\]",
   "lastChapter": ".jie@a@text",
   "coverUrl": ".p1@img@src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.全部章节目录@href##\\\\##/"
  },
  "ruleToc": {
   "chapterList": ".info@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#txt@textNodes"
  },
  "customOrder": 226,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "吉内斯小说",
  "bookSourceUrl": "https://www.jnsxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.jnsxs.com/search/?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".book-list-1",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.0@href",
   "author": "tag.p.0@text##\\s\\/\\s文",
   "intro": "tag.p.1@text",
   "kind": "tag.span.1@text&&tag.span.3@text",
   "wordCount": "tag.span.2@text",
   "coverUrl": "img@data-src"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property~=las?test_chapter_name]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "text.全部章节目录@href"
  },
  "ruleToc": {
   "chapterList": ".am-list-news-bd@ul@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "#chaptercontent@p@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 227,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "落秋中文 · luoqiu.cc",
  "bookSourceUrl": "https://www.luoqiu.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.luoqiu.cc/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=articlename\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr",
   "name": "tag.td.0@tag.a@text##\\（+.*",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.4@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "id.info@h1@text",
   "author": "id.info@tag.p.0@text",
   "intro": "id.intro@text",
   "kind": "id.info@tag.p.2@text##最后更新：",
   "lastChapter": "id.info@tag.p.3@a@text",
   "coverUrl": "id.fmimg@img@src"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "id.content@html##一秒记住.*无弹窗免费阅读！|笔趣阁.*最新章节！"
  },
  "customOrder": 228,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "泡书吧",
  "bookSourceUrl": "https://m.paoshuba.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.paoshuba.com/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.list@tag.li",
   "name": "class.bookname@text",
   "bookUrl": "tag.a@href",
   "author": "class.data.0@tag.a@text",
   "intro": "class.intro@text",
   "kind": "class.data.0@tag.span.0@text",
   "lastChapter": "class.data.1@tag.a@text",
   "coverUrl": "tag.a@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.name@text",
   "author": "class.author@tag.a@text",
   "intro": "class.box.0@class.intro@tag.p.0@text",
   "kind": "class.detail@tag.p.2@tag.a@text",
   "lastChapter": "class.new@tag.a@text",
   "wordCount": "class.detail@tag.p.2@tag.span.1@text",
   "coverUrl": "class.detail@tag.img@src",
   "tocUrl": "class.now@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "class.read@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "class.content@tag.p!-1@text",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 229,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "天美小说",
  "bookSourceUrl": "https://m.tianmeixs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.tianmeixs.com/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".fk li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".xx ul li.0@text",
   "author": ".xx ul li.2@text##作者：",
   "intro": "#xinxi div.-1@text",
   "kind": ".xx ul li.1@text##分类：",
   "lastChapter": ".xx ul li.3@text##更新：",
   "coverUrl": "#xinxi .xsfm img@src",
   "tocUrl": "text.查看更多章节@href"
  },
  "ruleToc": {
   "chapterList": "#zjlb .fk li a",
   "chapterName": "text##本页章节列表结束！",
   "chapterUrl": "href",
   "nextTocUrl": ".showpage ul li a@href"
  },
  "ruleContent": {
   "content": "#nr@html"
  },
  "customOrder": 230,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔屋小说网",
  "bookSourceUrl": "https://www.biwu.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.biwu.cc/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.sitebox",
   "name": "id.nr@tag.dd.0@a@text",
   "bookUrl": "id.nr@tag.dd.0@h3@a@href",
   "author": "class.book_other.0@tag.span@a@text",
   "intro": "class.book_des@text",
   "lastChapter": "class.book_other.1@tag.a.0@text",
   "coverUrl": "id.nr@tag.dt.0@img@_src"
  },
  "ruleBookInfo": {
   "name": "class.d_title@tag.h1@text",
   "author": "class.p_author@a@text",
   "intro": "id.bookintro@text",
   "kind": "id.count@tag.a.1@text",
   "tocUrl": "class.b1@tag.a@href"
  },
  "ruleToc": {
   "chapterList": "id.chapterList@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.TextContent@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 231,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "新ak小说网",
  "bookSourceUrl": "https://xakxsw.com",
  "bookSourceType": 0,
  "searchUrl": "https://xakxsw.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".list@li",
   "name": "p@textNodes",
   "bookUrl": "a@href",
   "author": "p@span@text##\\/\\s",
   "kind": "span.1@text&&tag.i@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".list.1@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "option@value||text.下一页@href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 232,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "二五零书院",
  "bookSourceUrl": "https://m.x5200.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.x5200.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchtype=articlename&searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".line",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".block_txt2@h2@text",
   "author": ".block_txt2@a.1@text",
   "intro": ".intro_info@text",
   "lastChapter": ".block_txt2@a.-1@text",
   "coverUrl": ".block_img2@img@src",
   "tocUrl": "text.目录正序@href"
  },
  "ruleToc": {
   "chapterList": ".chapter li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#changedStyle@html",
   "nextContentUrl": ".navigator@a.-1@href"
  },
  "customOrder": 233,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "旧钢笔",
  "bookSourceUrl": "https://p.jiugangbi.com",
  "bookSourceType": 0,
  "searchUrl": "https://p.jiugangbi.com/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".newbook_novel",
   "name": ".newbook_title a@text",
   "bookUrl": ".newbook_title a@href",
   "author": ".newbook_title a@text",
   "intro": ".newbook_intor@text",
   "lastChapter": ".catalogyfw_newest a@text",
   "wordCount": ".s1@text",
   "coverUrl": ".newbook_pic a img@src"
  },
  "ruleBookInfo": {
   "name": ".catalogyfw_info_right h3@text",
   "author": ".catalogyfw_author a@text",
   "intro": ".catalogyfw_intor@text",
   "kind": ".s1@text",
   "lastChapter": ".catalogyfw_newest a@text",
   "wordCount": ".s2@text",
   "coverUrl": ".catalogyfw_pic_left a img@src"
  },
  "ruleToc": {
   "chapterList": ".catalogyfw_list.1@ul li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".chapter_content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 234,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · 123bqg.cc",
  "bookSourceUrl": "https://www.123bqg.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.123bqg.cc/modules/article/search.php?searchkey={{key}}&searchtype=articlename&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#hism",
   "name": "h3@text",
   "bookUrl": "a.1@href",
   "author": "span.1@text",
   "intro": "p.0@text##本站提示：.*",
   "kind": "span.0@text",
   "lastChapter": "a.-1@text",
   "coverUrl": "img@_src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content##本站提示：.*",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "wordCount": "class.mr15 ttc hisp.-1@span@text##字",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": "#chapterList@li",
   "chapterName": "span@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "#TextContent@html"
  },
  "customOrder": 235,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "悠悠看书",
  "bookSourceUrl": "https://www.uuks5.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.uuks5.com/s.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.nr",
   "name": "h3@a@text",
   "bookUrl": "a.0@href",
   "intro": "class.book_des@text",
   "kind": "span@text",
   "lastChapter": "class.book_other@tag.a@text",
   "coverUrl": "img@data-src"
  },
  "ruleBookInfo": {
   "name": "h1.1@text",
   "author": "class.p_author@text",
   "intro": "id.bookintro@text",
   "kind": "id.count@text",
   "coverUrl": "id.bookimg@img@src"
  },
  "ruleToc": {
   "chapterList": "class.lazyrender",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "#TextContent@html"
  },
  "customOrder": 236,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "完结小说",
  "bookSourceUrl": "https://m.mddtxt.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.mddtxt.net/search.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search_list",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "kind": "a.1@text",
   "coverUrl": "a.0@href##/(\\d+)\\/(\\d+)/##https://m.mddtxt.net/files/article/image/$1/$2/$2s.jpg"
  },
  "ruleBookInfo": {
   "name": ".catalog1@h1@text",
   "intro": ".jj@.p2@text",
   "kind": ".tab1@p[0:2]@text",
   "lastChapter": ".p3@a@text",
   "coverUrl": ".tu@img@src"
  },
  "ruleToc": {
   "chapterList": ".info_chapters .p2.1@tag.li@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#novelcontent@html"
  },
  "customOrder": 237,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "爱去小说",
  "bookSourceUrl": "https://m.txtzw.net",
  "bookSourceType": 0,
  "searchUrl": "https://m.txtzw.net/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".cover@.line",
   "name": ".blue@text",
   "bookUrl": ".blue@href",
   "author": "a.-1@text",
   "kind": ".gray@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".chapter.1@li",
   "chapterName": "a@text##.*第##第",
   "chapterUrl": "a@href",
   "nextTocUrl": ".next@href"
  },
  "ruleContent": {
   "content": "#nr1@html"
  },
  "customOrder": 238,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "格格党 · rdqsdy.net",
  "bookSourceUrl": "https://www.rdqsdy.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.rdqsdy.net/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".searchresult",
   "name": "h3@text",
   "bookUrl": "a.0@href",
   "author": "p.0@textNodes",
   "intro": ".searchresult_p@text",
   "lastChapter": "p.-1@text",
   "wordCount": ".s_gray@text##字.*##字",
   "coverUrl": "img@data-original"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "wordCount": ".novel_info_title span.1@text",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "id.ul_all_chapters@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".content@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 239,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · 8tsw.com",
  "bookSourceUrl": "https://www.8tsw.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.8tsw.com/modules/article/search.php?searchkey={{key}}&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr",
   "name": "tag.td.0@tag.a@text##\\（+.*",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.4@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@html##一秒记住.*无弹窗免费阅读！|笔趣阁.*最新章节！"
  },
  "customOrder": 240,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔趣阁 · biqg8.com",
  "bookSourceUrl": "https://www.biqg8.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.biqg8.com/modules/article/search.php?searchkey={{key}}&page={{page}},{\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.grid@tag.tr",
   "name": "tag.td.0@tag.a@text##\\（+.*",
   "bookUrl": "tag.td.0@tag.a@href",
   "author": "tag.td.2@text",
   "kind": "tag.td.4@text",
   "lastChapter": "tag.td.1@tag.a@text",
   "wordCount": "tag.td.3@text"
  },
  "ruleBookInfo": {
   "name": "[property=og:novel:book_name]@content",
   "author": "[property=og:novel:author]@content",
   "intro": "[property=og:description]@content",
   "lastChapter": "[property=og:novel:latest_chapter_name]@content",
   "coverUrl": "[property=og:image]@content"
  },
  "ruleToc": {
   "chapterList": "//*[@id=\"list\"]//dt[2]/following-sibling::dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "id.content@html##一秒记住.*无弹窗免费阅读！|笔趣阁.*最新章节！"
  },
  "customOrder": 241,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "壁落小说",
  "bookSourceUrl": "https://wap.biquluo.info",
  "bookSourceType": 0,
  "searchUrl": "https://www.biquluo.info/search.html?name={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//div[@class=\"novelslist2\"]/ul/li[position() > 1]",
   "name": "/span[2]/a/text()",
   "bookUrl": "/span[2]/a/@href",
   "author": "/span[3]/a/text()",
   "kind": "/span[5]/text()",
   "lastChapter": "/span[4]/a/text()"
  },
  "ruleBookInfo": {
   "author": "//p[1]/a/text()",
   "intro": "//div[@id='intro']/text()",
   "kind": "//div[@id='info']/p[3]/text()",
   "lastChapter": "//div[@id='info']/p[4]/a/text()",
   "coverUrl": "//div[@id='fmimg']/img/@src"
  },
  "ruleToc": {
   "chapterList": "//div[@id='list']/dl/dd[position()>=13]",
   "chapterName": "/a/text()",
   "chapterUrl": "/a/@href"
  },
  "ruleContent": {
   "content": "//div[@id='content']/text()"
  },
  "customOrder": 242,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "三优小说",
  "bookSourceUrl": "https://www.3uxiaoshuo.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.3uxiaoshuo.com/tag/?key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.container@class.item",
   "name": "h3@a@text",
   "bookUrl": "h3@a@href",
   "author": "p.1@a@text",
   "kind": "p.0@span@text",
   "lastChapter": "ul@li.0@a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "class.itemtxt@h1@a@text",
   "author": "class.itemtxt@p.1@text",
   "intro": "class.des bb.0@text",
   "kind": "class.itemtxt@p.0@span@text",
   "lastChapter": "class.itemtxt@ul@li.0@a@text",
   "wordCount": "class.itemtxt@h1@i@text",
   "coverUrl": "class.item@img@src"
  },
  "ruleToc": {
   "chapterList": "id.list@ul@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "class.con@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 243,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "读书网",
  "bookSourceUrl": "https://www.dushu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.dushu.com/search.aspx?wd={{key}}&f=0&r=3&t=0&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.searchlist@tag.li",
   "name": "tag.h3@tag.a@text",
   "bookUrl": "tag.h3@tag.a@href",
   "author": "tag.p.0@tag.em@text",
   "intro": "tag.p.1@text",
   "coverUrl": "class.img152@tag.img@data-original"
  },
  "ruleBookInfo": {
   "name": "class.book-title@tag.h1@text",
   "author": ".book-details-left@tag.tr.0@tag.td.1@text",
   "intro": ".book-summary.0@.txtsummary@text",
   "kind": "class.crumbs@tag.a.3@text",
   "coverUrl": "class.book-pic@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.booklist-table@tag.td",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "class.content_txt@html"
  },
  "customOrder": 244,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "夜伴书屋",
  "bookSourceUrl": "https://www.yeban360.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.yeban360.com/plus/search.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "tbody tr",
   "name": "td.0@text##\\《|\\》|没有找到包.*",
   "bookUrl": "a@href",
   "author": "td.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": ".book-detail@html##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content##\\s.*",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": ".col-md-6 a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#cont-body@html",
   "nextContentUrl": ".text-center a.2@href"
  },
  "customOrder": 245,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "小说驿站",
  "bookSourceUrl": "https://www.xsyz.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.xsyz.cc/tag/?key={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".item",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "p.0@span@text&&ul i.0@text##小说",
   "lastChapter": "a.3@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".itemtxt a.0@text",
   "author": ".itemtxt a.1@text",
   "intro": ".des@html",
   "kind": ".itemtxt p.0@span@text&&.itemtxt ul i.0@text##小说",
   "lastChapter": ".itemtxt a.2@text",
   "wordCount": ".itemtxt i.0@text",
   "coverUrl": ".item img@src"
  },
  "ruleToc": {
   "chapterList": "#list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".con@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 246,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "优美小说",
  "bookSourceUrl": "https://m.jcxsyd.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.jcxsyd.com/home/search,{\"method\":\"POST\",\"body\":\"action=search&q={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".ptm-card-content.1@ul@li",
   "name": "a.0@title",
   "bookUrl": "a@href",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".pt-novel@a.1@text",
   "intro": ".intro@text",
   "kind": ".pt-novel@a.2@text",
   "lastChapter": "#newchaperlist@li.0@text"
  },
  "ruleToc": {
   "chapterList": "#chapterlist@li a",
   "chapterName": "text",
   "chapterUrl": "href##$##",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".chaptercontent@p@html##本章未完.*",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 247,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "多多书院",
  "bookSourceUrl": "https://www.txtduo.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.txtduo.net/search.html?searchkey={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "//div[@id='alistbox']",
   "name": "//h2/a/text()",
   "bookUrl": "//h2/a/@href",
   "author": "//div[@class='info']//span/text() ##作者：",
   "intro": "//div[@class='intro']/text()",
   "coverUrl": "//img/@src"
  },
  "ruleBookInfo": {
   "intro": "//div[@id='intro]/p/text()",
   "lastChapter": "//div[@id='info']/p[1]/a/text()",
   "coverUrl": "//div[@id='fming']//img/@src"
  },
  "ruleToc": {
   "chapterList": "//div[@id='list']/dl/dt[2]/following::dd",
   "chapterName": "//a/text()",
   "chapterUrl": "//a/@href"
  },
  "ruleContent": {
   "content": "//*[@id=\"content\"]/p/text()"
  },
  "customOrder": 248,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "阅读电子书屋",
  "bookSourceUrl": "https://book.vik.im",
  "bookSourceType": 0,
  "searchUrl": "https://book.vik.im/search.php?s={{key}}&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#page@div[itemscope]",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "coverUrl": "a.0@href##(\\d+)##https://book.vik.im/contents/$1/cover.jpeg###"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".author@a@text",
   "coverUrl": "img.3@src",
   "tocUrl": "text.在线阅读@href"
  },
  "ruleToc": {
   "chapterList": "#content@.page",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".calibre@html"
  },
  "customOrder": 249,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "60小说网",
  "bookSourceUrl": "https://m.60xiaoshuo.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.60xiaoshuo.org/SearchBook.html,{\"method\":\"POST\",\"body\":\"keyword={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.hot_sale",
   "name": "tag.a@p.0@text",
   "bookUrl": "tag.a@href",
   "author": "tag.a@p.1@text",
   "lastChapter": "class.author@tag.a@text"
  },
  "ruleBookInfo": {
   "intro": "class.review@text",
   "kind": "class.sort@text",
   "coverUrl": "id.thumb@tag.img@src",
   "tocUrl": "text.查看完整目录@href"
  },
  "ruleToc": {
   "chapterList": "id.chapterlist@tag.p!0@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#chaptercontent@all##<p.*/p>",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 250,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔文斋",
  "bookSourceUrl": "https://m.biwenzhai.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.biwenzhai.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all&t_btnsearch=\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "id.jieqi_page_contents@class.c_row cf",
   "name": "class.row_text@h4@text",
   "bookUrl": "a@href",
   "intro": "class.gray@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h4@text##\\[.*\\]",
   "author": ".gray fss@text",
   "lastChapter": ".c_row nw@text",
   "tocUrl": ".more@href"
  },
  "ruleToc": {
   "chapterList": ".index@tag.dd",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.acontent@textNodes"
  },
  "customOrder": 251,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "阅读书屋",
  "bookSourceUrl": "https://www.vikbook.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.vikbook.com/search.php?s={{key}}&p={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "#page@div[itemscope]",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "coverUrl": "a.0@href##(\\d+)##https://www.vikbook.com/contents/$1/cover.jpeg###"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".author@a@text",
   "coverUrl": "img.3@src",
   "tocUrl": "text.在线阅读@href"
  },
  "ruleToc": {
   "chapterList": "#content@.page",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": ".calibre@html"
  },
  "customOrder": 252,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "笔下小说网",
  "bookSourceUrl": "https://m.bixiaxs.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.bixiaxs.org/s.php?keyword={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.recommend mybook@children",
   "name": "class.title@text",
   "bookUrl": "tag.a@href",
   "author": "class.author.0@text##.*作者：",
   "kind": "class.author.0@text##\\|.*",
   "lastChapter": "class.author.1@text##.*更新："
  },
  "ruleBookInfo": {
   "intro": "class.review@text",
   "lastChapter": "tag.p.6@text##最新.",
   "coverUrl": "id.thumb@img@src",
   "tocUrl": "text.查看完整目录@href"
  },
  "ruleToc": {
   "chapterList": "id.chapterlist@tag.p!0",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@tag.a@href"
  },
  "ruleContent": {
   "content": "id.chaptercontent@textNodes",
   "nextContentUrl": "text.下一页@tag.a@href"
  },
  "customOrder": 253,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "TruyenYY（越语）",
  "bookSourceUrl": "https://truyenyy.pro",
  "bookSourceType": 0,
  "searchUrl": "https://truyenyy.pro/tim-kiem/nang-cao/?q={{key}}&status=all&orderBy=default",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.books-list list-unstyled large-items@class.with-border",
   "name": "class.book-title@a@text",
   "bookUrl": "class.with-border@a.0@href",
   "author": "class.small@text",
   "intro": "class.book-desc line-clamp line-clamp-2 mt-2@text",
   "kind": "class.tag gray@a@text",
   "lastChapter": "class.timeago align-middle@datetime",
   "wordCount": "class.num-format@text",
   "coverUrl": "class.with-border@a.0@img@src"
  },
  "ruleBookInfo": {
   "intro": "class.section intro@text",
   "tocUrl": "class.nav nav-tabs mt-3@class.nav-item.1@a@href"
  },
  "ruleToc": {
   "chapterList": "class.table table-dark my-0@tag.tbody@tag.tr",
   "chapterName": "tag.td@text",
   "chapterUrl": "tag.td.0@a@href",
   "nextTocUrl": "class.pagination.0@tag.li.-1@a@href"
  },
  "ruleContent": {
   "content": "id.inner_chap_content_1@html"
  },
  "customOrder": 254,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "笔下文学 · bxwx.la",
  "bookSourceUrl": "https://www.bxwx.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.bxwx.la/ar.php?keyWord={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.txt-list txt-list-row5@tag.li!0",
   "name": "class.s2@text",
   "bookUrl": "class.s2@tag.a@href",
   "author": "class.s4@text",
   "kind": "class.s1@text",
   "lastChapter": "class.s3@text",
   "coverUrl": "class.imgbox@img@src"
  },
  "ruleBookInfo": {
   "intro": "class.desc xs-hidden@text",
   "lastChapter": "class.section-list fix.0@.0@text",
   "coverUrl": "class.imgbox@img@src"
  },
  "ruleToc": {
   "chapterList": "class.section-list fix.1@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "class.right@tag.a@href"
  },
  "ruleContent": {
   "content": "id.content@textNodes",
   "nextContentUrl": "class.section-opt m-bottom-opt@tag.a.2@href"
  },
  "customOrder": 255,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "笔趣库",
  "bookSourceUrl": "https://www.c66c.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.c66c.com/ar.php?keyWord={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.txt-list@li!0",
   "name": "class.s2@tag.a@text",
   "bookUrl": "class.s2@tag.a@href",
   "author": "class.s4@text",
   "lastChapter": "class.s3@tag.a@text"
  },
  "ruleBookInfo": {
   "name": "class.info@h1@text",
   "author": "class.info@class.fix@tag.p.0@text##作者：",
   "intro": "class.m-desc@text",
   "lastChapter": "class.section-box.0@tag.li.0@a@text",
   "coverUrl": "class.imgbox@img@src"
  },
  "ruleToc": {
   "chapterList": "class.section-box.1@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "class.middle@option!0@value"
  },
  "ruleContent": {
   "content": "class.content@html##章节错误.*并刷新页面。",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 256,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "一曲书斋",
  "bookSourceUrl": "https://www.cowxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.cowxs.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.search_box",
   "name": "tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "tag.a.2@text",
   "kind": "tag.a.1@text"
  },
  "ruleBookInfo": {
   "name": "class.catalog1@h1@text",
   "author": "class.tab@p.0@text",
   "intro": "class.jj@class.p2@text",
   "kind": "class.tab1@p.0@text",
   "lastChapter": "class.tab@p.3@text",
   "wordCount": "class.tab1@p.-1@text",
   "coverUrl": "img@src",
   "tocUrl": "class.info_chapters@ul.1@li.a@text"
  },
  "ruleToc": {
   "chapterList": "class.info_chapters@ul.1@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.novelcontent@all"
  },
  "customOrder": 257,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "笔趣阁 · bqg99.cc",
  "bookSourceUrl": "https://www.bqg99.cc",
  "bookSourceType": 0,
  "searchUrl": "https://www.bqg99.cc/s.php?q={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.bookbox",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "class.author@text##作者：",
   "kind": "class.cat@text##分类：",
   "lastChapter": "tag.a.2@text",
   "coverUrl": "class.bookimg@tag.img@src"
  },
  "ruleBookInfo": {
   "intro": "class.intro@text##简介：",
   "lastChapter": "class.last@tag.a@text",
   "coverUrl": "class.cover@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.listmain@tag.a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.content@html##请.*域.*网.*"
  },
  "customOrder": 258,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "武侠小说",
  "bookSourceUrl": "https://www.wuxiayue.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.wuxiayue.com/search,{\"method\":\"POST\",\"body\":\"submit=&type=articlename&s={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "ul.fk@li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text"
  },
  "ruleBookInfo": {
   "intro": ".xx@html&&.jianjie@text",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".zxjz.-1@ul@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#txt@html"
  },
  "customOrder": 259,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "福书网吧",
  "bookSourceUrl": "https://m.fushutxt.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.fushutxt.cc/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "h2",
   "name": "tag.a.0@text",
   "bookUrl": "tag.a.0@href",
   "author": "tag.span.-1@text"
  },
  "ruleBookInfo": {
   "intro": "id.text@html##<table[\\s\\S]+"
  },
  "ruleToc": {
   "chapterList": "option",
   "chapterName": "text",
   "chapterUrl": "value"
  },
  "ruleContent": {
   "content": "id.text@html##<table[\\s\\S]+"
  },
  "customOrder": 260,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "同人小说网",
  "bookSourceUrl": "https://trxs.cc",
  "bookSourceType": 0,
  "searchUrl": "https://trxs.cc/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bk",
   "name": "h3 a@text",
   "bookUrl": "h3 a@href",
   "author": ".booknews@textNodes##作者：",
   "intro": "p@text##简介：",
   "kind": "label@text",
   "lastChapter": "a:last-of-type@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "h1@text",
   "author": ".date span@text##作者：",
   "intro": ".infos p@html",
   "kind": ".menNav tag.a.1@text&&.date@textNodes##日期[:：]\\s*",
   "coverUrl": ".pic img@src"
  },
  "ruleToc": {
   "chapterList": ".book_list li a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": ".read_chapterDetail p@text"
  },
  "customOrder": 261,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "修真堂吧",
  "bookSourceUrl": "https://www.xiuzhent.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.xiuzhent.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"submit=%CB%D1%CB%F7&searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".sj-list@li",
   "name": "div.newlist-title.xb3@a@text",
   "bookUrl": "div.newlist-title.xb3@a@href",
   "author": "div.newlist-zz.xb2@a@text",
   "kind": "div.newlist-type@a@text",
   "lastChapter": "div.newlist-zj@a@text"
  },
  "ruleBookInfo": {
   "name": "h2@text",
   "author": ".xb6@a.link-instanted@text",
   "intro": "p.xb12@text",
   "kind": "span:nth-of-type(4)@a@text",
   "lastChapter": "span:nth-of-type(3)@a@text",
   "wordCount": "span.xb6:nth-of-type(1)@text",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": "div:nth-of-type(5)@li.xl6",
   "chapterName": "a@text",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "//div[@class=\"txt_tcontent\"]/text()"
  },
  "customOrder": 262,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "不格小说网",
  "bookSourceUrl": "https://m.bugexs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.bugexs.com/s.php?s={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".clearfix li||head",
   "name": ".tit@text||[property=\"og:novel:book_name\"]@content",
   "bookUrl": "class.tit@href",
   "author": ".info span@textNodes||[property=\"og:novel:author\"]@content",
   "intro": ".intro@text||[property=\"og:description\"]@content",
   "kind": ".type@text||[property~=category|status|update_time]@content",
   "coverUrl": "img@data-original||[property=\"og:image\"]@content"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content||[property=\"og:novel:lastest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".list a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#txt p@text",
   "title": ".headline@text"
  },
  "customOrder": 263,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "老幺小说网",
  "bookSourceUrl": "https://m.laoyaoxs.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.laoyaoxs.org/s.php?s={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".clearfix li||head",
   "name": ".tit@text||[property=\"og:novel:book_name\"]@content",
   "bookUrl": "class.tit@href",
   "author": ".info span@textNodes||[property=\"og:novel:author\"]@content",
   "intro": ".intro@text||[property=\"og:description\"]@content",
   "kind": ".type@text||[property~=category|status|update_time]@content",
   "coverUrl": "img@data-original||[property=\"og:image\"]@content"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content||[property=\"og:novel:lastest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content",
   "tocUrl": "[property=\"og:novel:read_url\"]@content"
  },
  "ruleToc": {
   "chapterList": ".list a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#txt p@text",
   "title": ".headline@text"
  },
  "customOrder": 264,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "金庸小说",
  "bookSourceUrl": "https://www.jinyongwang.net",
  "bookSourceType": 0,
  "searchUrl": "https://www.jinyongwang.net/search/{{key}}/",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".article_li",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "intro": "p.0@text##\\s",
   "kind": "a.1@text&&span@text"
  },
  "ruleBookInfo": {
   "name": ".title span@text##小说",
   "author": ".author a@text",
   "kind": ".title h1@text&&.time@text##.*小说|出版时间.|出版社.",
   "lastChapter": ".mlist a.-1@text",
   "coverUrl": ".bookimg img@src"
  },
  "ruleToc": {
   "chapterList": ".mlist li@a||h1",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#vcon@p@html||#con@html"
  },
  "customOrder": 265,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "TXT520小说 · txt520.org",
  "bookSourceUrl": "https://www.txt520.org",
  "bookSourceType": 0,
  "searchUrl": "https://www.txt520.org/e/search/index.php,{\"method\":\"POST\",\"body\":\"keyboard={{key}}&show=title&classid=0\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "ul.list li",
   "name": "a.title b@text##\\[[^\\]]*\\]##\\(\\d+-\\d+\\)",
   "bookUrl": "a.title@href",
   "author": "div.bookWriter span:first-child@text##^作者[:：]",
   "intro": "p.desc@text",
   "lastChapter": "div.bookWriter span.pubdate@text"
  },
  "ruleBookInfo": {
   "name": "div.nav_name h1@text",
   "author": "div.nav_autor@text##^作者[:：]",
   "intro": "div.desc@text",
   "kind": "div.newsnav a:last-of-type@text",
   "tocUrl": "a.readnow@href"
  },
  "ruleToc": {
   "chapterList": "div.list li",
   "chapterName": "a@text##^\\s+",
   "chapterUrl": "a@href"
  },
  "ruleContent": {
   "content": "div.content@html",
   "title": "div.content p:matches(第[0-9]+章)@text"
  },
  "customOrder": 266,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "女生文学",
  "bookSourceUrl": "https://m.danmei999.cc",
  "bookSourceType": 0,
  "searchUrl": "https://m.danmei999.cc/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".block",
   "name": "h2@text",
   "bookUrl": "a.2@href",
   "author": "text.作者：@text",
   "kind": "text.分类：@text",
   "lastChapter": "a.-1@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": ".block_txt a.1@text",
   "author": ".block_txt a.2@text",
   "intro": ".intro_info@html##简介.",
   "kind": ".block_txt p.3:4:5@text##.*：|\\s.*",
   "lastChapter": "#chapterlist a.-1@text##[\\(（【].*?[求更谢乐发订合补加].*?[】）\\)]",
   "coverUrl": ".block_img img@src"
  },
  "ruleToc": {
   "chapterList": ".chapterlist@mip-showmore@dd@a||.chapter li a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option!0@value"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 267,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "错层小说网 · cuoceng.org",
  "bookSourceUrl": "https://m.cuoceng.org",
  "bookSourceType": 0,
  "searchUrl": "https://m.cuoceng.org/book/so/{{key}}/{{page}}.html",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".bookbox",
   "name": ".bookname@text",
   "bookUrl": ".bookname@tag.a@href",
   "author": ".author.0@text",
   "intro": ".update@text",
   "lastChapter": ".cat@tag.a@text",
   "wordCount": ".author.1@text"
  },
  "ruleBookInfo": {
   "kind": ".content@.book.0@.bookinfo@tag.a.1@text",
   "coverUrl": ".content@.book.0@.bookcover@tag.img@src",
   "tocUrl": "id.allchapter@tag.a.3@href"
  },
  "ruleToc": {
   "chapterList": "id.allchapter@tag.dl@tag.dd@tag.a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.content@html"
  },
  "customOrder": 268,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "下书小说",
  "bookSourceUrl": "https://m.moshayuan.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.moshayuan.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search_list",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.2@text",
   "kind": "a.1@text"
  },
  "ruleBookInfo": {
   "name": "[property=\"og:novel:book_name\"]@content",
   "author": "[property=\"og:novel:author\"]@content",
   "intro": "[property=\"og:description\"]@content",
   "kind": "[property=\"og:novel:category\"]@content&&[property=\"og:novel:status\"]@content&&[property=\"og:novel:update_time\"]@content",
   "lastChapter": "[property=\"og:novel:latest_chapter_name\"]@content",
   "coverUrl": "[property=\"og:image\"]@content"
  },
  "ruleToc": {
   "chapterList": "ul[class=\"p2\"]@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "id.novelcontent@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 269,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "笔趣阁jx",
  "bookSourceUrl": "https://www.jx.la",
  "bookSourceType": 0,
  "searchUrl": "https://www.jx.la/ar.php,{\"method\":\"POST\",\"body\":\"keyWord={{key}}\",\"charset\":\"UTF-8\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.list search-list@li",
   "name": "class.name@text##/ .*",
   "bookUrl": "a@href",
   "author": ".author@text##/",
   "kind": ".cate@text##\\[|\\]",
   "lastChapter": "class.time@text"
  },
  "ruleBookInfo": {
   "name": "class.info@class.name@text",
   "author": "class.info@class.author@text",
   "intro": "class.book-dec@class.book-intro@textNodes",
   "lastChapter": "class.info@class.time@text##最后更新：",
   "coverUrl": "class.book-boxs@class.imgbox@img@src"
  },
  "ruleToc": {
   "chapterList": "id.main@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": "id.content@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 270,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "新笔趣阁 · xxbqg5200.com",
  "bookSourceUrl": "https://m.xxbqg5200.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.xxbqg5200.com/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.line",
   "name": "class.blue@text",
   "bookUrl": "tag.p.-1@tag.a.1@href",
   "author": "tag.p.-1@text",
   "kind": "tag.a.0@text"
  },
  "ruleBookInfo": {
   "intro": "class.text@text",
   "coverUrl": "tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.chapter@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "id.pb_next@tag.a@href"
  },
  "customOrder": 271,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "梦阮读书",
  "bookSourceUrl": "https://www.mengruan.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.mengruan.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.cat-search-item&&class.book-list-indb clearfix@li&&ol@li",
   "name": "h2@a@text||h2@text||a@text##言情|都市",
   "bookUrl": "a@href",
   "author": "p@text||span@text",
   "kind": "p@text||span@text##.*类型：|\\/.*",
   "lastChapter": "p@text##.*完结时间：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "class.book-describe@h1@text",
   "author": "class.book-describe@tag.p.0@text##作者：",
   "intro": "class.describe-html@tag.p.1@textNodes",
   "kind": "class.book-describe@tag.p.1@text##类型：",
   "lastChapter": "class.book-describe@a@text"
  },
  "ruleToc": {
   "chapterList": "class.book-list clearfix@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.nr1@p@html"
  },
  "customOrder": 272,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "克苏鲁公社",
  "bookSourceUrl": "https://www.cthulhuclub.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.cthulhuclub.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "article.post",
   "name": "h2.entry-title a@text",
   "bookUrl": "h2.entry-title a@href",
   "intro": "div.post-content-inner p@text",
   "coverUrl": "div.et_pb_image_container img@src"
  },
  "ruleBookInfo": {
   "author": "//p[contains(text(),'作者：')]/text()"
  },
  "ruleToc": {
   "chapterList": "body",
   "chapterName": "//h1[@class='entry-title']/text()",
   "chapterUrl": "//link[@rel='canonical']/@href"
  },
  "ruleContent": {
   "content": "//div[contains(@class,'et_pb_post_content')]//p"
  },
  "customOrder": 273,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "AlphaPolis（日语）",
  "bookSourceUrl": "https://www.alphapolis.co.jp",
  "bookSourceType": 0,
  "searchUrl": "https://www.alphapolis.co.jp/novel/index?query={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.content-main@tag.div",
   "name": "class.content-title.0@tag.a@text",
   "bookUrl": "class.content-title.0@tag.a@href",
   "author": "class.author@text",
   "intro": "class.details ReadMore@text",
   "coverUrl": "class.cover@tag.img@src"
  },
  "ruleBookInfo": {
   "name": "class.title.0@tag.a@text",
   "author": "class.author.0@tag.a@text",
   "intro": "class.summary@text",
   "coverUrl": "class.expansion-possible@tag.img@src"
  },
  "ruleToc": {
   "chapterList": "class.episodes@tag.a",
   "chapterName": "class.title@text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.novelBoby@textNodes"
  },
  "customOrder": 274,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "鲲弩小说",
  "bookSourceUrl": "https://www.kunnu.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.kunnu.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".cat-search-item",
   "name": "a@text",
   "bookUrl": "a@href"
  },
  "ruleBookInfo": {
   "name": ".book-describe h1@text",
   "author": ".book-describe p.0@text##.*：",
   "intro": ".describe-html@html",
   "kind": ".book-describe@tag.p.1:2:3@text##.*：",
   "lastChapter": ".book-describe a@text",
   "coverUrl": ".book-img img@src"
  },
  "ruleToc": {
   "chapterList": ".book-list li a||h1",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": ".next a@href"
  },
  "customOrder": 275,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "someok/booksources · MIT · 1fbebca773"
 },
 {
  "bookSourceName": "落霞小说 · luoxia.com",
  "bookSourceUrl": "https://www.luoxia.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.luoxia.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.cat-search-item",
   "name": "tag.a@text",
   "bookUrl": "tag.a@href"
  },
  "ruleBookInfo": {
   "name": "class.book-describe@tag.h1@text",
   "intro": ".describe-html@tag.p@textNodes",
   "kind": "class.book-describe@tag.p.1@text&&class.book-describe@tag.p.2@text##类型.|状态.",
   "lastChapter": "class.book-describe@tag.a.0@text",
   "coverUrl": "class.book-img@tag.img@src",
   "init": "id.content-list"
  },
  "ruleToc": {
   "chapterList": "class.book-list@tag.li",
   "chapterName": "tag.a@text",
   "chapterUrl": "tag.a@href"
  },
  "ruleContent": {
   "content": "id.nr1@html",
   "nextContentUrl": "class.next@tag.a@href"
  },
  "customOrder": 276,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "耽美小说网",
  "bookSourceUrl": "https://m.dmx5.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.dmx5.com/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".block",
   "name": "h2@text",
   "bookUrl": "a.1@href",
   "author": "p.2@text",
   "intro": "p.-1@text##最新：.*",
   "kind": "a.-2@text||p.-2@text##时间：",
   "lastChapter": "a.5@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": "[property$=description]@content",
   "kind": "[property~=category|status|update_time]@content",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".chapter.1@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "option@value||text.下一页@href"
  },
  "ruleContent": {
   "content": "#nr1@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 277,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "爱看小说",
  "bookSourceUrl": "https://m.ai9w.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.ai9w.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".content_link||.tt",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "intro": ".p5@text",
   "kind": "a.0@text&&.label p.0@text##\\[|\\]",
   "wordCount": ".label p.1@text"
  },
  "ruleBookInfo": {
   "name": "[property$=book_name]@content",
   "author": "[property$=author]@content",
   "intro": ".intro_info@textNodes##(^|[。！？]+[”」）】]?)##$1<br>",
   "kind": "[property~=category|status|update_time]@content##小说|\\s.*",
   "lastChapter": "[property$=latest_chapter_name]@content",
   "coverUrl": "[property$=image]@content"
  },
  "ruleToc": {
   "chapterList": ".info_chapters@ul.1@li@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "text.下一页@href"
  },
  "ruleContent": {
   "content": "#novelcontent@textNodes",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 278,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "BL小说",
  "bookSourceUrl": "https://m.52blxs.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.52blxs.com/s.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".fk li",
   "name": "a.1@text",
   "bookUrl": "a.1@href",
   "author": "a.2@text",
   "kind": "a.0@text##\\[|\\]"
  },
  "ruleBookInfo": {
   "name": ".xx li.0@text",
   "author": ".xx a.1@text",
   "intro": ".jianjie@text",
   "kind": ".xx li.1@text##分类：",
   "lastChapter": ".xx a.-1@text",
   "coverUrl": ".xsfm img@src",
   "tocUrl": "text.更多章节@href##/$##_1/"
  },
  "ruleToc": {
   "chapterList": ".lb li!-1@a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": ".showpage a@href"
  },
  "ruleContent": {
   "content": "#nr@html",
   "nextContentUrl": "text.下一@href"
  },
  "customOrder": 279,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "手机小说",
  "bookSourceUrl": "https://www.shoujix.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.shoujix.com/modules/article/search.php,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.c_row",
   "name": "class.c_subject.0@tag.a.0@text",
   "bookUrl": "class.c_subject.0@tag.a.0@href",
   "author": "class.c_value.0@text",
   "intro": "class.c_description.0@text",
   "kind": "class.c_value.1@text",
   "lastChapter": "class.c_tag.1@class.c_value.0@tag.a.0@text",
   "wordCount": "class.c_value.2@text",
   "coverUrl": "tag.img.0@src"
  },
  "ruleBookInfo": {
   "name": "//meta[@property='og:novel:book_name']/@content",
   "author": "//meta[@property='og:novel:author']/@content",
   "intro": "//meta[@property='og:description']/@content",
   "kind": "//meta[@property='og:novel:category']/@content",
   "lastChapter": "//meta[@property='og:novel:latest_chapter_name']/@content",
   "coverUrl": "//meta[@property='og:image']/@content"
  },
  "ruleToc": {
   "chapterList": "//div[@id=\"lbks\"]/dl/dt[last()]/following-sibling::dd/a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "class.right.0@tag.a.0@href"
  },
  "ruleContent": {
   "content": "id.zjny.0@html"
  },
  "customOrder": 280,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "梦阮读书 · kunnu8.com",
  "bookSourceUrl": "https://www.kunnu8.com",
  "bookSourceType": 0,
  "searchUrl": "https://www.kunnu8.com/?s={{key}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.cat-search-item&&class.book-list-indb clearfix@li&&ol@li",
   "name": "h2@a@text||h2@text||a@text##言情|都市",
   "bookUrl": "a@href",
   "author": "p@text||span@text",
   "kind": "p@text||span@text##.*类型：|\\/.*",
   "lastChapter": "p@text##.*完结时间：",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "class.book-describe@h1@text",
   "author": "class.book-describe@tag.p.0@text##作者：",
   "intro": "class.describe-html@tag.p.1@textNodes",
   "kind": "class.book-describe@tag.p.1@text##类型：",
   "lastChapter": "class.book-describe@a@text",
   "coverUrl": "[property$=image]@content||img@src"
  },
  "ruleToc": {
   "chapterList": "class.book-list clearfix@li@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "id.nr1@p@html"
  },
  "customOrder": 281,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "书院书城",
  "bookSourceUrl": "https://m.19shuyuan.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.19shuyuan.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"GBK\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": ".search_box@.search_list",
   "name": "a.0@text",
   "bookUrl": "a.0@href",
   "author": "a.-1@text",
   "kind": "a.1@text"
  },
  "ruleBookInfo": {
   "name": ".catalog1 > h1@text",
   "author": ".tab > .p1@text",
   "intro": ".jj > .p2@text",
   "kind": ".tab1@p.0:1@text",
   "lastChapter": ".p3 > a@text",
   "wordCount": ".p6@text##万##万字",
   "coverUrl": "img@src"
  },
  "ruleToc": {
   "chapterList": ".p2:nth-child(5) > li:nth-child(n+1) > a",
   "chapterName": "text",
   "chapterUrl": "href",
   "nextTocUrl": "option@value"
  },
  "ruleContent": {
   "content": ".novelcontent@html||#novelcontent@html",
   "nextContentUrl": "text.下一页@href"
  },
  "customOrder": 282,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "luanmuc/legado-book-sources · MIT · 0473f6d7cd"
 },
 {
  "bookSourceName": "凌晨看书",
  "bookSourceUrl": "https://m.lingchenkanshu.com",
  "bookSourceType": 0,
  "searchUrl": "https://m.lingchenkanshu.com/s.php,{\"method\":\"POST\",\"body\":\"submit=&type=articlename&s={{key}}\"}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.result@tag.li",
   "name": "tag.a.1@text",
   "bookUrl": "tag.a.1@href",
   "author": "tag.span@text##\\/",
   "kind": "tag.a.0@text##[\\[|\\]]"
  },
  "ruleBookInfo": {
   "intro": "class.intro@text##最新章节推荐地址.*",
   "lastChapter": "class.lastchapter@text##更新：",
   "coverUrl": "class.fm@tag.mip-img@src",
   "tocUrl": "class.chapters@tag.mip-link@href"
  },
  "ruleToc": {
   "chapterList": "class.chapters@tag.a",
   "chapterName": "text##列表结束，点击返回书页",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "class.content@html"
  },
  "customOrder": 283,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "Lcfyn/legado-sources · MIT · 041cbe2013"
 },
 {
  "bookSourceName": "读小说",
  "bookSourceUrl": "https://m.dxs.tw",
  "bookSourceType": 0,
  "searchUrl": "https://m.dxs.tw/serch.html?siteid=m.dxs.tw&q={{key}}&page={{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "class.sort-view-book",
   "name": "h4@a@text",
   "bookUrl": "h4@a@href",
   "author": "class.author@ownText",
   "intro": "class.intro@ownText",
   "kind": "class.blue@text",
   "coverUrl": "class.book-img@a@img@src"
  },
  "ruleBookInfo": {
   "lastChapter": "class.book-main@update@a@text"
  },
  "ruleToc": {
   "chapterList": "class.chapter-list@li",
   "chapterName": "a@text",
   "chapterUrl": "a@href",
   "nextTocUrl": "class.hidden@href"
  },
  "ruleContent": {
   "content": "id.txt@html",
   "nextContentUrl": "id.pt_next@href"
  },
  "customOrder": 284,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 },
 {
  "bookSourceName": "小说狂人",
  "bookSourceUrl": "https://czbooks.net",
  "bookSourceType": 0,
  "searchUrl": "https://czbooks.net/s/{{key}}/{{page}}",
  "enabledCookieJar": false,
  "enabledExplore": false,
  "ruleSearch": {
   "bookList": "div.novel-item",
   "name": "div.novel-item-title@text",
   "bookUrl": "div.novel-item-cover-wrapper@a@href",
   "author": ".novel-item-author@a@text",
   "lastChapter": ".novel-item-newest-chapter@a@text",
   "coverUrl": "img@src"
  },
  "ruleBookInfo": {
   "name": "span.title@text##《|》",
   "author": ".author@a@text",
   "intro": "div.description@html",
   "kind": "div.novel-detail@div.state@tbody@tag.tr.0@tag.td.1@text&&div.novel-detail@div.state@tbody@tag.tr.3@tag.td.1@text&&div.novel-detail@div.state@tbody@tag.tr.4@tag.td.1@a@text",
   "lastChapter": ".chapter-list@tag.li.-1@a@text",
   "coverUrl": ".thumbnail@img@src"
  },
  "ruleToc": {
   "chapterList": ".chapter-list@a",
   "chapterName": "text",
   "chapterUrl": "href"
  },
  "ruleContent": {
   "content": "div.content@html"
  },
  "customOrder": 285,
  "enabled": false,
  "bookSourceGroup": "其他",
  "bookSourceComment": "shidahuilang/shuyuan-bak · GPL-3.0 · aee8e77c15"
 }
]
