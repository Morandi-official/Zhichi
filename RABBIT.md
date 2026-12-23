# 兔子过河

在「智齿组合」中选择「兔子过河」，点「单人游玩」。横屏进入中文原作后点「开始游戏」，再点「立即开玩」。无需连接服务器即可单人游玩。

- 在画面里或下方滑条左右滑动，抬起后木板停在当前位置。
- 按住右下角「定板」，另一根手指继续滑动。第二块木板会停留在按下的位置。松手或定板时间耗尽后恢复跟随。
- 开局有五次落水机会。接住奖励可加宽木板、恢复生命或获得三倍得分。结算页点「再玩一次」。
- 选择「创建观战房」即可与搭档一边通话一边玩。双方均更新到最新版后，由玩家发出邀请，搭档同意后看到原作画面。客机不会启动另一个游戏实例。玩家可以暂停共享，双方都能结束观战。

## 横屏布局

按 8∶5 原比例显示完整舞台。长屏手机的菜单、观战、声音和定板键优先放到两侧，滑条叠在水面下沿。平板下方空余高度充足时，所有操作键和滑条移到画面下方。屏幕开孔会限制可见画幅，手势区域只限制按钮位置。旋转或系统边距变化时重新计算触控坐标。

## 实现

使用用户提供的离线包。只读取校验过的 `RabbitCrossing_7968/game.swf`。应用共享其他 Flash 游戏的 Ruffle 和音视频通道，安装包不包含 Windows 启动器。保留 720×450 舞台、25 帧时间轴、判定、角色、音乐和计分。中文文字按原符号位置生成矢量轮廓。场景切换时原作通过四条本地通知区分菜单、教学、游戏和结算。游戏中滑动发送移动事件，按住「定板」单独发送按下事件。暂停、触摸取消、结算和离开时释放按键。

## 1.8.1 观战和视频通话

《兔子过河》使用 Ruffle 的 Canvas 绘制并在同帧提交编码，减少从 WebGL 画面读取像素的开销。水面波纹较简化，保留倒影、角色、判定和操作。两端都支持时优先请求 H.264 低延迟硬件编码，失败时可切换 VP8 或 JPEG。原作每秒 25 帧。编码持续过慢时，可临时将观战输出从 720×450 降到 512×320。房主本地舞台保持原尺寸。限制视频积压，丢弃耗时超过 250 毫秒的旧画面，并在需要时重新请求关键帧。通话相机遇到短暂积压时先等一次短间隔，过期时放弃本帧。语音优先。

设备返回的硬件偏好和实验室软件编解码测试均无法证明真机实际使用的硬件路径。实机评估需要同时查看两端帧间隔、编码耗时、时延和通话帧率。

```sh
node tests/rabbit-stream.mjs
node tests/call-flow.mjs
node tests/camera-hardware.mjs
```

## 私有构建输入与回归

从仓库 main 分支准备原始 `兔子过河.zip`，用环境变量 `DUO_RABBIT_ZIP` 指定路径，或放在 `DUO_SWF_ROOT`。构建脚本先校验压缩包和 SWF 的 SHA-256，再从本地翻译。需 Python 3.11 及以上、fontTools、Noto CJK 字体。生成本地画面预览时还需 Chromium 和 Playwright。生成的影片与画面仅供本地构建。

```sh
mkdir -p lab/rabbit
unzip -p "$DUO_RABBIT_ZIP" RabbitCrossing_7968/game.swf >lab/rabbit/source.swf
python3 tools/zh/rabbit/translate.py lab/rabbit/source.swf lab/rabbit/game.swf
python3 tests/rabbit-movie.py lab/rabbit/source.swf lab/rabbit/game.swf
python3 tools/rabbit-gallery.py lab/rabbit/game.swf
node tests/rabbit-controls.mjs
node tests/spectate.mjs
node tests/game-stream.mjs
node tests/rooms.mjs
```

本地 TLS 测试房间启动后，将 `APK` 设为签名包路径，`QA_PORT` 设为本地端口，`QA_TLS_SPKI` 设为本地测试证书公钥 SPKI 的 SHA-256 摘要（Base64 编码）。运行 `python3 tests/apk-flow.py --rabbit --spectate --calls --direct-wss`。双端回归使用模拟摄像头和麦克风，测试结果不代表真机或公网性能。
