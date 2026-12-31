# 夸克私有目录整理与回滚

## 文件放置

以下路径相对私有根目录 `/quark2/智齿数据备份`。只有原来的受限普通备份账号和网盘所有者需要访问权限。不要把网盘目录公开给应用用户。

| 子目录 | 内容 | 恢复时要保留 |
|---|---|---|
| 账户与游戏存档 | 用户、绑定、游戏存档、领取记录与恢复材料 | 完整的 `state-*.zip`，保留名称 |
| 阅读存档 | 两个书架、进度、书签、兼容书源及设置 | `reader-v1-*.bin` 和同一时期可用的恢复材料 |
| 私人阅读码 | 读者一、读者二的原始私密登录卡 | 原文件 `智齿阅读-私人阅读码.txt`，只限网盘所有者保管 |
| 安装包 | 后台版本的分块文件 | 所有相关 `apk-*.bin`，不改名 |

日常的独立目录、测试安装包及其他网盘文件均维持原状。把状态 ZIP 与阅读存档放在同一个私有根目录，持有完整副本的人能恢复这些数据。更换服务器时先恢复原有材料，勿从空服务初始化覆盖用户内容。

## 已有备份迁移

在服务器上使用 root 执行。脚本只连接本机 OpenList，核对账号、角色、权限和根目录。所有终端输出均为类别、计数与状态，不输出文件名、口令、签名链接及正文。不要打开 shell 调试跟踪。

1. 将同版 `zhichi_layout.py`、`zhichi_store.py`、`zhichi_vault.py`、`zhichi_state.py`、`zhichi_release.py` 放入单独的只读代码目录。下文用 `$stage` 表示此目录，确保只有 root 有写权限。不要先替换运行程序。旧任务仍运行时执行以下步骤，仅读取清单、创建新子目录和复制目标类别。每次上传后重新下载、逐字节比对。重复执行会复核已有文件，拒绝覆盖同名异内容。

    ```sh
    python3 -IB "$stage/zhichi_layout.py" inventory
    python3 -IB "$stage/zhichi_layout.py" prepare
    ```

2. 暂停这两个备份计时器。等待正在运行的两项服务结束，保留应用、阅读和 OpenList 在线。若没有进入 inactive 状态，应先排查任务结果。迁移过程中不要操作网盘原文件，避免后台并发整理。

    ```sh
    systemctl stop zhichi-backup-sync.timer zhichi-reader-backup.timer
    systemctl show zhichi-backup@sync.service zhichi-reader-backup.service -p ActiveState -p Result
    python3 -IB "$stage/zhichi_layout.py" refresh
    ```

3. 备份原有程序和版本号。将新版 `zhichi_store.py`、`zhichi_vault.py` 和 `web-reader/backup/reader_backup.py` 装入 `/opt/zhichi-vault`，同时更新用到的 `web-reader/deploy/enroll.py`。新版读卡支持旧址和新址；检测到两处文件不一致时会停止。运行以下只读或临时测试。不要在仍有旧副本时强制触发保留周期清理。如果阅读期间产生了新进度，先对照旧任务状态安全恢复同步，不要忽略审核失败。

    ```sh
    python3 -IB "$stage/zhichi_layout.py" verify
    systemctl start zhichi-backup@verify.service
    python3 -IB /opt/zhichi-vault/reader_backup.py audit
    python3 -IB /opt/zhichi-vault/reader_backup.py check
    ```

4. 确认新程序能读取数据和原登录卡后再清理根目录副本。此命令有独立的停表校验，先逐一复核所有源、目标、摘要和两位读者顺序，再逐个比较后仅清理根目录的同名同内容文件。遇到异常立刻停止，不会对未知文件或目录操作。之后核对清单，恢复服务，按需执行一次完整状态比对。

    ```sh
    python3 -IB "$stage/zhichi_layout.py" cleanup
    python3 -IB "$stage/zhichi_layout.py" inventory
    systemctl start zhichi-backup@force.service
    systemctl start zhichi-backup-sync.timer zhichi-reader-backup.timer
    ```

## 回滚

在任何迁移步骤中断时都保留至少一份可验证的副本。若尚未运行新版写入或清理命令，恢复原程序和计时器即可。若已写入或清理，先停两项计时器并等服务处于 inactive，运行 `python3 -IB "$stage/zhichi_layout.py" rollback`。它将新目录的增量复制到旧位置，拒绝覆盖和删除。验证成功后再恢复旧脚本、核验可读性和启动两个计时器。不要同时运行新旧版本。

全新安装使用 `python3 -IB "$stage/zhichi_layout.py" init` 初始化三个分类目录，原有安装包目录继续由部署者预建。已有旧版数据时必须执行完整迁移流程。

## 离线回归

`python3 -IB test_layout.py` 使用内存网盘，验证分页、根目录无关文件、私密卡片、重试、并发防护、时间戳及摘要冲突、增量、清理、受限保留和回滚。远端内容发生变化时优先停止，不覆盖任何已有数据。

## 阿里云主机上的分类索引

现有私有服务可用 root 执行 `python3 -IB catalogue.py`，在 `/opt/zhichi-data` 创建仅管理员可用的链接索引。保留原服务目录、所有权和备份工具的读取路径。索引按账户与游戏、阅读、应用与网盘、监测、部署与回滚分组。目录说明单独列出日常的网盘位置。索引不复制用户数据，不要通过网页提供下载。

已完成的上传分片和验证记录放在对应服务安装目录下的 `archive`。运行中的服务、版本目录、证书、密钥和回滚快照不迁移。
