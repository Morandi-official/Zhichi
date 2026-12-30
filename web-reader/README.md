# 智齿阅读网页版

用手机浏览器访问阅读服务的 HTTPS 地址及 `/read/` 路径。iPhone 可通过 Safari 分享菜单选择「添加到主屏幕」。第一次在新浏览器或独立窗口中使用时可能需要重新登录。私人网盘中两行阅读码各对应一个独立书架，每人选定一行，换设备沿用。不要把阅读码给他人、填进网址或提交到代码仓库。

可按书名进行多源搜索，指定书源，查看目录，阅读公开章节，设置字体、字号和日夜主题，管理书签，跨浏览器续读。多源搜索先请求 6 站，然后按需继续。实测可读的书源优先。点正文可隐藏工具栏。阅读进度按章节及章内位置保存，离开页面时尝试提交最后一次变更。可以在「我的书房」查看是否已经保存到服务器。

网页使用与智齿安卓测试版 ci.179 完全相同的 73 条预置规则，服务端解析公开页面。安卓本机书架、用户另行导入的规则、网站会员登录、朗读及离线下载没有接入。手机不必运行安卓 App。书源不执行远端脚本，不绕过站点的登录、付费或访问限制。兼容引擎及来源见 [技术说明](engine/README.md)、[原生阅读出处](../third_party/legado/ORIGIN.md)、[原项目许可证](../third_party/legado/LICENSE) 和 [智齿书源记录](../web/reader-verified.js)。

## 运行结构

- 独立 Node.js HTTPS 入口只转发网页阅读白名单。上游 Python 只监听回环，使用低权限账号和独立目录。Java 解析器按需启动。安卓 App 的证书、443 端口和服务均保持独立。
- 服务器原子保存在线书架。双端冲突会尝试合并，无从判断时让读者选择。清空最后一本书需显式确认。阅读码只在私密目录中保管，服务只持有码的摘要。登录 Cookie 到期时间为 90 天，可主动退出。
- 约每分钟检查一次状态变更，通过 OpenList 加密写入 quark2 并回读核对。正文仅按需加载，短时内存缓存。离线缓存仅含网页静态界面。恢复步骤和轮换策略见[备份说明](backup/README.md)。原有恢复材料与加密快照存放在同一网盘，请限制整个备份目录的访问。
- 服务器到期后需在新主机恢复服务才能继续使用。先恢复已有的 day.key 和私密目录，再使用相同阅读码重新登记，或重新分配阅读码并确认两个编号的归属。在确认恢复内容前不要开放新服务写入。

## 部署与维护

生产配置适用现有智齿 Linux 主机。使用 Python 3.12、Node.js 22、Java 17 和支持 IP 证书的 Certbot。先在构建环境运行 `sh engine/build/compile.sh`。将应用源码、public、engine 及编译产物置入仅由 root 写入的版本目录，通过 `/opt/zhichi-reader/current` 切换。Node 可执行文件在 `/opt/zhichi-reader/node`。保留上一版用于回退。切换代码后重启发生变更的阅读服务，避免重启安卓主服务。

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
python3 -B -m unittest engine.tests.test_engine
python3 -IB backup/test_reader_backup.py
python3 -B tests/browser.py
```

浏览器测试依赖 Playwright、WebKit、Chromium、OpenSSL 和 Node，使用临时证书和模拟用户，只在本机运行。发布后由 GitHub Actions 验证公网证书和匿名权限。详见[验证报告](TESTS.md)。
