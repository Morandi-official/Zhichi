# DAY TO DAY 的网盘存储

正式环境把日常数据库与附件持久化到 OpenList 的独立目录。账户认证、游戏存档、服务器部署包仍按原方式维护。手机本地偏好不经过这条链路。

## 运维

- 使用 Node 22.24 或更新的受支持版本。将 deploy/45-day-cloud.conf 放到现有服务的 systemd drop-in 目录，保留服务自己的 StateDirectory、DynamicUser 与其他凭据。启动前确认 RuntimeDirectory 是独占的 tmpfs，只有服务用户能读写。一个目录只能有一个写入进程。
- day-cloud.json 由管理员配置，只允许 root 读取。包含 base、username、password、key 四个字符串。base 是两级网盘路径，username 是 day_ 加 18 位小写十六进制随机串，password 至少 40 字符，key 是 32 个随机字节的小写十六进制表示。使用独立、未禁用的普通用户，根目录精确限于 base，权限值 136。禁止游客访问。预建 media 子目录。OpenList 只经本机回环 5244 调用。
- 将密钥另行妥善保管，丢失后无法解密。凭据文件、网盘内容、用户身份和导出内容均不得提交到代码仓库。更换访问密码时须保留原有加密密钥。
- 首次上线前从旧库执行 SQLite 一致性备份，包含已提交的 WAL 内容。先迁移并回读验证附件，再对空目录调用 databaseDrive.seed，独立 restore 验证数据库与关联记录。停止旧进程后复核无新写入。未完成核对不得清理源文件。
- 恢复时检查服务日志中的 Day drive ready 和运行目录 ready 文件。使用 deploy/state-snapshot.py 备份非日常状态。旧的磁盘版服务不能直接作为回滚目标，须先在隔离环境从网盘恢复和验证完整数据。
- 数据库经 gzip 压缩后与各附件分别用 AES-256-GCM 加密，关联数据包括相对路径。请勿改名或挪动对象。journal 开头的文件以最新代为准，提交后尽量保留最近两代。附件独立回收，上一代数据库不等同于完整附件备份。history 开头的是迁移时的加密历史归档，独立于在线记录。
- 数据库原始上限 40 MiB，压缩后上限 24 MiB，媒体单独存放。接近限制前应迁移为分片。写入等待网盘回读确认，耗时受网盘影响。挂载失败自动重试，提交异常会暂停日常并重新恢复。不要为恢复服务创建空库或改回本地存储。

## 回归

运行 node tests/day.mjs、node tests/moments.mjs、node tests/day-drive.mjs、node tests/day-cloud.mjs。后两项使用隔离的模拟存储，覆盖对象损坏、断线、恢复、并发与提交顺序。线上额外检查权限边界与远端回读，避免在真实用户信息流写入测试内容。
