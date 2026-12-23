"""Check an assembled APK against the exact private input. No network or APK writes."""
import hashlib
import json
import os
from pathlib import Path
import sys
from zipfile import ZipFile

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/'tools/native-sand'))
sys.path.insert(0, str(Path(os.environ['DUO_UNITY_LIB']).resolve(strict=True)))
import UnityPy
import content
import player
import prices
import scenes

if not __debug__:
    raise SystemExit('Enable assertions')
original = Path(os.environ['DUO_SAND_APK'])
apk = Path(sys.argv[1])
data = 'assets/bin/Data/data.unity3d'
with content.original(original) as (source,_), ZipFile(apk) as z:
    assert not z.testzip()
    engine = z.read('classes6.dex')
    player.verify(engine)
    runtime = json.loads(z.read('assets/bin/Data/RuntimeInitializeOnLoads.json'))['root']
    assert [(r['className'], r['methodName']) for r in runtime if r['assemblyName']=='Assembly-CSharp'] == [
        ('PortPopupAds','ResetSession')]
    adapter = z.read('lib/arm64-v8a/libduo_sand.so')
    assert adapter[:6] == b'\x7fELF\x02\x01' and adapter[18:20] == b'\xb7\x00'
    for key in ('exchange','frameNumber','quality'):
        assert b'Java_com_unity3d_player_LocalGame_'+key.encode()+b'\0' in adapter
    edits = {k:z.read(k) for k in (data,prices.BUNDLE,prices.CATALOG)}
    scenes.verify(source.read(data),edits[data])
    env = UnityPy.load(edits[prices.BUNDLE])
    records = {k:json.loads(v.read().m_Script) for k,v in prices.text_assets(env).items()}
    settings = records[prices.CONSTANTS]
    assert [settings[str(i)]['value'] for i in range(20,24)] == [
        ['1',str(p)] for p in (80,100,190,190)]
    shop = records[prices.SHOP]
    assert len(shop)==20
    for row in shop.values():
        assert row['item']!=5001 and row['costType']==2
        assert row['costSum']==prices.PRICES[row['item'],row['count']]
    for item in (4001,4002,4003):
        assert 2*prices.PRICES[item,3]==5*prices.PRICES[item,1]
    desc = prices.locations(json.loads(edits[prices.CATALOG]))[-1][Path(prices.BUNDLE).name][-1]
    assert desc['m_Crc']==prices.inspect(env)
    assert desc['m_Hash']==hashlib.sha256(edits[prices.BUNDLE]).hexdigest()[:32]
    assert desc['m_BundleSize']==len(edits[prices.BUNDLE])
content.verify(original,apk,edits)
print('Private APK: player, coin shop, scene references, CRC and local data verified.')
