package cn.twoplay.arcade;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.net.Uri;
import android.os.Bundle;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.util.TypedValue;
import android.view.View;
import android.widget.RemoteViews;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/** The launcher only receives the visible rows. There is no separate widget copy
 * of the journal or its outbox. An old task tap must refer to exactly that edit. */
public final class DayWidget extends AppWidgetProvider {
    private static final String ACTION = "cn.twoplay.arcade.DAY_WIDGET";
    private static final String PAGES = "day_widget_pages";
    private static final String[] SKY = {"晴天", "多云", "阴天", "雾天", "雪天", "雨天", "雷雨"};
    private static final int[] TILES = {
        R.drawable.day_widget_sky0, R.drawable.day_widget_sky1, R.drawable.day_widget_sky2,
        R.drawable.day_widget_sky3, R.drawable.day_widget_sky4, R.drawable.day_widget_sky5,
        R.drawable.day_widget_sky6
    };
    private static final int[] PICKS = {
        R.id.day_widget_sky0, R.id.day_widget_sky1, R.id.day_widget_sky2,
        R.id.day_widget_sky3, R.id.day_widget_sky4, R.id.day_widget_sky5,
        R.id.day_widget_sky6
    };

    @Override public void onEnabled(Context c) {
        DayData.schedule(c, true);
    }

    @Override public void onDisabled(Context c) {
        DayData.schedule(c, false);
    }

    @Override public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        render(c);
        DayData.refresh(c);
    }

    @Override public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, Bundle options) {
        render(c);
    }

    @Override public void onDeleted(Context c, int[] ids) {
        SharedPreferences.Editor edit = c.getSharedPreferences(PAGES, 0).edit();
        for (int id : ids) edit.remove(Integer.toString(id));
        edit.apply();
    }

    @Override public void onReceive(Context c, Intent intent) {
        if (!ACTION.equals(intent.getAction())) {
            super.onReceive(c, intent);
            return;
        }
        int id = intent.getIntExtra("widget", -1);
        if (id <= 0) return;
        String op = intent.getStringExtra("op");
        if ("toggle".equals(op)) {
            if (!DayData.toggle(c, intent.getStringExtra("date"),
                    intent.getIntExtra("index", -1), intent.getStringExtra("version"))) render(c);
        } else if ("page".equals(op)) {
            c.getSharedPreferences(PAGES, 0).edit()
                .putInt(Integer.toString(id), intent.getIntExtra("index", 0)).apply();
            render(c);
        } else if ("refresh".equals(op)) {
            render(c);
            DayData.refresh(c);
        }
    }

    // The URI differentiates immutable taps across widgets, orientations, pages
    // and revisions. Never put a task's text or anyone's name in this URI.
    private static PendingIntent action(Context c, int id, String op, int index, String date, String version) {
        Uri key = new Uri.Builder().scheme("zhichi-day").authority("widget")
            .appendPath(String.valueOf(id)).appendPath(op).appendPath(String.valueOf(index))
            .appendPath(date).appendPath(version).build();
        Intent i = new Intent(c, DayWidget.class).setAction(ACTION).setData(key)
            .putExtra("widget", id).putExtra("op", op).putExtra("date", date)
            .putExtra("index", index).putExtra("version", version);
        return PendingIntent.getBroadcast(c, id, i, PendingIntent.FLAG_IMMUTABLE);
    }

    private static final class Line {
        final JSONObject row, entry, task;
        final int index;
        final String message;
        Line(JSONObject row, JSONObject entry, JSONObject task, int index, String message) {
            this.row = row;
            this.entry = entry;
            this.task = task;
            this.index = index;
            this.message = message;
        }
    }

    private static int sky(JSONObject entry) {
        int n = entry.optInt("end", entry.optInt("sky", 0));
        return n < 0 || n >= SKY.length ? 0 : n;
    }

    /** Pin one line from each person's newest day on a small widget. Keep all
     * further tasks, notes and reviews reachable without opening the app. */
    private static final class Feed {
        final LocalDate now = LocalDate.now();
        final String today = now.toString(), yesterday = now.minusDays(1).toString();
        final List<Line> lines = new ArrayList<>();
        final String me, peer;
        int completed;
        boolean pending;

        Feed(JSONObject data) {
            JSONObject mine = data.optJSONObject("me"), partner = data.optJSONObject("peer");
            me = mine == null ? "我" : mine.optString("name", "我");
            peer = partner == null ? "伙伴" : partner.optString("name", "伙伴");
            JSONArray rows = data.optJSONArray("rows");
            if (rows == null) return;
            boolean paired = partner != null && !data.optString("pair", "").isEmpty();
            boolean firstMine = true, firstPeer = true;
            List<Line> rest = new ArrayList<>();
            for (int n = 0; n < rows.length(); n++) {
                JSONObject row = rows.optJSONObject(n);
                if (row == null) continue;
                boolean own = row.optBoolean("mine");
                if (!own && (!paired || !row.optBoolean("shared"))) continue;
                JSONObject e = row.optJSONObject("entry");
                if (e == null) continue;
                boolean current = today.equals(e.optString("date"));
                pending |= own && row.optBoolean("pending");
                int start = rest.size();
                JSONArray tasks = e.optJSONArray("items");
                if (tasks != null) {
                    for (int j = 0; j < tasks.length(); j++) {
                        JSONObject task = tasks.optJSONObject(j);
                        if (task == null) continue;
                        if (current && own && task.optBoolean("done")) completed++;
                        String time = task.optString("time");
                        rest.add(new Line(row, e, task, j, (time.isEmpty() ? "" : time + "  ")
                            + task.optString("text")));
                    }
                }
                String note = e.optString("note").trim();
                if (!note.isEmpty()) rest.add(new Line(row, e, null, -1, note));
                JSONArray after = e.optJSONArray("after");
                if (after != null) {
                    for (int j = after.length() - 1; j >= 0; j--) {
                        JSONObject review = after.optJSONObject(j);
                        if (review != null) rest.add(new Line(row, e, null, -1, "回顾  " + review.optString("text")));
                    }
                }
                if (rest.size() == start) rest.add(new Line(row, e, null, -1, SKY[sky(e)]));
                if (own ? firstMine : firstPeer) {
                    lines.add(rest.remove(start));
                    if (own) firstMine = false;
                    else firstPeer = false;
                }
            }
            lines.addAll(rest);
        }

        String dateLabel(String date) {
            if (today.equals(date)) return "";
            if (yesterday.equals(date)) return "昨天";
            if (date.length() != 10) return date;
            return date.substring(5, 7) + "/" + date.substring(8);
        }
    }

    private static RemoteViews line(Context c, int id, Feed feed, Line line, int ink, int muted, int dp) {
        RemoteViews item = new RemoteViews(c.getPackageName(), R.layout.day_widget_line);
        boolean own = line.row.optBoolean("mine");
        boolean done = line.task != null && line.task.optBoolean("done");
        String date = line.entry.optString("date");
        boolean interactive = own && line.task != null &&
            (feed.today.equals(date) || feed.yesterday.equals(date));
        String name = own ? feed.me : feed.peer;
        String label = feed.dateLabel(date);
        int mood = sky(line.entry);
        item.setImageViewResource(R.id.day_widget_mood, TILES[mood]);
        item.setTextViewText(R.id.day_widget_name, name);
        item.setTextViewText(R.id.day_widget_date, label);
        item.setTextColor(R.id.day_widget_name, muted);
        item.setTextColor(R.id.day_widget_date, muted);
        item.setViewVisibility(R.id.day_widget_date, label.isEmpty() ? View.GONE : View.VISIBLE);
        item.setContentDescription(R.id.day_widget_name, name + "，" + date + "，" + SKY[mood] +
            (own && !line.row.optBoolean("shared") ? "，仅自己" : ""));
        PendingIntent open = DayData.open(c, date, 70000000 + date.hashCode());
        item.setOnClickPendingIntent(R.id.day_widget_name, open);
        item.setOnClickPendingIntent(R.id.day_widget_date, open);
        item.setOnClickPendingIntent(R.id.day_widget_mood, open);
        SpannableString message = new SpannableString(line.message.replace('\n', ' '));
        if (done) message.setSpan(new StrikethroughSpan(), 0, message.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        item.setTextViewText(R.id.day_widget_text, message);
        item.setTextColor(R.id.day_widget_text, done ? muted : ink);
        item.setTextViewTextSize(R.id.day_widget_text, TypedValue.COMPLEX_UNIT_SP, dp >= 32 ? 16 : 14);
        item.setViewVisibility(R.id.day_widget_check, interactive || done ? View.VISIBLE : View.GONE);
        item.setImageViewResource(R.id.day_widget_check, done ? R.drawable.day_widget_done : R.drawable.day_widget_todo);
        if (interactive) {
            item.setContentDescription(R.id.day_widget_toggle, (done ? "撤销完成：" : "完成：") + line.message);
            item.setOnClickPendingIntent(R.id.day_widget_toggle,
                action(c, id, "toggle", line.index, date, DayData.tag(line.row, line.index)));
        } else {
            item.setContentDescription(R.id.day_widget_toggle, name + (done ? " 已完成：" : "：") + line.message);
            item.setOnClickPendingIntent(R.id.day_widget_toggle, open);
        }
        return item;
    }

    private static RemoteViews page(Context c, int id, Feed feed, int width, int height) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.day_widget);
        Configuration cfg = c.getResources().getConfiguration();
        boolean night = (cfg.uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
        int ink = night ? 0xfffff7ec : 0xff27241f;
        int muted = night ? 0xffdfd3cc : 0xff64594f;
        int total = feed.lines.size();
        // 28dp header + 34dp weather + 6dp padding. Most 4x2 hosts have
        // 110dp of usable height, large tablet and 4x4 hosts get more rows.
        boolean palette = height >= 88;
        int content = Math.max(16, height - (palette ? 68 : 34));
        int limit = content / Math.max(18, Math.round(18 * cfg.fontScale));
        int rows = Math.max(1, Math.min(8, Math.min(limit, Math.max(2, content / 26))));
        int pages = Math.max(1, (total + rows - 1) / rows);
        int first = c.getSharedPreferences(PAGES, 0).getInt(Integer.toString(id), 0);
        int page = first < 0 || first >= total ? 0 : first / rows;
        int start = page * rows, end = Math.min(start + rows, total);
        String title = feed.now.getMonthValue() + "月" + feed.now.getDayOfMonth() + "日  周"
            + "一二三四五六日".charAt(feed.now.getDayOfWeek().getValue() - 1);
        if (width >= (pages > 1 ? 286 : 218) * cfg.fontScale) {
            if (feed.pending) title += "  ·  待同步";
            else if (feed.completed > 0) title += "  ·  做完" + feed.completed + "件";
        }
        PendingIntent home = DayData.open(c, "day", 70100);
        v.setOnClickPendingIntent(R.id.day_widget_root, home);
        v.setOnClickPendingIntent(R.id.day_widget_title, home);
        v.setOnClickPendingIntent(R.id.day_widget_empty, DayData.open(c, "compose", 70101));
        v.setTextViewText(R.id.day_widget_title, title);
        v.setViewVisibility(R.id.day_widget_palette, palette ? View.VISIBLE : View.GONE);
        v.setImageViewResource(R.id.day_widget_backdrop, night ? R.drawable.day_widget_night : R.drawable.day_widget_cream);
        v.setTextColor(R.id.day_widget_title, muted);
        v.setTextColor(R.id.day_widget_intro, ink);
        v.setTextColor(R.id.day_widget_hint, muted);
        v.setTextColor(R.id.day_widget_page, muted);
        v.setInt(R.id.day_widget_refresh, "setColorFilter", muted);
        v.setOnClickPendingIntent(R.id.day_widget_refresh, action(c, id, "refresh", 0, "", ""));
        v.setViewVisibility(R.id.day_widget_hint, content >= 36 * cfg.fontScale ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.day_widget_empty, total == 0 ? View.VISIBLE : View.GONE);
        v.setViewVisibility(R.id.day_widget_feed, total > 0 ? View.VISIBLE : View.GONE);
        v.removeAllViews(R.id.day_widget_feed);
        for (int i = start; i < end; i++) {
            v.addView(R.id.day_widget_feed, line(c, id, feed, feed.lines.get(i), ink, muted, content / (end - start)));
        }
        for (int button : new int[] {R.id.day_widget_prev, R.id.day_widget_next, R.id.day_widget_page}) {
            v.setViewVisibility(button, pages > 1 ? View.VISIBLE : View.GONE);
        }
        if (pages > 1) {
            v.setTextViewText(R.id.day_widget_page, (page + 1) + "/" + pages);
            v.setInt(R.id.day_widget_next, "setColorFilter", muted);
            v.setInt(R.id.day_widget_prev, "setColorFilter", muted);
            v.setOnClickPendingIntent(R.id.day_widget_next, action(c, id, "page", (page + 1) % pages * rows, "", ""));
            v.setOnClickPendingIntent(R.id.day_widget_prev, action(c, id, "page", (page + pages - 1) % pages * rows, "", ""));
        }
        for (int i = 0; i < SKY.length; i++) {
            v.setContentDescription(PICKS[i], SKY[i] + "，写日常");
            v.setOnClickPendingIntent(PICKS[i], DayData.open(c, "sky" + i, 70102 + i));
        }
        return v;
    }

    static void render(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        if (manager == null) return;
        int[] ids = manager.getAppWidgetIds(new ComponentName(c, DayWidget.class));
        if (ids == null || ids.length == 0) return;
        JSONObject snapshot = DayData.snapshot(c);
        Feed feed = new Feed(snapshot == null ? new JSONObject() : snapshot);
        for (int id : ids) {
            Bundle sizes = manager.getAppWidgetOptions(id);
            int w = sizes.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 280);
            int h = sizes.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110);
            int wide = sizes.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, w);
            int low = sizes.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, h);
            RemoteViews portrait = page(c, id, feed, w, h);
            RemoteViews both = low == h && wide == w ? portrait :
                new RemoteViews(page(c, id, feed, wide, low), portrait);
            try { manager.updateAppWidget(id, both); }
            catch (IllegalArgumentException | SecurityException ignored) { /* removed concurrently */ }
        }
    }
}
