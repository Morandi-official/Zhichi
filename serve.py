#!/usr/bin/env python3
"""Read-only, loopback-only static server using Python 3's standard library."""

import argparse
import functools
import http.server
from pathlib import Path
import socket
import threading
from urllib.parse import unquote, urlsplit
import webbrowser

ROOT = Path(__file__).resolve().parent
PORT_FILE = ROOT / '.local-player-port'
FIRST_PORT, LAST_PORT = 8765, 8864


class LocalFiles(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        '.wasm': 'application/wasm',
        '.js': 'application/javascript',
        '.mjs': 'application/javascript',
        '.swf': 'application/x-shockwave-flash',
        '.ogg': 'audio/ogg',
        '.oga': 'audio/ogg',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
    }

    def setup(self):
        super().setup()
        self.connection.settimeout(10)

    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    def send_head(self):
        try:
            path = unquote(urlsplit(self.path).path, errors='strict')
            if not path.startswith('/') or any(c in path for c in ('\\', ':', '\x00')):
                raise ValueError('Invalid path')
            parts = [part for part in path.split('/') if part]
            if any(part in ('.', '..') or part.endswith(('.', ' ')) for part in parts):
                raise ValueError('Path traversal')
            current = ROOT
            for part in parts:
                current = current / part
                if current.is_symlink():
                    raise ValueError('Symlink')
            current.resolve().relative_to(ROOT)
            if current.is_dir():
                index = current / 'index.html'
                if index.is_symlink():
                    raise ValueError('Symlink')
                if not index.is_file():
                    self.send_error(404, 'Not Found')
                    return None
        except (ValueError, OSError):
            self.send_error(403, 'Forbidden')
            return None
        return super().send_head()

    def list_directory(self, path):
        self.send_error(404, 'Not Found')
        return None

    def log_message(self, fmt, *args):
        if len(args) >= 2 and str(args[1]) not in ('200', '304'):
            super().log_message(fmt, *args)


class LocalServer(http.server.ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = False

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--no-browser', action='store_true')
    args = parser.parse_args()
    if not (ROOT / 'index.html').is_file():
        parser.error('index.html is missing. Extract the entire ZIP before launching.')
    port = FIRST_PORT
    try:
        saved = int(PORT_FILE.read_text('ascii').strip())
        if FIRST_PORT <= saved <= LAST_PORT:
            port = saved
    except (OSError, ValueError):
        pass
    handler = functools.partial(LocalFiles, directory=str(ROOT))
    server = None
    for step in range(LAST_PORT - FIRST_PORT + 1):
        chosen = FIRST_PORT + ((port - FIRST_PORT + step) % (LAST_PORT - FIRST_PORT + 1))
        try:
            server = LocalServer(('127.0.0.1', chosen), handler)
            port = chosen
            break
        except OSError:
            continue
    if server is None:
        parser.error('No free local port was found between 8765 and 8864.')
    try:
        PORT_FILE.write_text(str(port), encoding='ascii')
    except OSError:
        print('Port preference could not be saved; the server will still work.')
    url = f'http://127.0.0.1:{port}/'
    print(f'Local game server: {url}', flush=True)
    print('Keep this window open while playing. Press Ctrl+C to stop.', flush=True)
    print('Browser saves belong to this address. Keep the same port when possible.', flush=True)
    if not args.no_browser:
        threading.Timer(0.1, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
