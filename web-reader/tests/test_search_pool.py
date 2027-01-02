"""Offline streaming regressions. All providers and reader records are synthetic."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import sys
import tempfile
import threading
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import engine, reader, search_pool
from engine.tests.test_custom import example


class Fiction:
    sources = staticmethod(engine.sources)
    SourceError = engine.SourceError

    def search(self, sid, key, custom=None):
        if sid == 2:
            raise RuntimeError('private error detail')
        if custom:
            return [dict(name=custom['bookSourceName'], url=custom['bookSourceUrl']+'/b')]
        titles = [key+'外传']*26 + ['《'+key+'》']
        return [dict(name=name, url='https://books.example.org/'+str(i))
                for i, name in enumerate(titles)]

    def chapter(self, sid, url):
        return '章节内容'


class SearchTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.lib = reader.Library(temp.name, dict(links='aa'*32,users=['bb'*32,'cc'*32]), Fiction())
        self.pool = self.lib.search_pool
        self.addCleanup(self.pool.executor.shutdown)

    def rows(self, ids, uid=1, key='春风', disconnected=lambda:False):
        return self.lib.search_batch(uid, dict(key=key,sources=ids), disconnected)

    def test_pressure(self):
        budget = search_pool.budget
        self.assertEqual(budget(900,100,.1,.1), search_pool.MAX_SEARCH)
        self.assertEqual(budget(900,100,.6,.1), 10)
        self.assertEqual(budget(300,100,.1,.1), 6)
        for sample in [(200,100,.1,.1),(900,245,.1,.1),(900,100,.95,.1),(900,100,.1,1.5)]:
            self.assertEqual(budget(*sample), 3)

    def test_two_readers_share_capacity_without_blocking_chapters(self):
        # Synchronize before dispatch to ensure each reader gets half the slots.
        start, full, release = threading.Barrier(2), threading.Event(), threading.Event()
        seen, lock = [], threading.Lock()
        def lookup(sid, key):
            with lock:
                seen.append(key)
                if len(seen) == 6:
                    full.set()
            if not release.wait(4):
                raise TimeoutError
            return []
        self.lib.engine.search = lookup
        limit = 6
        self.pool.headroom.read = lambda:limit
        def consume(uid):
            first = True
            def disconnected():
                nonlocal first
                if first:
                    first = False
                    start.wait(3)
                return False
            return list(self.rows([1,3,5,6,7,8], uid, str(uid), disconnected))
        with ThreadPoolExecutor(2) as pair:
            jobs = [pair.submit(consume,uid) for uid in (1,2)]
            try:
                self.assertTrue(full.wait(3))
                self.assertCountEqual(seen,['1']*3+['2']*3)
                limit = 3  # Reducing headroom should drain existing requests safely.
                url = self.lib.stamp(1,1,'chapter','https://books.example.org/1')
                self.assertEqual(self.lib.request(1,'chapter',dict(source=1,url=url))['text'],'章节内容')
            finally:
                release.set()
            for job in jobs:
                self.assertEqual([row['results'] for row in job.result(timeout=4)],[[]]*6)

    def test_disconnect_and_continuation(self):
        self.pool.headroom.read = lambda:1
        stop = threading.Event()
        rows = self.rows([1,3,5],disconnected=stop.is_set)
        self.assertEqual(next(rows)['source'],1)
        stop.set()
        self.assertEqual(list(rows),[])
        self.assertEqual(self.pool.batches,0)
        with patch.object(search_pool,'time') as clock:
            clock.monotonic.return_value = 0
            rows = self.rows([3,5])
            self.assertEqual(next(rows)['source'],3)
            clock.monotonic.return_value = search_pool.DISPATCH_SECONDS+1
            self.assertEqual(list(rows),[dict(resume=True)])
        self.assertEqual([r['source'] for r in self.rows([5])],[5])

    def test_validation_isolation_and_exact_match_before_truncation(self):
        for ids in ([],[True],[1,1],list(range(1,search_pool.MAX_BATCH+2))):
            with self.assertRaises(reader.Error):
                list(self.rows(ids))
        rows = {r['source']:r for r in self.rows([1,2,4,74,1001])}
        self.assertEqual([rows[i]['status'] for i in (2,4,74)], [503,410,400])
        self.assertNotIn('private', str(rows[2]))
        for sid in (1,1001):
            self.assertEqual(len(rows[sid]['results']),25)
            self.assertEqual(rows[sid]['results'][0]['name'],'《春风》')

    def test_personal_slot_is_scoped_by_reader(self):
        for uid in (1,2):
            self.lib.add_rules(uid,dict(rules=[example(bookSourceName='站点'+str(uid))]))
        for uid in (1,2,1):
            row = next(self.rows([74],uid))['results'][0]
            self.assertEqual(row['name'],'站点'+str(uid))
            other = 3-uid
            with self.assertRaises(reader.Error):
                self.lib.unpack(other,74,'book',row['url'],reader.catalogue(self.lib.load(other)))
