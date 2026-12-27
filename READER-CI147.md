# 智齿组合 ci.147 · 阅读与大厅

本次是一个 APK 的内置阅读测试版，底部从左到右为「大厅、阅读、日常、我的」。在大厅顶部点「建房」或「加入房间」，无需切到其他页面。无需安装另一个阅读应用。

| 大厅 | 阅读 | 阅读中 |
|---|---|---|
| ![大厅](docs/reading/phone-hall.png) | ![书架](docs/reading/phone-reader.png) | ![纸张主题](docs/reading/phone-warm.png) |

[查看平板布局](docs/reading/tablet-reader.png)。图片来自签名 APK 内网页资源在 Chromium 中的离线渲染，不代表真机速度。

## 使用方法

- 首次可在「阅读」中点「阅读示例」。打开书后可滑动翻页、看目录、调字号与行距、切换主题、添加书签、自动翻页或朗读。离线朗读依赖设备支持的本地中文语音。
- 「导入书籍」支持 TXT 和未加密的 EPUB 文字。TXT 上限 12 MiB，EPUB 文件上限 40 MiB，正文最多约 400 万个 UTF-16 单元。EPUB 以文本方式重新分章，不保留插画或复杂排版。
- 「阅读 → 书源」可以筛选、停用、恢复推荐，或导入本机 JSON 和 HTTPS 直链。新导入的规则默认关闭。输入搜索词并点击搜索时，启用的第三方站点会收到关键词和网络请求。请仅使用有权访问的资源。
- 书架、已读正文缓存、书签和进度保存在本机。它们没有加入游戏云存档，也不读取独立版阅读应用的数据。覆盖安装请保留应用数据。

## 与 Legado MD3 的对应关系

基于 [HapeLee/legado-with-MD3 3.26.34](https://github.com/HapeLee/legado-with-MD3/tree/e4e2580be5902657727f321a47e70951df2a9aaa) 的 Web 阅读部分。段落位置、翻页重叠、键盘翻页与七种主题移植自上游，包含 18 张原始 PNG。详见[文件对照](third_party/legado/ORIGIN.md)、[原始代码](third_party/legado/modules/web)、[GPLv3](third_party/legado/LICENSE)、[移植代码](web/legado-reader.js)及[测试](tests/legado-reader.mjs)。

智齿使用自己的书架、Android 文件接口、系统语音及受限 HTTPS 规则解析器。原生 Compose 主界面、Room 数据库、漫画、有声书库、登录与脚本书源未移植。原版 APK 与此测试包存在 81 个同名 DEX 类描述符，其中 22 个位于 AndroidX。完整原生融合仍需统一构建工具、资源表和启动服务，逐项验证排版、返回、手势与进度。

## 书源抽检

从 5 个仓库的 17,965 条原始记录筛选并按主域名去重，打包 286 条 HTTPS 文本规则，其中 19 条使用 XPath。默认启用 12 个，可同时启用 16 个，最多 3 个并发。每个站点搜索读取第一页，列表展示最多 18 条。目录读取最多 16 页或 8,000 章，单章正文最多 8 页。文件导入只接纳兼容的文本规则，遇到登录、授权、脚本会跳过。

| 来源 | 收录规则 |
|---|---:|
| shidahuilang/shuyuan-bak | 69 |
| luanmuc/legado-book-sources | 45 |
| Lcfyn/legado-sources | 96 |
| someok/booksources | 74 |
| yolo52/Yuedu | 2 |

[来源与许可](web/reader-notices.js) · [精确提交与输入校验值](tools/reader-sources/pinned.json) · [打包核对方法](tools/reader-sources/README.md)

286 条规则均通过静态检查。云端对默认的 12 个网站发起一次《三国演义》搜索，使用应用解析器处理返回的页面。飞卢小说、天天书吧有匹配标题，7 站返回 HTTP 403，2 站明确返回零本，1 站返回了无关结果。只统计题名命中，未验证这些站点能否打开每一章。此结果受关键词、网络与时间影响。

## 验证范围

- [构建与签名](https://github.com/Morandi-official/Zhichi/actions/runs/52079465106)使用[此客户端提交](https://github.com/Morandi-official/Zhichi/commit/c3c3914d6065c54bb8fe6cd461082b262d03a9da)。与 ci.145 同包名、同签名证书，版本号递增。16 KiB 对齐检查通过。
- 签名 APK 的书源 JSON 和许可逐项核对通过。手机和平板 Chromium 离线回归覆盖切换书源、恢复推荐、导入 TXT、分章、主题、冷启动续读、返回书架与大厅。Java 测试覆盖文件解析和请求边界。网页模拟数据覆盖搜索、目录去重、正文分页、编码及取消请求。
- ci.145 至 ci.147 的模拟升级保留 14 项样本数据，包括昵称、身份、头像、双刃第四关样本和各路音量。沙画的 2,500 个兼容关卡资源保持一致。云存档通过本地 TLS/WSS 服务与模拟 Android 接口回归。配套服务的 21 项房间、媒体及游戏检查通过，服务端无需更新。
- [隔离的 Android 15 阅读测试](https://github.com/Morandi-official/Zhichi/actions/runs/52080356297)使用相同客户端提交、独立临时签名与测试身份。在没有外网的模拟器上确认四个导航项、大厅建房和加入、书源 12 → 11 → 12、示例第二章、强制结束后续读、系统返回书架和大厅。首次测试被 Android 全屏教程挡住，测试工具只识别并关闭了该提示。
- 加载签名包中的页面，在 Chromium 触屏模拟下导入 160 段长文。390 × 844 和 1024 × 768 两种布局分别翻动 744 和 668 个 CSS 像素，左右短滑 30 像素均未翻页。返回书架和重载后恢复原文字符，跨章书签、字号行距调整和删除书签后重载均通过。
- 安卓 540 × 1200 和 530 × 750 两种布局的沙画回归均记录了移动与存档恢复、道具卡和完整首关通过。紧凑屏还验证了继续、重试和返回。此处只代表本次覆盖的流程。
- 尚未在用户手机上验证 Android 文件选择、中文语音输出、长时间阅读和手势响应。模拟器、浏览器以及本地样本不能替代真实设备和不同网络的验证。

测试包为 `ZhiChi-Test-1.8.4-ci.147-19aca1c4.apk`，大小 209,455,122 字节。SHA-256 为 `19aca1c451b0af067882311382c1f58b0e2e00e9555e42f151c8057162e88a46`。

## 后续更新

用 [Legado 更新检查](https://github.com/Morandi-official/Zhichi/actions/workflows/legado-upstream.yml) 选择最新正式版或一个已发布的版本号。无需移动、修改或安装 APK 即可检查差异。操作和验证流程见[维护说明](tools/legado/README.md)。

- [最新版本检查](https://github.com/Morandi-official/Zhichi/actions/runs/52081392414)确认基线 3.26.34 与检查时的正式版一致。重新下载的 31 份原始文件校验通过，七种阅读主题生成结果逐字节一致。
- [指定版本对照](https://github.com/Morandi-official/Zhichi/actions/runs/52081505040)将同一基线与 3.26.33 比较。监控 366 个文件，发现 22 个差异，其中 3 个影响已引用文件。旧版缺少翻页函数和对应的测试文件。检查保留报告，并阻止生成不完整的替换快照。
- 在可信 APK 上复跑触控检查，可用 `python3 -IB tools/legado/touch.py --apk 文件路径 --sha256 预期摘要`。需要 Python Playwright 和 Chromium。测试在回环地址载入指定 APK 的网页资源，使用生成的中文长文，不导入个人书籍。
