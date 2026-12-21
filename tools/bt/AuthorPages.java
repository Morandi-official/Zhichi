package cn.twoplay.arcade;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.os.Message;
import android.view.View;
import android.widget.Toast;

import java.lang.reflect.Field;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Adapter for the author activity in BT 0.9.45. Only recover broken video
 * list callbacks. BT still owns account state, requests, list rendering,
 * keyboard/touch focus, playback and all non-video tabs.
 */
final class AuthorPages extends Handler {
    private static final String SCREEN = "com.chinasoul.bt.UpSpaceActivity";
    private static final int SIZE = 40;
    private final Activity screen;
    private final ThreadPoolExecutor worker = new ThreadPoolExecutor(0, 1, 15,
        TimeUnit.SECONDS, new ArrayBlockingQueue<Runnable>(1),
        new ThreadPoolExecutor.DiscardOldestPolicy());
    private volatile Job active;
    private boolean closed;
    private List<?> visible = new ArrayList<Object>();
    private long visibleMid;
    // Only accessed on this screen's worker. No cross-author or disk cache.
    private final LinkedHashMap<String, Feed> feeds = new LinkedHashMap<>();
    private final LinkedHashMap<String, Long> favorites = new LinkedHashMap<>();

    private AuthorPages(Activity owner) {
        super(Looper.getMainLooper());
        screen = owner;
    }

    static void attach(Activity owner) {
        if (!SCREEN.equals(owner.getClass().getName())) return;
        try {
            Field field = owner.getClass().getField("l");
            Handler original = (Handler) field.get(owner);
            if (original.getClass() != Handler.class || original.getLooper() != Looper.getMainLooper()) return;
            field.setAccessible(true);
            field.set(owner, new AuthorPages(owner));
        } catch (Exception unsupported) { /* Leave the stock activity intact. */ }
    }

    static void detach(Activity owner) {
        if (!SCREEN.equals(owner.getClass().getName())) return;
        try {
            Object current = get(owner, "l");
            if (current instanceof AuthorPages) {
                AuthorPages pages = (AuthorPages) current;
                pages.closed = true;
                pages.active = null;
                pages.worker.shutdownNow();
                pages.removeCallbacksAndMessages(null);
            }
        } catch (Exception ignored) { }
    }

    private static Object get(Object target, String name) throws Exception {
        return target.getClass().getField(name).get(target);
    }

    private boolean videos() throws Exception {
        return get(screen, "j0") == Class.forName("a.vZ").getField("k").get(null);
    }

    @Override public void dispatchMessage(Message message) {
        Runnable action = message.getCallback();
        String name = action == null ? "" : action.getClass().getName();
        boolean first = name.equals("a.xs");
        boolean list = first || name.equals("a.Q4");
        if (list && !closed) {
            try {
                if (get(action, "o") == screen) {
                    Job job = new Job(action, first);
                    if (job.current()) {
                        cancel();
                        if (!valid(job.original, job.page, SIZE)) {
                            active = job;
                            postDelayed(job.timeout, 16000);
                            worker.execute(job);
                            return;
                        }
                    }
                }
            } catch (Exception unsupported) { /* Use the original callback. */ }
        }
        super.dispatchMessage(message);
        if (list || name.equals("a.S4")) remember();
    }

    private void remember() {
        try {
            List<?> items = (List<?>) get(screen, "x");
            if (closed || items.isEmpty() || !videos()) return;
            visibleMid = (long) get(screen, "o");
            visible = new ArrayList<Object>(items.subList(0, Math.min(80, items.size())));
        } catch (Exception ignored) { }
    }

    private void cancel() {
        Job old = active;
        active = null;
        if (old != null) removeCallbacks(old.timeout);
        worker.getQueue().clear();
    }

    private static JSONArray rows(JSONObject data) {
        JSONObject list = data == null ? null : data.optJSONObject("list");
        return list == null ? null : list.optJSONArray("vlist");
    }

    private static boolean valid(JSONObject data, int page, int size) {
        JSONObject meta = data == null ? null : data.optJSONObject("page");
        JSONArray list = rows(data);
        if (meta == null || list == null || meta.optInt("pn") != page ||
            meta.optInt("ps") != size || page <= 0 || list.length() > size) return false;
        int total = meta.optInt("count", -1);
        if (total < 0 || total == 0 && (page != 1 || list.length() != 0) ||
            total > 0 && (list.length() == 0 || (page - 1L) * size >= total)) return false;
        for (int i = 0; i < list.length(); i++) {
            JSONObject item = list.optJSONObject(i);
            if (item == null || item.optString("bvid", "").isEmpty()) return false;
        }
        return true;
    }

    private static JSONObject result(int page, int total, JSONArray rows) throws Exception {
        return new JSONObject().put("page", new JSONObject().put("pn", page)
            .put("ps", SIZE).put("count", total))
            .put("list", new JSONObject().put("vlist", rows));
    }

    private static JSONObject item(String bv, long aid, String title, String pic, int seconds,
                                   long created, long play, long comments) throws Exception {
        return new JSONObject().put("bvid", bv).put("aid", aid).put("title", title)
            .put("pic", pic).put("created", created).put("play", play).put("video_review", comments)
            .put("length", String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60));
    }

    private static final class Feed {
        long cursor;
        boolean more = true;
        final LinkedHashMap<String, JSONObject> items = new LinkedHashMap<>();
    }

    private final class Job implements Runnable {
        final boolean first, reverse;
        final long mid;
        final int sequence, group;
        final String order, query;
        final JSONObject original;
        final Object holder;
        final Class<?> callback;
        final List<?> saved;
        int page;
        String note;
        boolean partial;
        int detailBudget = 8;
        final Runnable timeout = () -> finish(null);

        Job(Runnable action, boolean start) throws Exception {
            first = start;
            callback = action.getClass();
            mid = (long) get(screen, "o");
            sequence = (int) get(action, "l");
            order = (String) get(action, first ? "p" : "m");
            reverse = "pubdate_asc".equals(order);
            query = reverse ? "pubdate" : order;
            original = (JSONObject) get(action, first ? "q" : "p");
            holder = first ? get(action, "m") : null;
            group = first ? (int) get(action, "n") : 0;
            page = first ? (int) get(holder, "k") : (int) get(action, "n");
            saved = mid == visibleMid ? visible : new ArrayList<Object>();
        }

        boolean current() throws Exception {
            return !closed && !screen.isFinishing() && !screen.isDestroyed() && mid > 0 &&
                mid == (long) get(screen, "o") && sequence == (int) get(screen, "P") &&
                order.equals(get(screen, "E")) && videos() && !(boolean) get(screen, "S") &&
                ("pubdate".equals(query) || "click".equals(query) || "stow".equals(query));
        }

        @Override public void run() {
            if (active != this) return;
            JSONObject data = null;
            try {
                Class<?> type = Class.forName("a.Z6");
                Object api = type.getField("a").get(null);
                try { data = smallPages(api); } catch (Exception unavailable) { }
                if (data == null && active == this) {
                    try { data = cursorPage(api); } catch (Exception unavailable) { }
                }
                if (data == null && active == this && first && group == 1) {
                    JSONObject meta = original == null ? null : original.optJSONObject("page");
                    int size = meta == null ? 0 : meta.optInt("ps");
                    if (size > 0 && size < SIZE && valid(original, 1, size) && !reverse) {
                        note = "仅显示平台返回的首批投稿，稍后可重试";
                        data = result(1, rows(original).length(), rows(original));
                    } else data = local(api);
                }
            } catch (Exception unavailable) { }
            final JSONObject response = data;
            if (active == this) post(() -> finish(response));
        }

        private JSONObject web(Object api, int pn) throws Exception {
            if (active != this) return null;
            return (JSONObject) api.getClass().getMethod("r2", long.class, String.class,
                int.class, String.class, int.class).invoke(api, mid, "", pn, query, SIZE / 2);
        }

        // BT groups 80 entries, made up of two 40-entry pages. Keep that
        // contract even if the service accepts only smaller result sets.
        private JSONObject smallPages(Object api) throws Exception {
            int half = SIZE / 2;
            JSONObject firstPage = null;
            if (first && reverse) {
                firstPage = web(api, 1);
                if (!valid(firstPage, 1, half)) return null;
                int count = firstPage.getJSONObject("page").getInt("count");
                int block = (count + 79) / 80 + 1 - group;
                page = Math.max(1, Math.min(block * 2, (count + SIZE - 1) / SIZE));
            }
            int start = (page - 1) * 2 + 1;
            JSONObject one = start == 1 && firstPage != null ? firstPage : web(api, start);
            if (!valid(one, start, half)) return null;
            int count = one.getJSONObject("page").getInt("count");
            JSONArray list = rows(one);
            JSONArray merged = new JSONArray();
            for (int i = 0; i < list.length(); i++) merged.put(list.get(i));
            if (start * half < count) {
                if (list.length() != half) return null;
                JSONObject two = web(api, start + 1);
                if (!valid(two, start + 1, half)) return null;
                JSONArray next = rows(two);
                for (int i = 0; i < next.length(); i++) merged.put(next.get(i));
            }
            return result(page, count, merged);
        }

        private JSONObject cursorPage(Object api) throws Exception {
            if (reverse) return null; // An incomplete cursor cannot identify the oldest post.
            String key = mid + "/" + query;
            Feed feed = feeds.get(key);
            if ((first && page == 1) || feed == null) {
                feed = new Feed();
                feeds.put(key, feed);
            }
            int start = (page - 1) * SIZE;
            // Fetch one real item beyond a page boundary when possible.
            // Never invent a total, spin on a repeated cursor or prefetch a channel.
            for (int tries = 0; tries < 3 && active == this && feed.more &&
                    feed.items.size() <= start + SIZE; tries++) {
                JSONObject data = (JSONObject) api.getClass().getMethod("Y0", long.class,
                    long.class, String.class).invoke(api, mid, feed.cursor, query);
                JSONArray array = data == null ? null : data.optJSONArray("item");
                if (array == null) return null;
                // Some app responses ignore "stow" and simply return the latest
                // page. Only use them as a full ranking when the order is
                // confirmed. Otherwise rank cards with actual counts below.
                boolean verify = query.equals("stow") && !"stow".equals(data.optString("order"));
                int before = feed.items.size();
                long last = feed.cursor;
                for (int i = 0; i < array.length(); i++) {
                    JSONObject v = array.getJSONObject(i);
                    last = v.optLong("param");
                    String bv = v.optString("bvid", "");
                    if (last <= 0 || bv.isEmpty() || (v.optLong("mid") > 0 && v.optLong("mid") != mid)) continue;
                    JSONObject converted = item(bv, last, v.optString("title"), v.optString("cover"),
                        v.optInt("duration"), v.optLong("ctime"), v.optLong("play"), v.optLong("danmaku"));
                    String length = v.optString("duration", v.optString("length", ""));
                    if (length.matches("[0-9]{1,5}(:[0-9]{2}){1,2}")) converted.put("length", length);
                    else if (length.matches("[0-9]{1,7}")) {
                        int seconds = Integer.parseInt(length);
                        converted.put("length", String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60));
                    }
                    if (verify) {
                        JSONObject stats = v.optJSONObject("stat");
                        long fav = v.optLong("favorite", v.optLong("favorites",
                            stats == null ? -1 : stats.optLong("favorite", -1)));
                        if (fav >= 0) favorites.put(bv, fav);
                    }
                    JSONArray badges = v.optJSONArray("badges");
                    if (badges != null && badges.toString().contains("充电")) converted.put("is_charging_arc", true);
                    feed.items.put(bv, converted);
                }
                if (verify) {
                    if (!first || group != 1 || feed.items.isEmpty()) return null;
                    return rank(api, new ArrayList<>(feed.items.values()));
                }
                feed.more = data.optBoolean("has_next") && last > 0 &&
                    last != feed.cursor && feed.items.size() > before;
                feed.cursor = last;
            }
            int total = feed.items.size();
            if (start < 0 || start >= total) return null;
            JSONArray list = new JSONArray();
            int offset = 0;
            for (JSONObject row : feed.items.values()) {
                if (offset++ >= start) list.put(row);
                if (list.length() == SIZE) break;
            }
            if (feed.more && first) note = "已按公开投稿排序，继续翻页加载更多";
            return result(page, total, list);
        }

        // Final fallback: only the current author's already displayed cards.
        // Don't substitute plays for favorites or make unbounded detail requests.
        private JSONObject local(Object api) throws Exception {
            ArrayList<JSONObject> cards = new ArrayList<>();
            for (Object video : saved) {
                if (active != this || cards.size() >= SIZE) break;
                long aid = (long) get(video, "l");
                String bv = (String) get(video, "a");
                if (bv.isEmpty() || (long) get(video, "f") != mid) continue;
                JSONObject row = item(bv, aid, (String) get(video, "b"), (String) get(video, "c"),
                    (int) get(video, "i"), (long) get(video, "j"), (long) get(video, "g"), (long) get(video, "h"));
                cards.add(row);
            }
            return rank(api, cards);
        }

        private JSONObject rank(Object api, ArrayList<JSONObject> cards) throws Exception {
            boolean byFav = query.equals("stow");
            String metric = byFav ? "favorite" : query.equals("click") ? "play" : "created";
            ArrayList<JSONObject> list = new ArrayList<>();
            for (JSONObject row : cards) {
                if (active != this || list.size() >= SIZE) break;
                if (byFav) {
                    String bv = row.getString("bvid");
                    long aid = row.getLong("aid");
                    Long fav = favorites.get(bv);
                    if (fav == null && detailBudget > 0) {
                        detailBudget--;
                        Object info = api.getClass().getMethod("e1", long.class, String.class).invoke(api, aid, bv);
                        if (info == null) { detailBudget = 0; continue; }
                        fav = (long) get(info, "s");
                        if (fav >= 0) favorites.put(bv, fav);
                    }
                    if (fav == null || fav < 0) continue;
                    row.put("favorite", fav);
                }
                list.add(row);
            }
            if (list.isEmpty()) return null;
            list.sort((a, b) -> Long.compare(b.optLong(metric), a.optLong(metric)));
            partial = true;
            note = "仅对已加载的 " + list.size() + " 个视频排序，登录后可重试完整列表";
            page = 1;
            return result(1, list.size(), new JSONArray(list));
        }

        private void finish(JSONObject data) {
            if (active != this) return;
            cancel();
            try {
                if (!current()) return;
                if (valid(data, page, SIZE)) {
                    Runnable render;
                    if (first) {
                        holder.getClass().getField("k").setInt(holder, page);
                        render = (Runnable) callback.getConstructor(screen.getClass(), int.class,
                            String.class, JSONObject.class, holder.getClass(), int.class)
                            .newInstance(screen, sequence, order, data, holder, group);
                    } else {
                        render = (Runnable) callback.getConstructor(screen.getClass(), int.class,
                            String.class, JSONObject.class, int.class)
                            .newInstance(screen, sequence, order, data, page);
                    }
                    render.run();
                    if (!partial) remember();
                    if (note != null) Toast.makeText(screen, note, Toast.LENGTH_LONG).show();
                    return;
                }
                screen.getClass().getField("O").setBoolean(screen, false);
                View progress = (View) get(screen, "w");
                if (progress != null) progress.setVisibility(View.GONE);
                Toast.makeText(screen, "暂时无法获取公开投稿，请稍后重试或登录后查看", Toast.LENGTH_LONG).show();
            } catch (Exception unsupported) { /* A closed activity must never be reopened. */ }
        }
    }
}
