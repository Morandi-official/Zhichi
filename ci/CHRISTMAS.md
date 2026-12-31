# 智齿组合 · 星愿新年与时光漫步

大厅「应用」首项为「星愿新年」。点雪桥放烟花，点梅庭唤流星，点江面惊飞鸟。左右轻扫或点画卷名切换场景，双指缩放，双击还原或放大。点「拆开新年笺」阅读诗句和祝愿。

从右上角「时光漫步」进入「26年圣诞节」，即原版星愿圣诞。左上角返回键先回到新年画卷，再返回大厅。原圣诞的三种主题、星系、照片和书信在这个入口里。照片仅在本次打开模块时保留，离开圣诞页会清除搭档的预览，退出整个模块清空本次照片。收信记录按原规则保存在本机。

## 双人同步

建议两人都安装 ci.186 或更高版本。沿用已绑定搭档的跟随开关。房主切换新年画卷、开笺、缩放、点击或进入往期时，搭档看到对应的场景。两端按各自的屏幕比例显示。退出画卷不挂断独立的视频通话。

新年状态沿用房间的 13 个镜头数值，通过 year=1 区分原圣诞。两端按场景、序号、位置和时钟分别绘制粒子，无需上传连续画面。新年状态不发送照片。回到旧圣诞后，照片预览按原有同步规则传递。

## 新年回归

在对应的客户端代码目录运行以下测试。浏览器联调使用模拟传输，安卓模拟器的节日专项检查使用 android_probe 和 holiday_probe。

```sh
node tests/festival-wire.mjs
node tests/star-motion.mjs
python3 tests/festival-duet.py
python3 tests/winter-post.py "$APK"
```

## 原圣诞星空

星空由两台设备分别绘制。镜头传输 13 个数，接收方按房间时钟补间飞行和缩放。照片预览最长边 1024 像素，单张不超过 108000 字节。预览通过带序号和确认机制的小包传送，积压时先等候。场景背景从安装包加载。天空照片来源和许可见客户端 web/christmas/index.html。

节日图标沿用相同的启动组件。北京时间 2026 年 12 月 1 日至 2027 年 1 月 6 日生成的测试包使用彩色围边。之后的云端构建恢复普通图标。已安装的图标随更新更换。系统主题单色图标保持原样。

## 往期圣诞版本的复测方法

请使用客户端与服务端的配套分支。单独用于编译的源码分支沿用构建系统的服务端快照，不能用来验证这次房间协议。隔离测试时，在配套分支根目录启动仅监听本机的房间服务。

```sh
node --input-type=module - <<'JS'
import net from 'node:net'
import {listen} from './server/network.mjs'
import {catalog} from './web/catalog.js'
const bind=net.Server.prototype.listen
net.Server.prototype.listen=function(port,addr,...rest){return bind.call(this,port,'127.0.0.1',...rest)}
listen(catalog,{port:4316,ready:port=>console.log(port)})
JS
```

在另一终端运行以下命令。脚本需要 Python 3、Playwright、Chromium、websockets 15 和同一构建的 APK。双端浏览器只使用模拟摄像头和麦克风，画面来自 APK 内的文件。无图形加速时默认使用兼容绘制路径，GPU=1 和 FULL_MOTION=1 可以打开 WebGL 和完整转场。分片重传测试使用一张 40 至 100 kB、长边不超过 1024 像素的基线 JPEG 样本，全部在内存中运行。

```sh
node tests/arrival.mjs
node tests/tree-room.mjs
python3 tests/holiday-pair.py "$APK"
node tests/holiday-transfer.mjs "$JPEG"
```

## 往期 Android 和服务器记录

[客户端](https://github.com/Morandi-official/Zhichi/tree/zhichi-sand-113) · [配套源码与回归脚本](https://github.com/Morandi-official/Zhichi/tree/zhichi-paired-113) · [可复用工作流](SHIP.md)

- [ci.111 沙画测试](https://github.com/Morandi-official/Zhichi/actions/runs/51761622287)使用客户端 f7c72ae762，后续 ci.113 仅调整了大厅卡片与标题的 CSS 合成方式。两个 Android 15 模拟器各 3 次原生进入，确认菜单、点桶、第一关运动、后台恢复和退出。没有做整关通关后读取奖励的长回合测试。
- 服务器在有回滚备份的情况下切换，测试使用独立双席位，检查 TLS、移动按键、图像和语音转发、星空与照片确认、重连、结束共享后继续通话以及单独挂断。服务重启计数为 0，测试房和临时探针已清理。
- [ci.113 安卓检查](https://github.com/Morandi-official/Zhichi/actions/runs/51764149153)使用手机比例 540×1200 和平板比例 530×750。进入暖金雪夜、粒子展开、切换极光冰湖和月下花火、返回大厅的流程通过。返回截图核对人眼可见的标题、应用顺序、推荐位与游戏区。ci.110 的纵向纹理重影和 ci.112 的横向纹理重影在 ci.113 未出现。脚本回放前两轮共四张错误截图均能检出。
- 由云端 CI 隔离签名的测试 APK 通过 ZIP 完整性、安装包名、启动组件、16 KiB 对齐和 v2/v3 签名验证。两种模拟器在隔离环境里临时签名安装。签名包的浏览器测试按 APK 内实际文件加载。
- 配套源码通过 21 项房间、游戏、媒体检查。双端浏览器测试覆盖自动通话、大厅跟随、切换星空、同步缩放、两张照片预览、切换到飞机大战、返回房间、客机退出跟随及通话独立挂断。另用模拟的 BT 和 XT 原生接口检查从大厅进入及返回，并运行兔子过河观战。由 ci.107 到 ci.113 的资料升级测试使用模拟资料和第四关存档样本，未读写用户手机。
- 在 ci.112 上同时并行运行两套双端软件渲染测试时，有一次兔子过河观战首帧超时，一次树场景未及时就绪。分开复测通过。ci.113 按顺序执行，未放宽超时。上述检查没有测量两台实体设备跨网视频通话的端到端时延、画质或持续帧率。

## 测试包校验

私人网盘收到了 18,820,961 字节的加密增量。服务器完成重建后，从本机 OpenList 重新下载并核对全包摘要。此版本未发布到公开 Release。

- 文件名为 `ZhiChi-Test-1.8.4-ci.113-6f17361b.apk`
- 大小为 204,881,965 字节
- SHA-256 为 `6f17361b67272459cdf35b99764caf79e577578b15bda8f106787184e0302738`
