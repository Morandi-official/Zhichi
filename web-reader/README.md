# 阅读 · Legado Web 与安卓原生书架

网页使用[内置版本的上游 Vue 客户端](../legado-web/README.md)。浏览器可以直接使用书架、目录、正文和阅读设置。安卓继续使用原生 Legado 的 Room 数据库。手机不用一直在线充当服务器。两端通过受限的 HTTPS 接口交换书架记录。

## 第一次连接

1. 安卓覆盖安装 ci.185 或支持该功能的更新版本，打开「阅读 → 同步 → 查看我的阅读码」。已绑定设备可以查看本人阅读码，切到后台或 45 秒后自动收起。请勿在聊天、日志或网址中填写阅读码。
2. 要同步本机书架，点「用此码连接」，核对读者编号后点「连接并合并」。只查看阅读码不会合并或上传。已连接同一书架的设备不用重新配对。
3. 在 iPhone 或电脑上访问服务器 HTTPS 8443 端口的 `/read/`，使用本人的阅读码。浏览器和主屏幕图标有时需要各自登录。断开连接不会清空书架。

## 全屏

在书架标题旁点「全屏」。正文中轻点中间区域唤出工具栏，点四角图标进入或退出，电脑也可按 Esc 退出。全屏时可直接在书架和正文之间切换。退出登录会结束全屏。

浏览器允许时使用系统全屏。若 iPhone Safari 无法隐藏浏览器栏，会进入沉浸模式。想要独立窗口时，在 Safari 点「分享 → 添加到主屏幕」，再从图标打开。浏览器工具栏和系统手势区域由设备控制。

## 翻页

网页正文默认左右分页。手指向左滑或点右侧前进，向右滑或点左侧后退，也可用键盘方向键。轻点中间打开「设置 → 翻页方式」切换到上下滚动。分页按文字位置记进度，转屏、改变字号或换设备时会重新排版。

## 同步范围

- 保留原书源编号和已有收藏。ci.212 默认启用 41 个中文网文来源。旧版迁移只停用匹配历史规则和位置的已下架来源。用户自行改过的条目和已收藏的书不会被批量清理。网页多源搜索自动查完全部启用来源，最多同时查询 4 个，结果随到随显。也可只选一个来源。
- 覆盖安装 ci.212 或更新版本后，已连接设备打开、离开原生阅读或点「立即同步」时会合并内置和兼容个人书源的开关。以每台设备上次成功同步的状态为基准，未改动的离线副本不会重新打开另一端刚关闭的书源。首次合并遇到分歧优先保留停用。首次连接按上文操作。
- 首次同步按来源和图书链接合并。客户端送来空书架时服务端不会清空已有藏书。安卓按条件写入，避免网络请求期间的本机改动被旧响应替换。网页过期提交先比较版本，冲突时让用户选取进度。安卓合并采用新增和更新，不传播删除。因此某端移除的项目，若在另一端仍保留，后续合并可能重新出现。
- 记录章号、标题、章内 UTF-16 位置、书签和批注。相同的书使用同一来源时定位到对应段落。不同源的章节切分、广告和标点会影响定位，不按书名强行合并。安卓进出阅读、前台定时和「立即同步」触发同步。网页前台每 30 秒检查、返回前台刷新，离开时尝试保存。切设备前应等到同步成功。
- 同步符合要求的公开网络小说和声明式 HTTPS 书源。带账号、敏感请求头、脚本的规则和私密分组、本地文件留在原设备。部分能保存的规则只适合网页执行，安卓只接受更严格的子集。网页不运行任意脚本、远程调试和 RSS 编辑。不代为登录网站或购买章节。
- 书架每个读者最多 1500 本，个人导入来源最多 500 条。网页文件导入每次最多 100 条。上线前请阅读[引擎边界](engine/README.md)和[验证记录](TESTS.md)。

## 运行结构

- 独立 Node.js HTTPS 入口只转发网页阅读白名单。上游 Python 只监听回环，使用低权限账号和独立目录。Java 解析器按需启动。安卓 App 的证书、443 端口和服务均保持独立。
- 服务器原子保存在线书架。双端冲突会尝试合并，无从判断时让读者选择。清空最后一本书需显式确认。网页服务只持有码的摘要。智齿主服务通过 systemd 私有凭据取得读者映射，要求账号和当前绑定设备同时匹配。登录 Cookie 到期时间为 90 天，可主动退出。
- 约每分钟检查一次状态变更，通过 OpenList 加密写入 quark2 并回读核对。正文仅按需加载，短时内存缓存。浏览器服务工作线程清理旧版静态缓存，不缓存账户接口和正文。恢复步骤和轮换策略见[备份说明](backup/README.md)。原有恢复材料与加密快照存放在同一网盘，请限制整个备份目录的访问。
- 服务器到期后需在新主机恢复服务才能继续使用。先恢复已有的 day.key 和私密目录，再使用相同阅读码重新登记，或重新分配阅读码并确认两个编号的归属。在确认恢复内容前不要开放新服务写入。

## 部署与维护

生产配置适用现有智齿 Linux 主机。使用 Python 3.12、Node.js 22、Java 17 和支持 IP 证书的 Certbot。先在 web-reader 目录运行 `sh engine/build/compile.sh` 和 `sh build-frontend.sh`。前端构建需要 Node 24 及 npm 11，目标 public 目录必须尚不存在。将应用源码、public、engine 及编译产物置入仅由 root 写入的版本目录，通过 `/opt/zhichi-reader/current` 切换。Node 可执行文件在 `/opt/zhichi-reader/node`。保留上一版用于回退。切换代码后重启发生变更的阅读服务，避免重启安卓主服务。

创建无登录权限的系统用户 zhichi-reader，状态目录由 systemd 管理。root 专用目录 `/etc/zhichi-reader` 权限 0700，origin.env 只包含 `READER_ORIGIN=https://公网IP:8443`，文件权限 0600。首次部署在已经配置好智齿私密备份的环境执行 `python3 -IB deploy/enroll.py`。已有登录配置时只校验一致性，私密卡片或密钥缺失应先排查恢复。不要将凭据复制到静态文件目录。

### 绑定已有私人阅读码

网盘所有者在 `quark2/智齿数据备份/私人阅读码/智齿阅读-私人阅读码.txt` 保管整张卡。这个文件含两人的登录凭据，不能作为普通下载内容。已有部署先完成[备份分类与校验](../deploy/private-backup/LAYOUT.md)，再操作绑定。

在服务器上把 `deploy/bind_reader.py` 和 `deploy/enroll.py` 放在同一目录。管理员必须先核对原始账号种子的顺序。用 root 运行 `python3 -IB deploy/bind_reader.py 12`，其中 12 表示种子首行对应读者一、次行对应读者二。只有经确认的反向配对才用 21。不要用显示名或当前上线顺序推断。

脚本从原卡读取并检查两个摘要和固定账号标识。凭据在 root 专用的 `/etc/duo-arcade/reading/` 目录中，已有映射不一致时停止。仅在生成并核验文件后安装 [systemd 配置](../deploy/55-reader-codes.conf) 到 `duo-arcade.service.d`。执行 daemon-reload，在没有活跃房间时重启主服务。恢复服务器时先恢复原账号、原登录卡和书架，再运行同一校验。不要把映射文件、私密网盘链接或任何真实阅读码提交到版本库。

### HTTPS

首次签发需管理员同意证书颁发机构的条款。使用 Certbot 独立验证、证书名称 zhichi-reader、目标公网 IP 和 shortlived 配置，保留 TCP 80 以供 HTTP-01 校验。TCP 8443 提供阅读。安装 deploy 下的 systemd 单元，启动并启用 zhichi-reader.service、zhichi-reader-web.service 和 zhichi-reader-renew.timer。备份另按备份说明安装。每 12 小时检查续期，成功后只重启 HTTPS 入口以重新加载证书。检查或演练可运行以下命令。

```sh
systemctl list-timers 'zhichi-reader-*'
systemctl show zhichi-reader-renew.service zhichi-reader-backup.service -p Result
/opt/zhichi-reader/acme/bin/certbot renew --cert-name zhichi-reader --dry-run --no-random-sleep-on-renew
```

## 验证

```sh
python3 -B -m unittest discover tests
python3 -B -m unittest engine.tests.test_engine engine.tests.test_custom engine.tests.test_native
python3 -IB backup/test_reader_backup.py
python3 -B tests/legado_browser.py
```

浏览器测试依赖 Playwright、WebKit、Chromium、OpenSSL 和 Node，使用临时证书和模拟用户，只在本机运行。发布后由 GitHub Actions 验证公网证书和匿名权限。详见[验证报告](TESTS.md)。
