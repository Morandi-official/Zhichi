"""One lazily started, memory-capped Java 17 HTML parser. No URLs go on argv."""
import atexit
import json
import os
from pathlib import Path
import selectors
import subprocess
import threading
import time

from .transport import SourceError, remaining

_LIB = Path(__file__).resolve().parent / 'lib'
_LOCK = threading.Lock()
_PROCESS = None
_RESPONSE_LIMIT = 5 * 1024 * 1024


def _stop():
    global _PROCESS
    p, _PROCESS = _PROCESS, None
    if p is None:
        return
    if p.poll() is None:
        p.kill()
    p.wait()
    p.stdin.close()
    p.stdout.close()


atexit.register(_stop)


def _process():
    global _PROCESS
    if _PROCESS is None or _PROCESS.poll() is not None:
        _stop()
        _PROCESS = subprocess.Popen(
            ['java','-Xms8m','-Xmx72m','-Xss512k','-XX:+UseSerialGC',
             '-XX:ActiveProcessorCount=1','-XX:TieredStopAtLevel=1',
             '-XX:MaxMetaspaceSize=48m','-XX:ReservedCodeCacheSize=24m',
             '-XX:+ExitOnOutOfMemoryError','-XX:-UsePerfData',
             '-Djava.awt.headless=true','-Dfile.encoding=UTF-8',
             '-cp',str(_LIB)+':'+str(_LIB/'*'),'LegadoProbe'],
            stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,bufsize=0,cwd=_LIB,
            env={'PATH':os.defpath,'LANG':'C.UTF-8'})
        os.set_blocking(_PROCESS.stdin.fileno(), False)
        os.set_blocking(_PROCESS.stdout.fileno(), False)
    return _PROCESS


def evaluate(rule, html, kind, deadline):
    """A hung or oversized parse is discarded, never served to another request."""
    if not _LOCK.acquire(timeout=remaining(deadline)):
        raise SourceError('busy','书源解析繁忙，请重试')
    try:
        proc = _process()
        deadline = min(deadline,time.monotonic()+4)
        data = memoryview((json.dumps([rule,html,kind],ensure_ascii=False)+'\n').encode('utf-8'))
        with selectors.DefaultSelector() as write:
            write.register(proc.stdin, selectors.EVENT_WRITE)
            while data:
                _wait(write, deadline)
                data=data[os.write(proc.stdin.fileno(),data):]
        out=bytearray()
        with selectors.DefaultSelector() as read:
            read.register(proc.stdout, selectors.EVENT_READ)
            while len(out)<=_RESPONSE_LIMIT:
                _wait(read, deadline)
                fragment=os.read(proc.stdout.fileno(),65536)
                if not fragment:
                    raise OSError('EOF')
                out.extend(fragment)
                if fragment.endswith(b'\n'):
                    value=json.loads(out)
                    if isinstance(value,dict) and 'error' not in value:
                        return value
                    if isinstance(value,str) and kind=='toc_url':
                        return value
                    break
        raise SourceError('parse','暂时无法解析这个书源')
    except SourceError:
        _stop()
        raise
    except (OSError,ValueError,subprocess.SubprocessError):
        _stop()
        raise SourceError('parse','书源解析器暂时不可用') from None
    finally:
        _LOCK.release()


def _wait(selector, deadline):
    if not selector.select(remaining(deadline)):
        raise SourceError('timeout','书源解析超时')
