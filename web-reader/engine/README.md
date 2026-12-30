# 网页阅读引擎

`sources.json` 取自智齿组合 ci.179 签名包的 `reader/sources.json`，包含 73 条原生预装书源。该文件的 SHA-256 在 `__init__.py` 中固定。书源编号为数组下标加 1。书架中的原有书籍依赖编号稳定性。

## 环境与构建

- Python 3.10 及以上。生产环境只用标准库。
- 编译需完整 JDK 17 或更高版本，运行需 Java 17 headless 或更高版本。
- 依赖为 Jsoup 1.16.2、JsoupXpath 2.5.5、Gson 2.14.0、ANTLR 4.7.2、Commons Lang 3.12.0 和 SLF4J API/NOP 1.7.36。构建前从 Maven Central 按固定版本获取并按 `build/jars.sha256` 核验。如果已经有完全一致的文件，跳过下载。

从包含 engine 目录的项目根目录运行以下命令。

```sh
sh engine/build/compile.sh
python3 -B -m unittest -v engine.tests.test_engine
python3 -B -m engine.tests.live 56 57 60 63 70
```

部署只需要 `engine/{__init__.py,parser.py,transport.py,sources.json,lib/}`。不要在服务运行时变更规则、添加第三方 JAR 或访问任意 URL。JVM 按需启动、限堆 72 MiB，规则和待解析的网页经标准输入传递。进程不接收凭据，取页只在 Python 服务内进行。每次切换服务版本后重启进程。

## 调用约束

`sources()` 给出编号、名称和主机。`search(source_id,key)` 的列表仅供读取书籍信息。服务器必须把其网址签发为对应用户、书源、访问类型的凭证，不能将浏览器提交的原始链接直接传给 `toc(source_id,url)` 或 `chapter(source_id,url)`。目录结果也按章节用途签发。响应正文是纯文本，界面按文本渲染。任何登录、付费或锁定章节均不提供绕过功能。

只支持已核准的声明式规则，禁用远端脚本、WebView 和网络代理。每次连接及重定向校验 HTTPS 主机、端口、公网 IP 和 TLS 证书，用已校验地址直接建立连接。无跨站 Cookie。会话令牌和个人数据由宿主 HTTP 服务独立管理。生产环境推荐用防火墙再限制服务访问内网。

`search`、`toc`、`chapter` 支持关键字参数 `timeout`，默认分别为 8、22、18 秒。失败时抛出 `SourceError`。单个请求最多 4 次 HTTP 跳转内的请求，单页上限 2.6 MB。单次返回最多 80 项书名，目录最多 18 页、10000 章。翻页失败会保留已有目录。正文为单章，最多 16 页、350000 字符。部分站点受访问地区、网站改版和自身内容限制影响，不能保证每本书与所有章节均可用。

CI 使用 `tests/live.py` 测试公开检索与最前两篇正文。云沙箱若只允许托管代理出口，测试可选加 `--cloud`，只在该测试进程中依赖 httpx，正式运行保持直连。默认测试不联网，不存储外站正文。

## 后续升级

先在 Android 端逐条验证新增规则，通过签名与资源审查后运行 `python3 engine/build/refresh.py 文件.apk --digest 已校验的书源摘要`。先复核新增域名和子域、同源跳转、页面规则、分页与公开范围，再同步更新固定摘要及测试数据。旧条目排序变化需要独立迁移书架。网页端和 Android 书架的存储相互独立。
