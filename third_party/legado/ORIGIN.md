# 智齿中的 Legado Web 阅读组件

上游项目为 [HapeLee/legado-with-MD3 3.26.34](https://github.com/HapeLee/legado-with-MD3/tree/3.26.34)，由 HapeLee 和贡献者在 [gedoor/legado](https://github.com/gedoor/legado) 基础上开发。固定提交为 [e4e2580be5902657727f321a47e70951df2a9aaa](https://github.com/HapeLee/legado-with-MD3/commit/e4e2580be5902657727f321a47e70951df2a9aaa)。本目录保留了提交中的相关原文件、上游说明和 GNU GPL 第 3 版许可全文。文件清单见 SHA256SUMS。

2026 年 12 月 27 日，智齿将以下 Web 阅读功能移植到 web/legado-reader.js，并将相应回归用例移植到 tests/legado-reader.mjs。

| 上游 modules/web 下的源文件 | 智齿中的改动 |
|---|---|
| src/utils/chapterProgress.ts 和 src/components/ChapterContent.vue | 保留按 UTF-16 位置恢复段落的逻辑。智齿在本地从章节纯文本建立段落位置，使用浏览器 Range 定位到原文行。 |
| src/utils/pageTurn.ts 和 src/views/BookChapter.vue | 保留 100 像素翻页重叠和键盘控制。滚动区域改为应用内阅读页面，增加触屏横向滑动和章末切换。 |
| src/store/bookStore.ts | 使用章节序号、正文位置、章节标题和时间记录进度，写入本机存储。 |
| scripts/chapter-progress.test.mjs 与 scripts/page-turn.test.mjs | 在 Node 内直接运行 JS 测试，增加触屏方向、章节边界和重排后的定位检查。 |
| src/config/themeConfig.ts 和 src/assets/imgs/themes 下的 PNG 文件 | web/legado-themes.js 采用七种阅读主题，18 张原始 PNG 纹理未经修改，以数据地址内嵌，支持离线切换。 |

src/components/ReadSettings.vue 及类型声明作为参考保留。上游字体、Vue 运行环境、服务端和 Android APK 不属于该组件。

移植的代码及相关测试按 GNU GPL 第 3 版授权。许可全文见 [LICENSE](LICENSE)。本目录为上游原文件和变更说明。可修改、构建智齿对应版本的代码及脚本由完整源代码包提供。
