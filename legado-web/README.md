# 阅读 Web 端 · 同源部署

本目录基于 [HapeLee/legado-with-MD3 的 modules/web](https://github.com/HapeLee/legado-with-MD3/tree/e4e2580be5902657727f321a47e70951df2a9aaa/modules/web)，上游提交为 `e4e2580be5902657727f321a47e70951df2a9aaa`，保留 [GPL 许可证](./LICENSE)。移动桌面图标取自同一提交的 `app/src/main/ic_launcher-web.png`，另提供 180 和 192 像素规格。原阅读 Web 使用 Vue 3、Pinia 和 Element Plus。这里保留书架、正文、主题、设置、目录、键盘与手柄控制、无限加载、自动滚屏和章节定位实现。

## 本次改动

- `src/api/` 将书架模型和书源请求转成同源 `/read/api/` 调用，支持阅读码登录、前后台同步、冲突选择和书签。书籍与章节使用服务端签发的票据。
- `src/views/BookShelf.vue` 保留原版在线搜索与书架交互。多源搜索自动查询全部可用来源，由服务端根据资源余量调度，书名精确匹配的结果稳定置顶，不合并不同来源的同名作品。按住卡片时暂停重排，切换关键词或离开书架时取消剩余查询。已停用的书源不再参与搜索，原书架保留旧来源名称。服务器未返回封面时用书名填充封面。
- `src/components/PersonalSources.vue` 支持本机文件和粘贴 JSON，导入规则需符合服务端声明式 HTTPS 规则。书源开关改变搜索范围，不删除已收藏的书。
- `src/views/BookChapter.vue` 默认左右分页。点左右侧、横向轻扫或按方向键翻页，点中间可打开工具栏，在设置的「翻页方式」切回上下滚动。跨章返回时从上一章末页继续。书签与进度使用 UTF-16 章节偏移，字号、方向改变后仍定位到原文。正文内容以纯文本呈现，防止第三方网站内容在阅读页面执行。
- 此部署无任意后端地址输入、远程字体下载、外站图片代理、在线脚本调试或 RSS 编辑。相关上游文件及安卓构建复制脚本存于 `upstream-disabled/`，不在运行入口或构建输出中。

## 构建

在本目录使用 Node 24 和 npm 11。应用依赖来自 npm 官方仓库，保留上游 pnpm 锁文件与本次 npm 构建锁文件。

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build
```

构建脚本执行上游章节定位与翻页测试、Vite 打包和 Vue TypeScript 检查。只对外提供 `dist/` 的构建产物。后端使用 `READER_FRONTEND` 指向该目录，网站入口为 `/read/`，书架和正文对应 `#/` 与 `#/chapter`。iPhone 在 Safari 分享菜单中使用“添加到主屏幕”。需要在线访问书源与同步服务。

## 合并后续上游更新

在独立目录检出上述固定提交与目标提交。先审阅 `modules/web` 目录差异，重点核对章节偏移、主题、路由和组件。合并后保留同源请求、纯文本输出及登录状态隔离。重新执行构建和配套 `web-reader/tests/legado_browser.py`、`web-reader/tests/legado_pages.py` 和 `web-reader/tests/legado_fullscreen.py`，验证移动端阅读和存档往返。
