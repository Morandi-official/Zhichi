package cn.twoplay.arcade;

import a.Ly;
import a.P4;
import android.os.Handler;
import android.view.View;
import com.chinasoul.bt.NativeMainActivity;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.json.JSONObject;

/** All identifiers and responses are synthetic. Nothing is sent over a network. */
public final class CheckLogin {
    static final String OLD = "mock-old-tag";
    static final String FRESH = "mock-new-tag";
    static final String PREFIX = "https://passport.bilibili.com/h5-app/passport/login/scan?navhide=1&qrcode_key=";
    static final Thread ui = Thread.currentThread();

    static class Service implements WebLogin.Service {
        final List<String> calls = new ArrayList<>();
        int oldStatus = 86038;
        int freshStatus = 86101;
        String fresh = FRESH;
        boolean offMain;
        CountDownLatch slow;
        public JSONObject get(String operation, String key) throws Exception {
            if (offMain) assert Thread.currentThread() != ui;
            if (slow != null) slow.await(1, TimeUnit.SECONDS);
            calls.add(operation);
            JSONObject data = new JSONObject();
            if ("poll".equals(operation)) {
                assert OLD.equals(key) || FRESH.equals(key);
                data.put("code", OLD.equals(key) ? oldStatus : freshStatus);
            } else {
                assert "generate".equals(operation);
                data.put("url", PREFIX + fresh).put("qrcode_key", fresh);
            }
            return new JSONObject().put("code", 0).put("data", data);
        }
    }

    static void checkCodes() {
        Service immediate = new Service();
        assert WebLogin.check(immediate, PREFIX + FRESH, FRESH, "").key.equals(FRESH);
        assert immediate.calls.equals(Arrays.asList("poll"));
        String account = "https://account.bilibili.com/h5/account-h5/auth/scan-web?navhide=1&callback=close"
            + "&qrcode_key=" + FRESH + "&from=main-fe-header";
        assert WebLogin.check(immediate, account, FRESH, "").url.equals(account);
        assert immediate.calls.equals(Arrays.asList("poll", "poll"));
        for (int status : new int[]{86038, 86090, 0}) {
            Service stale = new Service();
            stale.oldStatus = status;
            WebLogin.Ticket newCode = WebLogin.check(stale, PREFIX + OLD, OLD, "");
            assert newCode.url.equals(PREFIX + FRESH) && newCode.key.equals(FRESH);
            assert stale.calls.equals(Arrays.asList("poll", "generate", "poll"));
        }
        Service repeat = new Service();
        repeat.fresh = OLD;
        assert WebLogin.check(repeat, PREFIX + OLD, OLD, OLD) == null;
        assert repeat.calls.equals(Arrays.asList("generate"));
        Service bad = new Service();
        bad.freshStatus = 86038;
        assert WebLogin.check(bad, PREFIX + OLD, OLD, "") == null;
        assert bad.calls.size() == 3;
        for (String wrong : Arrays.asList("", PREFIX + FRESH, PREFIX + OLD + "&qrcode_key=" + OLD,
                PREFIX.replace("https:", "http:") + OLD,
                PREFIX.replace("passport.bilibili.com", "account.bilibili.com") + OLD,
                PREFIX.replace("passport.bilibili.com", "passport.bilibili.com:8888") + OLD,
                PREFIX.replace("bilibili.com", "bilibili.com.example.invalid") + OLD,
                PREFIX.replace("https://", "https://untrusted@") + OLD)) {
            Service invalid = new Service();
            assert WebLogin.check(invalid, wrong, OLD, "").key.equals(FRESH);
            assert invalid.calls.equals(Arrays.asList("generate", "poll"));
        }
        assert WebLogin.check((op, k) -> null, PREFIX + OLD, OLD, "") == null;
        assert WebLogin.check((op, k) -> new JSONObject().put("code", -1), PREFIX + OLD, OLD, "") == null;
        assert WebLogin.check((op, k) -> { throw new Exception(); }, PREFIX + OLD, OLD, "") == null;
    }

    static void waitFor(Ly tab, int count) throws Exception {
        for (int i = 0; i < 300 && tab.writes < count; ++i) {
            Thread.sleep(5);
            Handler.drain();
        }
        assert tab.writes == count;
    }

    public static void main(String[] args) throws Exception {
        checkCodes();
        NativeMainActivity screen = new NativeMainActivity();
        WebLogin.attach(screen);
        screen.getWindow().root.observer.layout();
        Ly dynamic = new Ly();
        screen.I[8] = dynamic;
        screen.getWindow().root.observer.layout();
        assert dynamic.n instanceof WebLogin;

        Ly tab = new Ly();
        Service service = new Service();
        service.offMain = true;
        WebLogin adapter = WebLogin.install(tab, service);
        assert tab.n == adapter && WebLogin.install(tab, service) == adapter;
        Ly.L0.put(0, "TV");
        Ly.L0.put(1, OLD);
        tab.B = OLD;
        tab.q.image = new Object();
        tab.r.visibility = View.GONE;
        adapter.layout();
        assert tab.cancelled == 1 && tab.B.isEmpty() && tab.q.image == null;
        assert !Ly.L0.containsKey(1) && Ly.L0.get(0).equals("TV");
        tab.n.post(new P4(tab, 1, 22, PREFIX + OLD, OLD));
        waitFor(tab, 1);
        assert tab.B.equals(FRESH) && tab.C.equals(PREFIX + FRESH) && tab.sequence == 22;
        assert service.calls.equals(Arrays.asList("generate", "poll"));
        assert tab.q.image != null;
        tab.r.visibility = View.VISIBLE;
        adapter.layout();
        assert tab.cancelled == 2 && tab.C.isEmpty() && tab.q.image == null;

        tab.M = 0;
        tab.n.post(new P4(tab, 0, 23, "TV-original", "mock-tv"));
        waitFor(tab, 2);
        assert tab.C.equals("TV-original") && tab.B.equals("mock-tv") && service.calls.size() == 2;

        tab.M = 1;
        service.slow = new CountDownLatch(1);
        tab.n.post(new P4(tab, 1, 24, PREFIX + OLD, OLD));
        Handler.drain();
        tab.M = 0;
        service.slow.countDown();
        waitFor(tab, 3);
        assert !Ly.L0.containsKey(1) && tab.q.image == null;
        tab.M = 1;
        service.freshStatus = 86038;
        tab.n.post(new P4(tab, 1, 25, PREFIX + OLD, OLD));
        waitFor(tab, 4);
        assert tab.s.text.contains("刷新") && tab.B.isEmpty() && tab.q.image == null;
        System.out.println("Web QR: lazy attach, TV passthrough, stale/duplicate/invalid inputs, "
            + "one retry, pending UI, off-thread check and tab change passed (offline JVM).");
    }
}
