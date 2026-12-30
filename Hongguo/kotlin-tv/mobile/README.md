# 红果短剧 · Android 手机测试版 1.0.0-beta2

这是基于 [jycao2/hongguoTV](https://github.com/jycao2/hongguoTV/tree/5917ffc5b4e8c60697ac6604be3b987e94f9c3e1) 的独立衍生版。沿用仓库根目录的 GNU GPL 第 3 版许可。与原作者、内容提供方均无隶属关系。本版仅面向安卓手机，包名为 `com.hongguotv.senior`，与原版可以共存。根目录 README 中的电视操作、下载、统计与更新说明针对上游电视端。

## 本次修订

- 推荐剧单首屏为空、超时或网页数据格式变化时，可使用同站的真人短剧目录。翻页沿用同一目录，下次刷新重新尝试主目录。搜索和指定分类不会被替换。
- 区分证书校验失败、连接失败、超时、剧单数据异常。证书校验失败和访问限制不会触发换源。建议检查系统日期和网络，遇到代理证书问题可换用普通网络。无需用户安装证书。
- 改用 Media3 的 TextureView，视频随应用窗口一同排版，减少旧系统转屏时单独更新视频窗口引发的卡顿。保留播放器与视频视图。增加解码器回退，检查视频轨道是否可用，连播倒计时也保持亮屏。对进度读数设置上限，避免慢速解码时显示的已播时间超过总时长。换集仍由播放器的实际结束事件触发。
- 补充混合角标、推广标签、重复参数、路径、子域名和跳转过滤测试。
- 使用与 beta1 相同的应用包名和签名，可覆盖升级。首次运行默认大字，应用内设置会保留。

## 测试范围

签名包在 Android 8.1 模拟器上验证了暂停时转横屏、恢复播放后转回竖屏，同一集继续播放。两台 Android 9 软件模拟器在横屏切换时发生系统服务中断，未完成双向切换测试。Android 9 上另一次独立验证完成了从第一集片尾到第二集的自动换集。已验证的转屏通过应用内按钮触发，未验证实体手机传感器和快速连续转屏。模拟器加载及解码速度不能代表实体手机表现。

在云端测试时仅在临时模拟器系统内配置了测试网络的代理信任，未更改安装包使用系统证书校验的行为。日常安装和测试无需额外证书。广告检查使用带标记的测试样例和模拟服务器，无法证明所有上游内容都没有广告。

## 使用

1. 在手机上打开随附的已签名 APK 安装。若手机询问是否允许该应用安装未知来源文件，只对本次使用的浏览器或文件管理器授权，安装后可以关回去。请保留系统安全检查。
2. 第一次进入不会自动播放。点「找剧看」，按分类翻页或点「搜剧名」。点封面查看介绍、收藏、播放或选集。每组 8 集，点集数后再点「播放第几集」确认。
3. 播放时直接点暂停、继续播放或下一集。点视频可以隐藏或找回按键。上下滑动不换剧，长按不快进。旋转跟随系统，播放页的「横屏看」和「竖屏看」可以手动固定方向，退出播放页后恢复系统方向。
4. 在「设置」中可更换四档字号、浅色或深色背景，选择按钮是否常显、同季连播和定时停止（15、30、60 分钟）。同季连播默认开启，每集结束有 10 秒可取消。看完最后一集后停止。
5. 默认仅用 Wi-Fi 或以太网播放。需要时可以临时同意本次播放使用流量，退出播放器后失效。浏览剧单、详情、搜索和加载封面仍会用网络。切到后台后回到播放页要手动继续。
6. 历史、收藏、偏好和缩略图缓存保存在手机上。清除应用数据或卸载会清空记录。没有账号同步，也不打包剧集。剧单、搜索、封面和视频均依赖上游服务，网络、地区和设备解码能力会影响使用。请仅观看自己有权访问的内容。

## 工程改动

- 新增 `kotlin-tv/mobile` 模块并在 `settings.gradle.kts` 注册。手机与电视端共用 `:core` 的剧单、详情和单集视频读取。手机端只包含短剧观看流程。
- 通过 Gradle 同步上游 ArtworkLoader 和 ArtworkCache。共享的 ArtworkLoader 构造函数新增可选网络配置参数，默认保持电视端行为。手机端用该参数为封面加载增加推广过滤。
- PhoneActivity 管理页面、窗口安全区与旋转。Browse、Episodes、Cinema、PreferencesPage 使用原生控件。WatchEngine 持有同一个 Media3 播放器，负责音频焦点、暂停、授权、定时和续播。PhonePrefs 最多保存 100 部观看记录。
- 不接入开屏、横幅、弹窗、激励视频、广告 SDK、电视端启动统计、自动更新或遥控服务。过滤明确标记为广告或推广的条目，检查剧单、封面、视频的广告域名、路径、参数和 HTTP 重定向。播放只接受当前单集的 MP4 数据，不加载第三方 HLS 广告列表。
- 过滤规则不能识别所有未知推广形式，不能自动剪掉已压进正片的片头、口播、角标或剧情植入。若看到广告，请记录剧名、集数、出现时间和广告形式。
- 使用系统证书验证。网络安全配置仅对上游的三个旧 CDN 域名及其子域允许 HTTP，其他常规请求采用 HTTPS。使用网络和网络状态权限，不申请麦克风、相机、通讯录或定位权限。

## 在本地构建

使用 JDK 17、Android SDK Platform 36、Build Tools 35.0.0，设置 ANDROID_HOME 或在 kotlin-tv/local.properties 指定 sdk.dir。在仓库根目录运行下列命令。Windows 将 ./gradlew 换成 gradlew.bat。

```sh
cd kotlin-tv
./gradlew :mobile:testDebugUnitTest :mobile:assembleDebug
./gradlew :mobile:assembleRelease
```

调试包位于 `mobile/build/outputs/apk/debug/mobile-debug.apk`。发行构建默认生成 `mobile/build/outputs/apk/release/mobile-release-unsigned.apk`。可在 Android Studio 使用自己的密钥生成签名 APK，也可在 Build Tools 所在目录已加入 PATH 时用下列命令。签名密钥不包含在源码中，重签名的版本不能覆盖签名不同的同包名安装。

```sh
zipalign -f -p 4 mobile/build/outputs/apk/release/mobile-release-unsigned.apk aligned.apk
apksigner sign --ks /path/to/your.keystore --out senior.apk aligned.apk
apksigner verify --verbose senior.apk
```

常规单元测试使用本地模拟服务。若需主动核对在线服务，运行下列命令。该检查读取当时的剧单、首部剧的详情和首集 MP4 文件头，另模拟主目录为空，联网校验备用目录的前两页及首部剧详情。实际解码由下方的安装包验收工具单独检查。

```sh
HONGGUO_SMOKE=1 ./gradlew :mobile:testDebugUnitTest --tests '*OnlineSmokeTest' --rerun-tasks
```

可选的界面回归检查使用 Robolectric 的 Android 14 环境。首次运行会下载测试用 Android 运行库。该测试检查四种窗口、四档字号的主要页面布局和选集确认，另在暂停状态下重建播放控件并核对播放器实例、集数和进度。它不包含硬件解码或真实来电测试。

```sh
./gradlew -I mobile/layout-tests.gradle :mobile:testDebugUnitTest
```

## 签名安装包的自动验收

`mobile/qa` 是独立测试工具，依赖 Bash、JDK 17、Python 3、zip 和 Android SDK。需要导出 ANDROID_HOME 环境变量并把 platform-tools 加入 PATH。验收工具不会打包进手机应用，仅适用于 Android 6.0 及以上、支持横竖屏切换的自有测试设备。应用本身最低支持 Android 5.0。每次构建需要使用同一份发行构建生成的 R8 mapping 和相同的签名身份。先构建并安装自己签名的发行包，再从 kotlin-tv 目录执行下列命令。请将示例中的路径和别名换成自己的。

```sh
KEYSTORE=/absolute/path/to/your.keystore KEY_ALIAS=your-alias bash mobile/qa/build-check.sh
adb install -r /path/from/build/check.apk
adb shell am instrument -w -r -e mode ads com.hongguotv.mobileqa/.MobileAcceptance
adb shell am instrument -w -r -e mode normal com.hongguotv.mobileqa/.MobileAcceptance
```

- ads 在安装包内执行推广判断，使用本地构造的 6 个推广样例和 3 个正常对照，不访问样例域名。真实 HTTP 跳转是否发包由 PhoneRepositoryTest 的模拟服务器测试负责验证。
- normal 需要非计费 Wi-Fi，若出现流量确认提示，工具会停止测试。请使用竖屏、默认开启自动连播的干净测试设备，确保首页有两集以上的推荐剧。工具会打开剧单并选播第一集，检查 TextureView 可用性，读取实际 Media3 音视频输出计数和播放位置，确认暂停位置和帧计数稳定至少 5 秒后转横屏，横屏布局出现后至少保留 7.5 秒以检查暂停位置是否稳定，再点继续并转回竖屏。等待仅在自动验收工具中生效。随后调用播放器定位到距片尾 8 秒处，等待真实片尾及自动连播，核对第二集是否有音视频输出再暂停。若要不跳转等待完整首集，将 normal 改成 full。仅复测片尾换集时，可用 end 跳过双向转屏步骤。仅复测双向转屏时，可用 rotate 在恢复播放和转回竖屏后结束。验收超时为 15 分钟。
- 验收工具会操作应用并改变测试设备上的本地观看进度。不应把 QA APK 发给普通使用者。不同 R8 或 Media3 版本可能改变内部名字及签名，需要一并核对映射。
