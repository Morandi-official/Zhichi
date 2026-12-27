# 阅读书源构建

本目录中的 build_sources.py 只读取 pinned.json 指向的 GitHub 公开仓库。初次构建需要网络，默认不保留下载的原始规则。脚本先比对每份输入的 SHA-256，不执行书源中的脚本，也不访问书籍站点。输出为可直接解压和修改的 Legado 3.x JSON 数组。

从本目录运行以下命令。构建需要 Python 3.10 或更高版本，附加的正则检查使用 Java 17 或更高版本。

```sh
python3 build_sources.py --core
python3 build_sources.py
python3 validate.py
```

若只构建 core 版，运行 `python3 build_sources.py --core`，然后运行 `python3 validate.py --core`。

- core 包含三个使用 GNU GPL v3 或 MIT 的仓库。
- bundle 在此基础上还参考了两个 MIT 合集。其 README 要求仅供学习交流，请尊重原作者的使用说明。
- 每个版本包含 bookSources.json.gz 和需要随附的 bookSource-LICENSES.txt。index.json 列出来源仓库、提交、上游文件及原始行号（数组下标从零起算）。stats.json 记录解压后内容的 SHA-256 和统计信息。
- 规则只保留检索、详情、目录和正文需要的字段。搜索请求仅允许 HTTPS 和有限的 GET 或表单 POST 选项。排除登录、脚本、动态表达式、危险地址及明显不合用的来源。每个主域名保留一套规则，优先采用外部报告中表现较好的域名。
- feyakit/idj-booksource 的报告和 tickmao/Novel 的状态字段仅用于域名排序与筛选。报告依据不同网络和不同版本的规则，不能证明本包中对应的规则一定能用。
- 默认启用的来源限制在 12 个。真正发起查询时，所选第三方站点可以看到用户输入的关键词以及连接信息。用户可以逐个停用或更换。
- 这里没有验证站点的实际响应、重定向、图片链接或书籍授权，网站可能改版、失效或被换手。请遵守网站条款和适用法律，优先使用获授权的内容。

## 核对智齿测试包

在仓库根目录运行 `python3 tools/reader-sources/check_pack.py /path/to/test.apk`。脚本逐项比对内置书源、来源索引与许可，不启动应用，也不访问书站。若已重建 bundle，还会检查解压后摘要。此命令只检查书源数据，安装包签名需另外使用 Android SDK 的 apksigner 核对。
