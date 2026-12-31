#!/usr/bin/env bash
# Only a disposable GitHub-hosted emulator and a throwaway local signature.
set -euo pipefail
umask 077
[[ "${GITHUB_ACTIONS:-}" == true && "${RUNNER_ENVIRONMENT:-}" == github-hosted ]]
[[ "$GITHUB_REPOSITORY" == Morandi-official/Zhichi && "$GITHUB_REF" == refs/heads/main ]]
[[ "$GITHUB_REPOSITORY_ID" == 1505056345 && "$GITHUB_ACTOR_ID" == 204281968 ]]
[[ "$GITHUB_ACTOR" == Morandi-official && "$GITHUB_TRIGGERING_ACTOR" == Morandi-official ]]
[[ "$GITHUB_EVENT_NAME" == workflow_dispatch && "$PWD" == "$GITHUB_WORKSPACE" ]]
base="$RUNNER_TEMP"
ci="$GITHUB_WORKSPACE/ci"
export PROFILE_UPGRADE_ONLY=1 AVD_SCREEN=normal
# Keep main's reviewed cold boot, scratch signing and idle checks. Stop at
# the first provisioning step so neither APK can start with radios enabled.
python3 -IB - "$ci/sand-avd.sh" "$base" <<'PY'
from pathlib import Path
import sys
src=Path(sys.argv[1]).read_text()
target=Path(sys.argv[2])/'reader-boot.sh'
cut='\nPYCPU\n'
assert src.count(cut)==1
boot=src.split(cut)[0]+cut
for flag in ('install_image 35\n', 'emulator -avd sand-avd ', '-no-snapshot',
             'keytool -genkeypair', '--out smoke.apk unsigned.apk', 'occupied<.35'):
    assert boot.count(flag)==1
assert 'adb install' not in boot and '-wipe-data' not in boot
with target.open('x') as f:f.write(boot)
PY
test ! -e "$base/scratch.p12"
test ! -e "$base/android-user/avd/sand-avd.avd"
source "$base/reader-boot.sh"
test "$PWD" = "$RUNNER_TEMP"
test "$ANDROID_SERIAL" = emulator-5554
# Shared with the car and device-handoff harnesses. Their pinned build
# remains 166. Only a reader job explicitly pinned to 184 may test 184.
case "${READER_VERSION:-166}" in
  166)
    test "$version" = 166
    ;;
  184)
    test "$version" = 184
    ;;
  *) exit 1 ;;
esac
test "$(adb emu avd name | head -1 | tr -d '\r')" = sand-avd
platform="$ANDROID_HOME/platforms/android-35/android.jar"
if [[ ! -f "$platform" ]];then sdkmanager 'platforms;android-35' >/dev/null;fi
adb shell settings put global wifi_wakeup_enabled 0
adb shell settings put global wifi_scan_always_enabled 0
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
sleep 3
# Check both address families before installing the app and synthetic profile.
for attempt in {1..30};do
  adb shell ip -4 route show table all >evidence/routes
  adb shell ip -6 route show table all >>evidence/routes
  if ! grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then break;fi
  adb shell svc wifi disable
  adb shell svc data disable
  sleep 1
done
if grep -Eq '^default .*dev (wlan|rmnet|eth)' evidence/routes;then exit 1;fi
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
echo 'PASS isolated API 35 AVD before install'
adb install --no-streaming smoke.apk >evidence/install.txt 2>&1
# Only the disposable emulator receives this randomly generated offline identity.
sed -i '/String who=/a\            if(!access.edit().putString("owner",who).commit())return;' "$ci/ProfileFixture.java"
bash "$ci/profile-fixture.sh" "$sdk" "$platform"
# Production builds are not debuggable. Use only a test instrumentation signed
# with this AVD's disposable key. No reader code, test hooks or fixtures are
# inserted into smoke.apk and no shell access to app-private files is needed.
(
  mkdir shelf-smoke
  cd shelf-smoke
  mkdir classes
  cat >AndroidManifest.xml <<'XML'
<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="cn.twoplay.shelfprobe">
  <uses-sdk android:minSdkVersion="26" android:targetSdkVersion="35" />
  <application android:allowBackup="false" android:label="Offline reader QA" />
  <instrumentation android:name=".ShelfFixture" android:targetPackage="cn.twoplay.arcade.unity" />
</manifest>
XML
  cat >ShelfFixture.java <<'JAVA'
package cn.twoplay.shelfprobe;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;

/** Two original, entirely synthetic books, no Internet and no account data. */
public final class ShelfFixture extends Instrumentation {
    private static final String HOST = "cn.twoplay.arcade.unity";
    private static final String ROOT = "https://fixture.invalid";
    private static final String[] BOOKS = {"DuneRose", "CloudElm"};
    private static final String[][] TITLES = {
        {"SmallHill", "AmberDock", "LastLeaf"},
        {"QuietPath", "CopperBay", "SilverPier"}
    };
    private static final String[] MARKERS = {"Sunwire", "Mooncord"};
    private String phase, expectedCount;
    @Override public void onCreate(Bundle args) {
        super.onCreate(args);
        phase = args == null ? "" : args.getString("phase", "");
        expectedCount = args == null ? "" : args.getString("expectedCount", "");
        start();
    }
    private static final class Mismatch extends Exception {
        Mismatch(String label) {super(label);}
    }
    private static void require(boolean ok, String label) throws Mismatch {
        if(!ok) throw new Mismatch(label);
    }
    private static String url(int n) {return ROOT + "/" + BOOKS[n];}
    // Compare the packaged source identifiers with the disposable reader's
    // own table. Never print the source list, book data or any account fields.
    private void verifySources(Context ctx,SQLiteDatabase db) throws Exception {
        try(java.util.zip.ZipFile apk=new java.util.zip.ZipFile(ctx.getApplicationInfo().sourceDir)){
            java.util.zip.ZipEntry entry=apk.getEntry("reader/sources.json");
            require(entry!=null&&entry.getSize()>0&&entry.getSize()<=12L*1024*1024,"catalogue");
            byte[] bytes=new byte[(int)entry.getSize()];
            try(java.io.DataInputStream in=new java.io.DataInputStream(apk.getInputStream(entry))){
                in.readFully(bytes);
            }
            org.json.JSONArray rows=new org.json.JSONArray(new String(bytes,StandardCharsets.UTF_8));
            // Count is supplied by the independent, pinned manifest check.
            require(rows.length()>=48&&Integer.toString(rows.length()).equals(expectedCount),"catalogue-size");
            String batch="batch:"+android.util.Base64.encodeToString(
                MessageDigest.getInstance("SHA-256").digest(bytes),android.util.Base64.NO_WRAP);
            require(DatabaseUtils.longForQuery(db,
                    "SELECT count(*) FROM zhichi_reader_seeds WHERE id=?",new String[]{batch})==1,"native-batch");
            require(DatabaseUtils.longForQuery(db,
                    "SELECT count(*) FROM zhichi_reader_seeds WHERE id LIKE 'batch:%'",null)==1,"native-batch-count");
            int live=0;
            for(int i=0;i<rows.length();i++){
                String key=rows.getJSONObject(i).getString("bookSourceUrl");
                int id=i+1;
                boolean skip=rows.length()==73&&(id==4||(id>=56&&id<=64)||id==66);
                String sql="SELECT count(*) FROM book_sources WHERE bookSourceUrl=?";
                require(DatabaseUtils.longForQuery(db,skip?sql:sql+" AND enabled=1",
                    new String[]{key})==(skip?0:1),"native-source");
                if(!skip)live++;
            }
            require(live==(rows.length()==73?62:48),"native-default-count");
        }
    }
    private static String content(int book, int chapter) {
        StringBuilder text = new StringBuilder();
        for(int i=0;i<78;i++){
            if(i==40 && chapter==book+1)
                text.append(MARKERS[book]).append(" blueorchid ").append(MARKERS[book]).append(" in the rain.\n");
            text.append(book==0 ? "We left a wooden cup on the dock by the red gate. "
                                : "A paper moon rose above the silver bridge at dusk. ");
            text.append("Sign ").append(i+1).append(" on path ").append(chapter+1).append(".\n");
        }
        return text.toString();
    }
    // Match the stock Legado cache names, including the older flat layout.
    private static String shortName(String value) throws Exception {
        byte[] digest=MessageDigest.getInstance("MD5").digest(value.getBytes(StandardCharsets.UTF_8));
        StringBuilder out=new StringBuilder(16);
        for(int i=4;i<12;i++)out.append(String.format(Locale.ROOT,"%02x",digest[i]&255));
        return out.toString();
    }
    private static void seed(Context ctx, SQLiteDatabase db) throws Exception {
        require(DatabaseUtils.longForQuery(db,"SELECT count(*) FROM books",null)==0,"not-empty");
        require(DatabaseUtils.longForQuery(db,"SELECT count(*) FROM chapters",null)==0,"not-empty");
        File root=ctx.getExternalFilesDir(null);
        if(root==null)root=ctx.getFilesDir();
        File cache=new File(root,"book_cache");
        db.beginTransaction();
        try{
            for(int b=0;b<BOOKS.length;b++){
                File folder=new File(cache,BOOKS[b]+shortName(url(b)));
                require(folder.mkdirs(),"folder");
                ContentValues book=new ContentValues();
                book.put("bookUrl",url(b));book.put("origin",ROOT);book.put("originName","OfflineFixture");
                book.put("tocUrl",url(b)+"/contents");book.put("name",BOOKS[b]);
                book.put("type",8);book.put("author","TestWriter");book.put("canUpdate",0);book.put("totalChapterNum",3);
                book.put("latestChapterTitle",TITLES[b][2]);book.put("durChapterTitle",TITLES[b][0]);
                book.put("durChapterIndex",0);book.put("durChapterPos",0);book.put("durChapterTime",1000+b);
                db.insertOrThrow("books",null,book);
                for(int c=0;c<3;c++){
                    String title=TITLES[b][c];
                    ContentValues chapter=new ContentValues();
                    chapter.put("url",url(b)+"/"+c);chapter.put("bookUrl",url(b));
                    chapter.put("baseUrl",url(b));chapter.put("title",title);chapter.put("`index`",c);
                    chapter.put("isVolume",0);chapter.put("isVip",0);chapter.put("isPay",0);
                    db.insertOrThrow("chapters",null,chapter);
                    String stem=String.format(Locale.ROOT,"%05d-%s",c,shortName(title));
                    File parent=b==0?folder:new File(folder,stem);
                    if(b!=0)require(parent.mkdir(),"nested");
                    File file=new File(parent,stem+".nb");
                    require(file.createNewFile(),"cache");
                    try(FileOutputStream out=new FileOutputStream(file)){
                        out.write(content(b,c).getBytes(StandardCharsets.UTF_8));
                    }
                }
            }
            db.setTransactionSuccessful();
        }finally{db.endTransaction();}
    }
    private static void verify(SQLiteDatabase db,boolean opened) throws Exception {
        require(DatabaseUtils.longForQuery(db,"SELECT count(*) FROM books",null)==2,"books");
        require(DatabaseUtils.longForQuery(db,"SELECT count(*) FROM chapters",null)==6,"chapters");
        for(int b=0;b<BOOKS.length;b++){
            try(Cursor c=db.rawQuery("SELECT durChapterIndex,durChapterPos FROM books WHERE bookUrl=?",
                                     new String[]{url(b)})){
                require(c.moveToFirst(),"book");
                int chapter=c.getInt(0),pos=c.getInt(1);
                if(opened&&b==1){
                    int target=content(1,2).indexOf("blueorchid");
                    require(chapter==2,"chapter-index");
                    // Legado records the first character of the visible page, not
                    // necessarily the first letter of the highlighted match.
                    require(pos>0 && pos>=target-1050 && pos<=target+300,"chapter-offset");
                }else require(chapter==0&&pos==0,"untouched");
            }
        }
    }
    // Offline emulator only. Negotiate a session without requesting media,
    // reading any metadata or calling transport controls.
    private void mediaProbe(Context ctx) throws Exception {
        final String pkg=ctx.getPackageName();
        final android.content.ComponentName name=new android.content.ComponentName(
            pkg,"com.netease.cloudmusic.service.AutomotiveService");
        final android.content.pm.ServiceInfo info=ctx.getPackageManager().getServiceInfo(name,0);
        require(!info.exported && info.enabled && (pkg+".music").equals(info.processName),"media-process");
        final java.util.concurrent.CountDownLatch done=new java.util.concurrent.CountDownLatch(1);
        final String[] state={"media-timeout"};
        final android.media.browse.MediaBrowser[] b=new android.media.browse.MediaBrowser[1];
        runOnMainSync(new Runnable(){public void run(){
            try{
                b[0]=new android.media.browse.MediaBrowser(ctx,name,new android.media.browse.MediaBrowser.ConnectionCallback(){
                    @Override public void onConnectionFailed(){state[0]="media-refused";done.countDown();}
                    @Override public void onConnectionSuspended(){state[0]="media-suspended";done.countDown();}
                    @Override public void onConnected(){
                        try{
                            if(!b[0].isConnected()||!"nm_root".equals(b[0].getRoot())){state[0]="media-root";return;}
                            android.media.session.MediaController c=new android.media.session.MediaController(ctx,b[0].getSessionToken());
                            state[0]=pkg.equals(c.getPackageName())?"ok":"media-session";
                        }catch(RuntimeException e){state[0]="media-"+e.getClass().getSimpleName();}
                        finally{done.countDown();}
                    }
                },null);
                b[0].connect();
            }catch(RuntimeException e){state[0]="bind-"+e.getClass().getSimpleName();done.countDown();}
        }});
        boolean ready=done.await(20,java.util.concurrent.TimeUnit.SECONDS);
        runOnMainSync(new Runnable(){public void run(){if(b[0]!=null)b[0].disconnect();}});
        require(ready&&"ok".equals(state[0]),state[0]);
    }
    @Override public void onStart(){
        String result="error";
        try{
            Context ctx=getTargetContext();
            require(HOST.equals(ctx.getPackageName())&&Build.VERSION.SDK_INT==35,"target");
            require(Settings.Global.getInt(ctx.getContentResolver(),Settings.Global.AIRPLANE_MODE_ON,0)==1,"online");
            if("media".equals(phase)){
                mediaProbe(ctx);
            }else{
            boolean first="seed".equals(phase);
            require(first||"progress".equals(phase),"phase");
            File path=ctx.getDatabasePath("legado.db");
            require(path.isFile(),"no-db");
            try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.toString(),null,
                          first?SQLiteDatabase.OPEN_READWRITE:SQLiteDatabase.OPEN_READONLY)){
                verifySources(ctx,db);
                if(first)seed(ctx,db);
                verify(db,!first);
            }
            }
            result="ok";
        }catch(Mismatch e){result=e.getMessage();}
         catch(Throwable e){result="failure-"+e.getClass().getSimpleName();}
        Bundle output=new Bundle();
        output.putString("shelfcheck",result);
        finish("ok".equals(result)?Activity.RESULT_OK:Activity.RESULT_CANCELED,output);
    }
}
JAVA
  javac -encoding UTF-8 -source 8 -target 8 -bootclasspath "$platform" -d classes ShelfFixture.java
  "$sdk/d8" --lib "$platform" --min-api 26 --output . classes/cn/twoplay/shelfprobe/*.class
  "$sdk/aapt2" link -I "$platform" --manifest AndroidManifest.xml -o pre.apk
  zip -q pre.apk classes.dex
  "$sdk/zipalign" -f 4 pre.apk aligned.apk
  "$sdk/apksigner" sign --ks "$base/scratch.p12" --ks-pass pass:temporary --min-sdk-version 26 \
      --v1-signing-enabled false --v4-signing-enabled false --out fixture.apk aligned.apk
  adb install --no-streaming fixture.apk >"$base/evidence/shelf-install.txt"
)
timeout 800 python3 -IB "$ci/reader-check.py"
