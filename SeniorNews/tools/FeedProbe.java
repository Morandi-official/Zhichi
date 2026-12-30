package cn.elder.news;

import java.io.IOException;
import java.time.Instant;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.ArrayList;

/**
 * Optional live check, separate from deterministic unit tests and the APK.
 * Compile with Story, Feeds, jsoup 1.23.2 and org.json 20240303 on a desktop JVM.
 * java cn.elder.news.FeedProbe [rounds=1] [articlesPerSource=2] [gapSeconds=30]
 */
public final class FeedProbe {
    public static void main(String[] args) throws Exception {
        int rounds = args.length > 0 ? Integer.parseInt(args[0]) : 1;
        int count = args.length > 1 ? Integer.parseInt(args[1]) : 2;
        int gap = args.length > 2 ? Integer.parseInt(args[2]) : 30;
        ExecutorService pool = Executors.newFixedThreadPool(3);
        int failures = 0;
        try {
            for (int round = 0; round < rounds; round++) {
                if (round > 0) Thread.sleep(gap * 1000L);
                final int start = round * count;
                System.out.println("Round " + (round + 1) + " " + Instant.now());
                List<Future<Integer>> checks = new ArrayList<>();
                for (String source : Feeds.sources())
                    checks.add(pool.submit(() -> check(source, start, count)));
                for (Future<Integer> task : checks) failures += task.get();
            }
        } finally {
            pool.shutdown();
        }
        if (failures > 0) throw new AssertionError("Failed live checks: " + failures);
    }

    private static int check(String source, int start, int count) {
        long t = System.nanoTime();
        try {
            List<Story> list = Feeds.list(source);
            System.out.printf("%s list size=%d %d ms first=%s%n", source, list.size(),
                    elapsed(t), list.get(0).date);
            if (list.size() < 10) return 1;
            int failed = 0;
            for (int n = start; n < start + count; n++) {
                Story story = list.get(n % list.size());
                t = System.nanoTime();
                try {
                    String value = Feeds.body(story);
                    for (String line : value.split("\n")) {
                        if (Feeds.isAd(line) || line.contains("[!--") || line.contains("<script"))
                            throw new IOException("广告或网页代码");
                    }
                    System.out.printf("%s body #%d chars=%d %d ms %s%n",source, n,
                            value.length(), elapsed(t), story.url);
                } catch (IOException e) {
                    System.err.println(source + " body failed " + story.url + " " + e);
                    failed++;
                }
            }
            return failed;
        } catch (IOException e) {
            System.err.println(source + " list failed " + e);
            return 1;
        }
    }

    private static long elapsed(long t) { return (System.nanoTime() - t) / 1_000_000L; }
}
