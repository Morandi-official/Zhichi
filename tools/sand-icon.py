"""Copy the supplied game's highest-density adaptive launcher art into a build."""
from hashlib import file_digest, sha256
from pathlib import Path
import sys
from zipfile import ZipFile

# In Sand 1.0.2, mipmap/app_icon -> res/Qu.xml. Its xxxhdpi foreground
# (res/as.png) is fully transparent. The background holds the entire image.
SOURCE = 'ae00e72067ce217ff0cedf0ed40a3d9d25f7126415dab8f304892eb3e0cae3c0'
BACKGROUND = 'efc12a7bd7c91790043105de01bf07776eee81c1db895e85a504e2d3813a6bc5'


def extract(apk, out):
    with apk.open('rb') as stream:
        if file_digest(stream, 'sha256').hexdigest() != SOURCE:
            raise ValueError('Supply the unmodified Sand 1.0.2 APK.')
        stream.seek(0)
        with ZipFile(stream) as source:
            image = source.read('res/Gx.png')
    if sha256(image).hexdigest() != BACKGROUND:
        raise ValueError('Unexpected Sand launcher art.')
    # The build creates a fresh directory before extraction. Never clobber
    # a hand-chosen image or follow a pre-existing launcher.png symlink.
    with (out / 'launcher.png').open('xb') as dest:
        dest.write(image)


if __name__ == '__main__':
    extract(Path(sys.argv[1]), Path(sys.argv[2]))
