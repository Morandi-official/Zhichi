"""Run CoverImages against in-memory Android/Glide fixtures, without network I/O.

Use python3 -B tests/bt-covers.py with the APK build's Java runtime and ECJ jar.
The companion bt-player-abi.py checks the public signatures against real DEX.
"""
from pathlib import Path
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
STUBS = {
    "android.content.Context": "public class Context {}",
    "com.bumptech.glide.a": """
        import android.content.Context;
        import a.Sp;
        public class a {
            public static final a instance = new a();
            public final Sp n = new Sp();
            public static a b(Context app) { return instance; }
        }""",
    "a.Sp": """
        public class Sp {
            private final gN registry = new gN();
            public gN b() { return registry; }
        }""",
    "a.gN": """
        public class gN {
            public final Y8 a = new Y8();
            public int invalidations;
            public void c(Class<?> model, Class<?> data, EB factory) {
                assert model == String.class && data == java.io.InputStream.class;
                e9 multi = (e9) a.l;
                assert Thread.holdsLock(a) && Thread.holdsLock(multi);
                multi.entries.add(new gC(factory));
                invalidations++;
            }
        }""",
    "a.Y8": "public class Y8 { public Object l = new e9(); }",
    "a.e9": """
        public class e9 {
            public final java.util.List<gC> entries = new java.util.ArrayList<>();
            public Object l = entries;
            public DB network;
            public DB p(Class<?> model, Class<?> data) {
                assert Thread.holdsLock(this);
                assert model == Yp.class && data == java.io.InputStream.class;
                return network;
            }
        }""",
    "a.gC": "public class gC { public final EB c; public gC(EB f) { c = f; } }",
    "a.EB": "public interface EB { DB O(e9 multi); }",
    "a.DB": """
        public interface DB {
            boolean a(Object input);
            CB b(Object input, int width, int height, UF options);
        }""",
    "a.UF": "public class UF {}",
    "a.Yp": """
        public class Yp {
            public final String url;
            public Yp(String value) { url = value; }
        }""",
    "a.CB": """
        public class CB {
            public final String key;
            public CB(String key) { this.key = key; }
            public java.io.InputStream open() {
                return new java.io.ByteArrayInputStream(new byte[] { 7, 17, 27 });
            }
        }""",
}

CHECK = r"""
package cn.twoplay.arcade;

import a.*;
import android.content.Context;
import java.io.InputStream;
import java.util.List;

public final class CheckCovers {
    private static final Context APP = new Context();
    private static final gN REGISTRY = com.bumptech.glide.a.b(APP).n.b();
    private static final e9 MULTI = (e9) REGISTRY.a.l;
    private static final UF OPTIONS = new UF();
    private static final RuntimeException FAILURE = new IllegalStateException("fixture failure");
    private static int builds;
    private static boolean fail, miss;

    // Built-in GlideUrl loader. A successful delegated load yields a synthetic stream.
    private static final DB NETWORK = new DB() {
        public boolean a(Object model) { return model instanceof Yp; }
        public CB b(Object model, int width, int height, UF options) {
            assert model instanceof Yp;
            assert width == 360 && height == 200 && options == OPTIONS;
            ++builds;
            if (fail) throw FAILURE;
            return miss ? null : new CB(((Yp) model).url);
        }
    };

    private static gC original(String name) {
        return new gC(multi -> new DB() {
            public boolean a(Object model) { return model instanceof String; }
            public CB b(Object model, int w, int h, UF opts) { return new CB(name); }
        });
    }

    private static CB route(String raw) {
        for (gC entry : MULTI.entries) {
            DB loader = entry.c.O(MULTI);
            if (loader.a(raw)) {
                CB result = loader.b(raw, 360, 200, OPTIONS);
                if (result != null) return result;
            }
        }
        throw new AssertionError("No matching loader");
    }

    private static void upgraded(String raw, String expected) throws Exception {
        int before = builds;
        CB load = route(raw);
        assert builds == before + 1;
        assert expected.equals(load.key) : load.key;
        try (InputStream in = load.open()) {
            assert in.read() == 7 && in.read() == 17 && in.read() == 27 && in.read() == -1;
        }
    }

    public static void main(String[] args) throws Exception {
        gC builtIn = original("default"), last = original("other");
        MULTI.entries.addAll(List.of(builtIn, last));
        // No network model loader or unrecognized ABI must leave the old order intact.
        assert !CoverImages.install(APP);
        MULTI.network = NETWORK;
        MULTI.l = new Object();
        assert !CoverImages.install(APP);
        MULTI.l = MULTI.entries;
        assert REGISTRY.invalidations == 0;
        assert MULTI.entries.equals(List.of(builtIn, last));

        assert CoverImages.install(APP);
        assert REGISTRY.invalidations == 1;
        assert MULTI.entries.size() == 3;
        assert MULTI.entries.subList(1, 3).equals(List.of(builtIn, last));
        EB factory = MULTI.entries.get(0).c;
        DB images = factory.O(MULTI);
        for (Object proxy : List.of(factory, images)) {
            assert proxy.equals(proxy) && !proxy.equals(null);
            assert proxy.hashCode() == System.identityHashCode(proxy);
            assert proxy.toString() != null;
        }

        String tail = "/bfs/archive/image.jpg@360w_200h_1c.webp?crop=2%2F3&size=640+400#thumb";
        for (int i = 0; i <= 2; i++) {
            String host = "i" + i + ".hdslb.com";
            upgraded("http://" + host + tail, "https://" + host + tail);
            upgraded("//" + host + tail, "https://" + host + tail);
            upgraded("http://" + host + ":80" + tail, "https://" + host + tail);
        }
        upgraded("HTTP://I1.HDSLB.COM/bfs/pic@360w_540h_1c.webp",
                 "https://I1.HDSLB.COM/bfs/pic@360w_540h_1c.webp");

        String raw = "http://i0.hdslb.com/bfs/example.jpg";
        String exact = raw + "x".repeat(8192 - raw.length());
        assert images.a(exact);
        int before = builds;
        for (Object rejected : new Object[] {
            null, new Object(), new Yp(raw), "", exact + "x",
            "https://i0.hdslb.com" + tail, "file:///bfs/foo", "javascript:alert(1)",
            "http://localhost" + tail, "http://127.0.0.1" + tail,
            "http://i3.hdslb.com" + tail, "http://i00.hdslb.com" + tail,
            "http://evil.i0.hdslb.com" + tail, "//i1.hdslb.com.invalid" + tail,
            "//i1.hdslb.com@invalid.example" + tail, "http://user@i1.hdslb.com" + tail,
            "http://i2.hdslb.com:8080" + tail, "//i0.hdslb.com:443" + tail,
            "http://i1.hdslb.com/bfs/", "http://i1.hdslb.com/api/video",
            "http://i2.hdslb.com\\@invalid.example" + tail,
            " " + raw, raw + "\r\nInjected: x", raw + "\0", raw + "\\private", raw + " x"
        }) {
            assert CoverImages.secure(rejected) == null;
            assert !images.a(rejected);
            assert images.b(rejected, 360, 200, OPTIONS) == null;
        }
        assert "default".equals(route("https://i0.hdslb.com" + tail).key);
        assert "default".equals(route("content://example/local").key);
        assert builds == before;
        miss = true;
        assert "default".equals(route(raw).key);
        assert builds == before + 1;
        miss = false;
        fail = true;
        try {
            route(raw);
            throw new AssertionError("Delegate exception lost");
        } catch (RuntimeException expected) {
            assert expected == FAILURE;
        }
        System.out.println("BT HTTPS cover loader passed priority, stream, URL, fallback and rejection checks.");
    }
}
"""


def main():
    lab = PROJECT / "lab"
    lab.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=lab) as tmp:
        work = Path(tmp)
        for symbol, source in STUBS.items():
            package, name = symbol.rsplit(".", 1)
            (work / f"{name}.java").write_text(f"package {package};\n{source}")
        (work / "CheckCovers.java").write_text(CHECK)
        source = PROJECT / "tools/bt/CoverImages.java"
        subprocess.run(["java", "-jar", PROJECT / "tools/ecj.jar", "-17", "-proc:none",
                        "-encoding", "UTF-8", "-d", work, source, *work.glob("*.java")],
                       check=True, timeout=45)
        subprocess.run(["java", "-ea", "-cp", work, "cn.twoplay.arcade.CheckCovers"],
                       check=True, timeout=20)


if __name__ == "__main__":
    main()
