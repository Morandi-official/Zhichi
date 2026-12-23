"""Package the wide sand cover shared by the launcher and the square game card."""
from pathlib import Path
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
    if not (512 <= height <= 2048 and 2 * height <= width <= 3 * height):
        raise ValueError('Keep the central square and wide-card safe areas.')
    with (out / 'launcher.png').open('xb') as dest:
        dest.write(data)


if __name__ == '__main__':
    install(Path(sys.argv[1]))
