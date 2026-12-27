# 智齿组合测试版 ci.150

本次主要改动在日常、应用外观和阅读。安装包通过私人网盘分发。用同签名覆盖安装，保留原应用数据。

## 贴纸和日常

进入「日常」后点右上角「…」，打开「背景与贴纸」。单指拖动，双指同时缩放和旋转。只用一只手时可拉边角手柄。点「图层」直接选被挡住的贴纸。「上移」「下移」「置顶」「置底」改变同层顺序。将「动态下方」切到「动态上方」后再置顶，可让贴纸浮在动态前面，阅读时不会拦截原有点击。最后点「保存装扮」。

| 编辑贴纸 | 切换前景 | 长按录音 |
| --- | --- | --- |
| ![手机图层](docs/day/phone-layers.png) | ![前景示例](docs/day/phone-front.png) | ![按住说话](docs/day/phone-record.png) |

应用恢复浅色日常风格。信息流连续浏览，点开长正文和回复，可对不同贴文分别保留回复草稿。发动态时按住说话、上滑取消、松开结束，先试听再发布。系统首次询问麦克风权限后，需要重新按住。单段最长 60 秒。已去掉录音转文字，原生阅读的朗读功能独立保留。

| 手机信息流 | 平板横屏 |
| --- | --- |
| ![日常](docs/day/phone-feed.png) | ![带日历的平板信息流](docs/day/tablet-feed.png) |

![平板图层](docs/day/tablet-layers.png)

## 阅读

Android 11 及以上的 ARM64 设备，从第二个页签进入原版原生界面。首次进入需完成原版欢迎流程，之后可直接进入书架。系统返回键可回到智齿。早期数据在「我的 → 原书架」，两个书架各自保存。可下载[公开书源导入文件](tools/reader-sources/legado-286.json)，来源、上游版本、更新步骤和兼容范围见[阅读说明](tools/legado/native.md)。

- ci.148 在进入书架时遇到原版生物识别能力检查缺少权限的问题，未分发。
- ci.149 补齐声明后，完整客户端出现首次设置后返回大厅的现象，未分发。上游 [MainIntent](https://github.com/HapeLee/legado-with-MD3/blob/3.26.34/app/src/main/java/io/legado/app/ui/main/MainIntent.kt) 在应用内查找默认入口。ci.150 增加包内阅读入口，保持桌面唯一入口指向大厅。
- [完整应用测试](https://github.com/Morandi-official/Zhichi/actions/runs/52088207090)使用相同客户端提交与临时签名，在断网的 Android 15 模拟器上从大厅第二页进入原版，走完协议、备份选项、书籍目录和主题设置，验证书架、系统返回大厅、强停重启再进书架。
- [独立宿主测试](https://github.com/Morandi-official/Zhichi/actions/runs/52088338041)使用同版原生模块和临时活动，在离线设备上测试书架、个人页、本地 TXT 导入、检查正文标记和重启后书名。该测试没有验证在线站点。

- [原版书源预览测试](https://github.com/Morandi-official/Zhichi/actions/runs/52089231413)在断网临时设备打开该 JSON。导入预览识别到 286 条，未保存或激活。实际可用性受各站点状态影响。

## 验证范围

- [构建和设备测试](https://github.com/Morandi-official/Zhichi/actions/runs/52088250606)。版本代码 150。APK 大小 253577372 字节。SHA-256 为 `ffbb7ee2058a3099e35da3fd38c1d028ed8fe2b6e5f7b4f17b904b580aa5150f`。
- 两台 GitHub 托管模拟器已完成沙画原生关卡操作、退出与恢复和结算，两份证据均记录了 `movement-and-restore-3-exits-4`、`card-round-passed` 和 `full-round-passed`。这项测试仅覆盖选定关卡。
- APK 与 ci.147 的包名、v2 和 v3 签名证书一致。对照两包内的双刃战士资源和存档路径、沙画 2500 关数据。使用合成身份和存档验证跨版本资料、头像、偏好、音量和第四关存档，使用回环 TLS 服务测试恢复后空存档保护。21 项房间、通话、媒体和游戏协议测试通过。
- 日常交互使用签名 APK 中的网页资源和 Chromium 合成触控，使用虚拟好友、图片、录音及设备接口。测试覆盖长按和取消、图文语音草稿、评论、12 → 24 → 26 条连续翻页、重叠贴纸、旋转缩放、跨层显示、保存重载、放弃更改。复测脚本在 [tools/day-check](tools/day-check)，Android 录音控制逻辑见 [tests/day-hold.py](tests/day-hold.py)。
- 尚未使用用户手机或平板的真实麦克风、蓝牙设备、指纹识别、在线站点或 WebDAV 服务进行验证。以上测试无法证明全部设备、书源和外部文件交互都与独立版相同。
