"""Only expose known test identifiers and public source line numbers on failure."""
import re
import sys
from pathlib import Path

STAGES = set('prepare bundle first-window process launch frames lifecycle native wallet package alignment activity world content version'.split())

def summary(text, source):
    steps = [s for s in re.findall(r'^CHECK ([a-z-]+)$', text, re.M) if s in STAGES]
    print('Last check:', steps[-1] if steps else 'preparation')
    files = {p.name for d in ('android/src', 'tests', 'tools/native-sand') for p in
             (source / d).rglob('*') if p.is_file() and re.fullmatch(r'[a-zA-Z0-9_-]+\.(?:java|py|mjs|c)', p.name)}
    seen = set()
    for name, line in re.findall(r'([A-Za-z0-9_-]+\.(?:java|py|mjs|c))(?::|", line | \(at line )([1-9]\d{0,5})\b', text):
        if name in files and (name,line) not in seen:
            print(f'Check {name} at line {line}')
            seen.add((name,line))
            if len(seen) >= 12:
                break

if __name__ == '__main__':
    log = Path(sys.argv[1])
    if log.is_file() and not log.is_symlink():
        with log.open('rb') as file:
            file.seek(max(0, log.stat().st_size - (1 << 20)))
            summary(file.read().decode('utf-8', 'replace'), Path.cwd())
