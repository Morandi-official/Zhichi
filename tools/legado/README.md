# 更新智齿内置阅读

原生界面、旧版书架与上游发布文件的更新方法见[原生阅读说明](native.md)。

在 [GitHub Actions 的 Legado 更新检查](https://github.com/Morandi-official/Zhichi/actions/workflows/legado-upstream.yml) 点 **Run workflow**，保留 `latest` 检查最新正式版，或指定上游已发布的版本号。任务汇总会列出当前版本、候选版本、上游对比链接和受影响文件。操作不会签名、发版或修改书架。

## 哪些内容随版本更新

- `third_party/legado/UPSTREAM.json` 固定上游仓库、标签、提交、Git 树和文件摘要。`SHA256SUMS` 记录实际引入的上游原文件。上游文件和智齿业务代码分开存放。
- `tools/legado/upstream.py` 比对 Web 模块和 Android 的规则引擎、书源、阅读排版、数据库、朗读、启动及构建配置。若上游改名或删除了实际引用的文件，先审查替代实现。其余变化按功能归类，不能靠二进制替换自动生效。
- `web/legado-themes.js` 可由核准后的上游配置和 PNG 生成，不解析或运行上游的 JS 脚本。
- `web/legado-reader.js` 是进度与翻页适配代码。`web/reader-shelf.js` 管理本机书架和书签，`web/reader.js` 连接智齿页面，`web/reader-rules.js` 和 Android 的 ReaderFetch、ReaderFiles、ReaderVoice 是独立的解析与系统接口。
- 第三方书源另用 [reader-sources](../reader-sources/README.md) 管理。更新阅读组件时不重置用户启用的书源、导入的规则或阅读习惯。

## 在独立工作区准备更新

在包含阅读代码的配套分支根目录执行以下命令。默认只检查本地，只有 `--check` 带版本时才访问 GitHub。使用公共 API 时若受限，工具也支持通过环境变量 LEGADO_READ_TOKEN 提供只读 GitHub 凭据。

```sh
python3 -IB tools/legado/upstream.py
python3 -IB tools/legado/upstream.py --check latest
python3 -IB tools/legado/upstream.py --check latest --stage ../legado-candidate
git diff --no-index third_party/legado/modules ../legado-candidate/modules
```

`--stage` 只能写入新目录。逐文件验证成功才生成候选快照。差异比较时 git diff 返回 1 表示发现差异。只在审查完差异与许可后更新快照，保留并更新 ORIGIN.md 中的映射说明、版本和日期，移植相应变更，核对应用许可页。需要更换引用目录时先检查路径和许可证，再调整清单。

```sh
python3 -IB tools/legado/upstream.py
python3 -IB tools/legado/themes.py --write
python3 -IB tools/legado/themes.py --check
python3 -IB tools/legado/test_update.py
node --test tests/legado-reader.mjs tests/hall-nav.mjs
node tests/reader-rules.mjs
```

最后一项需要 Playwright 与 Chromium。主题格式不兼容时，生成器会停止。不要为通过测试盲目更新主题摘要。Android 原版有独立的数据库和权限模型，若更换书架存储请先构造旧版数据样本、验证非破坏性迁移和回退。

## 上线前检查

1. 在 Android 构建分支合入审查后的应用变更，更新独立模拟器检查所固定的客户端提交、版本号与测试样本。运行同签名测试包构建与独立阅读回归。
2. 核对旧版覆盖安装、原书架及书签、字体与翻页位置。验证离线读书、书源开关、联网取消、系统返回、朗读停止和大厅房间操作。
3. 在新配套分支保留更新后的来源快照、适配代码和测试。将 main 的 `.github/workflows/legado-upstream.yml` 中唯一的 `ref` 更新为检查过的配套提交。以后每次点击检查即使用新基线。
4. 若更新引入问题，可用上次配套提交重新构建更高版本号的包。先验证存储兼容，不通过卸载或清数据回退。
