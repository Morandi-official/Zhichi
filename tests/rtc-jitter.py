"""Guard the per-call M150 receive policy. This is not an end-to-end delay test."""
from pathlib import Path
import os
import re
from zipfile import ZipFile

root = Path(__file__).resolve().parents[1]
src = (root/'android/src/cn/twoplay/arcade/RtcEngine.java').read_text()
assert src.count('.setFieldTrials(') == 1
policy = re.search(r'factory=PeerConnectionFactory\.builder\(\)\s*\.setFieldTrials\((.*?)\)\s*\.setAudioDeviceModule\(audio\)',src,re.S)
assert policy, 'Trials must remain scoped to the call factory, not process initialization'
text = ''.join(re.findall('"([^"]*)"',policy.group(1)))
parts = text.split('/')
assert parts.pop() == '' and len(parts) % 2 == 0
trials = dict(zip(parts[::2],parts[1::2]))
assert 2*len(trials) == len(parts)
assert trials['WebRTC-JitterEstimatorConfig'] == 'nack_count_timeout:8000ms'
assert trials.keys() <= {'WebRTC-JitterEstimatorConfig','WebRTC-ForcePlayoutDelay'}

# Production AAR verification when available. Upstream M150/7871:
# modules/video_coding/timing/jitter_estimator{.cc,.h,_unittest.cc}.
if os.environ.get('DUO_RTC_AAR'):
    with ZipFile(os.environ['DUO_RTC_AAR']) as aar:
        for abi in ('arm64-v8a','x86_64'):
            lib = aar.read('jni/'+abi+'/libjingle_peerconnection_so.so')
            for key,options in trials.items():
                for token in [key]+[pair.split(':')[0] for pair in options.split(',')]:
                    assert token.encode()+b'\x00' in lib, (abi,token)
    print('PASS pinned ARM64 and emulator native trial names and parameters')
print('PASS per-factory M150 receive estimator timeout, default NACK threshold and rate control retained')
