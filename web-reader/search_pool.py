"""Bounded parallel lookups shared by all authenticated web searches."""
from concurrent.futures import ThreadPoolExecutor, wait, FIRST_COMPLETED
from pathlib import Path
import os
import threading
import time

# Bound DNS + TLS workers and the maximum number of pages queued for the JVM.
MAX_SEARCH = 14
MAX_BATCH = 64
# Leave time for the last 8s upstream request before the gateway's 30s deadline.
DISPATCH_SECONDS = 13


def budget(available_mb, service_mb, busy, load):
    """Headroom for a 2-vCPU host with a 350 MiB reader cgroup."""
    if available_mb < 220 or service_mb >= 240 or busy >= .90 or load >= 1.4:
        return 3
    if available_mb < 390 or service_mb >= 208 or busy >= .75 or load >= 1:
        return 6
    if available_mb < 640 or service_mb >= 174 or busy >= .55 or load >= .75:
        return 10
    return MAX_SEARCH


class Headroom:
    def __init__(self):
        self.previous = None
        self.sampled = -1
        self.limit = 6
        self.memory = None
        try:
            group = next(line[3:] for line in Path('/proc/self/cgroup').read_text().splitlines()
                         if line.startswith('0::/'))
            if group != '/' and '..' not in group.split('/'):
                self.memory = Path('/sys/fs/cgroup') / group.lstrip('/') / 'memory.current'
        except (OSError, StopIteration):
            pass

    def read(self):
        now = time.monotonic()
        if now - self.sampled < 1:
            return self.limit
        self.sampled = now
        try:
            available = next(int(x.split()[1]) for x in Path('/proc/meminfo').read_text().splitlines()
                             if x.startswith('MemAvailable:')) / 1024
            used = int(self.memory.read_text()) / 1048576 if self.memory else 0
            with open('/proc/stat') as f:
                cpu = list(map(int, f.readline().split()[1:9]))
            total, idle = sum(cpu), cpu[3] + cpu[4]
            busy = 0
            if self.previous and total > self.previous[0]:
                busy = 1 - (idle-self.previous[1]) / (total-self.previous[0])
            self.previous = total, idle
            load = os.getloadavg()[0] / (os.cpu_count() or 1)
            self.limit = budget(available, used, busy, load)
        except (OSError, ValueError, IndexError, StopIteration, AttributeError):
            self.limit = 6
        return self.limit


class SearchPool:
    def __init__(self):
        self.executor = ThreadPoolExecutor(max_workers=MAX_SEARCH, thread_name_prefix='source')
        self.headroom = Headroom()
        self.lock = threading.Lock()
        self.batches = 0
        self.running = 0

    def _release(self, _):
        with self.lock:
            self.running -= 1

    def _start(self, count, lookup, source):
        with self.lock:
            limit = self.headroom.read()
            if self.running >= limit or count >= max(1, (limit+self.batches-1)//self.batches):
                return None
            self.running += 1
        try:
            future = self.executor.submit(lookup, source)
        except Exception:
            self._release(None)
            raise
        # Even on client disconnect, an already-running request occupies
        # capacity until it exits. Never put a whole catalogue on the pool.
        future.add_done_callback(self._release)
        return future

    def stream(self, sources, lookup, disconnected):
        with self.lock:
            self.batches += 1
        pending = set()
        offset = 0
        stop = time.monotonic()+DISPATCH_SECONDS
        try:
            while pending or offset < len(sources):
                if disconnected():
                    return
                while offset < len(sources) and time.monotonic() < stop:
                    future = self._start(len(pending), lookup, sources[offset])
                    if future is None:
                        break
                    pending.add(future)
                    offset += 1
                if not pending:
                    if time.monotonic() >= stop:
                        break
                    time.sleep(.06)
                    continue
                finished, pending = wait(pending, timeout=.3, return_when=FIRST_COMPLETED)
                for future in finished:
                    yield future.result()
            if offset < len(sources):
                yield {'resume': True}
        finally:
            for future in pending:
                future.cancel()
            with self.lock:
                self.batches -= 1
