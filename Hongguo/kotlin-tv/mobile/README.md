# 红果短剧 · Android 手机测试版 1.0.0-beta3

这是基于 [jycao2/hongguoTV](https://github.com/jycao2/hongguoTV/tree/5917ffc5b4e8c60697ac6604be3b987e94f9c3e1) 的独立衍生版。沿用仓库根目录的 GNU GPL 第 3 版许可。与原作者、内容提供方均无隶属关系。本版仅面向安卓手机，包名为 `com.hongguotv.senior`，与原版可以共存。根目录 README 中的电视操作、下载、统计与更新说明针对上游电视端。

## 本次修订

- [下载签名 APK](https://github.com/Morandi-official/Zhichi/releases/download/hongguo-v1.0.0-beta3/Hongguo-1.0.0-beta3.apk) · [发布记录与 SHA-256 校验文件](https://github.com/Morandi-official/Zhichi/releases/tag/hongguo-v1.0.0-beta3)。沿用 beta2 的包名和签名，可直接安装升级。请保留原应用和数据。
- 首页的常用按钮从 6 个减到 4 个。详情页只留「返回」、播放和「选集」。移除新增收藏入口，保留原有收藏。观看记录和旧收藏每页显示 6 部。
- 「字体与配色」支持 4 档字号、3 档粗细和 3 套配色。预览后点「确定」保存，点「取消」放弃本次更改。旧版中已保存的字号和配色会保留，原浅色对应暖白。未单独设置配色的用户升级后使用暖白。
- 有未看完的剧时，首页优先显示续看进度，暂缓请求推荐剧单。合并相同的并发剧单和详情请求。点选集数时只更新选中状态及播放按钮。播放进度与播放器共用一次计时，减少暂停期间的刷新和重复的进度写入。

## 使用

1. 安装后打开「红果短剧」。点「查看剧集」或封面看详情。有观看进度时，点「接着看」直接续播，点封面仍可查看简介和选集。
2. 点「找剧看」按分类翻页，或点「搜剧名」。在详情页点「选集」，每组 8 集。点集数后再点「播放第 … 集」确认。点首页「看过的」可找回最近 100 部剧。旧版有收藏时，「设置」里会出现「我的收藏」。
3. 打开「设置 → 字体与配色」。字号可选标准、大字、特大、超大，粗细可选常规、加粗、特粗，配色可选暖白、深色、高对比。首次安装默认大字、加粗、暖白。高对比模式使用白底黑字，播放时使用黑底白字和黄色主按钮。这些设置只改变应用界面，不能改变视频画面中自带的字幕。
4. 播放时可点暂停、继续播放或下一集。轻点画面可以隐藏或找回按键。旋转跟随系统，「横屏看」「竖屏看」可以手动固定方向，退出播放页后恢复。设置中可调整按钮常显、同季连播和定时停止（15、30、60 分钟）。同季连播默认开启，每集结束有 10 秒可取消。看完最后一集后停止。
5. 默认仅用 Wi-Fi 或以太网播放。可以临时同意本次播放使用流量，退出播放器后失效。浏览剧单、详情、搜索和加载封面仍会用网络。切到后台后回到播放页要手动继续。
6. 观看记录、旧收藏、偏好和缩略图缓存保存在手机上。清除应用数据或卸载会清空记录。没有账号同步，也不打包剧集。剧单、搜索、封面和视频均依赖上游服务，网络、地区和设备解码能力会影响使用。请仅观看自己有权访问的内容。

## 测试范围

- Android 8.1 模拟器上用签名 APK 从 beta2 覆盖升级，启动成功，原有第 2 集 00:01 进度保留。该设备上的旧剧封面未显示，升级前后均如此。
- 共 50 项项目测试通过。Android 14 模拟环境使用 320×540、540×320、360×720、720×360 dp 四种窗口，检查字体与配色面板的全部 36 种组合及按钮尺寸。另测设置面板转屏时保留未确认选择、取消与保存、旧版设置读取、旧收藏、100 部剧分页、选集确认、暂停、定时停止、网络切换和连播状态。
- 同一组 100 条观看记录，在 360×720 dp 的 Robolectric 环境中构造历史页。beta2 一次创建 1,107 个视图，其中有 100 个封面控件。beta3 首屏创建 63 个视图，其中有 6 个封面控件。按页访问仍可看到全部记录。此项比较衡量界面构造量，不能推算实体手机的耗时或内存降幅。
- 联网检查主剧单、首部剧详情、首集 MP4 文件头、备用目录前两页和详情。广告检查使用标记样例和模拟 HTTP 服务，覆盖推广条目、网址与重定向。未在实体手机上测试，也未对本版做在线整集解码实测。

## 工程改动

- 新增 `kotlin-tv/mobile` 模块并在 `settings.gradle.kts` 注册。手机与电视端共用 `:core` 的剧单、详情和单集视频读取。手机端只包含短剧观看流程。
- 通过 Gradle 同步上游 ArtworkLoader 和 ArtworkCache。共享的 ArtworkLoader 构造函数新增可选网络配置参数，默认保持电视端行为。手机端用该参数为封面加载增加推广过滤。
- PhoneActivity 管理页面、窗口安全区与旋转。Browse、Episodes、Cinema、PreferencesPage 使用原生控件。WatchEngine 持有同一个 Media3 播放器，负责音频焦点、暂停、授权、定时和续播。PhonePrefs 最多保存 100 部观看记录。
- 不接入开屏、横幅、弹窗、激励视频、广告 SDK、电视端启动统计、自动更新或遥控服务。过滤明确标记为广告或推广的条目，检查剧单、封面、视频的广告域名、路径、参数和 HTTP 重定向。播放只接受当前单集的 MP4 数据，不加载第三方 HLS 广告列表。
- 过滤规则不能识别所有未知推广形式，不能自动剪掉已压进正片的片头、口播、角标或剧情植入。若看到广告，请记录剧名、集数、出现时间和广告形式。
- 使用系统证书验证。网络安全配置仅对上游的三个旧 CDN 域名及其子域允许 HTTP，其他常规请求采用 HTTPS。使用网络和网络状态权限，不申请麦克风、相机、通讯录或定位权限。

## 在本地构建

使用 JDK 17、Android SDK Platform 36、Build Tools 35.0.0，设置 ANDROID_HOME 或在 kotlin-tv/local.properties 指定 sdk.dir。在 Zhichi 仓库根目录运行下列命令。Windows 将 ./gradlew 换成 gradlew.bat。

```sh
cd Hongguo/kotlin-tv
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

可选的界面回归检查使用 Robolectric 的 Android 14 环境。首次运行会下载测试用 Android 运行库。该测试检查四种窗口下的主要页面布局、字号、粗细、配色、分页和选集确认，另在暂停状态下重建播放控件并核对播放器实例、集数和进度。它不包含硬件解码或真实来电测试。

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
- normal 需要非计费 Wi-Fi，若出现流量确认提示，工具会停止测试。请使用竖屏、默认开启自动连播的干净测试设备，确保首页有两集以上的推荐剧。工具会点「查看剧集」并选播第一集，检查 TextureView 可用性，读取实际 Media3 音视频输出计数和播放位置，确认暂停位置和帧计数稳定至少 5 秒后转横屏，横屏布局出现后至少保留 7.5 秒以检查暂停位置是否稳定，再点继续并转回竖屏。等待仅在自动验收工具中生效。随后调用播放器定位到距片尾 8 秒处，等待真实片尾及自动连播，核对第二集是否有音视频输出再暂停。若要不跳转等待完整首集，将 normal 改成 full。仅复测片尾换集时，可用 end 跳过双向转屏步骤。仅复测双向转屏时，可用 rotate 在恢复播放和转回竖屏后结束。验收超时为 15 分钟。
- 验收工具会操作应用并改变测试设备上的本地观看进度。不应把 QA APK 发给普通使用者。不同 R8 或 Media3 版本可能改变内部名字及签名，需要一并核对映射。
