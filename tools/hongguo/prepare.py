"""Apply a small, reviewed integration delta to the exact upstream checkout (GPLv3)."""
from pathlib import Path
import re
here=Path(__file__).resolve().parent
src=Path('app/src/main/kotlin/com/hongguotv/nativeapp')
def edit(file,a,b):
    s=file.read_text()
    assert s.count(a)==1,a
    file.write_text(s.replace(a,b))
def replace_body(file,signature,new):
    s=file.read_text()
    start=s.index(signature)+len(signature)
    end=s.index('\n    }',start)
    file.write_text(s[:start]+'\n        '+new+s[end:])
app=Path('app/build.gradle.kts')
edit(app,'signingConfig = signingConfigs.getByName("delivery");','signingConfig = null;')
edit(app,'minSdk = 21','minSdk = 26')
with open('app/proguard-rules.pro','a') as f:
    f.write("""
-keep class com.hongguotv.nativeapp.MainActivity {
    public <init>();
    public *** duo*(...);
}
-keep class androidx.media3.ui.PlayerView { public <init>(...); }
""")
m=src/'MainActivity.kt'
edit(m,'class MainActivity: Activity() {','class MainActivity: Activity() {\n'+(here/'bridge.kt').read_text())
for line in ['AppProxy.install(base)','CrashLogger.install(applicationContext)','CrashLogger.checkStaleStage(applicationContext)','InstallStatsPing.startOnce(applicationContext)','setTaskDescription(ActivityManager.TaskDescription(appLabel))','if(killOnDestroy) android.os.Process.killProcess(android.os.Process.myPid())']:
    edit(m,'        '+line+'\n','')
edit(m,'profileUpdater=PlaybackProfileUpdater(this).apply { loadCached(); refreshIfDue() }','profileUpdater=PlaybackProfileUpdater(this)')
for fn in ['autoStartRemote()', 'startXiaoAi()', 'installQuickApk(apk: java.io.File)']:
    replace_body(m,'private fun '+fn+' {','return')
replace_body(m,'private fun showProxyDialog(anchor: View) {','tvTools.info("网络代理","请在系统网络设置中配置代理。",anchor)')
edit(m,'remoteTool=remoteEntryButton()','remoteTool=remoteEntryButton()\n        remoteTool.visibility=View.GONE')
edit(m,'p.playWhenReady=foreground && requestedAutoplay && !pausedForLifecycle && episodePanel==null','p.volume=duoLevel\n            p.playWhenReady=foreground && requestedAutoplay && !pausedForLifecycle && episodePanel==null')
edit(m,'val target=if(cloudResume!=null) {','''if(cloudResume!=null && duoOpening==series.id && !result.episodes.contains(cloudResume.episodeId)){
                releaseFreeze()
                showDetail(false)
            } else {
            val target=if(cloudResume!=null) {''')
edit(m,'} else showDetail(false)\n        }\n        android.util.Log.i("HongguoTV","Detail open','} else showDetail(false)\n            }\n        }\n        android.util.Log.i("HongguoTV","Detail open')
(src/'AppUpdater.kt').write_text("""// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.nativeapp
import android.app.Activity
import android.view.View
internal fun displayVersion():String=BuildConfig.VERSION_NAME.substringBefore('+')
class AppUpdater(private val activity:Activity, idle:()->Boolean, onRow:(String)->Unit={}) {
    val showing=false
    val rowText="红果 TV · "+displayVersion()+" · 随智齿组合更新"
    fun resume(){}
    fun pause(){}
    fun interrupt(){}
    fun destroy(){}
    fun show(from:View?) {android.widget.Toast.makeText(activity,rowText,android.widget.Toast.LENGTH_SHORT).show()}
    fun checkNow(from:View?)=show(from)
}
""")
manifest=Path('app/src/main/AndroidManifest.xml')
manifest.write_text(re.sub(r'    <provider .*?</provider>', '', re.sub(r' *<uses-permission android:name="android.permission.(?:REQUEST_INSTALL_PACKAGES|WRITE_EXTERNAL_STORAGE|READ_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)".*?/>','',manifest.read_text()),flags=re.S).replace('android:exported="true"','android:exported="false"'))
core=Path('core/src/main/kotlin/com/hongguotv/core')
(core/'ZhichiCdn.kt').write_text("""// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.core
fun zhichiCdn(raw:String):String {
    if(!raw.startsWith("http://",true)) return raw
    val uri=runCatching { java.net.URI(raw) }.getOrNull() ?: return raw
    val host=uri.host?.lowercase(java.util.Locale.ROOT) ?: return raw
    if(uri.rawUserInfo!=null || uri.port!=-1) return raw
    return if(listOf("douyinvod.com","byteicdn.com","byteimg.com","byteimg.net","pstatp.com","snssdk.com").any { host==it||host.endsWith("."+it) })
        "https"+raw.substring(4) else raw
}
""")
edit(core/'RemoteVideo.kt','.url(info.url)','.url(zhichiCdn(info.url))')
for arg in ('url','job.key.url'):
    edit(src/'ArtworkLoader.kt','.url('+arg+')','.url(com.hongguotv.core.zhichiCdn('+arg+'))')

# TV uses the first contact to focus an unfocused button. Phone and tablet
# users expect ACTION_UP to click. Preserve keyboard/D-pad navigation.
edit(src/'TvDialog.kt','isFocusableInTouchMode = true','isFocusable = true; isFocusableInTouchMode = false')
for screen in ('TvComponents','EpisodePanel','HomeScreen','MainActivity','ThirdSourceScreen'):
    f=src/(screen+'.kt')
    s=f.read_text()
    # Only clickable controls. Leave focusable scroll containers alone.
    f.write_text(re.sub(r'isFocusableInTouchMode\s*=\s*true(?=;\s*isClickable\s*=\s*true)', 'isFocusableInTouchMode=false',s))
