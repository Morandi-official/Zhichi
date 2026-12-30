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
    }
  ],
  "supplementSha256": "10546e837dcac023cd37fc8d3236c79dd11e117a39bbfbffc132b50e945ef6d3"
}
