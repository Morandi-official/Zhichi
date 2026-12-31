# 网页阅读的 quark2 私密备份

阅读服务只读写私有目录 `/var/lib/zhichi-reader` 里的在线状态。两个用户分别使用 `1.json` 和 `2.json`，没有使用记录的用户可以没有文件。书架、已保存的章节和位置、书签、可安全导入的书源、批注版本及阅读设置会进入备份。登录码、会话、浏览器缓存、章节正文和搜索记录不在这两个状态文件中。请勿把真实文件、凭据、解密材料或临时访问地址提交到代码仓库。

## 分类目录

网页和应用使用同一份阅读存档。备份子目录为 `/quark2/智齿数据备份/阅读存档`，原登录卡在相邻的 `私人阅读码` 文件夹中。已有备份必须先按[迁移步骤](../../deploy/private-backup/LAYOUT.md)处理。

## 运行与验证

在现有智齿服务器上复用 `deploy/private-backup` 下的 OpenList 客户端和原有私密备份账号。根目录须为 quark2 中既有的私有备份目录，账号必须保持普通权限且精确限于该目录。网页进程不读取网盘账号、日常密钥、管理员密码或备份目录。独立定时任务只访问本机回环地址上的 OpenList。

将程序放在已有的 `/opt/zhichi-vault/zhichi_store.py` 旁边。现有的 `/etc/duo-arcade/cloud-backup.json` 和 `/etc/duo-arcade/day-cloud.json` 由 root 私有。目录 `/var/lib/zhichi-reader` 的所有者为 `zhichi-reader`，目录权限 0700，两个状态文件均为 0600。网页服务以原子替换方式写入文件，书架及设置上限 2 MiB，含书源等扩展字段的单用户记录上限 6 MiB。

```sh
python3 -IB test_reader_backup.py
install -o root -g root -m 0755 reader_backup.py /opt/zhichi-vault/
install -o root -g root -m 0644 zhichi-reader-backup.{service,timer} /etc/systemd/system/
systemctl daemon-reload
python3 -IB /opt/zhichi-vault/reader_backup.py check
systemctl start zhichi-reader-backup.service
systemctl enable --now zhichi-reader-backup.timer
python3 -IB /opt/zhichi-vault/reader_backup.py audit
```

- `check` 通过随机测试文件检验加密上传、回读解密和清理，不向用户的书架中写入测试数据。第一次使用前或更换 OpenList 配置后运行。
- 定时器在每次执行结束约一分钟后再次检查，两次实际快照间隔还取决于网盘响应和重试。状态未变时跳过重复上传，每六小时回读最新副本。网页在网盘短暂故障时仍然可以读写本机状态。未同步的修改在服务器损坏时可能丢失。
- `sync` 可手动同步。空目录不会生成快照。只存在一个用户时，另一人的已有快照会保留。已存在的同一用户版本不可回退、同一版本不得写入不同内容。用户主动清空书架会生成更高版本，历史归档仍可用于恢复。
- 每份 `reader-v1-时间戳-摘要.bin` 分别上传、刷新目录、回读、检查摘要、解密并与原数据比对。异常时请先检查服务状态与网盘权限，再重试。损坏的最新版本不会自动被旧内容替代。成功后逐步清理较早的阅读快照，保留最近 12 份和最近 30 个发生变更的日期各 1 份。智齿状态 ZIP、日常文件和安装包不属于本程序的清理对象。
- `audit` 会将解密后的最新副本与本机阅读状态逐用户比对。有新写入时应等下一轮同步后复查。可用 `systemctl status zhichi-reader-backup.service` 和 `journalctl -u zhichi-reader-backup.service` 诊断。日志不打印身份、书名或正文。

## 在原服务器上补回缺失的书架

先停止网页服务和定时器，等正在运行的备份任务结束。手动运行 `restore` 会从网盘加载最新快照，在文件确实不存在时才创建。现存文件即使是空文件、损坏文件或旧版本也不会被替换。恢复后先核对，确认通过再启动服务。如果需要找回某个历史版本，请使用下一节的隔离目录流程。

```sh
systemctl stop zhichi-reader-backup.timer zhichi-reader.service
python3 -IB /opt/zhichi-vault/reader_backup.py restore
python3 -IB /opt/zhichi-vault/reader_backup.py audit
systemctl start zhichi-reader.service zhichi-reader-backup.timer
```

## 原服务器不可用时恢复

保留 quark2 私密备份目录中完整的智齿 `账户与游戏存档/state-*.zip` 和最新可验证的 `阅读存档/reader-v1-*.bin` 原文件及文件名。两者放在一起就具备恢复能力，任何能下载两者的人都可能读取内容。应限制目录访问。阅读快照无需用户另记密码。

1. 按 `deploy/private-backup/README.md`，在可信离线 Linux 机器上调用 `zhichi_vault.py restore` 将 `state-*.zip` 展开到全新私有目录。得到的 `day.key` 是 32 字节原始密钥，对应生产环境 `day-cloud.json` 内十六进制 key 的解码结果。请勿在终端打印该值。
2. 使用 Python 3.12 和 cryptography 41 或更高版本，传入所选归档、恢复密钥及尚不存在的目标目录。以下命令中的文件名为占位符。

    ```sh
    umask 077
    python3 -IB reader_backup.py offline reader-v1-时间戳-摘要.bin 已恢复目录/day.key 新阅读状态目录
    ```

    程序按 HKDF-SHA256 从 day.key 派生 32 字节阅读备份密钥。参数 salt 为空，info 为 ASCII 字节串 `zhichi/reader-backup/v1:`。归档前 12 字节是随机 nonce，其后为 AES-256-GCM 密文和标签，附加认证数据为上述字节串与文件名中 16 位时间戳拼接。验证通过后才在新目录创建对应的 JSON 文件。
3. 在新机器上恢复原 day.key 和限目录账号。书架中存放的是有签名的阅读链接。网页端链接签发子密钥须按 `HMAC-SHA256(key=day.key, msg=b'zhichi-browser-link-v1')` 重新派生，只向网页服务交付该用途的子密钥。通过原卡与原账号顺序重新核验两个登录码。恢复前请按主文档的说明设置私有映射，旧会话不会恢复。
4. 服务未启动时，将核验过的用户文件按原编号放入全新目录，设为阅读服务用户所有，文件权限 0600。核对用户与编号、书架、进度、书签和打开章节功能后，再启用定时器。历史版本的阅读修复需先处理版本冲突，禁止用较低版本覆盖网盘上的最新快照。
