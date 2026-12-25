# 智齿组合测试包工作流

改动客户端后，使用主分支的 `ci/ship.py`。它从已审阅的线性客户端提交触发 [Android Actions](https://github.com/Morandi-official/Zhichi/actions/workflows/android.yml)。签名留在独立的 GitHub 托管任务。阿里云凭据只在发起方云环境里使用。流程无需在手机连接的 PC 上安装 Android 开发环境。

## 常用调用

在 Linux 云环境中，从存放本脚本的仓库根目录执行。设置 `SRC` 指向另一个干净的线性客户端工作树（如 `zhichi-sand-112`），`SDK` 指向含 aapt2、apksigner、zipalign 的 Android Build Tools 目录，`JOB` 为仓库外新建的专用私有目录，`BASE` 指向本机保存的 ci.98 基准包或与网盘同名的已验证测试包。每次新构建换一个 JOB。再次处理同一个构建时保留原目录。

```sh
python3 -IB ci/ship.py --source "$SRC" --work "$JOB" --sdk "$SDK" --probe holiday --openlist "$BASE"
```

这条命令等待编译、签名与两个 Android 15 模拟器任务全部成功，验证产物，向个人网盘的「游戏安装包」目录交付测试 APK，通过 OpenList 在服务器本机重新下载并逐字节校验，最后输出文件名和 SHA-256。全程不发布正式版、不开新端口、不修改运行中的游戏服务。只需生成签名包时省略 `--openlist "$BASE"`。可选测试见下表。

| 参数 | 验证范围 |
| --- | --- |
| `--probe sand`（默认） | 沙画原生启动与关卡流程 |
| `--probe save` | 延长测试对局观察窗口，验证存档，应用本身的启动期限不变 |
| `--probe holiday` | 从应用首位进入，转场，切换三个场景，返回大厅，检查 WebView 重复图块 |
| `--start-only` | 提交后立即返回版本号和运行链接，使用此选项时省略交付参数 |
| `--github-draft` | 可选保留只含加密构件的 GitHub Release 草稿。需要保存本次 JOB 中的解密材料 |

### 先验收，再交付

改动联机行为或画面时，可先在标记为可信的配套分支做双端检查，再继续上传同一包。配套分支须与客户端代码版本一致。不可用合并后的配套分支代替线性构建分支。

```sh
python3 -IB ci/ship.py --source "$SRC" --work "$JOB" --sdk "$SDK" --probe holiday
bash ci/pair-check.sh "$PAIRED" "$JOB"/Zhichi-sand-*.apk
python3 -IB ci/ship.py --resume --work "$JOB" --sdk "$SDK" --openlist "$BASE"
```

`pair-check.sh` 需要 Node 22+、GNU timeout、Playwright、websockets 15、/usr/bin/chromium 和空闲的本机端口 4316。省略 APK 时只跑 21 项测试。提供 APK 时用本机回环服务和两端模拟摄像头、麦克风检查节日同步、切换应用及通话独立性。设置 `GPU=1 FULL_MOTION=1` 可启用 WebGL 和完整动画。请单独进行真机画质、外网时延和存档验收。

### 续跑与日志

- 中断后用原 JOB 加 `--resume`。按唯一请求号找回原任务，校验已下载文件，核对已传到网盘的文件，无需重签或覆盖。勿手动重跑 GitHub Job。命令不确定是否送达时，先检查 Actions。失败的构建修改后用新 JOB 重新发起。
- 云环境无法访问 GitHub 的存储重定向时，加 `--connector`。控制器逐项打印本次 Actions 构件 ID 和目标名。由 GitHub 连接器下载对应的加密构件，通过隐藏终端输入临时 HTTPS 文件地址。也可将原始 ZIP 保存到 JOB 下的 `result.zip`、`normal.zip`、`compact.zip`，再普通续跑。校验用的 SHA-256 和大小取自本次 GitHub Actions 记录。不要在聊天、日志或命令参数粘贴临时链接。
- 构件有效期很短，请在当日完成验收。超过保留期后如无法核验来源则停止。已有工作目录包含本轮私钥、解密包和模拟器记录，权限需为 0700，不得提交。仅 `receipt.json` 用于查看结果。网盘传输失败时保留 JOB 下的 disk 目录，续跑会先对账和清理本轮临时项。
- 仅在传输中使用短期加密草稿和隔离目录。只按已知请求标识回收本次临时分支和本次临时传输，不删除旧包、基准包、历史草稿或回滚备份。可选的归档草稿不随传输清理。

### 环境和授权

使用 Python 3.12+、Git、GitHub CLI、OpenSSL 3、Java 和 Android Build Tools 35+。GitHub 仓库所有者凭据通过 `ZHICHI_BUILD_TOKEN` 提供，日常应用打包仅需目标仓库 Contents、Actions 读写。推送前审阅本次涉及的所有文件和提交信息。临时分支也是公开的，控制器执行与云构建一致的文件白名单检查。

私有网盘交付另需 `cryptography` 与 `alibabacloud_swas_open20200601==4.1.0`、当前云环境的 `ZHICHI_INSTANCE_ID`、`ALIYUN_SWAS_ACCESS_KEY_ID`、`ALIYUN_SWAS_ACCESS_KEY_SECRET`。限制在已配置中转服务的上海轻量服务器。通过命令助手运行，务必使用有权控制该实例的独立身份。密钥、实例 ID 和网盘认证信息无需提交到 GitHub。增量传输当前接受小于 260,000,000 字节的测试包。调整体积上限前须同时验证远端磁盘和内存。

维护检查可运行 `python3 -IB ci/test_ship.py` 和 `python3 -IB ci/test_release_disk.py`。它们使用模拟服务，输出中的示例文件不会上传。
