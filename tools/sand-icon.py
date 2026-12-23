"""Keep the supplied square mark intact in every game entry point."""
from pathlib import Path
from hashlib import sha256
from struct import unpack
import sys


def install(out):
    art = Path(__file__).resolve().parents[1] / 'web' / 'sand' / 'launcher.png'
    if art.is_symlink():
        raise ValueError('Supply a regular sand cover image.')
    data = art.read_bytes()
    if not data.startswith(bytes.fromhex('89504e470d0a1a0a0000000d49484452')):
        raise ValueError('Expected PNG cover.')
    width, height = unpack('>II', data[16:24])
    if (width, height) != (1024, 1024):
        raise ValueError('Supply the full square 1024px game mark.')
    if sha256(data).hexdigest() != '96cc355b340f1ee8a21599323335bb34816e80b212434b6e21656db7b9e363a9':
        raise ValueError('The original rainbow pail icon changed. Check the source image.')
    with (out / 'launcher.png').open('xb') as dest:
        dest.write(data)


if __name__ == '__main__':
    install(Path(sys.argv[1]))
