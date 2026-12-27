# 红果 TV 在智齿组合中的集成

ci.156 基于 [jycao2/hongguoTV 的 Kotlin 版 0.37.8](https://github.com/jycao2/hongguoTV/tree/5917ffc5b4e8c60697ac6604be3b987e94f9c3e1/kotlin-tv)。原生模块及其变更遵循 GPL-3.0-only。完整上游及 Gradle 包装器见[固定提交的源码](https://github.com/jycao2/hongguoTV/archive/5917ffc5b4e8c60697ac6604be3b987e94f9c3e1.zip)，本目录附对应修改、许可证和上游声明。应用并非平台官方客户端。

2026 年 12 月 27 日的改动包括触屏单击、播放状态接口、独立音量、宿主生命周期和缓存隔离，关闭独立安装更新、匿名安装统计、全局代理及手机遥控自动启动。阅读与红果分别使用独立类加载器，红果仅加载随当前已签名安装包交付且摘要匹配的模块。原生界面需要 Android 11 或更高版本。

## 复现模块构建

在 Ubuntu、JDK 17、Android SDK 36 的干净环境中，将本目录记作 ZHICHI_HG。检出上方固定提交并进入 kotlin-tv，在原始源码上依次执行以下命令。每次构建只应用一次变更。

```bash
python3 -IB "$ZHICHI_HG/prepare.py"
bash gradlew --no-daemon --max-workers 2 :app:assembleRelease
sha256sum app/build/outputs/apk/release/app-release-unsigned.apk
```

[工作流](https://github.com/Morandi-official/Zhichi/blob/14f1eb552041ec0814f67b848635e785e036b46d/.github/workflows/hongguo.yml)只生成独立的未签名模块。集成工作流将审核后的文件作为 DUO_HG_APK 并固定 DUO_HG_SHA256。ci.156 使用的模块 SHA-256 为 `c6259485c6559017c7ee1e86de2a0ba521a713384a696d5b2ff64e2c83a8762b`。上游更新时重新核对触控、返回和进程生命周期，再更新摘要并执行两个原生活动的回归。

## 同步范围

浏览时使用应用内画面通道。播放时仅同步剧集标识、播放进度和控制状态，双方各自加载内容。媒体地址、登录凭证和设备音量不随进度发送。片源可用性、地域与账号权限可能不同。没有播放权限或无法加载时，接收方应等待切换内容。
