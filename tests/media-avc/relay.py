"""Closed, local TURN/TCP fixture. Never binds or forwards to arbitrary network peers.
WebRTC media is still encrypted by both clients. This is an in-memory test switch,
not a TURN service, and deliberately has no network connector for peer addresses.
"""
import asyncio, struct, secrets, collections, random
import hashlib, hmac
M = 0x2112a442

def signed(t, tx, reply, test_token):
    """TURN long-term credential response for this disposable test switch."""
    hdr = struct.pack('!HHI', t, len(reply) + 24, M) + tx
    key = hashlib.md5(b'test:loop:' + test_token.encode()).digest()
    return hdr + reply + attr(8, hmac.digest(key, hdr + reply, 'sha1'))

def attr(tag, val):
    return struct.pack('!HH', tag, len(val)) + val + b'\x00' * (-len(val) % 4)

def attrs(buf):
    fields = {}
    j = 0
    while j + 4 <= len(buf):
        k, n = struct.unpack_from('!HH', buf, j)
        fields[k] = buf[j + 4:j + 4 + n]
        j += 4 + n + -n % 4
    return fields

def msg(t, tx, data):
    return struct.pack('!HHI', t, len(data), M) + tx + data

def xaddr(port):
    return struct.pack('!HHI', 1, port ^ M >> 16, 0x7F000001 ^ M)

class Switch:

    def __init__(self, delay, jitter, loss, reorder):
        self.token = secrets.token_hex(16)
        self.peers = {}
        self.id = 44000
        self.count = collections.Counter()
        self.loop = asyncio.get_running_loop()
        self.order = random.Random(12)
        self.probability, self.extra = reorder
        self.delay = delay
        self.jitter = jitter
        self.loss = loss
        self.rng = random.Random(1981)

    async def accept(self, r, w):
        assert w.get_extra_info('peername')[0] == '127.0.0.1'
        self.id += 1
        nonce = secrets.token_hex(16).encode()
        port = self.id
        origin = xaddr(port)
        channels = {}
        out = {}
        last = 0
        slot = -1
        delta = 0

        def deliver(other, data):
            """Return data to a connected loopback client, never to peer-supplied addresses."""
            if w.is_closing():
                return
            if other in out:
                w.write(struct.pack('!HH', out[other], len(data)) + data + b'\x00' * (-len(data) % 4))
            else:
                w.write(msg(23, secrets.token_bytes(12), attr(18, other) + attr(19, data)))
            self.count['delivered'] += 1

        def forward(other, data):
            """Route only inside this switch. Delay comes in ordered 20 ms bursts.
            Loss and extra delay apply only to media, not DTLS or STUN.
            """
            nonlocal last, slot, delta
            if other not in self.peers:
                self.count['unroutable'] += 1
                return
            if len(data) < 1:
                return
            if data[0] >> 6 == 2 and self.rng.random() < self.loss:
                self.count['dropped'] += 1
                return
            current = self.loop.time()
            if int(current * 50) != slot:
                slot = int(current * 50)
                delta = self.jitter * self.rng.random()
            when = max(last + 1e-07, current + self.delay + delta)
            last = when
            if data[0] >> 6 == 2 and self.order.random() < self.probability:
                self.count['late'] += 1
                when += self.extra
            self.loop.call_at(when, self.peers[other], origin, data)
            self.count['packets'] += 1
            self.count['bytes'] += len(data)
        try:
            while True:
                t, n = struct.unpack('!HH', await r.readexactly(4))
                if 0x4000 <= t < 0x8000:
                    data = await r.readexactly(n + -n % 4)
                    if t in channels:
                        forward(channels[t], data[:n])
                    continue
                if n % 4:
                    break
                h = await r.readexactly(16)
                if h[:4] != struct.pack('!I', M):
                    break
                d = attrs(await r.readexactly(n))
                tx = h[4:]
                self.count['msg' + str(t)] += 1
                reply = b''
                if t == 3 and 8 not in d:
                    w.write(msg(275, tx, attr(9, b'\x00\x00\x04\x01Unauthorized') + attr(20, b'loop') + attr(21, nonce)))
                    continue
                if t == 3:
                    self.peers[origin] = deliver
                    reply = attr(22, origin) + attr(32, xaddr(w.get_extra_info('peername')[1])) + attr(13, struct.pack('!I', 600))
                elif t == 4:
                    reply = attr(13, struct.pack('!I', 600))
                elif t == 8:
                    pass
                elif t == 9:
                    ch = struct.unpack_from('!H', d[12])[0]
                    peer = d[18]
                    channels[ch] = peer
                    out[peer] = ch
                elif t == 22:
                    forward(d[18], d[19])
                    continue
                else:
                    break
                w.write(signed(t | 256, tx, reply, self.token))
        except (ConnectionError, asyncio.IncompleteReadError, KeyError, struct.error):
            pass
        finally:
            self.peers.pop(origin, None)
            w.close()

    async def start(self):
        self.server = await asyncio.start_server(self.accept, '127.0.0.1', 0)
        return self.server.sockets[0].getsockname()[1]
