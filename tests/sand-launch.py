"""Run the production SandLaunch watchdog on a virtual Android UI clock.

Tests use a fresh Context per simulated process. Only persisted preferences
survive a restart. Neither the Unity runtime nor Android is required.
"""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory

package = 'cn.twoplay.arcade'
source = Path('android/src/cn/twoplay/arcade/SandLaunch.java')

fixtures = {
    'android.os.Looper': '''
import java.util.PriorityQueue;
public final class Looper {
    static final Looper main = new Looper();
    static final PriorityQueue<Action> queue = new PriorityQueue<>();
    static long time = 10000, serial;
    static final class Action implements Comparable<Action> {
        final Handler handler;
        final Runnable task;
        final long due, id;
        Action(Handler h, Runnable r, long ms) {
            handler = h; task = r; due = time + ms; id = ++serial;
        }
        public int compareTo(Action other) {
            return due == other.due ? Long.compare(id, other.id) : Long.compare(due, other.due);
        }
    }
    public static Looper getMainLooper() { return main; }
    public static void tick(long ms) {
        long to = time + ms;
        int count = 0;
        while (!queue.isEmpty() && queue.peek().due <= to) {
            if (++count > 1000) throw new AssertionError("runaway timer");
            Action a = queue.remove();
            time = a.due;
            a.task.run();
        }
        time = to;
    }
    public static void terminate() { queue.clear(); }
    public static void idle() { assert queue.isEmpty(): "leaked timer"; }
}
''',
    'android.os.Handler': '''
public final class Handler {
    public Handler(Looper l) { assert l == Looper.getMainLooper(); }
    public boolean postDelayed(Runnable r, long ms) {
        assert ms > 0;
        return Looper.queue.add(new Looper.Action(this, r, ms));
    }
    public void removeCallbacks(Runnable r) {
        Looper.queue.removeIf(a -> a.handler == this && a.task == r);
    }
}
''',
    'android.os.SystemClock': '''
public final class SystemClock {
    public static long uptimeMillis() { return Looper.time; }
}
''',
    'android.content.Context': '''
import java.util.*;
public class Context {
    public static final int MODE_PRIVATE = 0;
    public final Map<String,Number> disk;
    public Context() { this(new HashMap<>()); }
    public Context(Map<String,Number> previous) { disk = new HashMap<>(previous); }
    public SharedPreferences getSharedPreferences(String name, int mode) {
        assert "sand_boot".equals(name) && mode == MODE_PRIVATE;
        return new SharedPreferences(disk);
    }
}
''',
    'android.content.SharedPreferences': '''
import java.util.*;
public final class SharedPreferences {
    final Map<String,Number> disk;
    SharedPreferences(Map<String,Number> values) { disk = values; }
    public int getInt(String key, int fallback) { return (Integer)disk.getOrDefault(key, fallback); }
    public long getLong(String key, long fallback) { return (Long)disk.getOrDefault(key, fallback); }
    public Editor edit() { return new Editor(); }
    public final class Editor {
        final Map<String,Number> changes = new HashMap<>();
        public Editor putLong(String key, long value) { changes.put(key, value); return this; }
        public Editor putInt(String key, int value) { changes.put(key, value); return this; }
        public void apply() { disk.putAll(changes); }
    }
}
''',
    package + '.System': '''
// Keep wall-clock jumps independent of the watchdog's monotonic UI clock.
final class System {
    static long wall = 1800000000000L;
    static long currentTimeMillis() { return wall; }
}
''',
    package + '.SandLaunchCheck': '''
import android.content.Context;
import java.util.*;
import static android.os.Looper.*;

public final class SandLaunchCheck {
    final Context ctx;
    final SandLaunch launch;
    int failure, retries;
    SandLaunchCheck() { this(new Context()); }
    SandLaunchCheck(Context context) {
        ctx = context;
        launch = new SandLaunch(ctx, this::failed, () -> retries++);
        assert !launch.pending() && launch.phase() == 0;
    }
    void failed(int code) {
        assert failure == 0 : "duplicate timeout";
        assert !launch.pending() && launch.latest() == code;
        failure = code;
        // Mirror SandHost.engineFailed, then SandHost.stop.
        launch.finish(code);
        launch.finish(0);
    }
    void stage(int expected) {
        assert launch.pending() && launch.phase() == expected;
        assert launch.latest() == expected && failure == 0;
    }
    void checkTimeout(int expected) {
        assert failure == expected && !launch.pending() && launch.phase() == 0;
        assert launch.latest() == expected;
        idle();
    }
    void startup(int phase) {
        launch.begin();
        stage(33);
        for (int s = 34; s <= phase; s++) launch.mark(s);
        for (int s : new int[]{33, phase, 32, 40, -1}) launch.mark(s);
        stage(phase);
        tick(5599); assert retries == 0;
        tick(1); assert retries == (phase >= 36 ? 1 : 0);
        tick(10399); stage(phase);
        tick(1); checkTimeout(phase);
        launch.picture(); launch.mark(38); launch.foreground(true);
        tick(30000); checkTimeout(phase);
        assert retries == (phase >= 36 ? 1 : 0);
    }
    void probeResult(int code) {
        launch.begin();launch.probe(42);stage(33);
        launch.mark(36);launch.probe(41);launch.mark(37);stage(37);
        launch.probe(code);stage(37);launch.mark(39);stage(code);
        launch.probe(47);launch.mark(36);stage(code);
        tick(16000);checkTimeout(code);
        launch.probe(38);assert launch.latest()==code;
        failure=0;launch.begin();launch.mark(39);stage(39);launch.picture();
        launch.probe(40);launch.mark(39);stage(32);launch.finish(0);idle();
    }
    void delayedAttach() {
        launch.begin(); launch.mark(35); tick(8000); assert retries == 0;
        launch.mark(36); tick(3999); assert retries == 0;
        tick(1); assert retries == 1;
        tick(4000); checkTimeout(36);
    }
    void background() {
        launch.begin(); launch.mark(36); tick(5500);
        launch.foreground(false); tick(25000); launch.foreground(false); idle();
        assert retries == 0; stage(36);
        launch.foreground(true); tick(99); launch.foreground(true);
        assert retries == 0; tick(1); assert retries == 1;
        tick(3000); launch.foreground(false); tick(90000); idle();
        launch.mark(37); launch.foreground(true);
        tick(7399); stage(37);
        tick(1); checkTimeout(37); assert retries == 1;
    }
    void pictureDeadline() {
        launch.begin(); launch.mark(37); tick(5000); launch.picture();
        tick(4000); launch.mark(38); launch.picture(); stage(32);
        launch.foreground(false); tick(60000); idle();
        launch.foreground(true); tick(7999); stage(32); tick(1); checkTimeout(32);
        assert retries == 0 : "surface retry after picture";
    }
    void pausedPicture() {
        launch.begin(); tick(15999); launch.foreground(false);
        launch.picture(); tick(60000); idle(); stage(32);
        launch.foreground(true); tick(11999); stage(32); tick(1); checkTimeout(32);
    }
    void reset() {
        assert launch.latest() == 0;
        launch.begin(); launch.mark(36); tick(5400);
        launch.begin(); stage(33); launch.mark(37); tick(5599); assert retries == 0;
        tick(1); assert retries == 1; tick(10399); stage(37);
        launch.picture(); tick(11999); launch.finish(0);
        tick(60000); idle(); assert launch.latest() == 0 && failure == 0;
        launch.begin(); launch.finish(21); launch.finish(0);
        tick(60000); idle(); assert launch.latest() == 21 && failure == 0;
    }
    void localOnly() {
        launch.begin();launch.mark(36);
        launch.detail(256|512|1,1|(1<<3));
        String info=SandLaunch.describe(SandLaunch.local(ctx));
        assert info.contains("W769 R1 T1") && info.contains("未返回");
        launch.detail(-1,0);launch.detail(0,7);
        assert info.equals(SandLaunch.describe(SandLaunch.local(ctx)));
        launch.finish(36);launch.detail(8,3);
        assert info.equals(SandLaunch.describe(SandLaunch.local(ctx)));
        launch.begin();assert SandLaunch.local(ctx)==0;
        launch.detail(0x7fffff,3);
        assert SandLaunch.describe(SandLaunch.local(ctx)).contains("W8388607 R3 T0");
        launch.detail(0x800000,1);
        assert SandLaunch.describe(SandLaunch.local(ctx)).contains("W8388607 R3 T0");
        launch.detail(0x7fffff,3|(14<<3));
        assert SandLaunch.describe(SandLaunch.local(ctx)).contains("场景转场中");
        launch.detail(0x7fffff,3|(18<<3));
        assert SandLaunch.describe(SandLaunch.local(ctx)).contains("T14");
        launch.finish(0);assert SandLaunch.local(ctx)==0;
        SandLaunch.requestDirect();assert SandLaunch.consumeDirect()&&!SandLaunch.consumeDirect();
    }
    void restored(int phase) {
        launch.begin();
        if (phase == 32) launch.picture(); else launch.mark(phase);
        stage(phase);
        assert ctx.disk.keySet().equals(new HashSet<>(Arrays.asList("at","code","local")));
        terminate();
        SandLaunchCheck fresh = new SandLaunchCheck(new Context(ctx.disk));
        tick(60000); idle();
        assert fresh.failure == 0 && fresh.retries == 0 && fresh.launch.latest() == phase;
        long at = System.wall;
        System.wall = at - 1;
        assert fresh.launch.latest() == 0;
        System.wall = at + 7L*86400000 - 1;
        assert fresh.launch.latest() == phase && SandLaunch.recent(fresh.ctx) == at;
        System.wall++;
        assert fresh.launch.latest() == 0 && SandLaunch.recent(fresh.ctx) == 0;
        fresh.launch.begin(); fresh.stage(33);
        fresh.launch.finish(0); idle();
    }
    public static void main(String[] args) {
        for (int s = 33; s <= 39; s++) new SandLaunchCheck().startup(s);
        for(int code : new int[]{38,40,41,42,43,44,45,46})
            new SandLaunchCheck().probeResult(code);
        new SandLaunchCheck().delayedAttach();
        new SandLaunchCheck().background();
        new SandLaunchCheck().pictureDeadline();
        new SandLaunchCheck().pausedPicture();
        new SandLaunchCheck().reset();
        new SandLaunchCheck().localOnly();
        for (int s = 32; s <= 39; s++) new SandLaunchCheck().restored(s);
        java.lang.System.out.println("SandLaunch stages 32–46, retry, foreground timers, reset, restart and expiry passed.");
    }
}
'''
}

Path('lab').mkdir(exist_ok=True)
with TemporaryDirectory(dir='lab') as temp:
    base = Path(temp)
    out = base / 'classes'
    for name, body in fixtures.items():
        path = base / (name.replace('.', '/') + '.java')
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text('package ' + name.rsplit('.', 1)[0] + ';\n' + body)
    run(['java', '-Xmx128m', '-Djava.io.tmpdir=' + temp, '-jar', 'tools/ecj.jar',
         '-source', '8', '-target', '8', '-warn:none', '-proc:none', '-d', out,
         *base.rglob('*.java'), source], check=True)
    run(['java', '-ea', '-cp', out, package + '.SandLaunchCheck'], check=True)
