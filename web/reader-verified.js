export default {
  "catalogSha256": "b4d78d996810731a11a2c38059f64f43ba7ea069244466dbc739c8dd1ee15402",
  "passed": [
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    12,
    15,
    16,
    22,
    25,
    26,
    27,
    29,
    31,
    33,
    34,
    35,
    119,
    144,
    164,
    168,
    173,
    185,
    225,
    227,
    235,
    241,
    252,
    253,
    260,
    261,
    263,
    267,
    269,
    280,
    283,
    286
  ],
  "supplement": [
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "三国演义",
          "results": 4,
          "chapters": 120,
          "characters": [
            4741,
            5763
          ]
        },
        {
          "query": "红楼梦",
          "results": 21,
          "chapters": 120,
          "characters": [
            7883,
            6031
          ]
        }
      ],
      "source": {
        "bookSourceName": "中华典藏",
        "bookSourceUrl": "https://www.diancang.xyz",
        "bookSourceType": 0,
        "searchUrl": "https://www.diancang.xyz/e/search/index.php,{\"method\":\"POST\",\"body\":\"tbname=bookname&show=title,writer&tempid=1&keyboard={{key}}\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "table.table tbody tr",
          "name": "td.0@a@text",
          "bookUrl": "td.0@a@href",
          "author": "td.2@text"
        },
        "ruleBookInfo": {
          "name": "h1:has(small a)@ownText",
          "author": "h1 small a@text"
        },
        "ruleToc": {
          "chapterList": "#booklist li a[href^=https://www.diancang.xyz/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#content@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "西游记",
          "results": 3,
          "chapters": 100,
          "characters": [
            7218,
            7246
          ]
        },
        {
          "query": "红楼梦",
          "results": 1,
          "chapters": 120,
          "characters": [
            6953,
            5780
          ]
        }
      ],
      "source": {
        "bookSourceName": "无忧书城",
        "bookSourceUrl": "https://www.51shucheng.net",
        "bookSourceType": 0,
        "searchUrl": "https://www.51shucheng.net/search?q={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "article.search-book",
          "name": "h3 a@text",
          "bookUrl": "h3 a@href",
          "author": "p.search-book-author a@text"
        },
        "ruleBookInfo": {
          "name": ".catalog h1@text"
        },
        "ruleToc": {
          "chapterList": ".mulu-list-2 li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#neirong@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "李白",
          "results": 3,
          "chapters": 17,
          "characters": [
            90,
            33
          ]
        },
        {
          "query": "杜甫",
          "results": 7,
          "chapters": 16,
          "characters": [
            49,
            141
          ]
        }
      ],
      "source": {
        "bookSourceName": "中国古诗文精读（搜作者）",
        "bookSourceUrl": "https://www.classicalchineseliterature.org",
        "bookSourceType": 0,
        "searchUrl": "https://www.classicalchineseliterature.org/search.php?find={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "a.artaulink",
          "name": "text##的作品.*",
          "bookUrl": "href",
          "author": "text##的作品.*"
        },
        "ruleBookInfo": {
          "name": ".divtocau h1 > a@text"
        },
        "ruleToc": {
          "chapterList": ".divtocartin a[href^=article.php]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".artmainbody .artbody@text"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "西游记",
          "results": 22,
          "chapters": 101,
          "characters": [
            7422,
            7357
          ]
        },
        {
          "query": "红楼梦",
          "results": 22,
          "chapters": 120,
          "characters": [
            8242,
            6220
          ]
        }
      ],
      "source": {
        "bookSourceName": "名著小说网",
        "bookSourceUrl": "https://www.mingzhuxiaoshuo.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.mingzhuxiaoshuo.com/search.asp?S={{key}},{\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "a.atuhuang12[title]",
          "name": "title",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1@text",
          "tocUrl": "td.tuchuhuang12 a:contains(在线阅读)@href"
        },
        "ruleToc": {
          "chapterList": "div.list ul li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#content@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "西游记",
          "results": 20,
          "chapters": 101,
          "characters": [
            6973,
            7092
          ]
        },
        {
          "query": "红楼梦",
          "results": 20,
          "chapters": 120,
          "characters": [
            7810,
            5954
          ]
        }
      ],
      "source": {
        "bookSourceName": "多多书院",
        "bookSourceUrl": "https://www.txtduo.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.txtduo.com/search.html?searchkey={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".info .title h2 a",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "#info h1@text"
        },
        "ruleToc": {
          "chapterList": "#list dl dt:contains(正文) ~ dd a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#content > p@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "西游记",
          "results": 8,
          "chapters": 101,
          "characters": [
            7517,
            7461
          ]
        },
        {
          "query": "红楼梦",
          "results": 16,
          "chapters": 120,
          "characters": [
            8410,
            6223
          ]
        }
      ],
      "source": {
        "bookSourceName": "下书网 · 典藏",
        "bookSourceUrl": "https://www.xiaoshuotxt.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.xiaoshuotxt.com/e/search/index.php,{\"method\":\"POST\",\"body\":\"show=title&entry=1&keyboard={{key}}\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".sbintro h3 a",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".booktitle h1@text"
        },
        "ruleToc": {
          "chapterList": "#yuedu td.0@li a%%#yuedu td.1@li a%%#yuedu td.2@li a",
          "chapterName": "title||text##^第[0-9]+部分《》目录",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".zw@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "Pride and Prejudice",
          "results": 1,
          "chapters": 61,
          "characters": [
            4506,
            4318
          ]
        },
        {
          "query": "Dracula",
          "results": 1,
          "chapters": 29,
          "characters": [
            454,
            30773
          ]
        }
      ],
      "source": {
        "bookSourceName": "标准电子书（英文公版）",
        "bookSourceUrl": "https://standardebooks.org",
        "bookSourceType": 0,
        "searchUrl": "https://standardebooks.org/ebooks?query={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "ol.ebooks-list > li",
          "name": "p a.0@text",
          "bookUrl": "p a.0@href",
          "author": "p.author a@text"
        },
        "ruleBookInfo": {
          "name": "article.ebook h1@text",
          "tocUrl": "a.list@href"
        },
        "ruleToc": {
          "chapterList": "nav#toc ol li a[href^=text/]:not([href*=colophon]):not([href*=imprint]):not([href*=uncopyright]):not([href*=titlepage]):not([href*=dedication])",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "main@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "Dracula",
          "results": 1,
          "chapters": 27,
          "characters": [
            30682,
            28610
          ]
        },
        {
          "query": "Great Expectations",
          "results": 6,
          "chapters": 59,
          "characters": [
            9734,
            18427
          ]
        }
      ],
      "source": {
        "bookSourceName": "Lit2Go（英文经典）",
        "bookSourceUrl": "https://etc.usf.edu",
        "bookSourceType": 0,
        "searchUrl": "https://etc.usf.edu/lit2go/search/?q={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "#search_results article",
          "name": "h3 a@text",
          "bookUrl": "h3 a@href",
          "author": "h5 a@text"
        },
        "ruleBookInfo": {
          "name": "#page_content header h2@text"
        },
        "ruleToc": {
          "chapterList": "#column_primary dl dt a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#i_apologize_for_the_soup@html"
        }
      }
    },
    {
      "checked": "2026-12-27",
      "samples": [
        {
          "query": "Dracula",
          "results": 1,
          "chapters": 27,
          "characters": [
            30582,
            28426
          ]
        },
        {
          "query": "Pride and Prejudice",
          "results": 26,
          "chapters": 61,
          "characters": [
            4429,
            4256
          ]
        }
      ],
      "source": {
        "bookSourceName": "Owl Eyes（英文名著）",
        "bookSourceUrl": "https://www.owleyes.org",
        "bookSourceType": 0,
        "searchUrl": "https://www.owleyes.org/search?q={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".c-search-results__body",
          "name": ".c-search-results__title a@text",
          "bookUrl": ".c-search-results__title a@href",
          "author": ".c-search-results__meta@text"
        },
        "ruleBookInfo": {
          "name": ".o-book-title h1@text"
        },
        "ruleToc": {
          "chapterList": "a.toc-chapter__link",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#chapter-body section p@html"
        }
      }
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 14,
          "chapters": 101,
          "characters": [
            7782,
            7673
          ]
        },
        {
          "query": "三国演义",
          "results": 6,
          "chapters": 120,
          "characters": [
            4970,
            5895
          ]
        }
      ],
      "source": {
        "bookSourceName": "爱书网",
        "bookSourceUrl": "https://www.aishuw.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.aishuw.com/search.php?q={{key}}",
        "ruleSearch": {
          "bookList": ".box.hot dl",
          "name": "dd h3 a@text##^\\[[^\\]]+\\]",
          "bookUrl": "dd h3 a@href",
          "author": "dd.book_other span.0@text"
        },
        "ruleBookInfo": {
          "name": ".info h1@text"
        },
        "ruleToc": {
          "chapterList": ".book_list2 li a",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": ".pagination li.active + li a@href"
        },
        "ruleContent": {
          "content": "article.font_max@html",
          "nextContentUrl": "#next[href*=_]@href"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/working.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 30,
          "chapters": 100,
          "characters": [
            7066,
            7138
          ]
        },
        {
          "query": "红楼梦",
          "results": 7,
          "chapters": 120,
          "characters": [
            6863,
            5742
          ]
        }
      ],
      "source": {
        "bookSourceName": "新笔趣阁 · biquge7.xyz",
        "bookSourceUrl": "https://www.biquge7.xyz",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.biquge7.xyz/search?keyword={{key}}&page=1",
        "ruleSearch": {
          "bookList": ".tui_1_item",
          "name": ".title a@text##（石头记）$",
          "bookUrl": ".title a@href",
          "author": ".author@text"
        },
        "ruleBookInfo": {
          "name": ".tits h1@text"
        },
        "ruleToc": {
          "chapterList": "div.list ul li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".list_text .text@html"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/working.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 3,
          "chapters": 41,
          "characters": [
            9091,
            19777
          ]
        },
        {
          "query": "三国演义",
          "results": 2,
          "chapters": 26,
          "characters": [
            20682,
            22462
          ]
        }
      ],
      "source": {
        "bookSourceName": "笔趣阁 · biquge.one",
        "bookSourceUrl": "https://m.biquge.one",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://m.biquge.one/s.php,{\"method\":\"POST\",\"body\":\"keyword={{key}}&submit=搜索\"}",
        "ruleSearch": {
          "bookList": "div.recommend.mybook .hot_sale a",
          "name": "p.title@text",
          "bookUrl": "href",
          "author": "p.author@text##^.*作者："
        },
        "ruleBookInfo": {
          "name": "span.title@text",
          "tocUrl": "h2 a:contains(完整目录)@href"
        },
        "ruleToc": {
          "chapterList": "#chapterlist p a[href$=.html]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#chaptercontent@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "封神演义",
          "results": 2,
          "chapters": 100,
          "characters": [
            3671,
            7928
          ]
        },
        {
          "query": "道德经",
          "results": 2,
          "chapters": 82,
          "characters": [
            2388,
            602
          ]
        }
      ],
      "source": {
        "bookSourceName": "笔趣阁 · biquge555.net",
        "bookSourceUrl": "https://www.biquge555.net",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.biquge555.net/search/?searchkey={{key}}",
        "ruleSearch": {
          "bookList": "ul.txt-list li .s2 a",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".info h1@text"
        },
        "ruleToc": {
          "chapterList": "#list li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#content@html"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/working.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 20,
          "chapters": 101,
          "characters": [
            6973,
            7092
          ]
        },
        {
          "query": "红楼梦",
          "results": 20,
          "chapters": 120,
          "characters": [
            7810,
            5954
          ]
        }
      ],
      "source": {
        "bookSourceName": "天天书吧 · ttshuba.cc",
        "bookSourceUrl": "https://m.ttshuba.cc",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://m.ttshuba.cc/search.html,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
        "ruleSearch": {
          "bookList": "ul.list li",
          "name": "p.bookname a@text",
          "bookUrl": "p.bookname a@href",
          "author": "p.data a.0@text"
        },
        "ruleBookInfo": {
          "name": ".detail p.name@text",
          "author": "p.author a@text"
        },
        "ruleToc": {
          "chapterList": "ul.read li a",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": ".caption a:contains(下一页)@href"
        },
        "ruleContent": {
          "content": ".content > p@html"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/working.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "libai",
          "results": 1,
          "chapters": 200,
          "characters": [
            37,
            146
          ]
        },
        {
          "query": "dufu",
          "results": 1,
          "chapters": 200,
          "characters": [
            81,
            63
          ]
        }
      ],
      "source": {
        "bookSourceName": "古诗集（搜诗人拼音）",
        "bookSourceUrl": "https://www.gushiji.cc",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.gushiji.cc/shiren/{{key}}/",
        "ruleSearch": {
          "bookList": ".position a[href^=/shiren/]:contains(诗词全集)",
          "name": "text##诗词全集.*",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".gushi-info h1@text##的诗词全集.*"
        },
        "ruleToc": {
          "chapterList": "ul.simple-shiciqu.main-data li > a[href^=/gushi/]",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": "#pagenum li.active + li a@href"
        },
        "ruleContent": {
          "content": "div.shicicontent@html"
        }
      },
      "sampleScope": "按诗人拼音检索。每位核对前四页目录和前两首正文。"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "William Shakespeare",
          "results": 6,
          "chapters": 10,
          "characters": [
            1322,
            492
          ]
        },
        {
          "query": "Edgar Allan Poe",
          "results": 2,
          "chapters": 10,
          "characters": [
            1675,
            766
          ]
        }
      ],
      "source": {
        "bookSourceName": "Poem Hunter（搜诗人·精选）",
        "bookSourceUrl": "https://www.poemhunter.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.poemhunter.com/search/?q={{key}}",
        "ruleSearch": {
          "bookList": "#searchPoet a",
          "name": ".phHashText@ownText##,",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".phGeneralTitleDesc h1@text",
          "tocUrl": ".phpsPageLink a:contains(Poems)@href"
        },
        "ruleToc": {
          "chapterList": "#profilePoems .phlText a[href^=/poem/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".page-details .phcText@html"
        }
      },
      "sampleScope": "按诗人的英文全名检索。收录作者页列出的十首精选。"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "春风",
          "results": 20,
          "chapters": 5,
          "characters": [
            2480,
            1390
          ]
        },
        {
          "query": "夏日",
          "results": 20,
          "chapters": 4,
          "characters": [
            619,
            1253
          ]
        },
        {
          "query": "换嫁春风",
          "results": 20,
          "chapters": 23,
          "characters": [
            3839,
            4297
          ]
        }
      ],
      "source": {
        "bookSourceName": "晋江文学城·免费章节",
        "bookSourceUrl": "https://m.jjwxc.net",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://m.jjwxc.net/search?kw={{key}}&t=1,{\"charset\":\"gbk\"}",
        "ruleSearch": {
          "bookList": "li:has(> a[href~=/book2/[0-9]+$]):has(> a[href^=/wapauthor/])",
          "name": "a[href^=/book2/]@text",
          "bookUrl": "a[href^=/book2/]@href",
          "author": "a[href^=/wapauthor/]@text"
        },
        "ruleBookInfo": {
          "name": "h2 span[data-novelname]@data-novelname",
          "author": "h2 span[data-authorname]@data-authorname",
          "tocUrl": "a[href*=whole=1]@href"
        },
        "ruleToc": {
          "chapterList": "#chapter_list_box > a:not([class*=lock])[href~=^/book2/[0-9]+/[0-9]+$]",
          "chapterName": "text##\\[[^\\]]*更新\\]\\s*",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "ul.content_ul > li@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json",
      "sampleScope": "晋江官方移动站，按书名检索。仅收录公开章节，跳过 VIP 和标记锁定的链接。"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "斗破苍穹",
          "results": 10,
          "chapters": 102,
          "characters": [
            2746,
            3643
          ]
        },
        {
          "query": "诡秘之主",
          "results": 10,
          "chapters": 153,
          "characters": [
            2476,
            3145
          ]
        }
      ],
      "source": {
        "bookSourceName": "QQ 阅读（免费章节）",
        "bookSourceUrl": "https://book.qq.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://book.qq.com/book-search/{{key}}",
        "ruleSearch": {
          "bookList": "#searchResult .result-item > a.wrap[href^=//book.qq.com/book-detail/]",
          "name": "title",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1.book-title@text",
          "tocUrl": "a[href^=//book.qq.com/book-chapter/]@href",
          "author": "meta[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterList": "ul.book-dir:not([style]) li.list:not(:has(i.lock)) > a.list-a[href^=//book.qq.com/book-read/]",
          "chapterName": "span.name@text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#article.isTxt p@html"
        }
      },
      "candidateList": "https://github.com/aoaostar/legado/blob/5bf0b9d1a5c1b41d60c38f5d3f14f20f82149fed/sources/3bb7b751.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "三国之我是刘范",
          "results": 1,
          "chapters": 50,
          "characters": [
            2296,
            2181
          ]
        },
        {
          "query": "三国之逆天风云",
          "results": 1,
          "chapters": 50,
          "characters": [
            2876,
            3855
          ]
        }
      ],
      "source": {
        "bookSourceName": "逐浪小说（免费章节）",
        "bookSourceUrl": "https://m.zhulang.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://m.zhulang.com/search/index.html?k={{key}}",
        "ruleSearch": {
          "bookList": "#ret-list li > a",
          "name": "h3@text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".bk-dtl .bk-info dd h3@text",
          "tocUrl": "#bk-btn a.ui-btn-blue@href"
        },
        "ruleToc": {
          "chapterList": "ol.idx-ol li a:has(i.icon-free)",
          "chapterName": "span@text",
          "chapterUrl": "href",
          "nextTocUrl": "div.wrap:has(ol.idx-ol i.icon-free):not(:has(ol.idx-ol i.icon-chag)) .idx-pg a.pg-next@href"
        },
        "ruleContent": {
          "content": "#rd-txt@html"
        }
      },
      "candidateList": "https://github.com/aoaostar/legado/blob/5bf0b9d1a5c1b41d60c38f5d3f14f20f82149fed/sources/3bb7b751.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "三国：白粥榨菜，我竟黄袍加身了",
          "results": 30,
          "chapters": 51,
          "characters": [
            1607,
            1856
          ]
        },
        {
          "query": "三国：谋圣从误认曹操为岳父开始",
          "results": 30,
          "chapters": 58,
          "characters": [
            1768,
            2312
          ]
        }
      ],
      "source": {
        "bookSourceName": "飞卢移动版（免费试读）",
        "bookSourceUrl": "https://wap.faloo.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://wap.faloo.com/search_0_1.html?t=1&k={{key}},{\"charset\":\"gbk\"}",
        "ruleSearch": {
          "bookList": "ul.novelList li .bl_r1_tit a",
          "name": "title||text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1.name@text",
          "tocUrl": "a[href^=//wap.faloo.com/booklist_]@href"
        },
        "ruleToc": {
          "chapterList": ".nodeListLayout .volume:has(.volume_name:contains(正文)):not(:has(.icon_vip)) ul.v_nodeList li.display_flex_center3:not(:has(.icon_close)) div.tt > a[href^=//wap.faloo.com/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "div.nodeContent p@html"
        }
      },
      "candidateList": "https://github.com/aoaostar/legado/blob/5bf0b9d1a5c1b41d60c38f5d3f14f20f82149fed/sources/3bb7b751.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "恰似寒光遇骄阳",
          "results": 7,
          "chapters": 69,
          "characters": [
            1056,
            1301
          ]
        },
        {
          "query": "他来了，请闭眼",
          "results": 9,
          "chapters": 23,
          "characters": [
            3145,
            2733
          ]
        }
      ],
      "source": {
        "bookSourceName": "红袖添香（免费章节）",
        "bookSourceUrl": "https://www.hongxiu.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.hongxiu.com/so/{{key}}_0_1",
        "ruleSearch": {
          "bookList": ".book-mid-info",
          "name": "h4 a@text",
          "bookUrl": "h4 a@href",
          "author": ".author .name@text"
        },
        "ruleBookInfo": {
          "name": "h1.book-title@text",
          "tocUrl": "a[href^=/chapterlist/]@href",
          "author": "meta[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterList": "#jsVolumeCont .volume:has(h3 .free) ul.cf li:not(:has(em)) > a[href^=/chapter/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".read-content p@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "许你万丈光芒好",
          "results": 10,
          "chapters": 83,
          "characters": [
            1004,
            1465
          ]
        },
        {
          "query": "林深时见鹿",
          "results": 9,
          "chapters": 88,
          "characters": [
            1345,
            2258
          ]
        }
      ],
      "source": {
        "bookSourceName": "小说阅读网（免费章节）",
        "bookSourceUrl": "https://www.readnovel.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.readnovel.com/so/{{key}}_0_1",
        "ruleSearch": {
          "bookList": ".book-mid-info",
          "name": "h4 a@text",
          "bookUrl": "h4 a@href",
          "author": ".author .name@text"
        },
        "ruleBookInfo": {
          "name": "h1.book-title@text",
          "tocUrl": "a[href^=/chapterlist/]@href",
          "author": "meta[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterList": "#jsVolumeCont .volume:has(h3 .free) ul.cf li:not(:has(em)) > a[href^=/chapter/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".read-content p@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "他来了，请闭眼",
          "results": 9,
          "chapters": 23,
          "characters": [
            3145,
            2733
          ]
        },
        {
          "query": "恰似寒光遇骄阳",
          "results": 7,
          "chapters": 69,
          "characters": [
            1056,
            1301
          ]
        }
      ],
      "source": {
        "bookSourceName": "言情小说吧（免费章节）",
        "bookSourceUrl": "https://www.xs8.cn",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.xs8.cn/so/{{key}}_0_1",
        "ruleSearch": {
          "bookList": ".book-mid-info",
          "name": "h4 a@text",
          "bookUrl": "h4 a@href",
          "author": ".author .name@text"
        },
        "ruleBookInfo": {
          "name": "h1.book-title@text",
          "tocUrl": "a[href^=/chapterlist/]@href",
          "author": "meta[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterList": "#jsVolumeCont .volume:has(h3 .free) ul.cf li:not(:has(em)) > a[href^=/chapter/]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".read-content p@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "他来了，请闭眼",
          "results": 20,
          "chapters": 23,
          "characters": [
            3143,
            2733
          ]
        },
        {
          "query": "林深时见鹿",
          "results": 20,
          "chapters": 88,
          "characters": [
            1283,
            2166
          ]
        }
      ],
      "source": {
        "bookSourceName": "潇湘书院（免费章节）",
        "bookSourceUrl": "https://www.xxsy.net",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.xxsy.net/search/{{key}}",
        "ruleSearch": {
          "bookList": "li > div.info h4 > a[href^=/book/]",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".bookprofile .title h1@text",
          "tocUrl": "a[href^=/chapterlist/]@href"
        },
        "ruleToc": {
          "chapterList": ".profile-main ul li > a[href^=/chapter/]:not(:has(i))",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "main#content p@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "红楼梦",
          "results": 10,
          "chapters": 118,
          "characters": [
            7841,
            6039
          ]
        },
        {
          "query": "三国演义",
          "results": 10,
          "chapters": 120,
          "characters": [
            4815,
            5810
          ]
        }
      ],
      "source": {
        "bookSourceName": "爱奇艺小说·免费章节",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "bookSourceUrl": "https://wenxue.iqiyi.com",
        "searchUrl": "https://wenxue.iqiyi.com/book/search-{{key}}-1.html",
        "ruleSearch": {
          "bookList": "li.stacksBook",
          "name": "h3.stacksBook-tit a@title",
          "bookUrl": "h3.stacksBook-tit a@href"
        },
        "ruleBookInfo": {
          "name": "h1@text",
          "author": "p.book-details-about .writerName@text",
          "tocUrl": "a[href*=/book/catalog-].0@href"
        },
        "ruleToc": {
          "chapterName": "text",
          "chapterUrl": "href",
          "chapterList": "dl.catalog-list .catalog-chapter:not(:has([class*=vip])):not(:has([class*=lock])) > a[href*=/book/reader-]",
          "nextTocUrl": "a[href*=/book/catalog-]:contains(下一页)@href"
        },
        "ruleContent": {
          "content": ".reader-article > p@textNodes"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/full-extended.json",
      "sampleScope": "按书名检索，测试公开目录及每本前两章。"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "三国演义",
          "results": 30,
          "chapters": 120,
          "characters": [
            4861,
            5810
          ]
        },
        {
          "query": "穿越之红楼梦",
          "results": 30,
          "chapters": 119,
          "characters": [
            2016,
            775
          ]
        }
      ],
      "source": {
        "bookSourceName": "话本小说·免费章节",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "bookSourceUrl": "https://so.ihuaben.com",
        "searchUrl": "https://so.ihuaben.com/search?keyword={{key}}",
        "ruleSearch": {
          "bookList": ".searchresult",
          "name": "h2 a@text",
          "bookUrl": "h2 a@href",
          "author": "a.text-muted@text"
        },
        "ruleBookInfo": {
          "name": "meta[property=og:novel:book_name]@content",
          "author": "meta[property=og:novel:author]@content",
          "tocUrl": "a[href^=/list/].0@href"
        },
        "ruleToc": {
          "chapterName": "text",
          "chapterUrl": "href",
          "chapterList": ".hb-chapter-item:not([class*=vip]):not(:has([class*=vip])):not(:has([class*=lock])) .col-title a[href*=/book/]"
        },
        "ruleContent": {
          "content": "#contentsource p.dp, #contentsource .talkcontent .name, #contentsource .talkcontent p span, #contentsource p.passage-cosplay-text@textNodes"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/full-extended.json",
      "sampleScope": "按书名检索，测试公开目录及每本前两章。"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 10,
          "chapters": 97,
          "characters": [
            643,
            633
          ]
        },
        {
          "query": "小楼昨夜又春风",
          "results": 10,
          "chapters": 24,
          "characters": [
            550,
            594
          ]
        }
      ],
      "source": {
        "bookSourceName": "豆花文学·免费章节",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "bookSourceUrl": "https://www.douhuawenxue.com",
        "searchUrl": "https://www.douhuawenxue.com/search?kd={{key}}",
        "ruleSearch": {
          "bookList": ".book-base",
          "name": "h3.book_tt a@text",
          "bookUrl": "h3.book_tt a@href",
          "author": ".book_author@text##\\s*著$"
        },
        "ruleBookInfo": {
          "name": "meta[property=og:novel:book_name]@content",
          "author": "meta[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterName": "text",
          "chapterUrl": "href",
          "chapterList": ".list-inline-3 li.list_item:not(:has([class*=lock])):not(:has([class*=vip])) > a[href*=/chapter/]"
        },
        "ruleContent": {
          "content": "#J_chapterContent > p@textNodes"
        }
      },
      "candidateList": "https://github.com/liufuyou/read/blob/69a7c2300d5f8abbd47eaba21e8f80c36bd30279/sources/yiove-novel.json",
      "sampleScope": "按书名检索，测试公开目录及每本前两章。"
    },
    {
      "checked": "2026-12-30",
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json",
      "samples": [
        {
          "query": "水浒传",
          "results": 9,
          "chapters": 121,
          "characters": [
            1607,
            6219
          ]
        },
        {
          "query": "西游记",
          "results": 14,
          "chapters": 101,
          "characters": [
            7780,
            7671
          ]
        }
      ],
      "source": {
        "bookSourceName": "看书网",
        "bookSourceUrl": "https://www.kanshuw.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.kanshuw.com/search.php?q={{key}}",
        "ruleSearch": {
          "bookList": "dl dd h3 a",
          "name": "text##^\\[[^\\]]*\\]",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1@text"
        },
        "ruleToc": {
          "chapterList": ".book_list2 li a",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": "ul.pagination li.active + li a@href"
        },
        "ruleContent": {
          "content": "article@html",
          "nextContentUrl": "a#next[href~=_\\d+[.]html$]@href"
        }
      }
    },
    {
      "checked": "2026-12-30",
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json",
      "samples": [
        {
          "query": "西游记",
          "results": 4,
          "chapters": 101,
          "characters": [
            7121,
            7214
          ]
        },
        {
          "query": "红楼梦",
          "results": 4,
          "chapters": 241,
          "characters": [
            3622,
            3886
          ]
        }
      ],
      "source": {
        "bookSourceName": "云书斋",
        "bookSourceUrl": "https://www.yunshuzhai.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.yunshuzhai.com/search/result.html?searchkey={{key}}&page=1",
        "ruleSearch": {
          "bookList": "table td a[href^=/book/][href$=/]",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1@text",
          "tocUrl": "#chapter-list a[href$=/list/]@href"
        },
        "ruleToc": {
          "chapterList": "main .grid a.truncate",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": "main a:matchesOwn(^下一页$)@href"
        },
        "ruleContent": {
          "content": "#novel-content@html"
        }
      }
    },
    {
      "checked": "2026-12-30",
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json",
      "samples": [
        {
          "query": "水浒传",
          "results": 20,
          "chapters": 120,
          "characters": [
            5580,
            14064
          ]
        },
        {
          "query": "西游记",
          "results": 32,
          "chapters": 101,
          "characters": [
            7033,
            7134
          ]
        }
      ],
      "source": {
        "bookSourceName": "全文阅读",
        "bookSourceUrl": "https://www.quanwenyuedu.io",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.quanwenyuedu.io/index.php?c=xs&a=search&keywords={{key}}",
        "ruleSearch": {
          "bookList": ".top h3 a",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "h1@text",
          "tocUrl": "a[href$=xiaoshuo.html]@href"
        },
        "ruleToc": {
          "chapterList": "ul.list li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#content@html"
        }
      }
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 39,
          "chapters": 100,
          "characters": [
            8102,
            7866
          ]
        },
        {
          "query": "三国演义",
          "results": 13,
          "chapters": 120,
          "characters": [
            4880,
            5986
          ]
        }
      ],
      "source": {
        "bookSourceName": "世界名著网",
        "bookSourceUrl": "https://www.shijiemingzhu.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.shijiemingzhu.com/modules/article/search.php?searchkey={{key}}&searchtype=all,{\"charset\":\"gbk\"}",
        "ruleSearch": {
          "bookList": "-ul.row li.l-1 a[href*=book/]",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".booknav2 h1@text",
          "tocUrl": "a.more-btn[href^=/mulu/]@href"
        },
        "ruleToc": {
          "chapterList": "ul#chapterList li a:not(:contains(每回概括))",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".txtnav@html##(?is)^.*?<div class=\"txtinfo[^>]*>.*?</div>"
        }
      },
      "candidateList": "https://github.com/tickmao/Novel/blob/d5482b149a59e32c39fa911d4f6e64c25e658843/sources/legado/main/full-extended.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "西游记",
          "results": 3,
          "chapters": 101,
          "characters": [
            7513,
            7470
          ]
        },
        {
          "query": "三国演义",
          "results": 1,
          "chapters": 120,
          "characters": [
            4907,
            5859
          ]
        }
      ],
      "source": {
        "bookSourceName": "读书网（国学名著）",
        "bookSourceUrl": "https://www.dushu.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.dushu.com/search.aspx?rd={{key}}&f=0&r=3&t=0&p=1",
        "ruleSearch": {
          "bookList": ".searchlist .book-info h3 a[href^=/showbook/]",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".book-title h1@text"
        },
        "ruleToc": {
          "chapterList": "table.booklist-table td a[href$=.html]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": ".content_txt@html"
        }
      },
      "candidateList": "https://github.com/luanmuc/legado-book-sources/blob/1775cbf99746eb271dda1670330c5e2c74c573b6/books.json"
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "Dracula",
          "results": 1,
          "chapters": 27,
          "characters": [
            31091,
            28517
          ]
        },
        {
          "query": "Emma",
          "results": 1,
          "chapters": 55,
          "characters": [
            17813,
            9884
          ]
        }
      ],
      "source": {
        "bookSourceName": "American Literature（英文小说）",
        "bookSourceUrl": "https://americanliterature.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://americanliterature.com/searchpage?thesearch={{key}}",
        "ruleSearch": {
          "bookList": "ul.work-list a.work-title-link[href*=/book/]:not([href$=/summary])",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": ".book-header h1@text"
        },
        "ruleToc": {
          "chapterList": "#chapter-toc-list .toc-chapter-link a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "article.chapter-content > p@html"
        }
      }
    },
    {
      "checked": "2026-12-30",
      "samples": [
        {
          "query": "Dracula",
          "results": 2,
          "chapters": 27,
          "characters": [
            30983,
            28844
          ]
        },
        {
          "query": "Pride and Prejudice",
          "results": 1,
          "chapters": 61,
          "characters": [
            4319,
            4468
          ]
        }
      ],
      "source": {
        "bookSourceName": "Classic Bookshelf（英文小说）",
        "bookSourceUrl": "https://www.classicbookshelf.com",
        "bookSourceType": 0,
        "enabledCookieJar": false,
        "enabledExplore": false,
        "searchUrl": "https://www.classicbookshelf.com/library/search/?skw={{key}}",
        "ruleSearch": {
          "bookList": "td a[href~=^https://www.classicbookshelf.com/library/[^/]+/[^/]+/$]",
          "name": "text",
          "bookUrl": "href"
        },
        "ruleBookInfo": {
          "name": "body > h1@text",
          "author": "body > h2@text"
        },
        "ruleToc": {
          "chapterList": "body > p > a[href~=^https://www.classicbookshelf.com/library/[^/]+/[^/]+/[0-9]+/$]",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "body > p.1@html"
        }
      }
    },
    {
      "source": {
        "bookSourceName": "得奇小说网",
        "bookSourceUrl": "https://www.deqitxt.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.deqitxt.com/so/so.aspx?key={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "div.container div.item",
          "name": "tag.h3@tag.a@text",
          "bookUrl": "tag.h3@tag.a@href",
          "author": "tag.p.1@tag.a@text"
        },
        "ruleBookInfo": {
          "name": "class.itemtxt@tag.h1@tag.a@text",
          "author": "class.itemtxt@tag.p.1@tag.a@text"
        },
        "ruleToc": {
          "chapterList": "id.list@tag.li@tag.a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "div.con p@text",
          "nextContentUrl": "div.prenext a:contains(下一页)@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/tickmao/Novel/5e83f92ef569c4fa7b3b684c5852b9d830448c24/sources/legado/main/working.json",
      "samples": [
        {
          "query": "十日终焉",
          "results": 1,
          "chapters": 1496,
          "characters": [
            2379,
            2207,
            2359
          ]
        },
        {
          "query": "夜无疆",
          "results": 1,
          "chapters": 963,
          "characters": [
            2580,
            7165,
            2751
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "抖音小说",
        "bookSourceUrl": "https://www.douyinxs.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.douyinxs.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&Submit=\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "class.novelslist2@li!0",
          "name": "class.s2@a@text",
          "bookUrl": "class.s2@a@href",
          "author": "class.s4@text"
        },
        "ruleBookInfo": {
          "name": "[property=og:novel:book_name]@content",
          "author": "[property=og:novel:author]@content"
        },
        "ruleToc": {
          "chapterList": "#list dt:contains(正文) ~ dd",
          "chapterName": "a@text",
          "chapterUrl": "a@href",
          "nextTocUrl": ".index-container a:contains(下一页)@href"
        },
        "ruleContent": {
          "content": "id.content@html",
          "nextContentUrl": "text.下一页@href"
        }
      },
      "candidateList": "https://legado.aoaostar.com/sources/3bb7b751.json",
      "samples": [
        {
          "query": "深海余烬",
          "results": 2,
          "chapters": 835,
          "characters": [
            3205,
            4593,
            3382
          ]
        },
        {
          "query": "宿命之环",
          "results": 1,
          "chapters": 900,
          "characters": [
            3488,
            3110,
            3433
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "笔趣阁 · conglianhao.com",
        "bookSourceUrl": "https://www.conglianhao.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.conglianhao.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}&searchtype=all&Submit=\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "[class=\"searchresult\"]",
          "name": "a.1@text",
          "bookUrl": "a.1@href",
          "author": "p.0@textNodes"
        },
        "ruleBookInfo": {
          "name": "[property=\"og:title\"]@content",
          "author": "[property=\"og:novel:author\"]@content"
        },
        "ruleToc": {
          "chapterList": "[id=\"ul_all_chapters\"]@li",
          "chapterName": "a@text",
          "chapterUrl": "a@href"
        },
        "ruleContent": {
          "content": "[id=\"article\"]@html",
          "nextContentUrl": "text.下一页@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/tickmao/Novel/5e83f92ef569c4fa7b3b684c5852b9d830448c24/sources/legado/main/working.json",
      "samples": [
        {
          "query": "十日终焉",
          "results": 1,
          "chapters": 1395,
          "characters": [
            2383,
            2197,
            2714
          ]
        },
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 1118,
          "characters": [
            2396,
            2366,
            866
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "天天看小说",
        "bookSourceUrl": "https://www.ttkan.cc",
        "bookSourceType": 0,
        "searchUrl": "https://www.ttkan.cc/book/so/{{key}}.html",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "div.newbox > ul > li",
          "name": "div.newnav h3 a@text",
          "bookUrl": "div.newnav h3 a@href",
          "author": "div.labelbox label:first-child@text"
        },
        "ruleBookInfo": {
          "name": "h1@text",
          "tocUrl": "a.btn[href^=/book/chapter/]@href"
        },
        "ruleToc": {
          "chapterList": "#catalog ul li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "div.txtnav p@text"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/XziXmn/legado-hub/0190661286fba7687233d7e763a90cd2fd8b6137/plugins/sources/thirdparty/ttkan_co/README.md",
      "samples": [
        {
          "query": "十日终焉",
          "results": 1,
          "chapters": 1496,
          "characters": [
            2379,
            2207,
            2359
          ]
        },
        {
          "query": "道诡异仙",
          "results": 1,
          "chapters": 1061,
          "characters": [
            2761,
            2111,
            6201
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "格格党八八",
        "bookSourceUrl": "https://www.haogushi8.cc",
        "bookSourceType": 0,
        "searchUrl": "https://www.haogushi8.cc/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".bookbox",
          "name": "h4@a@text",
          "bookUrl": "a.0@href",
          "author": ".author.0@text"
        },
        "ruleBookInfo": {
          "name": "[property$=book_name]@content",
          "author": "[property$=author]@content"
        },
        "ruleToc": {
          "chapterList": "id.list-chapterAll@a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "id.rtext@p@html",
          "nextContentUrl": "id.linkNext@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/tickmao/Novel/5e83f92ef569c4fa7b3b684c5852b9d830448c24/sources/legado/main/working.json",
      "samples": [
        {
          "query": "十日终焉",
          "results": 1,
          "chapters": 2943,
          "characters": [
            2383,
            2215,
            2714
          ]
        },
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 1118,
          "characters": [
            2396,
            2366,
            866
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "格格党站",
        "bookSourceUrl": "https://www.huilingtian.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.huilingtian.com/search/,{\"method\":\"POST\",\"body\":\"searchkey={{key}}\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".bookbox",
          "name": "h4@text",
          "bookUrl": "a.0@href",
          "author": ".author.0@text"
        },
        "ruleBookInfo": {
          "name": "name",
          "author": "author"
        },
        "ruleToc": {
          "chapterList": "#list-chapterAll@dd@a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "#rtext@p!0@html",
          "nextContentUrl": "#linkNext@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/qishangjh/ku-sources/86281e58aedfc6c1850a9d43277a620aa932704d/sources/verified.json",
      "samples": [
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 1118,
          "characters": [
            2363,
            2257,
            850
          ]
        },
        {
          "query": "宿命之环",
          "results": 1,
          "chapters": 5732,
          "characters": [
            3429,
            2072,
            1870
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "全本小说",
        "bookSourceUrl": "https://www.qbxs.net",
        "bookSourceType": 0,
        "searchUrl": "https://www.qbxs.net/search/?searchkey={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "table#rankinglist tr:has(td)",
          "name": "tag.td.0@text",
          "bookUrl": "tag.td.0@tag.a.0@href",
          "author": "tag.td.2@text"
        },
        "ruleBookInfo": {
          "name": ".introduce h1@text",
          "author": ".bq>span:nth-child(2)>a@text"
        },
        "ruleToc": {
          "chapterList": ".ml_list ul>li",
          "chapterName": "a@text",
          "chapterUrl": "a@href"
        },
        "ruleContent": {
          "content": "#articlecontent@html"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/qishangjh/ku-sources/86281e58aedfc6c1850a9d43277a620aa932704d/sources/verified.json",
      "samples": [
        {
          "query": "十日终焉",
          "results": 15,
          "chapters": 1374,
          "characters": [
            1211,
            1105,
            1022
          ]
        },
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 862,
          "characters": [
            1813,
            1133,
            1122
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "999书吧",
        "bookSourceUrl": "https://www.999shuba.com",
        "bookSourceType": 0,
        "searchUrl": "https://www.999shuba.com/search.php,{\"method\":\"POST\",\"body\":\"type=articlename&s={{key}}\",\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "class.l@tag.ul.0@tag.li",
          "name": "tag.span.0@text",
          "bookUrl": "tag.a.0@href",
          "author": "tag.span.2@text"
        },
        "ruleBookInfo": {
          "name": "[property=\"og:title\"]@content",
          "tocUrl": "text.全文目录@href",
          "author": "[property=\"og:novel:author\"]@content"
        },
        "ruleToc": {
          "chapterList": "tag.dl@tag.a",
          "chapterName": "tag.dd@text",
          "chapterUrl": "href",
          "nextTocUrl": "text.下一页@href"
        },
        "ruleContent": {
          "content": "id.booktxt@html",
          "nextContentUrl": "text.下一页@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/daiaji/LegadoSource/1f983d60c5b481ac5700bc18db3cf1677c04f22a/自校.json",
      "samples": [
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 500,
          "characters": [
            3206,
            2863,
            3106
          ]
        },
        {
          "query": "道诡异仙",
          "results": 1,
          "chapters": 162,
          "characters": [
            2768,
            2096,
            2067
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "爱看小说",
        "bookSourceUrl": "https://m.jcxs.cc",
        "bookSourceType": 0,
        "searchUrl": "https://m.jcxs.cc/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".content_link||.tt",
          "name": "a.1@text",
          "bookUrl": "a.1@href",
          "author": "a.2@text"
        },
        "ruleBookInfo": {
          "name": "[property$=book_name]@content",
          "author": "[property$=author]@content"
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
        }
      },
      "candidateList": "https://legado.aoaostar.com/sources/3bb7b751.json",
      "samples": [
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 120,
          "characters": [
            3205,
            2777,
            2600
          ]
        },
        {
          "query": "宿命之环",
          "results": 1,
          "chapters": 90,
          "characters": [
            3465,
            3228,
            3115
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "搜小说网",
        "bookSourceUrl": "https://wap.sou78.com",
        "bookSourceType": 0,
        "searchUrl": "https://wap.sou78.com/s.php,{\"method\":\"POST\",\"body\":\"s={{key}}&type=articlename\",\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "class.search_list",
          "name": "tag.a.0@text",
          "bookUrl": "tag.a.0@href",
          "author": "tag.a.2@text"
        },
        "ruleBookInfo": {
          "name": "tag.h1@text",
          "author": "class.tab@tag.p.0@text"
        },
        "ruleToc": {
          "chapterList": "class.info_chapters@class.p2.1@tag.li",
          "chapterName": "tag.a@text",
          "chapterUrl": "tag.a@href",
          "nextTocUrl": "text.下一页@href"
        },
        "ruleContent": {
          "content": "id.novelcontent@textNodes"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/feyakit/idj-booksource/99effab3316342d0ad82a6a24b21e92221f39936/curated.json",
      "samples": [
        {
          "query": "深海余烬",
          "results": 1,
          "chapters": 240,
          "characters": [
            3289,
            3127,
            3202
          ]
        },
        {
          "query": "宿命之环",
          "results": 1,
          "chapters": 180,
          "characters": [
            2301,
            3451,
            3305
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "笔趣阁 · biquluo.la",
        "bookSourceUrl": "https://www.biquluo.la",
        "bookSourceType": 0,
        "searchUrl": "https://www.biquluo.la/search.html?name={{key}}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "class.novelslist2@tag.li",
          "name": "class.s2@tag.a@text",
          "bookUrl": "class.s2@tag.a@href",
          "author": "class.s4@text"
        },
        "ruleBookInfo": {
          "name": "id.info@tag.h1@text",
          "author": "id.info@tag.p.0@text"
        },
        "ruleToc": {
          "chapterList": "#list dt:contains(正文) ~ dd:not(:contains(欢迎收藏))",
          "chapterName": "tag.a@text",
          "chapterUrl": "tag.a@href"
        },
        "ruleContent": {
          "content": "id.content@html"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/feyakit/idj-booksource/99effab3316342d0ad82a6a24b21e92221f39936/curated.json",
      "samples": [
        {
          "query": "宿命之环",
          "results": 80,
          "chapters": 1194,
          "characters": [
            3622,
            3315,
            3418
          ]
        },
        {
          "query": "道诡异仙",
          "results": 80,
          "chapters": 1073,
          "characters": [
            2895,
            2260,
            2476
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "免费言情",
        "bookSourceUrl": "https://wap.k798.org",
        "bookSourceType": 0,
        "searchUrl": "https://wap.k798.org/s.php,{\"method\":\"POST\",\"body\":\"submit=&type=articlename&s={{key}}\",\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": ".fk@li",
          "name": "a.1@text",
          "bookUrl": "a.1@href",
          "author": "a.2@text"
        },
        "ruleBookInfo": {
          "name": "[name=\"og:novel:book_name\"]@content",
          "author": "[name=\"og:novel:author\"]@content"
        },
        "ruleToc": {
          "chapterList": ".gengduo:contains(章节目录) + ul li a",
          "chapterName": "text",
          "chapterUrl": "href"
        },
        "ruleContent": {
          "content": "id.nr@textNodes",
          "nextContentUrl": "text.下一页@href"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/qishangjh/ku-sources/86281e58aedfc6c1850a9d43277a620aa932704d/sources/verified.json",
      "samples": [
        {
          "query": "难哄",
          "results": 40,
          "chapters": 85,
          "characters": [
            4257,
            5509,
            5642
          ]
        },
        {
          "query": "坤宁",
          "results": 3,
          "chapters": 253,
          "characters": [
            3263,
            4683,
            2083
          ]
        }
      ]
    },
    {
      "source": {
        "bookSourceName": "连载书网",
        "bookSourceUrl": "https://m.lianzaisu.com",
        "bookSourceType": 0,
        "searchUrl": "https://m.lianzaisu.com/modules/article/waps.php,{\"method\":\"POST\",\"body\":\"searchtype=articlename&searchkey={{key}}&submit=\",\"charset\":\"gbk\"}",
        "enabledCookieJar": false,
        "enabledExplore": false,
        "ruleSearch": {
          "bookList": "class.cover@p",
          "name": "tag.a.1@text",
          "bookUrl": "tag.a.1@href",
          "author": "tag.a.2@text"
        },
        "ruleBookInfo": {
          "tocUrl": "class.ablum_read.0@a@href",
          "name": "h1@text"
        },
        "ruleToc": {
          "chapterList": ".chapter a:not(:contains(欢迎收藏))",
          "chapterName": "text",
          "chapterUrl": "href",
          "nextTocUrl": "text.下一页@href"
        },
        "ruleContent": {
          "content": "id.nr1@html"
        }
      },
      "candidateList": "https://raw.githubusercontent.com/daiaji/LegadoSource/1f983d60c5b481ac5700bc18db3cf1677c04f22a/自校.json",
      "samples": [
        {
          "query": "宿命之环",
          "results": 6,
          "chapters": 298,
          "characters": [
            3488,
            3095,
            10581
          ]
        },
        {
          "query": "剑来",
          "results": 2,
          "chapters": 360,
          "characters": [
            3274,
            5233,
            12993
          ]
        }
      ]
    }
  ],
  "supplementSha256": "5e2a30c6d74254ca7b2076e7ea5fe84db10b6b19845780a68b7abf21addf6797"
}
