"""Package the supplied local Cocos game. Never run its desktop launcher."""
import argparse
import hashlib
from pathlib import Path, PurePosixPath
import re
import shutil
from tempfile import TemporaryDirectory
from zipfile import ZipFile

DIGEST = 'b0bece9acfdfb5884f59672435905c60320a85fc444cf29cabca5b8b0a089b9b'
ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT/'web'/'sand'
PREFIX = '沙桶消消乐/game/'
RUNTIME = ('runtime.html', 'host.js', 'offline.js', 'screen.css', 'gallery.js', 'home.js', 'daily.js', 'grains.js', 'studio.js', 'pail.js', 'beach.js', 'motion.js', 'gifts.js', 'prices.js', 'classic.js')


def restore_shop(assets):
    # The original shop manifest reuses four image assets and two animation
    # clips from the common/game bundles without redirecting their UUIDs.
    # If they are not already cached, Cocos tries the shop paths and never
    # mounts the dialog. Keep these lookups local to the original bundle.
    images = (
        ('common', '0a5c1960-6e7f-4868-bdcc-80a149d1404b'),
        ('common', 'edfd1f3e-1801-4cb1-83fa-225ddf35df2a'),
        ('game', '300bf470-80f4-4f0a-981f-892af621a10d'),
        ('game', 'a65eb1db-159c-4740-8954-2ddbad67a68b'),
    )
    clips = (
        ('common', '90297db1-d51d-4959-866a-9f2a3678001d'),
        ('game', '57fa3076-c4e4-4c6b-a79a-c9a45803cc23'),
    )

    def supply(bundle, asset, folder, ext):
        path = Path(folder)/asset[:2]/(asset+ext)
        dest = assets/'shop'/path
        dest.parent.mkdir(exist_ok=True, parents=True)
        with (assets/bundle/path).open('rb') as src, dest.open('xb') as dst:
            shutil.copyfileobj(src, dst)

    for bundle, asset in images:
        supply(bundle, asset, 'import', '.json')
        supply(bundle, asset, 'native', '.png')
    for bundle, asset in clips:
        supply(bundle, asset, 'import', '.dbbin')


def offline_classic(script):
    """Adapt the verified Cocos build, retaining the original item and level logic."""
    def replace(old, new):
        nonlocal script
        if script.count(old) != 1:
            raise ValueError('unexpected classic game code: ' + old[:65])
        script = script.replace(old, new)

    def section(start, end, new):
        i = script.index(start)
        replace(script[i:script.index(end, i)], new)

    # Update all three views of the same coin award: quit, revive and win.
    # Leave winCount and the actual addItem / syncData transaction intact.
    for owner in ('U', 'ag', 'T'):
        rewards = owner + "['instance']['getCurrentLevelData']()['Level_Reward']"
        replace(rewards + "['concat']([])", "window.sandClassic.rewards(" + rewards + ")")
    section("I['getCoinMutiple'] = function() {", "}, I['cleanWinCount']",
            "I['getCoinMutiple'] = function(){return 1;")
    section("var b7 = a1['instance']['winCount'] / 0x6;", "this['PT']['active'] = !0x1",
            "var b7=this._getMulProgressBg();if(b7)b7.active=false;")

    # Six permanent offers. Keep the original prefabs, icons and number labels.
    section("P['instance']['showOpenStore'](), this['_setRefreshLabel']()", "}, ai['onEnable']",
            "window.sandClassic.shop(this);this._renderList();")
    section("}, ai['update'] = function() {\n                        var aj = new Date()",
            "}, ai['_renderList']", "")
    replace("ak < G['instance']['shopItem']['length']", "ak < 6")
    replace("['init'](G['instance']['shopItem'][ak], ak)", "['init']({discount:1,isSold:false}, ak)")
    section("}, ai['_setRefreshLabel'] = function()", "}, ai['_closeBtnClick']",
            "}, ai['_refreshClick'] = function(){")
    replace("var aB = L['instance']['getDailyItemById'](this['_data']['itemId']);",
            "var aB = window.sandClassic.stock(aA);")
    section("}, ay['_onClickVideo'] = function()", "}, ay['_renderSold']",
            "}, ay._onClickVideo=function(){}, ay._onClickBuy=function(){"
            "window.sandClassic.buy(this,this._storageIndex);")

    # Preview mode stays free. Each actual use consumes one saved item or
    # opens a coin confirmation, never an ad SDK or external reward callback.
    for i, (field, kind, apply) in enumerate((
            ('WaitingBucket', 'waitingBucket', 'bv'), ('AddSlot', 'addSlot', 'bu'),
            ('Bucket', 'bucket', 'bv'))):
        section(f"ap['instance']['Prop{field}'] > 0x0 ?", ", bv && this['prop" + field + "']",
                f"window.sandClassic.badge(this,'{field}',ap.instance.Prop{field})")
        section(f"if (ap['instance']['Prop{field}'] > 0x0) return",
                "} else as['instance']['show_tip']('暂无法使用');",
                f"return window.sandClassic.use(this,{i},{apply},null,"
                f"()=>this._conveyorController.gameState===ar.playing && "
                f"this._conveyorController.canUseProp(ao.{kind}));")
    replace("},()=>{})", "},()=>{a2._btnLock=false})")
    replace("ad['instance']['failGuided'] = !0x0, void aM()",
            "ad.instance.failGuided=true, ad.instance.syncData(), void aM()")
    replace("ad['instance']['failGuided'] ? (this['iconVideo']['active'] = !0x0) : ", "")
    for start in ("Y['playSound'](Z['lose']),", "this['getPowerBtn']['node']['on'](G['EventType']['TOUCH_END'],",
                  "this['unlockBtn']['node']['on'](G['EventType']['TOUCH_END'],"):
        replace(start, "window.sandClassic.hideVideo(this.node);" + start)
    # Keep the power manager's live value in ext137, including zero.
    replace("'power':this['_power'],", "")
    # The bundled PowerManager already awards five points, capped at five.
    actions = iter(("revive", "power", "revive", "slot"))
    script, count = re.subn(r'window\["adsMgr"\] && *window\["adsMgr"\]\.showVideoAd\(',
        lambda _: "window.sandClassic.use(this," + {
            "revive": "'revive'", "power": "'power'", "slot": "1"}[next(actions)] + ",", script)
    if count != 4 or '.showVideoAd(' in script:
        raise ValueError('unexpected classic game actions')
    return script


def package(archive, output):
    if output.is_symlink() or SOURCE.resolve().is_relative_to(output.resolve()):
        raise ValueError('select a separate output directory')
    if output.exists() and (not output.is_dir() or (
            any(output.iterdir()) and not all((output/f).is_file() for f in RUNTIME[:4]))):
        raise ValueError('refusing to replace an unrelated output directory')
    output.parent.mkdir(parents=True, exist_ok=True)
    with archive.open('rb') as data, TemporaryDirectory(dir=output.parent) as temp:
        if hashlib.file_digest(data, 'sha256').hexdigest() != DIGEST:
            raise ValueError('unexpected 沙桶消消乐.zip digest')
        target = Path(temp)/'sand'
        target.mkdir()
        with ZipFile(data) as z:
            count = 0
            for entry in z.infolist():
                if entry.is_dir() or not entry.filename.startswith(PREFIX):
                    continue
                rel = entry.filename[len(PREFIX):]
                if not re.fullmatch(r'[a-zA-Z0-9_.@/-]+', rel) or rel.startswith('/') or '..' in PurePosixPath(rel).parts:
                    raise ValueError('unexpected game asset path')
                count += 1
                # No desktop wrappers, platform SDK scripts or external launch URLs.
                if rel in ('index.html', 'gameIndex.html', 'index.js', 'style.css'):
                    continue
                path = target/rel
                path.parent.mkdir(exist_ok=True, parents=True)
                with z.open(entry) as src, path.open('xb') as dst:
                    shutil.copyfileobj(src, dst)
        if count != 1110:
            raise ValueError('incomplete Cocos game')
        restore_shop(target/'assets')
        # The bundled loading texture is 750 × 1646. Its original sprite
        # frame references four non-existent rows (Cocos error 3301).
        meta = target/'assets/resources/import/02/020178d78.json'
        text = meta.read_text(encoding='utf-8')
        if text.count('1650') != 4 or text.count('825') != 6 or '"loadingbg"' not in text:
            raise ValueError('unexpected loading sprite metadata')
        meta.write_text(text.replace('1650','1646').replace('825','823'), encoding='utf-8')
        main = target/'assets/main/index.js'
        main.write_text(offline_classic(main.read_text(encoding='utf-8')), encoding='utf-8')
        for name in RUNTIME:
            shutil.copyfile(SOURCE/name, target/name)
        if output.exists():
            shutil.rmtree(output)
        target.rename(output)
        print('Sand: verified archive and packaged', count, 'offline resources')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('archive', type=Path)
    parser.add_argument('output', type=Path)
    args = parser.parse_args()
    package(args.archive, args.output)
