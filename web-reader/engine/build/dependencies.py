"""Fetch only the seven jars recorded for the audited release. No runtime downloads."""
import hashlib
from pathlib import Path
import ssl
from urllib.request import urlopen

ROOT=Path(__file__).resolve().parent
LIB=ROOT.parent/'lib'
LIB.mkdir(exist_ok=True)
REPO='https://repo.maven.apache.org/maven2/'
JARS=[
    ('org.jsoup','jsoup','1.16.2'),
    ('com.google.code.gson','gson','2.14.0'),
    ('cn.wanghaomiao','JsoupXpath','2.5.5'),
    ('org.antlr','antlr4-runtime','4.7.2'),
    ('org.apache.commons','commons-lang3','3.12.0'),
    ('org.slf4j','slf4j-api','1.7.36'),
    ('org.slf4j','slf4j-nop','1.7.36'),
]
PINS={name:digest for digest,name in (line.split() for line in (ROOT/'jars.sha256').read_text().splitlines())}

for group,artifact,version in JARS:
    filename=f'{artifact}-{version}.jar'
    target=LIB/('gson.jar' if artifact=='gson' else filename)
    if target.exists() and hashlib.sha256(target.read_bytes()).hexdigest()==PINS[target.name]:
        continue
    url=REPO+group.replace('.','/')+f'/{artifact}/{version}/{filename}'
    with urlopen(url,context=ssl.create_default_context(),timeout=20) as r:
        data=r.read(2_000_000)
    if hashlib.sha256(data).hexdigest()!=PINS[target.name]:
        raise SystemExit(f'Unexpected SHA-256 for {filename}')
    target.write_bytes(data)
if {p.name for p in LIB.glob('*.jar')}!=set(PINS):
    raise SystemExit('Unexpected dependency in lib')
