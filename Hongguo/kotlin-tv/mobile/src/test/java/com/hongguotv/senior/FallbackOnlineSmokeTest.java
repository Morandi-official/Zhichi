// SPDX-License-Identifier: GPL-3.0-only
package com.hongguotv.senior;

import com.hongguotv.core.CatalogPage;
import com.hongguotv.core.ContentRepository;
import com.hongguotv.core.ContentType;
import com.hongguotv.core.Detail;
import com.hongguotv.core.Genre;
import com.hongguotv.core.Series;
import java.util.Collections;
import org.junit.Test;
import static org.junit.Assert.*;
import static org.junit.Assume.assumeTrue;

public final class FallbackOnlineSmokeTest {
    /** Only the empty home page is simulated. Both fallback pages and the detail use live HTTP. */
    @Test public void liveBackupAfterEmptyHomePage() throws Exception {
        assumeTrue("1".equals(System.getenv("HONGGUO_SMOKE")));
        ContentRepository live = PhoneRepositoryKt.mobileCatalog();
        ContentRepository emptyHome = new ContentRepository() {
            @Override public CatalogPage home(int page, ContentType type, Genre genre) {
                return new CatalogPage(Collections.emptyList(), false, null);
            }
            @Override public CatalogPage realDrama(int page) { return live.realDrama(page); }
            @Override public Detail detailFeed(Series series) { return live.detailFeed(series); }
        };
        try (PhoneRepository repo = new PhoneRepository(emptyHome, 1080, () -> false);
             PhoneRepository cleanup = new PhoneRepository(live, 1080, () -> false)) {
            var first = repo.list("全部", "", 1).getItems();
            assertFalse("备用目录为空", first.isEmpty());
            System.out.println("Fallback page1: " + first.size());
            var episodes = repo.detail(first.get(0)).getEpisodes();
            assertFalse("分集为空", episodes.isEmpty());
            System.out.println("Episodes: " + episodes.size());
            var next = repo.list("全部", "", 2).getItems();
            assertFalse("第二页为空", next.isEmpty());
            assertFalse("第二页重复", first.equals(next));
            System.out.println("Fallback page2: " + next.size());
        } catch (Exception e) {
            throw new AssertionError("备用目录检查失败（" + e.getClass().getSimpleName() + "）");
        }
    }
}
