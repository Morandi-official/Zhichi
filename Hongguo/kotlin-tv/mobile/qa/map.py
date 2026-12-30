import re,pathlib,sys
s=pathlib.Path('MobileAcceptance.java').read_text()
request=set(re.findall('@([A-Za-z.0-9]+(?:\\(\\))?)@',s))
keys={}
for line in open(sys.argv[1]):
    if line[0] not in '# \n':
        full,obf=line.strip()[:-1].split(' -> ')
        cls=full.rsplit('.',1)[-1]
        if cls in request and full.startswith('com.hongguotv.'):keys[cls]=obf
    elif line.startswith('    ') and ' -> ' in line:
        if not (full.startswith('androidx.media3.exoplayer.') or full.startswith('com.hongguotv.senior.')):continue
        name,alias=line.strip().split(' -> ')
        name=name.split(' ')[-1]
        key=cls+'.'+(name.split('(')[0]+'()' if '(' in name else name)
        if key not in request:continue
        keys[key]=alias if '(' in name else obf+'#'+alias
assert request==keys.keys(),request-keys.keys()
for k,v in keys.items():s=s.replace('@'+k+'@',v)
pathlib.Path(sys.argv[2]).write_text(s)
