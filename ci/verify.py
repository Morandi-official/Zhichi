"""Check owner-triggered source and recipient before reading any build secrets."""
import base64, os, re, ssl, subprocess
from pathlib import Path

BASE = 'a12dae3b8e0d27c0cc6bbfce77223558563c6370'
ALLOWED = re.compile(r'(android/src/.+\.java|android/res/.+\.xml|android/AndroidManifest\.xml|tools/native-sand/.+\.(java|py|c|h)|web/.+\.(js|css|html)|tests/.+\.(java|py|mjs|js|c|json)|tools/bt-shell\.sh|tools/(bt|xt)/package\.py)')
# Reviewed tablet rotation hooks. All other TV runtime edits require a new review.
TV_PINS = {'tools/bt/CinemaApplication.java': '53fd2c5aefbbac5c875d38522515fa4b9a5703a5', 'tools/xt/XtRuntime.java': '79ed28d543c148b0312825b94453c35fbd446f61'}
# Reviewed Christmas sky, landscape and cover media plus the package manifest.
TREE_PINS = {
    # New Year local 2x overviews and padded 4x tiles, checked individually.
    "web/christmas/river-mid.webp": "c6d643d93b9d85be41fb8ade7f3ad9092f70b632",
    "web/christmas/river-v0.webp": "80b1a21378b37437fbc71a74f1ecb0b487169be0",
    "web/christmas/river-v1.webp": "6ea72c249de5b53dc379ba4cd6716e0507abd827",
    "web/christmas/river-v2.webp": "9aa41203bad56ca9dd24e2bca29ce9f7e6bbb5b9",
    "web/christmas/river-v3.webp": "b1609c1917b4d3e7728ed50ecf353fb4dbb90067",
    "web/christmas/river-v4.webp": "ee8aa70760ba92ea8940d72dc8d13469980a832e",
    "web/christmas/river-v5.webp": "00cb8ab0e9e136ec7ba064ffc65932b6e02e06da",
    "web/christmas/river-v6.webp": "a62d3d395c84ea9663f8704a60adf673df60e83d",
    "web/christmas/river-v7.webp": "cfafb0dded480fb5c089805331473e72242c5b83",
    "web/christmas/river-v8.webp": "56148a17df982c167ce4b29479298f2f9d6f1ec0",
    "web/christmas/river-v9.webp": "f070d29a28849998e357b3df419024d9d58e24a5",
    "web/christmas/river-v10.webp": "4a5e6b2a024dc58880598e5ec6379dcad2cfbb93",
    "web/christmas/river-v11.webp": "1dd76c0235a3a497cbac94f912b4bc9bc2671b85",
    "web/christmas/river-v12.webp": "dca6e86b875e88e2b506459cae77fd949d4fed07",
    "web/christmas/river-v13.webp": "95d14d636ac666bedd69995d35a0e4c311e07d35",
    "web/christmas/river-v14.webp": "35ded18b1bc7858fee9bc02960eb017b4d724e7c",
    "web/christmas/river-v15.webp": "ca45084bdabeec937a1a7b5ec5d2cb99adab5785",
    "web/christmas/river-v16.webp": "757e21e2b6069a54826222a786378d5ea6438485",
    "web/christmas/river-v17.webp": "293317775608a9c3b64b42213b347a80a5d3a718",
    "web/christmas/river-v18.webp": "0940c9757c352f8235a58c999e285989cb4a6897",
    "web/christmas/river-v19.webp": "21ee9dd88458e6365e545669e021cb716b06b0ab",
    "web/christmas/river-v20.webp": "a47a6fa9319e6270f7dc26d0a93c57b5aec0c273",
    "web/christmas/river-v21.webp": "2607832c474e273ff0109a0c983e983c1131bfcf",
    "web/christmas/river-v22.webp": "1637dc9e6aeef669f22990fbb9d034b71062cc94",
    "web/christmas/river-v23.webp": "f2964cb422de68b2c3b10fd08599aac0ee4b9db4",
    "web/christmas/river-v24.webp": "fd4bf5914b47d1fa46597c871dbf31eaf3706980",
    "web/christmas/river-v25.webp": "302b06b7f3a93f42379bf8b1b9c386066b7efd0d",
    "web/christmas/river-v26.webp": "b1c576c05030a7b9c3eb0055b4581235884a375d",
    "web/christmas/river-v27.webp": "730fd1b00b652bd2e5514f5f8153aa2e5a8bff15",
    "web/christmas/river-v28.webp": "db1bd869577d553893dab7920fe20d81647f4dfa",
    "web/christmas/river-v29.webp": "e99bcb24779a6f1d5c542d4978e51707379e36bb",
    "web/christmas/moon-mid.webp": "2206e3082fffa8c211ecd51886a881a95e4389b4",
    "web/christmas/moon-v0.webp": "246668e8a8c31eb777769c424120faa8b35675de",
    "web/christmas/moon-v1.webp": "3710496fd7e825e37665d411db47c2cdfee0db89",
    "web/christmas/moon-v2.webp": "a5d11f893d89b452927d852ed0765cf86771c038",
    "web/christmas/moon-v3.webp": "f5bc5aeaaf5726a3470a68f6dfe63f8795d5a8f8",
    "web/christmas/moon-v4.webp": "fd324264df311ffe4fc4710690c3098baec35f6f",
    "web/christmas/moon-v5.webp": "013913dbb6876a25545244c8acb2b7cc49e51265",
    "web/christmas/moon-v6.webp": "75cadcd3788360f99f9cd1bc60e4cd29f7d7744f",
    "web/christmas/moon-v7.webp": "78e85c4e3c33f77332a21fd08db4615feecff129",
    "web/christmas/moon-v8.webp": "f313c84df3728e3370b7dd019c13e3a1582b28b6",
    "web/christmas/moon-v9.webp": "3a5966fe753f2cd859e291c16b680d07511369cb",
    "web/christmas/moon-v10.webp": "bb9005bb8d9ad5e3b6b9eacdd1f5aa69dd984477",
    "web/christmas/moon-v11.webp": "3a4a232c7f918b35b2cc244fd43015f6c25b2a9a",
    "web/christmas/moon-v12.webp": "6bfb42b7b686ac87bbed6492c72ff1ec2059f067",
    "web/christmas/moon-v13.webp": "f270c684a50ecd231d7906615e2db6cf5402c545",
    "web/christmas/moon-v14.webp": "6f54f4b1664b1670b65eebc159d8cea770c4976e",
    "web/christmas/moon-v15.webp": "56310bff83e88f3d3bc8e842644fefa6223575fa",
    "web/christmas/moon-v16.webp": "d9ad0680776c194f3137f9a1e99c697f60cb19d5",
    "web/christmas/moon-v17.webp": "214969530674b5d54be1cf30ac1285ee3ec63625",
    "web/christmas/moon-v18.webp": "6ec3e8d7fe0600363dd8459522a59e84ef110e52",
    "web/christmas/moon-v19.webp": "3df819a76bbe61be164eb93a209e2ddb19c69443",
    "web/christmas/moon-v20.webp": "ce9ffac092ba3d34f660c0ae8d7266df7a86683e",
    "web/christmas/moon-v21.webp": "109cbdbe01c0148ff62398d6c17f0e60233e092d",
    "web/christmas/moon-v22.webp": "6ada8b92e062a462a1410a15997c6766a4e3acc2",
    "web/christmas/moon-v23.webp": "ad9b1568643a4fd03c66d1875bdad3314d5bbd0f",
    "web/christmas/moon-v24.webp": "dd520b108fe30ea1c3efcbc0036b6ff8722039db",
    "web/christmas/moon-v25.webp": "e3b15705db0f0a105975462e431e59ca025227e3",
    "web/christmas/moon-v26.webp": "8a826a01b89fb1382a3d8cb5ead25bf93cabbfb7",
    "web/christmas/moon-v27.webp": "28d8a52976e275052df9c5d82216a0dab6ee65ad",
    "web/christmas/moon-v28.webp": "33ec199e92d156dbefbe76c96af079a8e801bf0a",
    "web/christmas/moon-v29.webp": "f8ee9b8304e750fa9639f811f4a4aadb3e12d06a",
    "web/christmas/moon-v30.webp": "9b6b23edadb12f4bb241bf4274c7b50cc62d95ee",
    "web/christmas/moon-v31.webp": "922f7dcab211d4d2ed69c3d9dcd5209be2570ada",
    "web/christmas/moon-v32.webp": "0599bbcbbb4dbcc6d87450f9fa7b4b711a9bfb26",
    "web/christmas/moon-v33.webp": "713a4529955ae98d236a9ba5305c3ac9054df347",
    "web/christmas/moon-v34.webp": "7baca5f61070ed6cf18d7e43264b8f56f599f7de",
    "web/christmas/dawn-mid.webp": "7e8fbf21185d4a494a43716ab59330cf0f6239cf",
    "web/christmas/dawn-v0.webp": "c6e1f3cea4047be0e5f5488a608b7ff8afe51d00",
    "web/christmas/dawn-v1.webp": "00d0420f75b5e4f06a0fc71bb92d983249281e37",
    "web/christmas/dawn-v2.webp": "b1057a7ca265660bf317206173fd099c3aaa68ba",
    "web/christmas/dawn-v3.webp": "efdd33589be4f6ce31938aca923572673ae495a7",
    "web/christmas/dawn-v4.webp": "5257f3d3298c03de5b3f3db35aa35f0aea127334",
    "web/christmas/dawn-v5.webp": "42cf3ef5731ed403b53ffbbb19f8077033cc9e34",
    "web/christmas/dawn-v6.webp": "9ed2315e35445a963dde45a63fd1133484aa067d",
    "web/christmas/dawn-v7.webp": "62c1e5c73e4488fa00dade3eed78a051c4116f76",
    "web/christmas/dawn-v8.webp": "abcdf17ccc9254a088aa4ed820c148b45b5255ad",
    "web/christmas/dawn-v9.webp": "173322249d0537408615ab672124083802b5edf2",
    "web/christmas/dawn-v10.webp": "bee014c4a14a93637f176e2d610f0d20ff90a0ad",
    "web/christmas/dawn-v11.webp": "066f6471b0e1174f7850fa9e3279dbca4bebde0e",
    "web/christmas/dawn-v12.webp": "cf500c8cdab94dde3ee00ca1fb344076fbf9dd79",
    "web/christmas/dawn-v13.webp": "43e8e2a5110614bd6cd5e3142b5322e1d5f43a5f",
    "web/christmas/dawn-v14.webp": "dcb9be4b9921dad101d1c09ec2fb241e49377c02",
    "web/christmas/dawn-v15.webp": "ec804ffe71683160356595f2f137e5b02ea7d58f",
    "web/christmas/dawn-v16.webp": "3560430c489a26a827427bc0d15479c9ab52296c",
    "web/christmas/dawn-v17.webp": "ccdce575fed31146868b0200c4bda2d98be24ff7",
    "web/christmas/dawn-v18.webp": "84675617a2010ff7c86550db9f863d422996468a",
    "web/christmas/dawn-v19.webp": "c24dfdbf1cdd8fc73c2d7053f2d2209b1d54c980",
    "web/christmas/dawn-v20.webp": "e9c98b1e6c63b67547fc03db01a55d53950f012d",
    "web/christmas/dawn-v21.webp": "59b62a84cc51f09a2271ca68ab6c3c66ebd9d4c2",
    "web/christmas/dawn-v22.webp": "013cc3b46e47c07a24b94997e8bfa19ff8c4bdbc",
    "web/christmas/dawn-v23.webp": "ac49783bbe0ac73da4e2b78debf7e8061082fe56",
    "web/christmas/dawn-v24.webp": "5e1fa906759aacd17562ca0893dfed8d69d97b28",
    "web/christmas/dawn-v25.webp": "d09e9c6161dd37ea3a3ce7508ba6edb5ca08cf44",
    "web/christmas/dawn-v26.webp": "dbd80cd00fec6dea72b84a5f2f208a248c0311a6",
    "web/christmas/dawn-v27.webp": "f95df14927c4ed74baed604ddeb7e6bef9ecb63d",
    "web/christmas/dawn-v28.webp": "884fbb0d1bd8e888deaabc34280c4a437a0096e2",
    "web/christmas/dawn-v29.webp": "1d8ee15228dfe331a4b22a39a051454fda95cfdd",
    "web/christmas/dawn-v30.webp": "63a6d01c4a53158d5d37947093b5d979de51d27c",
    "web/christmas/dawn-v31.webp": "08a3b478612556a8da76dd977a6a84fee19f7f17",
    "web/christmas/dawn-v32.webp": "6737236a48584f3f96958f2deef08bc598e150c8",
    "web/christmas/dawn-v33.webp": "0d38cd691e3f18214975df18840546b83ee04b5b",
    "web/christmas/dawn-v34.webp": "045daa0864399701a0dabc015b117605c714d441",
    # Reviewed New Year scene plates. Keep all original Christmas media pinned.
    "web/christmas/dawn.webp": "3c11a983ecb072faa33590421e10981b8451ab1e",
    "web/christmas/moon.webp": "a4f44821cc0aca81171c7de5100ed0a676ff83c0",
    "web/christmas/river.webp": "ecbfc4be5739aa54c499577f6beeb4f16666bfd9",
    "web/christmas/visitors.webp": "c41436c94cad63e23e0265f767e233ec46b0668a",
    # Original portrait atlas, identical to the signed ci.175 package.
    "web/portraits/friends.webp": "cc51aa8da47fd2156e4ec6b95caa01aa12ba98d5",
    # Reviewed recovery-only staging tools. Pin each file individually.
    "tools/sand.py": "5e5e1308c0ebc5a8a69c4e29b6f50f1decbd0606",
    "tools/app-build.mjs": "759222c58206deaecb80c97e72868afd6fb35e5a",
    "tools/service.py": "df4ee0ef75b3573f387c615b29b1b37849716682",
    "web/christmas/cover.jpg": "6c623ab4795d3253667c018ee2e1683eec0e98f1",
    "web/christmas/publicationjpg0907.jpg": "54430bf3e99066407962f23da70acc09ae6011f3",
    "web/christmas/publicationjpg1031.jpg": "f46a9f418413d6034653975170a03e1049987e9f",
    "web/christmas/publicationjpg1920.jpg": "f9834b3359dc6b82d6828472fa9cf19bd2d743de",
    "web/christmas/p0.webp": "5a61074928a11c189ae9809bc56dff5b07a777e3",
    "web/christmas/p1.webp": "d135f39b0fa773c39ee365005532e72dea549827",
    "web/christmas/p2.webp": "726fa51c06e6856f6fe64fa24dd0bbf147937ca4",
    "web/christmas/w0.webp": "e380adcf114e8c1e28b529dc957585e9e77eee0c",
    "web/christmas/w1.webp": "6289a199c98942dc7842e7bc4c22d0e820c34943",
    "web/christmas/w2.webp": "27a30db9f432bfc3e663a20825ee0faf6bcc7bdb"
}
def check(condition):
    if not condition:
        raise SystemExit('Source or recipient rejected')

def validate(recipient, request_id):
    check(bool(re.fullmatch('[0-9a-f]{32}',request_id)))
    check(450 < len(recipient) < 4096)
    der=base64.b64decode(recipient,validate=True)
    def cert(*args):
        return subprocess.check_output(['openssl','x509','-inform','DER',*args],input=der)
    check(cert('-outform','DER')==der)
    check(cert('-noout','-subject','-nameopt','RFC2253').strip()==('subject=CN=sand-'+request_id).encode())
    check(b'Public-Key: (3072 bit)' in cert('-noout','-text'))
    cert('-noout','-checkend','60')
    public=cert('-pubkey','-noout')
    subprocess.run(['openssl','rsa','-pubin','-noout'],input=public,check=True)
    return ssl.DER_cert_to_PEM_cert(der)

def source(sha,branch,request_id):
    check(branch=='sand/'+request_id and bool(re.fullmatch('[0-9a-f]{40}',sha)))
    root=Path('source')
    def git(*args):
        return subprocess.check_output(['git','-C',root,*args]).decode().strip()
    root.mkdir()
    git('init','-q')
    git('remote','add','origin','https://github.com/Morandi-official/Zhichi.git')
    git('fetch','--quiet','--no-tags','--filter=blob:none','origin','refs/heads/'+branch)
    check(git('rev-parse','FETCH_HEAD')==sha)
    git('merge-base','--is-ancestor',BASE,sha)
    check(not git('rev-list','--merges',BASE+'..'+sha))
    for line in git('diff','--raw','--no-abbrev','--no-renames',BASE,sha).splitlines():
        result=re.fullmatch(r':[0-7]{6} 100(?:644|755) [0-9a-f]{40} ([0-9a-f]{40}) [AM]\t([a-zA-Z0-9_./-]+)',line)
        check(result)
        path=result[2]
        check((ALLOWED.fullmatch(path) or TV_PINS.get(path)==result[1] or TREE_PINS.get(path)==result[1]) and not re.search(r'(^|/)\.|(^|/)(private|secrets|credentials|keystore)(/|\.)',path,re.I))
    git('sparse-checkout','set','--no-cone','/android/','/web/','/tools/','/tests/','/server/','/package.json')
    git('checkout','--quiet','--detach',sha)
    check(git('rev-parse','HEAD')==sha)

if __name__=='__main__':
    env=os.environ
    validate(env['RECIPIENT'],env['REQUEST_ID'])
    source(env['SOURCE_SHA'],env['SOURCE_BRANCH'],env['REQUEST_ID'])
    print('Verified source, request and one-time recipient')
