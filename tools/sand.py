"""Stage the 2,500-level recovery frame. Art and levels are added separately."""
import argparse
from pathlib import Path
import shutil
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'web'/'sand'
RUNTIME = ('runtime.html', 'host.js', 'offline.js', 'screen.css', 'gallery.js', 'home.js', 'daily.js', 'grains.js', 'studio.js', 'pail.js', 'beach.js', 'motion.js', 'gifts.js', 'prices.js')


def package(output):
    if output.is_symlink() or SOURCE.resolve().is_relative_to(output.resolve()):
        raise ValueError('select a separate output directory')
    if output.exists() and (not output.is_dir() or (
            any(output.iterdir()) and not all((output/f).is_file() for f in RUNTIME[:4]))):
        raise ValueError('refusing to replace an unrelated output directory')
    output.parent.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output.parent) as temp:
        target = Path(temp)/'sand'
        target.mkdir()
        for name in RUNTIME:
            shutil.copyfile(SOURCE/name, target/name)
        if output.exists():
            shutil.rmtree(output)
        target.rename(output)
        print('Sand: packaged recovery runtime')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    package(args.output)
