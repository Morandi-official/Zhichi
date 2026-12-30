# 阅读 · Legado Web 与安卓原生书架

网页使用[内置版本的上游 Vue 客户端](../legado-web/README.md)。浏览器可以直接使用书架、目录、正文和阅读设置。安卓继续使用原生 Legado 的 Room 数据库。手机不用一直在线充当服务器。两端通过受限的 HTTPS 接口交换书架记录。

## 第一次连接

1. 在私密网盘的 `quark2/智齿数据备份/智齿阅读-私人阅读码.txt` 各自选定一个读者编号。两个编号对应两个独立书架。每人在自己的设备上使用同一行，避免两人混用。不要在网址或聊天里填写阅读码。
2. 安卓覆盖安装 ci.183 后进入「阅读」，打开「同步」，输入所选阅读码并核对读者编号，再点「连接并合并」。旧版应用不会自动将书架送到服务器。断开连接不会清空书架。
3. iPhone 使用 Safari 访问服务器 HTTPS 的 8443 端口和 `/read/` 路径，使用同一行阅读码。分享菜单可添加至主屏幕。浏览器和主屏幕窗口有时需要各自登录。安卓与网页均有主动退出选项。

## 同步范围

- 保留原书源编号和已有收藏。新装默认启用 62 个，旧版迁移仅停用匹配原规则的试读来源。用户自行改过的条目和已收藏的书不会被批量清理。网页搜索优先抽查过近年网文的来源，第一批查询 6 个，最多并发 3 个。
- 首次同步按来源和图书链接合并。客户端送来空书架时服务端不会清空已有藏书。安卓按条件写入，避免网络请求期间的本机改动被旧响应替换。网页过期提交先比较版本，冲突时让用户选取进度。安卓合并采用新增和更新，不传播删除。因此某端移除的项目，若在另一端仍保留，后续合并可能重新出现。
- 记录章号、标题、章内 UTF-16 位置、书签和批注。相同的书使用同一来源时定位到对应段落。不同源的章节切分、广告和标点会影响定位，不按书名强行合并。安卓进出阅读、前台定时和「立即同步」触发同步。网页前台每 30 秒检查、返回前台刷新，离开时尝试保存。切设备前应等到同步成功。
- 同步符合要求的公开网络小说和声明式 HTTPS 书源。带账号、敏感请求头、脚本的规则和私密分组、本地文件留在原设备。部分能保存的规则只适合网页执行，安卓只接受更严格的子集。网页不运行任意脚本、远程调试和 RSS 编辑。不代为登录网站或购买章节。
- 书架每个读者最多 1500 本，个人导入来源最多 500 条。网页文件导入每次最多 100 条。上线前请阅读[引擎边界](engine/README.md)和[验证记录](TESTS.md)。

## 运行结构

- 独立 Node.js HTTPS 入口只转发网页阅读白名单。上游 Python 只监听回环，使用低权限账号和独立目录。Java 解析器按需启动。安卓 App 的证书、443 端口和服务均保持独立。
- 服务器原子保存在线书架。双端冲突会尝试合并，无从判断时让读者选择。清空最后一本书需显式确认。阅读码只在私密目录中保管，服务只持有码的摘要。登录 Cookie 到期时间为 90 天，可主动退出。
- 约每分钟检查一次状态变更，通过 OpenList 加密写入 quark2 并回读核对。正文仅按需加载，短时内存缓存。浏览器服务工作线程清理旧版静态缓存，不缓存账户接口和正文。恢复步骤和轮换策略见[备份说明](backup/README.md)。原有恢复材料与加密快照存放在同一网盘，请限制整个备份目录的访问。
- 服务器到期后需在新主机恢复服务才能继续使用。先恢复已有的 day.key 和私密目录，再使用相同阅读码重新登记，或重新分配阅读码并确认两个编号的归属。在确认恢复内容前不要开放新服务写入。

## 部署与维护

生产配置适用现有智齿 Linux 主机。使用 Python 3.12、Node.js 22、Java 17 和支持 IP 证书的 Certbot。先在 web-reader 目录运行 `sh engine/build/compile.sh` 和 `sh build-frontend.sh`。前端构建需要 Node 24 及 npm 11，目标 public 目录必须尚不存在。将应用源码、public、engine 及编译产物置入仅由 root 写入的版本目录，通过 `/opt/zhichi-reader/current` 切换。Node 可执行文件在 `/opt/zhichi-reader/node`。保留上一版用于回退。切换代码后重启发生变更的阅读服务，避免重启安卓主服务。

创建无登录权限的系统用户 zhichi-reader，状态目录由 systemd 管理。root 专用目录 `/etc/zhichi-reader` 权限 0700，origin.env 只包含 `READER_ORIGIN=https://公网IP:8443`，文件权限 0600。首次部署在已经配置好智齿私密备份的环境执行 `python3 -IB deploy/enroll.py`。已有登录配置时只校验一致性，私密卡片或密钥缺失应先排查恢复。不要将凭据复制到静态文件目录。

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
