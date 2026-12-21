"""Exercise the author adapter on a JVM without network requests or an APK.

Supply the Maven com.vaadin.external.google:android-json:0.0.20131108.vaadin1
jar as the only argument. Check the real APK signatures with bt-player-abi.py.
"""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import tempfile

PROJECT = Path(__file__).resolve().parents[1]
JSON_SHA = 'dfb7bae2f404cfe0b72b4d23944698cb716b7665171812a0a4d0f5926c0fac79'
STUBS = {
    'android.app.Activity': """
        public class Activity {
            public boolean finishing, destroyed;
            public boolean isFinishing() { return finishing; }
            public boolean isDestroyed() { return destroyed; }
        }
    """,
    'android.widget.Toast': """
        public class Toast {
            public static final int LENGTH_SHORT = 0, LENGTH_LONG = 1;
            public static String last;
            private String text;
            public static Toast makeText(android.app.Activity owner, CharSequence value, int duration) {
                Toast toast = new Toast();
                toast.text = value.toString();
                return toast;
            }
            public void show() { last = text; }
        }
    """,
    'android.view.View': """
        public class View {
            public static final int VISIBLE = 0, GONE = 8;
            public int visibility;
            public void setVisibility(int value) { visibility = value; }
        }
    """,
    'android.widget.ProgressBar': 'public class ProgressBar extends android.view.View {}',
    'android.os.Looper': """
        public class Looper {
            private static final Looper MAIN = new Looper();
            public static Looper getMainLooper() { return MAIN; }
        }
    """,
    'android.os.Message': """
        public class Message {
            final Handler handler;
            private final Runnable callback;
            public Message(Handler owner, Runnable action) { handler = owner; callback = action; }
            public static Message obtain(Handler owner, Runnable action) {
                return new Message(owner, action);
            }
            public Runnable getCallback() { return callback; }
        }
    """,
    'android.os.Handler': """
        import java.util.concurrent.ConcurrentLinkedQueue;
        public class Handler {
            private static final ConcurrentLinkedQueue<Message> now = new ConcurrentLinkedQueue<>();
            private static final ConcurrentLinkedQueue<Message> later = new ConcurrentLinkedQueue<>();
            private final Looper looper;
            public Handler(Looper loop) { looper = loop; }
            public final Looper getLooper() { return looper; }
            public void dispatchMessage(Message message) {
                if (message.getCallback() != null) message.getCallback().run();
            }
            public final boolean post(Runnable action) { return now.add(new Message(this, action)); }
            public final boolean postDelayed(Runnable action, long ms) {
                return ms <= 0 ? post(action) : later.add(new Message(this, action));
            }
            public final void removeCallbacks(Runnable action) {
                now.removeIf(m -> m.handler == this && m.getCallback() == action);
                later.removeIf(m -> m.handler == this && m.getCallback() == action);
            }
            public final void removeCallbacksAndMessages(Object token) {
                assert token == null;
                now.removeIf(m -> m.handler == this);
                later.removeIf(m -> m.handler == this);
            }
            public static void drain() {
                Message m;
                while ((m = now.poll()) != null) m.handler.dispatchMessage(m);
            }
            public static void fireDelayed() {
                Message m;
                while ((m = later.poll()) != null) now.add(m);
                drain();
            }
        }
    """,
    'com.chinasoul.bt.UpSpaceActivity': """
        import android.os.Handler;
        import android.os.Looper;
        import android.widget.ProgressBar;
        public class UpSpaceActivity extends android.app.Activity {
            public final Handler l = new Handler(Looper.getMainLooper());
            public long o;
            public int P, H = 40, K;
            public String E = "pubdate";
            public a.vZ j0 = a.vZ.k;
            public boolean O = true, S;
            public ProgressBar w = new ProgressBar();
            public final java.util.ArrayList<Object> x = new java.util.ArrayList<>();
            public org.json.JSONObject result;
            public int calls;
        }
    """,
    'a.vZ': 'public enum vZ { k, l, m, n, o, p }',
    'a.SM': 'public final class SM { public int k; }',
    'a.xs': """
        import com.chinasoul.bt.UpSpaceActivity;
        import org.json.JSONObject;
        public final class xs implements Runnable {
            public final int k = 1, l, n;
            public final SM m;
            public final Object o, q;
            public final java.io.Serializable p;
            public xs(UpSpaceActivity owner, int seq, String order, JSONObject data, SM page, int group) {
                l = seq; m = page; n = group; o = owner; p = order; q = data;
            }
            public void run() {
                UpSpaceActivity owner = (UpSpaceActivity)o;
                owner.result = (JSONObject)q;
                owner.x.clear();
                if (owner.result != null) {
                    org.json.JSONArray rows = owner.result.optJSONObject("list").optJSONArray("vlist");
                    for (int n = 0; n < rows.length(); n++) {
                        JSONObject data = rows.optJSONObject(n);
                        T10 card = new T10();
                        card.f = owner.o;
                        card.l = data.optLong("aid");
                        card.a = data.optString("bvid");
                        owner.x.add(card);
                    }
                }
                ++owner.calls;
            }
        }
    """,
    'a.Q4': """
        import com.chinasoul.bt.UpSpaceActivity;
        import org.json.JSONObject;
        public final class Q4 implements Runnable {
            public final int k = 1, l, n;
            public final String m;
            public final Object o, p;
            public Q4(UpSpaceActivity owner, int seq, String order, JSONObject data, int page) {
                l = seq; m = order; n = page; o = owner; p = data;
            }
            public void run() {
                UpSpaceActivity owner = (UpSpaceActivity)o;
                owner.result = (JSONObject)p;
                ++owner.calls;
            }
        }
    """,
    'a.T10': '''
        public class T10 {
            public String a, b = "title", c = "cover";
            public int i;
            public long f, g, h, j, l;
        }
    ''',
    'a.R10': 'public class R10 { public long s; }',
    'a.S4': 'public class S4 implements Runnable { public void run() {} }',
    'a.Z6': """
        import cn.twoplay.arcade.CheckAuthors;
        import org.json.JSONObject;
        public final class Z6 {
            public static final Z6 a = new Z6();
            public JSONObject r2(long mid, String query, int pn, String order, int ps) throws Exception {
                assert "".equals(query);
                return CheckAuthors.web(mid, pn, order, ps);
            }
            public R10 e1(long aid, String bv) {
                R10 info = new R10();
                info.s = CheckAuthors.favorites(aid);
                return info;
            }
            public JSONObject Y0(long mid, long cursor, String order) throws Exception {
                return CheckAuthors.app(mid, cursor, order);
            }
        }
    """,
}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('android_json', type=Path)
    jar = parser.parse_args().android_json.resolve()
    if hashlib.sha256(jar.read_bytes()).hexdigest() != JSON_SHA:
        parser.error('Expected android-json-0.0.20131108.vaadin1.jar')
    root = PROJECT / 'lab'
    root.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(dir=root) as folder:
        sources = [PROJECT / 'tools/bt/AuthorPages.java', PROJECT / 'tests/CheckAuthors.java']
        for name, body in STUBS.items():
            package, _, cls = name.rpartition('.')
            java = Path(folder, *package.split('.'), cls + '.java')
            java.parent.mkdir(exist_ok=True, parents=True)
            java.write_text(f'package {package};\n{body}', encoding='utf-8')
            sources.append(java)
        subprocess.run(['java', '-jar', PROJECT / 'tools/ecj.jar', '-17', '-proc:none',
                        '-encoding', 'UTF-8', '-cp', jar, '-d', folder, *sources], check=True)
        subprocess.run(['java', '-ea', '-cp', os.pathsep.join([folder, str(jar)]),
                        'cn.twoplay.arcade.CheckAuthors'], check=True, timeout=45)


if __name__ == '__main__':
    main()
