"""Check a built Zhichi APK for the pinned WebRTC Java and ARM64 binaries."""
import hashlib
from pathlib import Path
import struct
import sys
from zipfile import ZIP_STORED, ZipFile

SONAME = 'lib/arm64-v8a/libjingle_peerconnection_so.so'
SHA256 = '46f77ec9d0e624d38f88e9a7ff49e68aed9b5ebceb700876cc28944620e6efc5'
PAGE = 16384


def require(condition, issue):
    if not condition:
        raise ValueError('WebRTC package check failed: ' + issue)


def verify(path):
    with path.open('rb') as stream, ZipFile(stream) as apk:
        require([n for n in apk.namelist() if n.endswith('/' + SONAME.split('/')[-1])] == [SONAME],
                'missing library or unsupported second ABI')
        info = apk.getinfo(SONAME)
        require(info.compress_type == ZIP_STORED, 'compressed native library')
        # The data offset uses the local header, not the central directory.
        stream.seek(info.header_offset)
        header = stream.read(30)
        require(header.startswith(b'PK\x03\x04'), 'local header')
        names, extras = struct.unpack_from('<HH', header, 26)
        require((stream.tell() + names + extras) % PAGE == 0, 'APK 16K alignment')
        elf = apk.read(info)
        require(hashlib.sha256(elf).hexdigest() == SHA256, 'unexpected native library')
        require(elf[:6] == b'\x7fELF\x02\x01' and elf[18:20] == b'\xb7\0', 'expected ARM64')
        offset, = struct.unpack_from('<Q', elf, 32)
        size, count = struct.unpack_from('<HH', elf, 54)
        segments = [struct.unpack_from('<IIQQQQQQ', elf, offset + size * i) for i in range(count)]
        loads = [segment for segment in segments if segment[0] == 1]
        require(loads and all(segment[-1] >= PAGE and (segment[2] - segment[3]) % PAGE == 0
                              for segment in loads), 'ELF 16K load alignment')
        dex = apk.read('classes.dex')
        for name in ('PeerConnectionFactory', 'Camera2Enumerator', 'HardwareVideoEncoderFactory',
                     'HardwareVideoDecoderFactory', 'audio/JavaAudioDeviceModule', 'EglBase', 'VideoTrack'):
            require(('Lorg/webrtc/' + name + ';').encode() in dex, 'missing type ' + name)
        license_data = apk.read('res/raw/webrtc_licenses.xml')
        require(all(s in license_data for s in (b'io.github.webrtc-sdk:android:150.7871.10',
                                                  b'The WebRTC project authors', b'2023 WebRTC SDKs',
                                                  b'Additional IP Rights Grant')), 'missing SDK notices')
    print('PASS WebRTC classes, license, ARM64 runtime, APK and ELF 16K alignment')


if __name__ == '__main__':
    verify(Path(sys.argv[1]))
