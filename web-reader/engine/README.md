# 网页阅读引擎

`sources.json` 与智齿组合 ci.212 签名包的 `reader/sources.json` 逐字节相同。摘要固定在 `__init__.py` 中。内置 86 条记录，默认启用 41 条。下架列表在 `cross.RETIRED` 和安卓 `ReaderSeeds.RETIRED` 中保持一致。为使旧链接和个人书源持续有效，数组前 73 项仍对应 1 至 73，新增第 74 项起由 `preset_id` 分配 1001 起的编号。更新只追加，勿重新排序。后续增补时同步核对备份与恢复校验的编号上限。

## 环境与构建

- Python 3.10 及以上。生产环境只用标准库。
- 编译需完整 JDK 17 或更高版本，运行需 Java 17 headless 或更高版本。
- 依赖为 Jsoup 1.16.2、JsoupXpath 2.5.5、Gson 2.14.0、ANTLR 4.7.2、Commons Lang 3.12.0 和 SLF4J API/NOP 1.7.36。构建前从 Maven Central 按固定版本获取并按 `build/jars.sha256` 核验。如果已经有完全一致的文件，跳过下载。

从包含 engine 目录的项目根目录运行以下命令。

```sh
sh engine/build/compile.sh
python3 -B -m unittest -v engine.tests.test_engine engine.tests.test_custom
# 可选。ANDROID_JAR 指向 Android 平台 android.jar，ANDROID_JSON_JAR 指向可运行的 Android org.json 库。
python3 -B -m unittest -v engine.tests.test_native
python3 -B -m engine.tests.modern 1 7 8 15 44 50
python3 -B -m engine.tests.live 1 7 44 50
```

部署只需要 `engine/{__init__.py,custom.py,parser.py,transport.py,sources.json,lib/}`。不要在服务运行时更换内置规则、添加第三方 JAR 或访问任意 URL。JVM 按需启动、限堆 72 MiB，规则和待解析的网页经标准输入传递。进程不接收凭据，取页只在 Python 服务内进行。每次切换服务版本后重启进程。

## 调用约束

`sources()` 给出编号、名称和主机。`search(source_id,key)` 的列表仅供读取书籍信息。服务器必须把其网址签发为对应用户、书源、访问类型的凭证，不能将浏览器提交的原始链接直接传给 `toc(source_id,url)` 或 `chapter(source_id,url)`。目录结果也按章节用途签发。响应正文是纯文本，界面按文本渲染。任何登录、付费或锁定章节均不提供绕过功能。

只支持已核准的声明式规则，禁用远端脚本、WebView 和网络代理。每次连接及重定向校验 HTTPS 主机、端口、公网 IP 和 TLS 证书，用已校验地址直接建立连接。无跨站 Cookie。会话令牌和个人数据由宿主 HTTP 服务独立管理。生产环境推荐用防火墙再限制服务访问内网。

`search`、`toc`、`chapter` 支持关键字参数 `timeout`，默认分别为 8、22、18 秒。失败时抛出 `SourceError`。单个请求最多 4 次 HTTP 跳转内的请求，单页上限 2.6 MB。单次返回最多 80 项书名，目录最多 18 页、10000 章。翻页失败会保留已有目录。正文为单章，最多 16 页、350000 字符。部分站点受访问地区、网站改版和自身内容限制影响，不能保证每本书与所有章节均可用。

可使用 `tests/live.py` 测试近年网文的检索、首篇、约三分之二处与目录末篇正文。云沙箱若只允许托管代理出口，测试可选加 `--cloud`，只在该测试进程中依赖 httpx，正式运行保持直连。默认测试不联网，不存储外站正文。

## 每个用户的自定义书源

`import_rule(raw)` 逐条接受 Legado 小说书源对象并返回 `{name,host,url,digest,rule,web,android,reason}`。仅保存返回的 `rule`，不要保存原始上传内容。摘要由净化后规则的规范 JSON 计算。导入阶段不访问外站，也不验证域名当前是否在线。检测到脚本、登录配置、请求头、受限地址或超限字段时抛出 `SourceError`。未知元数据会被移除。

- `web` 为真表示可在网页引擎使用，要求 HTTPS 同主机、受限的书名查询和简单的 Jsoup / Legado 声明式选择器。允许有限的普通表单搜索。用户指定的脚本、正则、XPath 和 JSONPath 一律不执行。
- `android` 为真才可下发原生端。仅下发更严格的 HTTPS GET 子集，所有链接字段只能读取 href。发出之前须从已存的 `rule` 再运行 `import_rule`，检查当前的 `android` 值。Android 本地仍需独立检查实际连接地址、跳转和网页返回的链接。
- 两者为假时仅保留不可执行的规则信息和提示。不能将其交给解析器，也不能下发至原生端。以上两个标记都不代表实测站点可用。

服务器分配 74 至 573 的整数编号，在当前用户的规则库中查找。自定义书源调用 `search`、`toc`、`chapter` 时传入关键字参数 `custom=rule`。每次调用重新执行同一套校验，目录和章节分别至多读取 6 页。缓存和链接签名都应绑定用户、书源编号、规则摘要及用途。导入原生书架前，用 `validate_link(sid,url,custom=None)` 对公开书籍 URL 做静态检查和规范化。真正请求时，每次连接前都会重新解析和验证公网 IP 并固定目标地址。

## 后续升级

先在 Android 端逐条验证新增规则，通过签名与资源审查后运行 `python3 engine/build/refresh.py 文件.apk --digest 已校验的书源摘要`。先复核新增域名和子域、同源跳转、页面规则、分页与公开范围，再同步更新固定摘要及测试数据。旧条目排序变化需要独立迁移书架。同步用户书架时应保留书源编号和来源地址之间的映射。
