"""Offline checks for the embedded web login adapter.

Use the same Android-compatible org.json jar as bt-authors.py. No live
login request, QR code or user data is used by these fixtures.
"""
from pathlib import Path
import argparse
import hashlib
import os
import runpy
import subprocess
import tempfile

COMMON = runpy.run_path(str(Path(__file__).with_name("bt-authors.py")))
PROJECT = COMMON["PROJECT"]
STUBS = {name: code for name, code in COMMON["STUBS"].items() if name.startswith("android.os.")}
STUBS.update({
    "android.app.Activity": """
        public class Activity {
            private final android.view.Window w = new android.view.Window();
            public android.view.Window getWindow() { return w; }
        }
    """,
    "android.view.Window": """
        public class Window {
            public View root = new View();
            public View getDecorView() { return root; }
        }
    """,
    "android.view.ViewTreeObserver": """
        public class ViewTreeObserver {
            public interface OnGlobalLayoutListener { void onGlobalLayout(); }
            private OnGlobalLayoutListener listener;
            public void addOnGlobalLayoutListener(OnGlobalLayoutListener l) { listener = l; }
            public void removeOnGlobalLayoutListener(OnGlobalLayoutListener l) {
                if (listener == l) listener = null;
            }
            public void layout() { if (listener != null) listener.onGlobalLayout(); }
        }
    """,
    "android.view.View": """
        public class View {
            public static final int VISIBLE = 0, GONE = 8;
            public int visibility;
            public int getVisibility() { return visibility; }
            public boolean isShown() { return visibility == VISIBLE; }
            public final ViewTreeObserver observer = new ViewTreeObserver();
            public ViewTreeObserver getViewTreeObserver() { return observer; }
        }
    """,
    "android.widget.ImageView": """
        public class ImageView extends android.view.View {
            public Object image;
            public Object getDrawable() { return image; }
            public void setImageDrawable(Object drawable) { image = drawable; }
        }
    """,
    "android.widget.TextView": """
        public class TextView extends android.view.View {
            public String text = "";
            public void setText(CharSequence value) { text = value.toString(); }
        }
    """,
    "android.widget.FrameLayout": "public class FrameLayout extends android.view.View {}",
    "com.chinasoul.bt.NativeMainActivity": """
        public class NativeMainActivity extends android.app.Activity {
            public final android.view.View[] I = new android.view.View[9];
        }
    """,
    "a.Ly": """
        public class Ly extends android.widget.FrameLayout {
            public final android.os.Handler n = new android.os.Handler(android.os.Looper.getMainLooper());
            public final android.widget.ImageView q = new android.widget.ImageView();
            public final android.widget.TextView s = new android.widget.TextView();
            public final android.widget.FrameLayout r = new android.widget.FrameLayout();
            public int M = 1, cancelled, writes;
            public String B = "", C = "";
            public long sequence;
            public static final java.util.LinkedHashMap<Integer, Object> L0 = new java.util.LinkedHashMap<>();
            public void T() { cancelled++; }
        }
    """,
    "a.P4": """
        public class P4 implements Runnable {
            public final int l;
            public final long m;
            public final Object n, o, p;
            public P4(Ly target, int mode, long id, String url, String key) {
                l = mode; m = id; n = target; o = url; p = key;
            }
            @Override public void run() {
                Ly tab = (Ly)n;
                tab.writes++;
                tab.sequence = m;
                if (tab.M != l || !tab.isShown()) return;
                tab.B = (String)p;
                tab.C = (String)o;
                if (!tab.B.isEmpty()) {
                    tab.q.image = new Object();
                    Ly.L0.put(l, tab.B);
                }
            }
        }
    """,
})


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("android_json", type=Path)
    jar = parser.parse_args().android_json.resolve()
    if hashlib.sha256(jar.read_bytes()).hexdigest() != COMMON["JSON_SHA"]:
        parser.error("Expected android-json-0.0.20131108.vaadin1.jar")
    root = PROJECT / "lab"
    root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as folder:
        sources = [PROJECT / "tools/bt/WebLogin.java", PROJECT / "tests/CheckLogin.java"]
        for name, body in STUBS.items():
            package, _, cls = name.rpartition(".")
            java = Path(folder, *package.split("."), cls + ".java")
            java.parent.mkdir(exist_ok=True, parents=True)
            java.write_text(f"package {package};\n{body}", encoding="utf-8")
            sources.append(java)
        subprocess.run(["java", "-jar", PROJECT / "tools/ecj.jar", "-17", "-proc:none",
                        "-encoding", "UTF-8", "-cp", jar, "-d", folder, *sources], check=True)
        subprocess.run(["java", "-ea", "-cp", os.pathsep.join([folder, str(jar)]),
                        "cn.twoplay.arcade.CheckLogin"], check=True, timeout=30)


if __name__ == "__main__":
    main()
