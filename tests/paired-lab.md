# 签名 APK 的双端回归

在隔离的云端开发机上运行。测试用 Playwright 打开两个独立的 Chromium 上下文，从现有 APK 直接读取应用资源。启动的服务进程只监听 127.0.0.1，使用一次性 TLS 证书。测试结束即删除临时服务数据。摄像头和麦克风使用浏览器模拟输入。不会对线上服务发起游戏或通话，也不需要真机授权。

需要 Node.js 22 或以上、项目依赖、Python 3.12、playwright、websockets、OpenSSL、FFmpeg 和 /usr/bin/chromium。在本分支仓库根目录执行。QA_APK_ORIGIN 必须为构建时写入的 wss 源，省略路径。不要包含令牌。它用于检查现有包的目标和替换测试页面的连接限制。测试实际只连接本机服务。

```sh
export APK=/absolute/path/to/candidate.apk
export QA_APK_ORIGIN=wss://games.example.invalid
export QA_OUT=/tmp/paired-qa
node tests/paired-lab.mjs blade
node tests/paired-lab.mjs bt
node tests/paired-lab.mjs world
node tests/paired-lab.mjs handoff
node tests/paired-lab.mjs spectate
node tests/paired-lab.mjs metrics
```

单次只运行一条用例。每次选用新的 QA_OUT 目录以保留证据。下表中「通过」指相应用例的断言成立。性能验收需另外核对数值、操作录像和真机现象。

| 参数 | 检查内容 | 限制 |
| --- | --- | --- |
| blade | 视频通话中启动原版双刃战士，客机触摸攻击，房主 Flash 窗口收到按下和松开。仅在客机拦截 5.37 秒游戏画面，再次操作，等候新画面，退出对局后在同一房间确认语音包、视频包和小窗都恢复更新，最后主动挂断 | 触摸到脚本键盘事件的间隔不包含显示扫描。拦截画面会连同该帧的回执一起中断，不能代表运营商实际丢包模式 |
| bt 或 xt | 模拟安卓浏览界面和播放器交接，发送 1280 × 912 的 AVC 测试视频。两端均请求最高通话档位。输出浏览、通话小窗、分辨率、解码输入输出和刷新请求 | 摄像头由浏览器选取实际尺寸。码流以固定编码样本按请求速率发送，未模拟安卓动态编码码率。解码器等待时间和队列深度数组依次为中位数、P95 与最大值 |
| world | 主线兼容画面、经典版、存档、观战切换及触控 | 不运行 Unity |
| handoff | Unity 与网页切换时的观战通道、触控区域和通话 | 原生桥与 Unity 帧由测试代码模拟 |
| spectate | 在同一房间语音通话中依次观战九款游戏，验证邀请、同意、非空画面、结束及隐私 | 不等价于九款游戏全关卡通关 |
| metrics | 双人性能诊断开关和上传停止 | 测试数据只写到临时目录 |

浏览器结果不能证明实际 Android 音频路由、硬件编码器、GPU、相机分辨率或跨运营商体验。在手机、平板与独立测试服务上复核前，不据此发布。测试截图和日志可能包含临时房间号，请保留在自己的工作目录。
