package cn.twoplay.arcade;

import android.os.Handler;
import android.widget.Toast;
import com.chinasoul.bt.UpSpaceActivity;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/** Exercise the release adapter with the same two result callbacks as BT. */
public final class CheckAuthors {
    static final Thread main = Thread.currentThread();
    static final List<String> history = new ArrayList<>();
    static String mode;
    static int lookups;
    static CountDownLatch entered, release;

    static JSONObject webData(int pn, int ps, int count) throws Exception {
        JSONArray rows = new JSONArray();
        for (int i = (pn - 1) * ps; i < Math.min(count, pn * ps); i++) {
            rows.put(new JSONObject().put("bvid", "BV" + i).put("aid", i + 1));
        }
        return new JSONObject().put("page", new JSONObject().put("pn", pn)
            .put("ps", ps).put("count", count)).put("list", new JSONObject().put("vlist", rows));
    }

    public static JSONObject web(long mid, int pn, String order, int ps) throws Exception {
        assert Thread.currentThread() != main && mid == 45 && ps == 20;
        history.add(order + "/" + pn);
        if (mode.equals("delay") && order.equals("pubdate")) {
            entered.countDown();
            release.await(3, TimeUnit.SECONDS);
        }
        if (mode.equals("fail") || mode.equals("app") || mode.equals("loop") || mode.equals("unconfirmed")) return null;
        return webData(pn, ps, 89);
    }

    public static JSONObject app(long mid, long cursor, String order) throws Exception {
        assert Thread.currentThread() != main && mid == 45;
        history.add(order + "@" + cursor);
        if (mode.equals("fail")) return null;
        JSONArray rows = new JSONArray();
        int first = mode.equals("loop") ? 0 : (int)cursor;
        for (int i = first; i < Math.min(85, first + 30); i++) {
            rows.put(new JSONObject().put("bvid", "BV" + i).put("param", i + 1)
                .put("duration", 3730).put("ctime", 2323).put("cover", "//foo.example/a")
                .put("title", "投稿 " + i).put("play", 99).put("danmaku", 42));
        }
        return new JSONObject().put("item", rows).put("order", mode.equals("unconfirmed") ? "pubdate" : order).put("has_next", first + 30 < 85);
    }

    public static long favorites(long aid) {
        assert Thread.currentThread() != main;
        lookups++;
        return aid == 4 ? 8000 : 100;
    }

    static UpSpaceActivity open(String test) {
        mode = test;
        history.clear();
        lookups = 0;
        Toast.last = null;
        UpSpaceActivity screen = new UpSpaceActivity();
        screen.o = 45;
        AuthorPages.attach(screen);
        AuthorPages.attach(screen);
        assert screen.l instanceof AuthorPages;
        return screen;
    }

    static void request(UpSpaceActivity ui, String order, int pn, boolean append, JSONObject raw) {
        ui.E = order;
        ui.P++;
        ui.O = true;
        ui.calls = 0;
        ui.result = null;
        a.SM page = new a.SM();
        page.k = pn;
        ui.l.post(append ? new a.Q4(ui, ui.P, order, raw, pn)
            : new a.xs(ui, ui.P, order, raw, page, (pn + 1) / 2));
        Handler.drain();
    }

    static JSONArray rendered(UpSpaceActivity ui, int page, int count, int size) throws Exception {
        for (int i = 0; i < 400 && ui.calls == 0; i++) {
            Thread.sleep(5);
            Handler.drain();
        }
        assert ui.calls == 1 && ui.result != null : history + " " + Toast.last;
        JSONObject metadata = ui.result.getJSONObject("page");
        assert metadata.getInt("ps") == 40 && metadata.getInt("pn") == page && metadata.getInt("count") == count : metadata;
        JSONArray rows = ui.result.getJSONObject("list").getJSONArray("vlist");
        assert rows.length() == size;
        return rows;
    }

    static void ordered(String sort) throws Exception {
        UpSpaceActivity ui = open("web");
        JSONObject good = webData(1, 40, 42);
        request(ui, sort, 1, false, good);
        assert ui.result == good && history.isEmpty();
        request(ui, sort, 1, false, null);
        assert rendered(ui, 1, 89, 40).getJSONObject(39).getString("bvid").equals("BV39");
        assert history.equals(Arrays.asList(sort + "/1", sort + "/2"));
        request(ui, sort, 2, true, webData(1, 40, 89));
        assert rendered(ui, 2, 89, 40).getJSONObject(0).getString("bvid").equals("BV40");
        request(ui, sort, 3, false, new JSONObject());
        assert rendered(ui, 3, 89, 9).getJSONObject(8).getString("bvid").equals("BV88");
        assert history.size() == 5;
        AuthorPages.detach(ui);

        ui = open("app");
        request(ui, sort, 1, false, null);
        JSONObject converted = rendered(ui, 1, 60, 40).getJSONObject(0);
        assert converted.getString("length").equals("62:10") && converted.getLong("created") == 2323;
        assert converted.getLong("play") == 99 && converted.getLong("video_review") == 42;
        assert history.contains(sort + "@0") && history.contains(sort + "@30");
        request(ui, sort, 2, true, null);
        assert rendered(ui, 2, 85, 40).getJSONObject(0).getString("bvid").equals("BV40");
        request(ui, sort, 3, false, null);
        assert rendered(ui, 3, 85, 5).getJSONObject(4).getString("bvid").equals("BV84");
        AuthorPages.detach(ui);
    }

    static void local() throws Exception {
        UpSpaceActivity ui = open("fail");
        for (int i = 1; i <= 10; ++i) {
            a.T10 video = new a.T10();
            video.f = 45;
            video.l = i;
            video.a = "BV" + i;
            video.g = i == 2 ? 5000 : i;
            video.j = i;
            ui.x.add(video);
        }
        ui.l.post(new a.S4());
        Handler.drain();
        ui.x.clear();
        request(ui, "pubdate", 1, false, null);
        assert rendered(ui, 1, 10, 10).getJSONObject(0).getLong("aid") == 10;
        request(ui, "click", 1, false, null);
        assert rendered(ui, 1, 10, 10).getJSONObject(0).getLong("aid") == 2;
        request(ui, "stow", 1, false, null);
        assert rendered(ui, 1, 8, 8).getJSONObject(0).getLong("aid") == 4;
        assert Toast.last.contains("仅对已加载") && lookups == 8;
        AuthorPages.detach(ui);

        ui = open("fail");
        request(ui, "stow", 1, false, null);
        for (int i = 0; i < 300 && ui.O; i++) { Thread.sleep(5); Handler.drain(); }
        assert ui.calls == 0 && !ui.O && ui.w.visibility == 8 && Toast.last.contains("重试");
        AuthorPages.detach(ui);
    }

    static void race(int end) throws Exception {
        UpSpaceActivity ui = open("delay");
        entered = new CountDownLatch(1);
        release = new CountDownLatch(1);
        request(ui, "pubdate", 1, false, null);
        assert entered.await(2, TimeUnit.SECONDS);
        if (end == 0) request(ui, "click", 1, false, null);
        if (end == 1) { ui.destroyed = true; AuthorPages.detach(ui); }
        if (end == 2) Handler.fireDelayed();
        if (end == 3) { ui.P++; ui.j0 = a.vZ.m; }
        release.countDown();
        if (end == 0) {
            rendered(ui, 1, 89, 40);
            assert history.equals(Arrays.asList("pubdate/1", "click/1", "click/2"));
        }
        Thread.sleep(35);
        Handler.drain();
        assert ui.calls == (end == 0 ? 1 : 0);
        assert (end == 2) == (Toast.last != null);
        AuthorPages.detach(ui);
    }

    public static void main(String[] args) throws Exception {
        for (String sort : Arrays.asList("pubdate", "click", "stow")) ordered(sort);
        UpSpaceActivity ui = open("web");
        request(ui, "pubdate_asc", 1, false, null);
        rendered(ui, 3, 89, 9);
        AuthorPages.detach(ui);
        ui = open("loop");
        request(ui, "click", 1, false, null);
        rendered(ui, 1, 30, 30);
        assert history.size() == 3;
        AuthorPages.detach(ui);
        ui = open("unconfirmed");
        request(ui, "stow", 1, false, null);
        assert rendered(ui, 1, 8, 8).getJSONObject(0).getLong("aid") == 4 && lookups == 8;
        AuthorPages.detach(ui);
        ui = open("app");
        request(ui, "pubdate", 1, false, null);
        rendered(ui, 1, 60, 40);
        assert ui.x.size() == 40;
        ui.x.clear();
        mode = "fail";
        request(ui, "stow", 1, false, null);
        assert rendered(ui, 1, 8, 8).getJSONObject(0).getLong("aid") == 4;
        AuthorPages.detach(ui);
        ui = open("fail");
        request(ui, "click", 1, false, webData(1, 30, 62));
        rendered(ui, 1, 30, 30);
        AuthorPages.detach(ui);
        local();
        for (int i = 0; i < 4; i++) race(i);
        System.out.println("Author pages: all three sorts, valid passthrough, reverse, paging, cursor, "
            + "local metrics, timeout, tab switch and teardown passed (offline JVM).");
    }
}
