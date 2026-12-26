"""Loopback TCP queues. The only upstream is the disposable paired server."""
import asyncio
import contextlib


class Leg:
    def __init__(self, upstream, rtt_ms, mbps=0):
        self.upstream = upstream
        self.delay = rtt_ms/2000
        self.mbps = mbps
        self.tasks = set()
        self.failures = []
        self.peak_backlog_ms = 0

    @contextlib.asynccontextmanager
    async def run(self):
        listener = await asyncio.start_server(self.accept, '127.0.0.1', 0)
        try:
            yield listener.sockets[0].getsockname()[1]
        finally:
            listener.close()
            pending = list(self.tasks)
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            await asyncio.wait_for(listener.wait_closed(), timeout=4)
            assert not self.failures, self.failures

    async def accept(self, downstream, client):
        task = asyncio.current_task()
        self.tasks.add(task)
        workers = []
        server = None
        try:
            upstream, server = await asyncio.open_connection('127.0.0.1', self.upstream)
            loop = asyncio.get_running_loop()
            q = asyncio.Queue(maxsize=96)
            async def send():
                while chunk := await downstream.read(65536):
                    server.write(chunk)
                    await server.drain()
            async def schedule():
                cursor = 0
                while chunk := await upstream.read(32768):
                    now = loop.time()
                    # Serialize bytes once. Propagation is independent of the
                    # queue, not an additional sleep for every TCP read.
                    transmission = 8*len(chunk)/(self.mbps*1e6) if self.mbps else 0
                    cursor = max(now, cursor)+transmission
                    self.peak_backlog_ms = max(self.peak_backlog_ms, (cursor-now)*1000)
                    await q.put((cursor+self.delay, chunk))
                await q.put((None,None))
            async def receive():
                while True:
                    due, chunk = await q.get()
                    if chunk is None:
                        return
                    wait = due-loop.time()
                    if wait > 0:
                        await asyncio.sleep(wait)
                    client.write(chunk)
                    await client.drain()
            workers = [asyncio.create_task(coro()) for coro in (send, schedule, receive)]
            while True:
                done,_ = await asyncio.wait([w for w in workers if not w.done()], return_when=asyncio.FIRST_COMPLETED)
                for w in done:
                    w.result()
                if workers[0].done() or workers[2].done():
                    return
        except (ConnectionError, asyncio.CancelledError):
            pass
        except Exception as exc:
            self.failures.append(type(exc).__name__)
        finally:
            for w in workers:
                w.cancel()
            await asyncio.gather(*workers,return_exceptions=True)
            client.close()
            if server:
                server.close()
            self.tasks.discard(task)
