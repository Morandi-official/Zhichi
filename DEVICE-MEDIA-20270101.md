# 智齿组合 · K80 至尊版媒体实机交接

本轮止于用户指定的临时暂停点，仍在验证。**这条分支只用于隔离实机测试，不能整体合入发布包。** 目前没有经过重复闭环验证的新正式性能补丁。未改动节日或服务端，未发布、卸载、清数据或切换身份。

## 基线与证据

- 客户端从 [zhichi-music171 · ci.207](https://github.com/Morandi-official/Zhichi/commit/1799cc044b736b5a7009194258b99d39ceff5c3f) 建立独立工作树。服务端对照 [zhichi-admin-recovery](https://github.com/Morandi-official/Zhichi/commit/b5f067571994b92d4eb38fa50b4fadc0d45a6475)，没有部署。上一轮的 [ci.205 报告](https://github.com/Morandi-official/Zhichi/blob/media-k80-lab-191-ci205-20270101/DEVICE-MEDIA-20270101.md) 单独保留。
- 本机为 REDMI K80 至尊版，25060RK16C，Android 15，API 35，MT6991，1280×2772。设备支持 60/90/120/144 Hz。屏幕刷新率仅列为场景条件。开始时手机已安装 1.9.1-ci.207，USB 供电，电量 62%，电池 18.5 ℃，系统热等级 0。电池达到 42 ℃ 或系统热状态达到严重即停测。
- 本次从手机相机服务静态信息中筛选镜头方向 FRONT。普通 PRIVATE 和 YUV_420_888 的 1920×1080、1280×720 四个组合的最短帧时长均为 33,333,333 ns，AE 公开范围最大为 30 fps。高速列表仅有 1280×720，范围 30–120 与 120–120。当前普通 Camera2 入口不足以配置真实 1080p60，保留常规 1080p30 和可选的高速 720p60。此项是公开能力复核，不能替代持续实测或断定原厂相机的上限。
- 已核对云端合并内容。RtcCamera 使用代次及当前 CameraDevice 约束回调，保留单调时间戳过滤。启动码率采用当前 RtcEngine 与 RtcPace 的网络估计。RtcRecordSurface、RtcAvcTexture 的释放顺序及资源保护保留。没有把旧版视频引擎回填到 ci.207。
- 旧版 lower199 的约 3677 ms 停顿与接收停滞、642 个重传包、11 次 NACK、1 次 PLI 和发送排队增长重叠，尚无充分证据证明唯一原因。先前 51.44 fps 是网页绘制次数，44.66 fps 是绘制后下一次动画回调。定位时需跟踪主线程派发、解码返回及合成，不能把二者直接当作屏幕呈现。
- 28 组离线 JS 功能检查通过，包含共享拥塞恢复、通话状态、音量、双刃战士和坏蛋冰淇淋输入及漂移竞速逻辑。这些检查没有计入手机性能统计。所有 Android 编译签名由 GitHub Actions 完成。

## 测试包和故障纠正

1. [ci.208 源码 a8322e0](https://github.com/Morandi-official/Zhichi/commit/a8322e075219a08be59280d315fbab12930c2e46) 使用 [Actions 53142091058](https://github.com/Morandi-official/Zhichi/actions/runs/53142091058) 构建。APK SHA-256 为 `c4265b926dc150ebcf599ee0c14ced950e8a642ca3ed7711e251b819da1fa9f0`。包名、V2/V3 签名证书、递增版本和安装回读一致。
2. 我迁移检查入口时漏掉了 ci.207 的打包变更。清单声明了测试类，tools/bt-shell.sh 的源文件过滤却跳过 Lab*.java 和 MediaLab*.java，手机回读 DEX 中两个入口类的定义数为 0。失败发生在启动 instrumentation 时，尚未进入摄像头或编码流程。脱敏异常链为 `RuntimeException → ClassNotFoundException → cn.twoplay.arcade.MediaLabDriver`。不计入帧率。
3. 测试分支改为仅在私有测试清单存在时显式加入 13 个测试类。PC 验包增加 DEX 类定义检查，测试 APK 缺少驱动或 Activity 就不会安装。正式构建仍沿用原排除规则。
4. [48b97e8](https://github.com/Morandi-official/Zhichi/commit/48b97e875729eb7298e3c4d49bd274ce9f056533) 增加测试场景和清单条件。首次 [编译](https://github.com/Morandi-official/Zhichi/actions/runs/53145203777) 发现竞速计时回调形参过窄，改为 long 后，[e0352e1](https://github.com/Morandi-official/Zhichi/commit/e0352e17e28ea7dee64e6711c4722b5f3c56c822) 已通过 [云端编译](https://github.com/Morandi-official/Zhichi/actions/runs/53145452788)。已由 GitHub Actions 签名，暂停前尚未安装这个修正包。手机保留 ci.208。下轮优先用此提交构建最新递增版本，先验两个入口，再开始前摄测试。

## 本轮实机记录

尝试 1 轮，完成 0 轮。失败或中断 1 轮。只有完成并关闭的样本进入下面的统计。

本轮没有取得完整帧率窗口，不能据此认定新版本性能改善。

手机曾有其他通话占用，期间没有启动相机。重试时测试驱动缺失，等待独立云端构建并接收加密包占用剩余窗口，手机随后锁屏。暂停时已确认测试 Activity 退出、本应用不占用相机、测试转发数为 0，音频空闲，电量 73%，电池 19.9 ℃，热等级 0。未取得新视频链路样本。

## 仅限测试的改动和后续顺序

- Lab 系列、MediaLabActivity、MediaLabDriver、K80Drive、打包脚本和 BtEncoder、RtcCamera、RtcRecordSurface、RtcAvcTexture 内的观察钩子均为诊断专用。无正式合入建议。性能优化需另从最新客户端提取最小变更，不得发布诊断包。
- 在本机以系统现有 ADB 与 Python 3 运行 [独立采样器](docs/media-k80-ci207/probe/native.py)。在 probe 所在目录的上一级执行。先核对安装版本，使用新标签避免覆盖旧记录。不要接入正式房间或占用真实账号。目录中的 pause.flag 存在时采样器拒绝发起新轮次。
- 高速基础命令为 `py -3 -I -S probe/native.py k80a --build BUILD --modes frontdual --rates 720p60 --policy device --path motion --view native --scene browser --seconds 24 --rounds 3`，其中 BUILD 换成已验包的 versionCode。常规组改成 1080p30 并删除 --path motion。删除 --scene browser 后可对比 --view native 的共享纹理和 --view twins 的双独立层。网页组在手机内使用合成图形及 24 Mbps、单向 18 ms 的独立模拟链路。网页版端到端近似值只计至绘制或下一次动画回调，不能代替实际屏幕延迟。
- 测试开关 sweep=0 使用现有逻辑，1 切换 Canvas 同步选项，2 调整立即绘制的节拍，3 只在动画回调绘制，4 比较 WebGL2 上传，5 给已有待绘帧设置短截止点，6 测量匹配 60 Hz 时跟随显示节拍。保留队列及拥塞保护。先比每段帧率和长帧，再筛选候选做同条件三轮前后对照。
- 网页 --wire 可选 good、weak、dip、resume。弱档共享链路 2.2 Mbps，波动档有可重复抖动、8–9.25 秒中断和 17–22 秒限速，恢复档模拟 9–14 秒中断。仅影响本地合成共享。后续还需用隔离 Edge 做两种发起方向的视频传输、网络恢复和帧标延迟，不得连接真实搭档，不能用 RTT 替代端到端延迟。
- BT、XT 入口只在合成目录使用原 CinemaRail 布局算法和 Android 触控，--scene bt 或 xt 搭配 frontdual，至少 22 秒。--scene drift 搭配 front 和 --view native，实际竞速代码、四车、光门、星驰及结算用固定测试身份，不写入玩家奖励。测试工具具备入口不表示已实机通过。
- 未完成完整 20 分钟连续通话与共享、弱网及断链对照、BT/XT/红果真实播放、网易云车机版及迷你播放器、双刃战士与坏蛋冰淇淋客机操作、漂移竞速完整实机回归、退出共享保留通话、转屏及前后台恢复、小窗和独立音量。Flash 维持原生帧率。蓝牙和真实双机公网验证待具备条件再做。未检查个人存档内容，用原签名覆盖安装保留原数据。
- 原始日志、设备标识符、图片、音视频、账号内容和凭据均不随报告上传。[尝试表](docs/media-k80-ci207/attempts.csv) 区分启动失败与有效样本。
