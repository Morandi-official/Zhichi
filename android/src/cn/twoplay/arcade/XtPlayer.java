package cn.twoplay.arcade;

import android.app.Activity;
import android.content.Intent;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import java.lang.ref.WeakReference;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationHandler;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.util.ArrayList;
import java.util.List;
import java.util.WeakHashMap;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.json.JSONObject;

/** Adapter for the pinned XT 0.2.16 Media3 build. Playback belongs to each
 * device's own XT session. No navigation link, cookie or account data is
 * ever serialized. All player access is on the activity's UI thread. */
final class XtPlayer {
    private static final String XT = "com.chinasoul.xt.";
    private static final String NOTE = XT + "NoteDetailActivity";
    private static final String SHOW = XT + "HongguoPlayerActivity";
    private static final String GUEST_SERIES = "cn.twoplay.arcade.xt.series";
    private static final Pattern XHS = Pattern.compile("xhs:([0-9a-f]{24})");
    private static final Pattern HG = Pattern.compile("hg:([0-9]{1,30}):(1001|1004):([0-9]{1,30})");
    private static final long LIMIT = 31L * 86400000;
    private static final Executor LOOKUP = Executors.newSingleThreadExecutor();
    private static Controls controls;
    private static Field noteView, noteVideo, showVideo;
    private static final WeakHashMap<Activity, Boolean> fittedNotes = new WeakHashMap<>();

    private XtPlayer() {}

    static boolean activity(Activity a) {
        return a != null && a.getClass().getName().startsWith(XT);
    }

    static boolean detail(Activity a) {
        return a != null && (NOTE.equals(a.getClass().getName()) || SHOW.equals(a.getClass().getName()));
    }

    static boolean player(Activity a) {
        if (!detail(a) || a.isFinishing() || a.isDestroyed()) return false;
        // A NoteDetail can be an image carousel. Only c0 is the main video.
        // The decorative, intentionally muted image animation uses Q instead.
        try {
            return SHOW.equals(a.getClass().getName()) || instance(a) != null;
        } catch (Exception | LinkageError unsupported) { return false; }
    }

    // The 0.2.16 note player normally occupies only the left 55% of the
    // screen. Apply the layout part of its "清屏播放" mode on the guest.
    // Calling its toggle O0() would also force play, even for a paused host.
    // E0 is the native fullscreen marker, so the original menu and Back can
    // still reopen the comments. Never override that choice on resume.
    static void fitGuestNote(Activity a) {
        if (a == null || !NOTE.equals(a.getClass().getName()) || fittedNotes.containsKey(a)) return;
        try {
            if (instance(a) == null) return;
            Object page = noteView.get(a);
            Class<?> type = page.getClass();
            Field fullscreen = type.getField("E0");
            FrameLayout video = (FrameLayout) type.getField("v").get(page);
            FrameLayout comments = (FrameLayout) type.getField("u").get(page);
            View surface = (View) type.getField("d0").get(page);
            if (video == null || comments == null || surface == null || surface.getParent() != video
                    || !(video.getParent() instanceof LinearLayout) || comments.getParent() != video.getParent()
                    || video == comments || video.getVisibility() != View.VISIBLE) return;
            fittedNotes.put(a, Boolean.TRUE);
            if (fullscreen.get(page) != null || comments.getVisibility() != View.VISIBLE) return;
            fullscreen.set(page, video);
            try {
                comments.setVisibility(View.GONE);
            } catch (RuntimeException | LinkageError error) {
                fullscreen.set(page, null);
                comments.setVisibility(View.VISIBLE);
            }
        } catch (ReflectiveOperationException | RuntimeException | LinkageError unsupported) {
            // Unknown layouts can keep playing in the original split view.
        }
    }

    // A guest only opens notes for a known video. An unloaded note
    // should not look like a login failure while its network job is active.
    static boolean noteComplete(Activity a) {
        if (a == null || !NOTE.equals(a.getClass().getName())) return false;
        try {
            if (noteView == null || !noteView.getDeclaringClass().isInstance(a))
                noteView = a.getClass().getField("f");
            Object page = noteView.get(a);
            return page != null && !page.getClass().getField("I").getBoolean(page);
        } catch (Exception | LinkageError unavailable) { return false; }
    }

    private static Object instance(Activity a) throws ReflectiveOperationException {
        if (!detail(a) || a.isFinishing() || a.isDestroyed()) return null;
        if (NOTE.equals(a.getClass().getName())) {
            if (noteView == null || !noteView.getDeclaringClass().isInstance(a))
                noteView = a.getClass().getField("f");
            Object view = noteView.get(a);
            if (view == null) return null;
            if (noteVideo == null || !noteVideo.getDeclaringClass().isInstance(view))
                noteVideo = view.getClass().getField("c0");
            return noteVideo.get(view);
        }
        if (showVideo == null || !showVideo.getDeclaringClass().isInstance(a))
            showVideo = a.getClass().getField("H");
        return showVideo.get(a);
    }

    private static final class Controls {
        final Method position, duration, state, wanted, running, setPlay, seek, rate, ad, item, render;
        final Field info, parameters, speed, itemId, volume, focus, duck, listeners;
        Controls(Class<?> p) throws ReflectiveOperationException {
            position = p.getMethod("A");
            duration = p.getMethod("F");
            state = p.getMethod("I");
            wanted = p.getMethod("H");
            running = p.getMethod("h");
            ad = p.getMethod("L");
            setPlay = p.getMethod("Y", boolean.class);
            seek = p.getMethod("k", long.class, int.class);
            rate = p.getMethod("p", float.class);
            item = p.getMethod("b");
            itemId = item.getReturnType().getField("a");
            info = p.getField("m0");
            parameters = info.getType().getField("o");
            speed = parameters.getType().getField("a");
            volume = p.getField("e0");
            focus = p.getField("F");
            duck = focus.getType().getField("e");
            render = p.getMethod("V", int.class, int.class, Object.class);
            listeners = p.getField("q");
        }
        float speedOf(Object p) throws ReflectiveOperationException {
            return speed.getFloat(parameters.get(info.get(p)));
        }
        void gain(Object p, float level) throws ReflectiveOperationException {
            // XT inlines Media3 setVolume. Keep the player's focus multiplier
            // in the renderer command, so audio ducking remains effective.
            float output = level * duck.getFloat(focus.get(p));
            if (!(output >= 0 && output <= 1)) throw new IllegalArgumentException("Invalid gain");
            render.invoke(p, 1, 2, Float.valueOf(output));
            volume.setFloat(p, level);
        }
    }

    private static Controls api(Object p) throws ReflectiveOperationException {
        if (controls == null || !controls.listeners.getDeclaringClass().isInstance(p))
            controls = new Controls(p.getClass());
        return controls;
    }

    static final class Volume {
        private static final class Gain {
            final float original;
            float last;
            Gain(float value) { original = value; }
        }
        private final WeakHashMap<Object, Gain> mixed = new WeakHashMap<>();
        private int session;
        int audioSession() { return session; }

        // XT 0.2.16 pins Media3's generated audio session to ub.c0. This
        // is distinct from the NoteDetail view's c0 (the video player).
        // Enhancing is optional. An unknown build must still be mixable.
        private final WeakHashMap<Object, Integer> sessions = new WeakHashMap<>();
        private int sessionFor(Object player) {
            Integer known = sessions.get(player);
            if (known != null) return known;
            int value = 0;
            try {
                Class<?> type = player.getClass();
                if ("xt164.a.ub".equals(type.getName()) || "a.ub".equals(type.getName()))
                    value = Math.max(0, type.getField("c0").getInt(player));
            } catch (ReflectiveOperationException | RuntimeException | LinkageError unsupported) {}
            sessions.put(player, value);
            return value;
        }

        boolean apply(Activity a, int percent) {
            session = 0;
            if (percent < 0 || percent > 100) return false;
            try {
                Object p = instance(a);
                if (p == null) return false;
                Controls c = api(p);
                float now = c.volume.getFloat(p), desired = PlaybackLevel.gain(percent);
                Gain gain = mixed.get(p);
                if (now == 0f && (gain == null || gain.last != 0f)) return false;
                if (now != desired) {
                    if (gain == null) gain = new Gain(now);
                    c.gain(p, desired);
                    gain.last = desired;
                    mixed.put(p, gain);
                }
                // Never compensate a deliberate Media3 focus reduction.
                if (percent > 80 && c.duck.getFloat(c.focus.get(p)) == 1f)
                    session = sessionFor(p);
                return true;
            } catch (Exception | LinkageError unsupported) { return false; }
        }

        void restore(Activity a) {
            session = 0;
            if (mixed.isEmpty()) return;
            try {
                Object p = instance(a);
                Gain gain = mixed.remove(p);
                if (gain != null && gain.last != gain.original && api(p).volume.getFloat(p) == gain.last)
                    api(p).gain(p, gain.original);
            } catch (Exception | LinkageError unsupported) { /* the player may already be released */ }
        }
    }

    private static String identity(Activity a, Object p) throws ReflectiveOperationException {
        Class<?> type = a.getClass();
        if (NOTE.equals(type.getName())) {
            Object view = noteView.get(a);
            String id = "xhs:" + view.getClass().getField("f").get(view);
            return XHS.matcher(id).matches() ? id : null;
        }
        String series = (String) type.getField("m").get(a);
        if (series == null || series.isEmpty()) series = a.getIntent().getStringExtra(GUEST_SERIES);
        int kind = type.getField("j").getInt(a), index = type.getField("k").getInt(a);
        List<?> playlist = (List<?>) type.getField("i").get(a);
        if (index < 0 || index >= playlist.size()) return null;
        if (p != null) {
            // During preloading the visible selection may already point at
            // the next episode while Media3 still reports the old clock.
            Object item = api(p).item.invoke(p);
            if (item == null || !Integer.toString(index).equals(api(p).itemId.get(item))) return null;
        }
        String id = "hg:" + series + ":" + kind + ":" + playlist.get(index);
        return HG.matcher(id).matches() ? id : null;
    }

    private static JSONObject media(String id, long ms, long duration, boolean running,
                                    boolean play, boolean ready, double speed) throws Exception {
        if (id == null || ms > LIMIT || !(speed >= .125 && speed <= 5)) return null;
        return new JSONObject().put("id", id).put("live", false).put("room", 0)
                .put("bvid", "").put("aid", 0).put("cid", 0).put("ep", 0).put("cached", false)
                .put("ms", Math.max(0L, ms)).put("duration", duration > 0 ? duration : -1L)
                .put("running", running).put("play", play).put("ready", ready).put("speed", speed);
    }

    static JSONObject preview(Activity a) {
        if (!player(a) || !SHOW.equals(a.getClass().getName())) return null;
        try {
            Object p = instance(a);
            if (p != null && ((boolean) api(p).ad.invoke(p) || api(p).item.invoke(p) != null)) return null;
            return media(identity(a, null), 0, -1, false, false, false, 1);
        } catch (Exception | LinkageError unsupported) { return null; }
    }

    static JSONObject sample(Activity a) {
        try {
            Object p = instance(a);
            if (p == null) return null;
            Controls c = api(p);
            if ((boolean) c.ad.invoke(p)) return null;
            String id = identity(a, p);
            if (id == null) return null;
            int state = (int) c.state.invoke(p);
            return media(id, (long) c.position.invoke(p), (long) c.duration.invoke(p),
                    (boolean) c.running.invoke(p), state != 4 && (boolean) c.wanted.invoke(p),
                    state == 3 || state == 4, c.speedOf(p));
        } catch (Exception | LinkageError unsupported) { return null; }
    }

    static boolean adjust(Activity a, long positionMs, boolean play, double speed) {
        if (positionMs < -1 || positionMs > LIMIT || !(speed >= .125 && speed <= 5)) return false;
        try {
            Object p = instance(a);
            if (p == null) return false;
            Controls c = api(p);
            if ((boolean) c.ad.invoke(p) || identity(a, p) == null) return false;
            boolean wanted = (boolean) c.wanted.invoke(p);
            if (wanted && !play) c.setPlay.invoke(p, false);
            if (positionMs >= 0) {
                long end = (long) c.duration.invoke(p);
                c.seek.invoke(p, end > 0 ? Math.min(end, positionMs) : positionMs, 5);
            }
            if (Math.abs(c.speedOf(p) - speed) > .0005) c.rate.invoke(p, (float) speed);
            if (!wanted && play) c.setPlay.invoke(p, true);
            return true;
        } catch (Exception | LinkageError unsupported) { return false; }
    }

    // Reuse XT's local history lookup for the currently selected account.
    // Only the matching item's original extras can reach our own explicit,
    // non-exported activity. Nothing from this method is sent over a room.
    private static void localNote(ClassLoader loader, String id, Intent intent) {
        try {
            Class<?> history = Class.forName("xt164.a.qf", false, loader);
            Method current = history.getMethod("b");
            String scope = (String) current.invoke(null);
            List<?> rows = (List<?>) history.getMethod("d", String.class).invoke(null, scope);
            for (Object row : rows) {
                Class<?> type = row.getClass();
                if (!id.equals(type.getField("a").get(row))) continue;
                if (!scope.equals(current.invoke(null))) return;
                String token = (String) type.getField("b").get(row);
                String source = (String) type.getField("r").get(row);
                if (token != null && !token.isEmpty()) {
                    intent.putExtra("xsecToken", token);
                    if (source != null && !source.isEmpty()) intent.putExtra("xsecSource", source);
                }
                return;
            }
        } catch (Exception | LinkageError missing) { /* XT also accepts a bare public note ID */ }
    }

    static boolean resolve(Activity a, JSONObject data, Consumer<Intent> ready) {
        if (a == null || a.isFinishing() || a.isDestroyed() || data == null || ready == null) return false;
        if (!(data.opt("id") instanceof String) || !(data.opt("ms") instanceof Number)
                || !Boolean.FALSE.equals(data.opt("live")) || !"".equals(data.opt("bvid"))) return false;
        for (String k : new String[]{"aid", "cid", "ep", "room"}) {
            Object value = data.opt(k);
            if (!(value instanceof Number) || ((Number) value).doubleValue() != 0) return false;
        }
        Number time = (Number) data.opt("ms");
        long ms = time.longValue();
        if (ms < 0 || ms > LIMIT || time.doubleValue() != ms) return false;
        String id = (String) data.opt("id");
        Matcher note = XHS.matcher(id), series = HG.matcher(id);
        if (note.matches()) {
            String key = note.group(1);
            Intent intent = new Intent().setClassName(a, NOTE).putExtra("noteId", key);
            ClassLoader loader = a.getClassLoader();
            LOOKUP.execute(() -> {
                localNote(loader, key, intent);
                a.runOnUiThread(() -> ready.accept(intent));
            });
            return true;
        }
        if (!series.matches()) return false;
        // A guest follows the host through episodes. Supply only the current
        // public video ID, leaving the native series history untouched (this
        // one-item guest list must not be recorded as the first episode).
        ArrayList<String> ids = new ArrayList<>();
        ids.add(series.group(3));
        Intent intent = new Intent().setClassName(a, SHOW).putExtra(GUEST_SERIES, series.group(1))
                .putExtra("content_type", Integer.parseInt(series.group(2)))
                .putStringArrayListExtra("vids", ids).putExtra("start_index", 0).putExtra("start_ms", ms);
        ready.accept(intent);
        return true;
    }

    static Runnable observe(Activity a, Runnable onChange) {
        if (onChange == null) return null;
        try {
            Object p = instance(a);
            if (p == null) return null;
            Object list = api(p).listeners.get(p);
            if (list.getClass().getField("h").getBoolean(list)) return null;
            Method remove = null;
            for (Method m : p.getClass().getMethods()) {
                if ("R".equals(m.getName()) && m.getParameterTypes().length == 1
                        && m.getParameterTypes()[0].isInterface()) { remove = m; break; }
            }
            if (remove == null) return null;
            Class<?> listener = remove.getParameterTypes()[0];
            // A proxy returning null for a primitive method would crash the
            // player when it dispatches an event on a different ABI.
            for (Method m : listener.getMethods())
                if (m.getDeclaringClass()!=Object.class && m.getReturnType()!=void.class) return null;
            Observation ticket = new Observation(a, p, onChange, remove);
            ticket.proxy = Proxy.newProxyInstance(listener.getClassLoader(), new Class<?>[]{listener}, ticket);
            list.getClass().getMethod("a", Object.class).invoke(list, ticket.proxy);
            return ticket;
        } catch (Exception | LinkageError unsupported) { return null; }
    }

    static boolean observing(Activity a, Runnable ticket) {
        return ticket instanceof Observation && ((Observation) ticket).current(a);
    }

    private static final class Observation implements Runnable, InvocationHandler {
        final WeakReference<Activity> owner;
        final WeakReference<Object> player;
        final Method remove;
        Object proxy;
        Runnable changed;
        Observation(Activity a, Object p, Runnable action, Method remove) {
            owner = new WeakReference<>(a);
            player = new WeakReference<>(p);
            this.remove = remove;
            changed = action;
        }
        boolean current(Activity a) {
            if (changed == null || a == null || owner.get() != a) return false;
            try {
                Object p = player.get();
                return p != null && instance(a) == p;
            } catch (Exception | LinkageError unsupported) { return false; }
        }
        @Override public Object invoke(Object self, Method method, Object[] args) {
            switch (method.getName()) {
                case "equals": return self == args[0];
                case "hashCode": return System.identityHashCode(self);
                case "toString": return "XtCinemaListener";
                case "s": // state
                case "o": // play when ready
                case "F": // running
                case "f": // discontinuity
                case "D": // media transition
                case "l": // speed
                    try {
                        if (current(owner.get())) changed.run();
                    } catch (RuntimeException | LinkageError ignored) {
                        // A detached session must not disrupt the native player.
                    }
                    break;
            }
            return null;
        }
        @Override public void run() {
            changed = null;
            Object p = player.get(), handle = proxy;
            proxy = null;
            if (p != null && handle != null) {
                try { remove.invoke(p, handle); }
                catch (Exception | LinkageError released) { /* released during a player change */ }
            }
        }
    }
}
