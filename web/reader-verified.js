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
    }
  ],
  "supplementSha256": "76350d16005c9c9ac54db61a548319d1887af2fb339384f6b4754ffa96a4f9c8"
}
