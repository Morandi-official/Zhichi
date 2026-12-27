"""Exercise the actual BtPlayer adapter with synthetic local files and BT/Android APIs.

Run python3 -B tests/bt-cache.py with the same Java runtime and tools/ecj.jar as
the APK build. No Android device, account, downloaded content or network needed.
"""
from pathlib import Path
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
STUBS = {
    "android.content.Context": """
        public class Context {
            public ClassLoader getClassLoader() { return getClass().getClassLoader(); }
            public Context getApplicationContext() { return this; }
        }""",
    "android.app.Activity": """
        public class Activity extends android.content.Context {
            public boolean isFinishing() { return false; }
            public boolean isDestroyed() { return false; }
            public void runOnUiThread(Runnable task) { task.run(); }
        }""",
    "android.content.Intent": """
        public class Intent {
            public String component;
            public java.util.Map<String, Object> extras = new java.util.HashMap<>();
            public Intent setClassName(Context context, String name) { component = name; return this; }
            public Intent putExtra(String name, Object value) { extras.put(name, value); return this; }
        }""",
    "org.json.JSONObject": """
        public class JSONObject {
            public java.util.Map<String, Object> data = new java.util.HashMap<>();
            public Object opt(String name) { return data.get(name); }
            public JSONObject put(String name, Object value) { data.put(name, value); return this; }
        }""",
    "com.chinasoul.bt.NativePlayerActivity": """
        public class NativePlayerActivity extends android.app.Activity {
            public Object k;
            public String I0 = "BV1111111111", T0 = "", U0 = "";
            public long J0 = 55, L0 = 71, M0, Q0;
            public boolean b1;
        }""",
    "a.BF": """
        public class BF {
            public static java.io.File dir;
            public static Thread ui;
            public static java.util.ArrayList<AF> items = new java.util.ArrayList<>();
            public static java.io.File c(android.content.Context context) { return dir; }
            public static java.util.ArrayList<AF> e(android.content.Context context, String bv, long cid) {
                if (Thread.currentThread() == ui) throw new AssertionError("UI disk read");
                return items;
            }
        }""",
    "a.AF": """
        public class AF {
            public String a, b = "BV1111111111", q = "completed", A = "";
            public String w = "video.m4s", x = "audio.m4s", y = "offline.mpd";
            public long c = 55, d = 71, u = 3, o = 8, p = 8;
            public int k, n;
            public boolean v, z;
            public AF(int quality, boolean dash) {
                k = quality; v = dash; n = dash ? 30280 : 0;
                a = b + "_" + d + "_" + k + "_" + n;
            }
        }""",
}
CHECK = r"""
package cn.twoplay.arcade;

import a.AF;
import a.BF;
import android.app.Activity;
import android.content.Intent;
import com.chinasoul.bt.NativePlayerActivity;
import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Set;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

public final class CacheCheck {
    private static AF downloaded(int quality, boolean dash) throws Exception {
        AF row = new AF(quality, dash);
        Path dir = Files.createDirectory(BF.dir.toPath().resolve(row.a));
        Files.writeString(dir.resolve("meta.json"), "{}");
        Path video = Files.write(dir.resolve(row.w), new byte[dash ? 6 : 8]);
        if (dash) {
            Path audio = Files.write(dir.resolve(row.x), new byte[2]);
            Files.writeString(dir.resolve(row.y), "<MPD><Period><BaseURL dvb:priority=\"1\">" +
                video.toFile().toURI().toASCIIString() + "</BaseURL><BaseURL>" +
                audio.toFile().toURI().toASCIIString() + "</BaseURL></Period></MPD>");
        }
        BF.items.add(row);
        return row;
    }

    private static JSONObject request() {
        return new JSONObject().put("live", false).put("id", "vod:BV1111111111:71:3")
            .put("room", 0).put("bvid", "BV1111111111").put("cid", 71).put("aid", 55)
            .put("ep", 3).put("ms", 7300).put("cached", true)
            .put("url", "https://invalid.example/").put("offline_id", "../../private")
            .put("Authorization", "forged");
    }

    private static Intent resolve(JSONObject data) throws Exception {
        ArrayBlockingQueue<Intent> results = new ArrayBlockingQueue<>(1);
        assert BtPlayer.resolve(new Activity(), data, results::add);
        Intent intent = results.poll(2, TimeUnit.SECONDS);
        assert intent != null : "Resolver timeout";
        return intent;
    }

    private static void expect(AF local) throws Exception {
        Intent intent = resolve(request().put("cached", local == null));
        assert intent.component.equals("com.chinasoul.bt.NativePlayerActivity");
        assert intent.extras.get("position_ms").equals(7300L);
        assert intent.extras.get("cid").equals(71L) && intent.extras.get("ep_id").equals(3L);
        assert intent.extras.get("aid").equals(55L) && intent.extras.get("bvid").equals("BV1111111111");
        if (local != null) assert local.a.equals(intent.extras.remove("offline_id"));
        assert intent.extras.keySet().equals(Set.of("bvid", "aid", "cid", "ep_id", "position_ms"));
    }

    private static void check() throws Exception {
        BF.ui = Thread.currentThread();
        expect(null);
        AF low = downloaded(32, false);
        expect(low);
        AF best = downloaded(80, true);
        expect(best);
        BF.items.remove(low);
        NativePlayerActivity host = new NativePlayerActivity();
        host.b1 = true; host.U0 = best.a;
        JSONObject sample = null;
        for (int tries = 0; tries < 100 && sample == null; ++tries) {
            sample = BtPlayer.preview(host);
            if (sample == null) Thread.sleep(10);
        }
        assert sample != null && Boolean.TRUE.equals(sample.opt("cached"));
        assert request().opt("id").equals(sample.opt("id"));
        assert sample.opt("ep").equals(3L);
        assert sample.data.keySet().equals(Set.of("cached","id","live","room","bvid","aid","cid","ep",
            "ms","duration","running","play","ready","speed"));
        assert !sample.data.toString().contains(best.a);
        host.L0++;
        assert BtPlayer.preview(host) == null;
        host.L0--; host.Q0 = 9;
        assert BtPlayer.preview(host) == null;
        host.Q0 = 0; host.T0 = "https://invalid.example/";
        assert BtPlayer.preview(host) == null;
        host.T0 = ""; host.b1 = false;
        assert BtPlayer.preview(host) == null;
        host.U0 = "";
        assert Boolean.FALSE.equals(BtPlayer.preview(host).opt("cached"));

        best.q = "downloading"; expect(null); best.q = "completed";
        best.d++; expect(null); best.d--;
        best.u++; expect(null); best.u--;
        best.c++; expect(null); best.c--;
        best.b = "BV2111111111"; expect(null); best.b = "BV1111111111";
        best.p--; expect(null); best.p++;
        best.z = true; expect(null); best.z = false;
        best.A = "https://invalid.example/"; expect(null); best.A = "";
        best.w = "../video.m4s"; expect(null); best.w = "video.m4s";
        String key = best.a; best.a = "../" + key; expect(null); best.a = key;
        expect(best);
        Path dir = BF.dir.toPath().resolve(key);
        Path mpd = dir.resolve(best.y);
        String xml = Files.readString(mpd);
        Files.writeString(mpd, xml.replace("file:", "https://invalid.example/"));
        expect(null);
        Files.writeString(mpd, xml.replace("<MPD>", "<MPD><ContentProtection/>"));
        expect(null);
        Files.writeString(mpd, xml.replace("<Period>", "<Period><SegmentTemplate media=\"../private\"/>"));
        expect(null);
        Files.writeString(mpd, xml);
        Files.write(dir.resolve(best.x), new byte[1]);
        expect(null);
        Files.delete(dir.resolve(best.x));
        Files.createSymbolicLink(dir.resolve(best.x), dir.resolve("meta.json"));
        expect(null);
        Files.delete(dir.resolve(best.x));
        expect(null);
        BF.items.add(low);
        expect(low);

        assert !BtPlayer.resolve(new Activity(), request().put("id", "vod:other"), i -> {});
        assert !BtPlayer.resolve(new Activity(), request().put("cid", 71.2), i -> {});
        Intent live = resolve(new JSONObject().put("live", true).put("id", "live:203").put("room", 203)
            .put("bvid", "").put("aid", 0).put("cid", 0).put("ep", 0).put("ms", 0).put("offline_id", key));
        assert live.component.equals("com.chinasoul.bt.LivePlayerActivity");
        assert live.extras.keySet().equals(Set.of("room_id")) && live.extras.get("room_id").equals(203);
    }

    public static void main(String[] args) {
        BF.dir = new File(args[0]);
        try {
            check();
            System.out.println("BT local VOD/DASH selection, online fallback, privacy and live checks passed.");
            System.exit(0);
        } catch (Throwable failure) {
            failure.printStackTrace();
            System.exit(1);
        }
    }
}
"""


def main():
    lab = PROJECT / "lab"
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=lab) as tmp:
        work = Path(tmp)
        for symbol, text in STUBS.items():
            package, name = symbol.rsplit(".", 1)
            (work / f"{name}.java").write_text(f"package {package};\n{text}")
        (work / "CacheCheck.java").write_text(CHECK)
        source = PROJECT / "android/src/cn/twoplay/arcade/BtPlayer.java"
        subprocess.run(["java", "-jar", PROJECT / "tools/ecj.jar", "-17", "-proc:none",
                        "-encoding", "UTF-8", "-d", work, source, source.with_name("PlaybackLevel.java"), *work.glob("*.java")],
                       check=True, timeout=45)
        subprocess.run(["java", "-ea", "-cp", work, "cn.twoplay.arcade.CacheCheck", work],
                       check=True, timeout=20)


if __name__ == "__main__":
    main()
