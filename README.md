# 智齿组合

**1.6.6 (28)** [双人性能日志](DIAGNOSTICS.md)支持按设备开关，默认开启，仅在双人同步中采样并上传。设置中可查看本次启动已确认写入的份数。

**1.6.5 (27)** 平板与手机一起看时，搭档可以双击浏览画面切换完整显示和铺满，放大后可拖动查看。XT 视频笔记在客机上自动展开视频区。通话按相机采集时间发送画面，浏览按屏幕刷新节拍采集。实际帧率和分辨率会随网络、温度和编解码能力变化。

**1.6.4 (26)** 新增 [XT](https://github.com/chinasoul/XT/releases/tag/v0.2.16) 一起看。在大厅或双人房点「XT 小红书」，可单独浏览，也能和朋友边通话边看笔记、视频或红果短剧。XT 的账号和使用须知独立于 BT，两台设备都需要更新。

**1.6.3 (25)** 修复《沙桶消消乐》结算页点商店无反应的问题。保留原有金币、道具和售出记录。BT 单独播放时使用播放器原音量，通话期间分别记住游戏、视频和通话音量。系统音量提示短暂盖住播放器时保留当前页面，系统听力保护照常生效。

**1.6.2 (24)** 新增《沙桶消消乐》，大厅共 8 款游戏。点「单人游玩」直接进关。点「创建观战房」与好友组队，进入游戏后点右上角的观战图标邀请好友。观战者可以和你通话，只有游玩端能点桶。双方都需要安装支持沙桶的版本。

沙桶使用仓库内的原版 Cocos Creator 3.8.8 资源。默认关卡的 100 组沙画和沙桶数据随包安装，可离线游玩。关卡进度在本机保存，未完成的沙粒布局不保留。可在「我的 → 存储空间」单独删除。原网页平台的广告、视频奖励和推荐入口不接入，离线时相关按钮会提示。保留 1.6.1 的小窗诊断功能。

构建时请保留根目录的 `沙桶消消乐.zip`，也可指定环境变量 `DUO_SAND_ZIP`。运行 `node tools/app-build.mjs` 会调用 `tools/sand.py` 校验 SHA-256 并打包离线资源。脚本只提取 game 下的资源，无需 Windows 启动器。应用的 Cocos 子页面只读取本地游戏资源。其动态脚本权限仅用于 Cocos 生成反序列化函数，页面禁用外部连接、摄像头和麦克风。

双端测试脚本支持 `--sand` 验证竖屏关卡、触摸、音效、菜单暂停、商店购买及重新打开后的存档，`--spectate --sand --calls` 验证在视频通话中观战。完整构建和回归环境见下文。

**1.6.1 (23) 真机验证**　BT 与视频通话同时运行时，两端自动升档错开 320 毫秒，其间继续发送当前画质的实时画面。小窗展开后，在通话设置查看最近 30 秒的小窗帧率、P95 和最长间隔。测试数据与限制见 [性能清单](PERFORMANCE.md)。

**1.6.0 (22)** 将双人观影、视频通话和 7 款游戏放在同一个房间里，支持 Android 8.0 及以上版本。项目使用 Node.js、Canvas、Web Audio 和 Android WebView，运行时无需网盘服务。仓库由原加速器项目中的 `duo-arcade/` 独立迁入，早期提交中的 `Source-commit` 可用于回查。

1.6.0 针对高刷新率的安卓设备优化 BT 浏览和视频通话并发。优先使用双路硬件编解码，取消滑动时小窗的固定限帧。720p 和 1080p 通话的目标均为每秒 30 帧。可在通话设置和 BT 状态条查看本机收发情况，实测边界见 [性能清单](PERFORMANCE.md)。

1.5.9 提高了平板共享文字清晰度，加入视频通话硬件编码协商和小窗直出，改进移植游戏客机响应和《僵尸危机 3》移动绘制。竞速、战机固定 60 Hz。双端均需使用本版，应用仅打包一套现代 Flash 运行核心，需支持 WebAssembly SIMD 的系统 WebView。个人页的「偏好设置 → 本机运行情况」可查看前台温度、主进程内存和放电功率估算。详见 [性能清单](PERFORMANCE.md)。

一起看支持 H.264 硬件编码，按两端显示、编解码、传输和通话状态调节，滚动目标最高 120 帧/秒。点状态条查看实际发送或绘制速率。视频通话可选自动、省流 360p、高清 720p 和超清 1080p。详见 [性能清单及测试边界](PERFORMANCE.md)。

1.5.7 把「一起看」放在首页。进房后，最上方可直接复制房间码，好友到齐后出现通话和准备操作。两端更新可使用独立浏览通道。视频、通话音量分开控制，各自保存在本机。详见 [一起看与通话](BT.md)。

1.5.6 修正《僵尸危机 3》练习和联机中的按键归属。内置 BT 增加作者投稿排序的兼容处理，并修复静止浏览页在断流后无法恢复、重新跟随时播放页提前关闭和客机退出后自动重开的问题。

五款移植游戏使用透明摇杆，触摸后中心固定，行程和自定义布局保持不变。《僵尸危机 3》加亮枪焰和子弹轨迹，保留原作射速、伤害与命中判定。飞机快速拖动时会继续预测本机位置，暂停重连后清除上一段操作的方向。

联机时两端都会测量延迟。双人移植游戏的客机遇到持续拥堵，会随按键状态通知房主降低画面码率。短暂丢帧后优先恢复完整画面，网络稳定再提高画质。通话、游戏各自限制积压的画面，给控制和语音留出带宽。弱网和设备发热仍会影响体验。

两台手机安装同一版 APK。房主选游戏并创建房间，把六位房间码发给好友。双方确认准备后开始。单人练习可离线运行，原作存档保存在游玩者或房主设备上，清除应用数据或卸载前请留意。房间码仅适合私下分享。

| 游戏 | 布局 | 玩法 |
| --- | --- | --- |
| 飞机大战 | 竖屏 | 拖动飞行，两架战机互相救援，八个空域与七轮三选一强化 |
| 僵尸危机 3 | 横屏 | 单人生存、双人合作或双人对决，射击、换枪和连杀升级 |
| 老爹汉堡店历险记 | 横屏 | 单人冒险，解救伙伴，切换角色和武器，可邀请好友观战 |
| 史莱姆实验室 | 横屏 | 单人闯关，跳跃、变形、躲避机关，可邀请好友观战 |
| 漂移竞速 | 横屏 | 在六条赛道上比拼漂移与氮气加速，可连跑三站杯赛 |
| 双刃战士 | 横屏 | 近身连击、跳跃和必杀技，合作闯过 12 关 |
| 坏蛋冰淇淋 | 横屏 | 造冰和破冰，躲开怪物，在 40 关中收集水果 |

本版安装包与房间服务已移除《星海双翼》《双人守塔》《城邦争霸》及其专属资源。本版要求双方同时更新，包含客机网络反馈功能。

《漂移竞速》《飞机大战》由服务器以 60 Hz 推进对局，客户端呈现本地操作反馈，丢失增量后请求完整快照。三款支持联机的 Flash 游戏由房主运行一份原作，客机发按键并接收画面和游戏声。两款单人游戏由玩家本机运行。观战只为一位房间好友开放。

## 单人也能一起玩

1. 在双人房点「单人游玩」，或直接从游戏详情开始单人练习。开始后点右上角的直播图标。
2. 如果还没房间，点「创建观战房」，把六位房间码私发给好友。好友进房后点「邀请观战」。邀请在 45 秒内有效，接受后才发送游戏画面和游戏声。
3. 观众点画面可收起或展开工具栏，能静音游戏、通话和退出观战。观众没有操作权。玩家可以结束直播并继续同一局。直播只采集游戏画布和对应音轨，不采集桌面或通话窗口。
4. 直播优先使用实时 VP8。横屏普通游戏最高 1280 × 720，竖屏战机最高 720 × 1000。Flash 直接采集原尺寸舞台。发生积压时降低码率，必要时请求关键帧或切换独立图帧。实际画质与延迟取决于 WebView 及双方网络。

传输策略参考 [scrcpy 的视频缓冲说明](https://github.com/Genymobile/scrcpy/blob/master/doc/video.md) 和 [Moonlight 对视频丢帧和恢复的处理](https://github.com/moonlight-stream/moonlight-common-c/blob/master/src/VideoDepacketizer.c)。游戏输入优先，画面过期就丢弃。接收端只保留当前直播的帧，断线重连需重新同意。

## 新游戏玩法与中文适配

- **飞机大战** 使用用户提供的 Unity 5.3 资源。旧 Web Player 无法直接在 Android WebView 中运行，因此沿用纸绘飞机、音效和部分原始参数，重写了战斗与触控。单指相对拖动，自动开火，左下角放炸弹。队友坠机时靠近救援。前七关击败首领后战斗暂停，双方分别从悬浮卡片选择强化，16 秒未选择会自动取第一张。12 种强化可叠至 3 层，持续到本局结束。可将追踪火箭与连锁闪击搭配，也能选择装甲、护盾和补给。
- **僵尸危机 3** 由房主选单人或双人模式和地图。练习时始终操作玩家 1。联机合作和对决中，房主操作玩家 1，客机操作玩家 2。原作单人地图只接收房主的操作。游戏会读取原作保存的常用改键，未改写原存档。摇杆决定瞄准方向，手枪点射，自动武器可长按，松开「上一武器」「下一武器」切换。没有弹药时会跳过。手雷松手投出，炸药再次点射击引爆。原作在线帮助链接不可用，玩法可从应用菜单打开。
- **老爹汉堡店历险记** 先点继续、开始，选择存档与角色，姓名可留空确认。左右移动，直上直下爬梯。奶酪黏住时反复点跳跃。下蹲可搬起物品，攻击投出。拥有技能的顾客在空中再按跳跃可以二段跳或滑翔，空中点下蹲可以重击。已处理开场分镜字幕、菜单、教程、任务和多种武器文字。建议保留原作默认按键。
- **史莱姆实验室** 摇杆只控制左右，点跳跃或按住压扁。压扁会消耗体型，撞墙前先吸收到满格再助跑。分裂后两个分身同步行动，须同时到出口。遇险自动复活，过关自动进入下一关。暂停和画质面板打开后点恢复。

三款新增 Flash 游戏使用原文件的本地副本。原商标、部分专名、内嵌美术字与按键图例可能保留英文。原作和素材的权利归各自权利人。源代码仓库不含新增的原游戏包和从中提取的素材。

## 调整操作

五款 Flash 游戏的详情页和局内菜单都有「按键布局」。左侧摇杆用 0% 到 100% 的调节档位。50% 是放大后的默认大小，0% 仍可操作。摇杆帽移动到约半径的七成，轻推仍可起步。拖动改变位置，再调节大小，试用后保存。每款游戏在本机分别记录布局，换设备后要重新调整。取消不修改已保存的位置。推荐左右手各自保留一块空白，避免遮挡原版菜单。

单人或双人房主可在左上角菜单打开「辅助键盘」。常用键包括方向、空格、确认和退格。数字页可用于原作支持的武器快捷键，字母页可补充原作选项，例如在《史莱姆实验室》按 S 打开设置。辅助键盘可以拖动和收起。只有原游戏当前界面支持的按键会生效。《老爹汉堡店历险记》按 P 会点击左下角原作菜单，继续时点画面内的按钮。

外接键盘可用方向键或 WASD 移动，常见按键可在游戏详情的玩法里查询。两人都能操作自己一侧的角色。为避免串键，客机的键盘操作只传本席的方向和动作，游戏暂停和选关交由房主。

## 管理本机空间

在「我的 → 存储空间」查看安装包内各游戏、共享引擎和音乐占用，另行查看图片缓存和本机游戏记录。已知记录可以逐项确认删除，包括下架游戏的旧记录和老爹游戏的各存档位。删档不可恢复。显示的本机存档占用按文本估算，安装包按压缩条目计算，均与 Android 系统总占用有区别。服务器联机记录、身份、收藏和未知键受保护。视频缓存请在 BT 内管理。不要通过清除应用数据释放缓存，以免失去身份和存档入口。

## 陪伴和个性化

在「我的足迹」看相伴时长、相聚天数、共同体验和最近的活动。双方在线并一起玩、一起看或通话时，每满一分钟各得 4 颗星光，同时进行只记一次。单人练习、独自看 BT、后台和单纯挂在房间里都不计相伴时长。单局结算保留游戏本身的分数，完成奖励与名次无关。升级时保留旧星光、徽章和已解锁的头像位置。

相伴记录在各自设备上累计，只按本地日期和活动类型记录时长。旧版没有记录的时间无法补算。点头像可以从 20 位原创伙伴中选择已解锁的角色，点「换个昵称」可试用与角色配套的名字，保存前不更改原名。

平板的大厅、好友房间、音乐阁及个人页跟随系统方向，横屏可用双栏。已按 12.1 英寸、3000 × 2120 及反向尺寸检查布局。游戏沿用各自的游玩方向，《双刃战士》用希腊纹饰填充较高屏幕的剩余区域，保留原画面比例和输入坐标。

## XT 一起看

1. 两人安装同一版应用，各自点「XT 小红书 → 单独打开 XT」。阅读原作者的使用须知，自行决定是否继续。需要登录时先单独操作。
2. 房主创建房间，分享房间码。可以先自己看，等搭档加入后从浮动菜单邀请，也可以两人到齐后点「XT 小红书 → 邀请并共享 XT」。只有搭档确认后才会开始共享。
3. 在房间或浮动菜单里发起语音或视频通话。房主可以直接滑动、选片、暂停和定位。搭档能看见公开的浏览内容和搜索结果。想临时停止时点「暂停共享」，需要恢复跟随时点「重新同步」。
4. 浏览时双击画面铺满，拖动查看被裁掉的区域，再次双击还原。通话小窗会尽量避开正文，仍可自行拖动。视频笔记在客机上默认收起评论栏，保留视频原比例。房主可以继续查看评论。
5. 打开视频后各自从平台获取内容。平台可能要求本机登录、地区或内容权限。客机无法打开时，请先结束共享，单独打开 XT 确认该账号能正常观看，再重新邀请。不会转发另一人的登录状态或播放地址。

XT 面向个人学习与设备测试。内置版本沿用平台硬件解码，关闭了外部调试广播、局域网服务、安装更新和额外解码插件下载。集成和验证细节见 [同步设计](BT.md)。

## BT 一起看

BT 0.9.45 的启动声明限定学习研究用途，并要求在安装后 24 小时内卸载。请先确认适用范围。含 BT 的版本使用独立的应用 ID `cn.twoplay.arcade.watch`，可与游戏版共存。两版存档互相独立，卸载此包会清除它自己的本地数据。项目未获得第三方程序的公开再分发许可。

单独打开与一起看共用作者页排序修复。未登录时如果平台只返回部分投稿，应用会提示排序范围。无法获取公开数据时可以稍后重试或登录。

1. 双方在同一版「智齿组合」打开「BT 一起看」，先各自点「单独打开 BT」，阅读原始启动声明并自行决定是否接受。需要登录时在这里完成，点左下角状态条退出 BT。
2. 房主创建房间，把房间码私下发给搭档。等待时可以点「先自己看」独自使用 BT。好友进房后仍然只有自己可见，点左下角状态条的「共享当前页并邀请」，好友同意后即可从当前页一起看。两人都在房间时也可以先开视频通话，收起小窗，再从房间邀请观影。
3. 搭档点「加入观影」后，房主的内置 BT 横屏打开。支持浏览、搜索、选择视频和切换分集。直接触摸 BT 界面即可，左下角状态条保留共享、通话和退出操作。
4. 点播时由房主播放、暂停、拖动或调整倍速。搭档点状态条可「重新同步」。任一方都能结束一起看并回到房间。保持应用在前台，掉线后需重新邀请。

### 一起看本机缓存

1. 两端分别在 BT 里为同一集、同一分 P 选择「缓存」，选择各自可用的画质和「存到 本机」，点「下载」，确认都出现在「已下载」。
2. 房主从「本地缓存」点「播放」。客机会核对本机已完成的同一内容，优先选择完整的高画质副本。房主从在线入口打开时仍按房主所选播放。
3. 看到「双端缓存」表示两端都识别到了本机副本。只有一端有缓存时，另一端仍需通过自己的账号在线播放。不会向对方发送缓存文件、登录凭据、文件名或本机路径。一起看和通话仍需联网。

### 共享哪些内容

- 浏览时，房主的推荐、动态、收藏、搜索词和选片结果可能会显示给搭档。使用「暂停共享」可临时停发。账号页、历史、设置、登录提示和未识别页面有自动遮挡，无法保证识别每个含有个人信息的弹窗。请在分享前完成敏感操作。
- 应用只绘制允许的 BT 原生内容视图，排除悬浮通话控件。服务端仅对已同意的两席中继，不把浏览画面或片号写入存档。客户端使用加密连接，房间服务可以读取中继数据。
- 两端各自使用本机的 BT 登录状态与平台权限。房间传递公开的片号、分集号和播放状态。无法播放时请检查双方的网络、地区和账号权限。课程、WebDAV、任意外链和广告不参与同步。直播会跟随进入同一房间。双方的直播流都提供有效节目时间时，客机可小幅调速，缓冲不足时不加速。直播进度仍可能相差数秒。
- BT 0.9.45 的电视端交互可能与普通手机播放器不同。投屏接收、局域网插件服务、安装更新及后台播放不属于本次集成功能。请勿直接用其他版本替换原始输入文件。

### 延迟和带宽

浏览时只传操作坐标容易点开不同视频，因为两人的推荐和排序会变化。为保留房主视角，滚动时采用有上限的 JPEG 画面，重复画面在收到确认后省略，遇到拥塞降分辨率并丢弃过时画面。进入播放页后停止上传预览图，两端分别从平台或各自的本机缓存取流。视频通话仍消耗独立带宽。

两端通过房间服务的时钟对齐进度。客户端优先采用近期往返时间较低的样本，估算播放状态到达时的进度。进度差小时逐步调整客机速率，拖动、暂停或缓冲后偏差较大时重新定位。相同的房间协议兼容旧版游戏，但一起看需要双方都升级。

[播放器适配与延迟测试](BT.md) 记录了播放事件、直播校时的适用条件和仿真数据。

参考 [BT](https://github.com/chinasoul/BT)、[星靛同屏](https://www.niknight.cn/)、[Syncplay](https://github.com/Syncplay/syncplay)、[VideoTogether](https://github.com/VideoTogether/VideoTogether) 和 [LiveKit](https://github.com/livekit/livekit)。本项目仅包含适配器和自用构建工具，不包含第三方 BT 安装包、反编译源码或用户的登录信息。第三方程序和平台内容的权利归各自权利人，分发前请取得相应许可。


## 语音和视频通话

两人都安装 1.6.0 并加入同一房间后，在房间或对局菜单点「语音与视频」，再选「语音通话」或「视频通话」。收到视频邀请时可以只用语音接听，也可以拒绝。邀请约 45 秒后超时。单人练习没有通话入口。

- 通话时常用的四个操作为麦克风、视频、设置和挂断。点「设置」可以翻转镜头、关闭对方声音、选择发送画质或分别调节游戏和通话音量。收起后可拖动小窗，轻点展开。选游戏、换游戏或再来一局时可以继续聊。切到后台、退出房间或掉线会结束通话，重连后需重新邀请。
- 「通话音量」和「游戏音量」可以分别拖动调整。一起看时，后者显示为「视频音量」，控制内置 BT 的点播和直播播放器。通话期间机身音量键优先调整本地媒体，通话结束后交还系统。听不清队友时，可先调低游戏音量。调整自己听到的音量不会改变对方的播放音量，若要停止向对方传送语音，请点「静音」。
- 「发送画质」设置本机发送上限。自动档从较低负载开始，条件允许时可升至 1080p。也可选 360p、720p 或 1080p。拥塞时自动降低，中间的 180p、540p 由控制器使用。实际画质取决于摄像头、编解码器、接收端与网络条件。
- 只有主动发起或接听时才请求麦克风，选择视频或在通话中开启视频时才请求摄像头。来电页面不会自行开启设备。拒绝权限仍可玩游戏，禁用相机后可改用语音。永久拒绝后可在 Android 应用权限设置中重新开启。
- 安卓端的 `MainActivity.java` 和 `CallMedia.java` 只处理当前前台、本地应用页面的采集请求，分别检查用户操作和系统授权。通话使用系统通信音频模式，结束时释放采集并恢复音频设置。清单中的 `MODIFY_AUDIO_SETTINGS` 用于选择音频路由。游戏无需麦克风或摄像头硬件，Flash 子页面禁止录音和使用相机。

### 通话如何传输

`web/calls/phone.js` 管理通话、媒体轨道和连接，`view.js` 与 `phone.css` 负责界面，`relay.js` 处理中继编解码。客户端通过房间连接声明 `call: 1`。`server/network.mjs` 和 `server/hub.mjs` 负责连接、邀请和信令，按房间、两席连接和通话 ID 校验转发，接听前不转发媒体。

1. 优先尝试 WebRTC 设备直连。未配置第三方 STUN 或 TURN 服务。同一局域网更容易直连，网络隔离或跨运营商时可能需要中继。
2. 直连失败后，自动改用现有游戏服务器的 WSS 连接。客户端优先请求 H.264 硬编和 Opus，支持 VP8、JPEG 和单声道 PCM 作为后备。中继分别限制视频和语音流量，拥塞时先丢视频帧。通话设置会显示「设备直连」或「服务器中继」。
3. 生产环境的游戏服务器只需开放 TCP 443。中继的两段连接各自使用 TLS 加密，服务器可读取转发内容，服务端代码不会把通话媒体写入存档。请只邀请信任的人。

## 冰淇淋的四向移动

从 1.4.2 起，角色静止且可移动时，首次读到方向就能起步。原先需要连续三次采样，30 帧每秒时两次额外等待约为 67 毫秒。每格仍走 6 帧，碰撞和施法时间不变。两位玩家独立处理方向，换向会立即释放旧方向。按键同时到达时优先原地施法。单人和联机房主都在本机运行游戏，客机需要房主也升级才能使用新的起步判定。

## 跨网操作延迟

1.6.0 使用第 2 版握手，两台设备均需更新。优先让到服务器往返时间短且上行稳定的一方建房。游戏中显示的毫秒数仅为本机到房间服务器的往返时间。客机按键要先经服务器到达房主，再由房主执行、编码，经过服务器回到客机解码显示。因此一次可见反馈的网络部分约等于两端的往返时间之和，还要加上逻辑帧、编码、排队和绘制时间。

联机游戏和观战中，客户端约每半秒测一次往返时间。基准取最近 7 次样本的最低值与缓慢上调的历史低值中较小者。单次增加超过 85 毫秒或连续两次增加超过 40 毫秒时，进入至少 8 秒的拥堵保护期。双人街机的客机用按键包中可选的 `slow: 1` 把压力通知房主，房主暂时把游戏画面目标降至 620 kbps。每 750 毫秒更新一次按键状态，即使没有新操作也能反馈压力。旧客户端会忽略新增字段。

游戏和观战时，视频通话的自动画质起步上限为 360p，稳定 8 秒后允许逐步升至 720p。操作延迟或通话承压时恢复保守档。手动选择的最高档为 1080p。网络拥堵时会暂时降低画质，恢复后再逐级提高。中继通话在缺少解码参考帧时可用 `mode` 发送 `requestKey`，接收端也可用 `slow` 通知发端临时降档。两种信号均经过限频处理。

运行 `python3 tests/stream-delay.py` 可复现旧版两款街机的对照估算。测试只保存了合成摄像头、语音的相对时间与字节数，以及两款游戏第一关采样帧按相同节奏重新编码后的字节数。每种场景取 8 个探测起始时间，每次模拟 1600 次按键。模型假设游戏和编码可以维持 30 帧，编码耗时 5 毫秒，解码 4 毫秒，显示 60 Hz，语音和视频经过服务器中继。模型按消息先后顺序计算上行和下行队列，近似处理切换码率时的关键帧与摄像头降档，未模拟丢包重传、基站切换、手机过热或操作系统调度。请勿将结果视为两台真机的延迟保证。

## 双人街机

《双刃战士》和《坏蛋冰淇淋》由房主的 Android WebView 使用包内的 Ruffle 0.8.0 运行。请更新系统 WebView，确保支持 WebAssembly 和 WebGL 2。模拟器冷启动前 20 秒的客户端无消息超时为 6.5 秒，之后恢复至 4.1 秒，实际断开连接仍即时处理。两款游戏均采用横屏全屏布局，中央保留完整原始比例，左右空间容纳摇杆和动作键。背景延伸至屏幕边缘，按钮按刘海、挖孔和系统手势区域调整。其余游戏沿用各自布局。

片头后会尝试自动选择人数。若停在菜单，可按以下步骤进入。房主是一号，搭档是二号，单人练习使用原作的单人模式。

- **双刃战士** 共 12 关，分为森林、神殿和冥界三篇。房主点「开始游戏」，双方依次点攻击加入，房主再点右下角「开始游戏」并在地图选关。摇杆控制前后和纵深移动，靠近并面向敌人点攻击，蓄满后按必杀。遇到对白点攻击继续。
- **坏蛋冰淇淋** 共 40 关。房主依次点「点此开吃」「开始游戏」「双人」。双方在左右两列选择不同口味，房主点关卡数字进入。轻点方向走一格，按住连续移动，松手走完当前格。静止时同时按方向和造冰键，可原地朝该方向造冰或击碎整排冰墙，收齐各批水果即可过关，时间影响额外奖励。两人可以同时点不同口味。弹窗的默认操作可用时，房主的造冰键变为继续、重试或下一关，搭档看到等待提示。

两款游戏的菜单、教学与关卡提示已做简体中文适配。《双刃战士》还翻译了 12 关的 142 处对白和 5 条动态消息。原作标识、专名和部分图像可能仍有外文。计分、通关及重玩由原作处理，不计入合集胜场。房主应保持应用在前台，进程被关闭后无法恢复关卡中的即时状态。

### 双刃战士的手机操作

- 左手在屏幕左侧的摇杆区按下并滑动，落指处就是摇杆中心。无论拉多远，手指离开前中心保持不变。松手回到待机位置，下次落指再定位。点击地图仍能选关。
- 在游戏详情或局内菜单点「按键布局」，拖动摇杆调整待机位置。攻击、跳跃、必杀可分别移动。选中控件后，摇杆默认 50%，其余按键可通过滑杆、加减键或双指捏合在 60% 至 160% 间等比缩放，实际可用范围受屏幕空间与相邻按键限制。点「试手感」确认，再保存到本机。联机打开菜单时对局仍继续。
- 变成金像或石像时，原必杀键临时变为「长按挣脱」。按住让该角色交替输入左右，恢复后自动停止，不会自动发动必杀。也可左、右交替拨动，从左开始四个来回。也可以交替点攻击和跳跃。已生效的挣脱动作不会随时间倒退，但仍要尽快脱身以免生命耗尽。靠近可搬的雕像点攻击拾起，再点一次投掷。
- 「神话小记」里有七则短文，讲述迈达斯、塔洛斯等角色和《奥德赛》里的独眼巨人故事。可在详情或局内菜单阅读。

两位玩家近战时，与敌人站位稍有错开也能命中。纵深指双方在地面上前后错开的距离，须小于下表阈值。原攻击区未碰到敌人时，额外检查武器前方一小段距离，攻击区的上、下边缘也各留出 2 个单位的余量。数值均为游戏内部坐标单位。

| 武器 | 原纵深阈值 | 新纵深阈值 | 前方余量 |
| --- | ---: | ---: | ---: |
| 徒手 | 9 | 10 | 2 |
| 三叉戟 | 10 | 11 | 3 |
| 剑 | 10 | 12 | 4 |
| 斧 | 10 | 13 | 5 |
| 木槌 | 20 | 22 | 5 |
| 狮头锤 | 20 | 24 | 6 |
| 弓、鸡 | 10 | 10 | 0 |

弓和鸡不增加任何余量。新判定只用于玩家对敌人的普通近战，仍需满足原来的攻击时机和朝向。远程投射物、特殊攻击、队友互击和敌人攻击保持原判定。

### 街机联机与延迟

《坏蛋冰淇淋》缓存 20 种水果姿态，减少 GPU 回读。WebGL 提交后尽早把新画面送至编码器，不在高刷新屏重复复制同一帧。开启通话时降低游戏目标码率，拥塞期间进一步降至约 620 kbps。部分设备可申请同分辨率的 90 或 120 Hz 显示模式，最终由系统决定。原作逻辑时钟不变。软件渲染的独立关卡采样中，约 3.8 秒内 VP8 编码输出从 26 帧增至 102 帧。这是本地画面处理测试，未测量天玑手机、蜂窝网络或实际触控到显示的延迟。


两端共用房主运行的同一个游戏实例。街机同步只发送游戏画布、游戏音轨和操作，不采集手机屏幕或其他应用。可选通话独立传输。房间服务器仅在当前回合的两席之间转发街机内容，帧数据不写入存档。

- 双方握手声明 `flash: 1`。房主在原有状态快照的本席字段发送 256 加上对方的受困状态或弹窗标志。客机在双刃中使用 128 位表示按住挣脱，只有房主确认该席位正在受困时才会执行，抬手、暂停、角色恢复或离开关卡后停止。按下、松开与组合键直接发送，服务器不会合并同一帧内的按键。切到后台或掉线时释放输入。搭档重连后请求关键帧。
- 支持 WebCodecs 时优先使用低延迟 VP8，按游戏切换 30、50 或 60 帧/秒上限，解码失败时退回 JPEG。音频使用单声道 PCM，关闭一端游戏声音不会修改另一端音轨。通话或网络受压时会降低游戏画面上行码率，积压时优先跳过待发送画面，减少操作排队。
- 手柄上的数字显示本机到房间服务器的往返时间。搭档看到操作结果还需经过服务器转发、房主运行游戏、编码与回传，实际操作延时通常更长。建议由上行网络稳定、设备性能较好的玩家建房。

## 开发和回归

以下命令从 Zhichi 仓库根目录用 Bash 运行，推荐 Linux x86_64、Node.js 22 或更高版本、Python 3.11 及以上版本。

### 本地协议和游戏测试

这些测试自行创建本机连接或在内存中运行，无需 APK、游戏服务器证书、相机或麦克风。若之前构建过旧版，可先把旧的 `lab/leanweb/` 和 `lab/configured/lab/assets/` 移到备份位置。打包工具会检查目录中的每个文件，旧游戏资源会让清单校验失败。保留 `lab/configured/android/private/` 中的签名材料。

```bash
npm ci
node tools/registry.mjs --release
node tests/calls.mjs
node tests/companion.mjs
node tests/stream-priority.mjs
node tests/ice-input.mjs
node tests/blade-input.mjs
python3 tests/stream-delay.py
node tests/flash-room.mjs
node tests/rooms.mjs
node tests/air.mjs
node tests/flash-keyboard.mjs
node tests/flash-aux.mjs
node tests/flash-special.mjs
node tests/flash-travel.mjs
node tests/ice-flavour.mjs
node tests/blade-utility.mjs
node tests/ice-layout.mjs
node tests/cabinet-custom.mjs
node tests/wire.mjs
```

`calls.mjs` 覆盖接听授权、信令、通话隔离、限流、换局和断线。`flash-room.mjs` 验证两款街机的输入、媒体转发和重连。其余测试检查旧版下架提示、战机八关、按键布局、外接键盘和增量快照。

### 双端通话测试

准备 `/usr/bin/chromium`、Python 的 `venv` 模块和下列依赖。Debian 可安装 `chromium`、`python3-venv`、`fonts-noto-cjk` 和 `unzip`。浏览器测试使用模拟摄像头和麦克风。

```bash
python3 -m venv lab/venv
lab/venv/bin/python -m pip install 'Pillow>=10' 'playwright>=1.48' 'websockets>=13'
```

在三个终端中分别运行以下命令。前两个终端保持运行。

1. 启动本机房间服务 `env -u CREDENTIALS_DIRECTORY -u STATE_DIRECTORY node server/main.mjs`。
2. 启动源码页面 `python3 -m http.server 4315 --bind 127.0.0.1 --directory web`。
3. 运行 `lab/venv/bin/python tests/call-flow.py`。脚本分别测试直连和强制中继，检查拒接、音视频接听、画质、换游戏和挂断后的设备释放。截图写入 `inspections/`。

浏览器也可用两个独立的配置文件访问 `http://127.0.0.1:4315/`。本机对局使用 `ws://127.0.0.1:4316/v1/play`。源码页面带有调试接口，不能发布到公网。通话测试依赖该接口，不能把源码页面换成打包后的页面。

### 准备四款新游戏

安装 Pillow、Noto CJK 字体和 Playwright，并确保系统可执行 /usr/bin/chromium。将自己的四款游戏压缩包保存在仓库外，先运行下列命令，再生成测试页或配置发布构建。校验原包后只读取三份 SWF 和一份 Unity 资源，不运行其中的启动器。

```bash
source lab/venv/bin/activate
python3 -m pip install fonttools Pillow UnityPy==1.25.4 fmod_toolkit==0.1.3 archspec
python3 tools/extra.py "/path/to/四个小游戏合集_含播放器与说明.zip"
```

可加 `--gallery /path/to/screens` 指定本机预览图目录。文件按 air、box、papa、slime 命名，每款从 0 到 2，如 air-0.webp。缺省生成标题图。脚本将运行所需的资源放在本地忽略目录。请勿提交原始文件或私有构建产物。

### 双人街机中文化

构建时，`tools/flash-assets.mjs` 从本目录读取 `双刃战士_离线启动包_Windows.zip` 和 `坏蛋冰淇淋_44369.swf`，也可用 `DUO_SWF_ROOT` 指定两份原文件所在目录。脚本校验 SHA-256，只从压缩包中读取 `Double_Edged_Offline/game.swf`，不会运行或打包 Windows 启动器。较早的 `双刃战士_14941.swf` 缺少外部关卡，不用于构建。中文化只处理副本。

| 工具 | 处理内容 | 额外依赖 |
| --- | --- | --- |
| `tools/zh/blade/build.py` | 按 `lines.py` 写入对白和动态提示，嵌入 `DuoSpeechSC.font3` | 使用随库字形子集，常规构建只需 Python 标准库 |
| `tools/zh/bladeui/build.py` | 接着替换菜单、教学、按钮、暂停和结算文字 | Pillow、Noto Sans CJK Bold、Noto Serif CJK Bold |
| `tools/zh/blademobile/build.py` | 保留交替挣脱进度 | Python 标准库 |
| `tools/zh/bladehit/build.py` | 按武器调整两位玩家对敌近战的纵深和擦边命中范围 | Python 标准库 |
| `tools/zh/blademobile/statues/build.py` | 按输入席位通知金身、石化与解除状态，处理死亡时已移除的雕像 | Python 标准库 |
| `tools/zh/ice/popup/build.py` | 在弹窗可接受确认键时通知触控界面，限制长按只暂停一次 | Python 标准库 |
| `tools/zh/ice/build.py` | 替换动态文字、位图字形和固定教学标签，调整四向起步判定 | Pillow、Noto Sans CJK Bold |

默认字体目录为 `/usr/share/fonts/opentype/noto/`。可用 `BLADE_SANS`、`BLADE_SERIF`、`ICE_FONT` 分别指定字体文件，默认文件为 `NotoSansCJK-Bold.ttc`、`NotoSerifCJK-Bold.ttc`、`NotoSansCJK-Bold.ttc`。仅当修改对白需要添加字形时，才需安装 `fonttools` 并运行 `python3 tools/zh/blade/font.py /usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc`。字体许可在 `tools/zh/blade/OFL.txt`。

以下命令在已安装依赖的终端中构建包含五款中文街机的测试页面，跳过预渲染曲库。保留本机 4316 房间服务，通过 `http://127.0.0.1:4317/` 试玩。

```bash
source lab/venv/bin/activate
node tools/app-build.mjs --lean --lab
python3 -m http.server 4317 --bind 127.0.0.1 --directory lab/leanweb
```

如需单独检查中文化，激活同一虚拟环境后运行以下命令。各项校验分别核对对白、关卡、菜单和弹窗逻辑。冰淇淋脚本在构建过程中检查源文件和替换内容。

```bash
mkdir -p lab/zh-check
unzip -p 双刃战士_离线启动包_Windows.zip Double_Edged_Offline/game.swf > lab/zh-check/original.swf
python3 tools/zh/blade/build.py lab/zh-check/original.swf lab/zh-check/story.swf
python3 tools/zh/blade/verify.py lab/zh-check/original.swf lab/zh-check/story.swf
python3 tools/zh/bladeui/build.py lab/zh-check/story.swf lab/zh-check/blade.swf
python3 tools/zh/bladeui/verify.py lab/zh-check/story.swf lab/zh-check/blade.swf
python3 tests/blade-reach.py lab/zh-check/blade.swf
python3 tools/zh/blademobile/build.py lab/zh-check/blade.swf lab/zh-check/mobile.swf
python3 tools/zh/bladehit/build.py lab/zh-check/mobile.swf lab/zh-check/reach.swf
python3 tools/zh/blademobile/statues/build.py lab/zh-check/reach.swf lab/zh-check/statue.swf
python3 tools/zh/ice/build.py 坏蛋冰淇淋_44369.swf lab/zh-check/ice.swf
python3 tools/zh/ice/popup/verify.py lab/zh-check/ice.swf
python3 tools/zh/ice/popup/build.py lab/zh-check/ice.swf lab/zh-check/popup.swf
python3 tests/ice-guards.py
```

五款街机运行时从安装包内加载 SWF 和 Ruffle。原作内容的权利归各自权利人。Ruffle 的许可证仅适用于播放器，另行传播游戏前请确认授权。

## 高音质曲库

本版大厅和音乐阁提供原创《旷野组曲》6 首，约 9 分 33 秒，保留旧大厅收藏对应的曲目序号。完整 APK 构建前需先生成这些曲目，请准备 curl 和支持 libvorbis 的 FFmpeg。每个场景的主题、和弦、节奏与配器在 `tools/music/` 中。构建工具会对照上游清单校验所需 WAV 采样。渲染文件不入库。

```bash
source lab/venv/bin/activate
python3 -m pip install numpy scipy
python3 tools/samples.py
python3 tools/music/music.py all
python3 tools/music/index.py
```

管弦乐采样与 SFZ 映射来自 [Versilian Studios 的 VSCO 2 Community Edition](https://versilian-studios.com/vsco-community/)，采用 CC0。采样下载自该项目 [1.1.0](https://github.com/sgossner/VSCO-2-CE/tree/1.1.0)。本项目的插画和头像使用生成式图像工具及矢量绘制，游戏中的运动、碰撞和状态由代码驱动。

## 配置与打包

自行部署时需要已配置 TLS 的游戏主机、匹配主机名的服务端证书以及对应的公开 CA 证书。示例脚本不会上传密钥。生产客户端只加载包内页面，游戏和通话信令连接指定 WSS 主机。接通后，通话媒体也可能在两台设备之间直连。请使用近期版本的 Android System WebView。

准备 JDK 17、OpenSSL、zip、unzip 和 curl。完成前述依赖与曲库准备后，将命令中的 `YOUR_HOST` 和 `/path/to/public-ca.pem` 换成自己的主机名和公开 CA 路径。配置脚本要求两份街机源文件位于本目录。

```bash
source lab/venv/bin/activate
(cd tools && bash fetch-sdk.sh)
curl -fL https://repo.maven.apache.org/maven2/org/eclipse/jdt/ecj/3.41.0/ecj-3.41.0.jar -o tools/ecj.jar
python3 tools/service.py YOUR_HOST /path/to/public-ca.pem
cd lab/configured
mkdir -p lab release
bash tools/android-shell.sh --self-test
node tools/registry.mjs --release
node tools/app-build.mjs
# BT_APK 指向使用者自行提供的官方 BT v0.9.45 universal.apk
# XT_APK 使用官方 xhsTV_v0.2.16.apk，JADX_JAR 使用 jadx 1.5.7 压缩包内的 lib/jadx-1.5.7-all.jar
bash tools/bt-shell.sh "$PWD/lab/assets" "$BT_APK" "$XT_APK" "$JADX_JAR"
bash tools/sign.sh release/DuoPlay.apk lab/bt-shell.apk
source tools/emu.env
python3 -B tests/bt-player-abi.py release/DuoPlay.apk
node tests/browse-viewport.mjs
python3 -B tests/bt-avc.py
python3 -B tests/xt-urls.py release/DuoPlay.apk
python3 -B tests/xt-player.py release/DuoPlay.apk
python3 -B tests/xt-privacy.py release/DuoPlay.apk
python3 -B tests/bt-dash.py
python3 -B tests/bt-cache.py
node tools/server-build.mjs
```

`tools/service.py` 复制限定目录到 `lab/configured/` 并替换占位主机名。首次签名会在该目录下的 `android/private/` 生成独立密钥和随机密码。请妥善离线备份密钥，后续更新需要使用同一密钥。此目录和部署凭据均不进版本库。

按 `lab/host/pack.json` 的清单将本次构建的 `.cjs` 模块一起安装到游戏服务器，避免混入旧版游戏文件。生产进程读取 `CREDENTIALS_DIRECTORY` 下的 `server.pem` 和 `server.key`，使用 `STATE_DIRECTORY` 保存游戏进度。可参考 `deploy/duo-arcade.service` 配置 systemd，按实际环境修改 Node 路径、工作目录及证书位置。健康检查路径为 `/v1/health`，同一服务的 `/v1/play` 接收加密 WebSocket。生产版只接受本应用 WebView 的来源标识，该检查无法代替账号认证。

构建后留在 `lab/configured/`，保持虚拟环境激活，并确保本机 4316 房间服务仍在运行。默认测试覆盖 5 款双人游戏的联机流程和 7 款游戏的单人模式。脚本从 APK 读取资源，按 WebView 的内容安全策略在 Chromium 中运行，连接转到本机测试服务。

```bash
mkdir -p inspections
APK=release/DuoPlay.apk python3 tests/apk-flow.py
APK=release/DuoPlay.apk python3 tests/apk-flow.py --calls
APK=release/DuoPlay.apk python3 tests/apk-flow.py --calls --ice
APK=release/DuoPlay.apk python3 tests/apk-flow.py --calls --box
APK=release/DuoPlay.apk python3 tests/apk-flow.py --blade-controls
APK=release/DuoPlay.apk python3 tests/apk-flow.py --flash-controls
APK=release/DuoPlay.apk python3 tests/apk-flow.py --calls --cinema
APK=release/DuoPlay.apk python3 tests/apk-flow.py --storage
APK=release/DuoPlay.apk python3 tests/apk-flow.py --private-live
APK=release/DuoPlay.apk python3 tests/apk-flow.py --spectate --calls
node tests/air.mjs
node tests/cabinet.mjs
node tests/spectate.mjs
node tests/ice-stream.mjs
node tests/board-present.mjs
node tests/game-flow.mjs
node tests/call-flow.mjs
node tests/camera-hardware.mjs
node tests/rtc-hardware.mjs
node tests/browse-hardware.mjs
node tests/motion.mjs
node tests/drift.mjs
python3 -B tools/zh/box/verify.py lab/extra/box.swf lab/assets/flash/box.swf
node tests/cinema-room.mjs
node tests/cinema-sync.mjs
node tests/browse-video.mjs
```

只排查双人街机时可用 `APK=release/DuoPlay.apk python3 tests/apk-flow.py blade ice`。

观影浏览器回归通过模拟原生接口提供图像和播放采样，使用真实双客户端和测试房间服务。同步算法测试使用模拟网络和播放器，数值不代表实机延迟。浏览器回归无法验证 Android 系统授权弹窗、真实音频路由、异形屏手势避让或跨网时延。这些项目需用两台实际设备检查。
