"""Release step for a site with no build: give every changed stylesheet and script a new ?v=, everywhere.

    python3 tools/sync_versions.py 20261230-1            # compare with HEAD
    python3 tools/sync_versions.py 20261230-1 origin/main

The service worker serves CSS, JS and assets cache-first by exact URL, so a file that changes without a new ?v=
never reaches a returning visitor. This script
  1. finds the CSS/JS files that differ from the given commit (or are new),
  2. rewrites their ?v= in every HTML page and in scripts that load them by name,
  3. makes the CSS/JS entries of sw.js match what the public pages reference, renames the cache, and
  4. fails if the service worker lists a file that does not exist (one 404 blocks the whole install).
Run tools/build_phone_apps.py first: the two app pages are generated from mobile.html.
"""
from pathlib import Path
import posixpath
import re
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
ASSET = re.compile(r'''((?:href|src)=")([^"#?]+\.(?:css|js))(\?v=[\w.-]+)?(")''')
NAMED = re.compile(r'''(['"`])([\w./-]+\.(?:css|js))\?v=[\w.-]+\1''')


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], check=True, capture_output=True, text=True).stdout.split('\n')


def resolve(page, html, ref):
    """Path of a reference from the site root, honouring a <base href>."""
    base = re.search(r'<base href="([^"]+)"', html)
    folder = posixpath.dirname(page)
    if base:
        folder = posixpath.normpath(posixpath.join(folder, base.group(1)))
    return posixpath.normpath(posixpath.join(folder, ref)).lstrip('./')


def main():
    if len(sys.argv) < 2 or not re.fullmatch(r'\d{8}-\d+', sys.argv[1]):
        sys.exit(__doc__)
    version, since = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else 'HEAD')
    tracked = [f for f in git('ls-files') if f]
    new = [f for f in git('ls-files', '--others', '--exclude-standard') if f]
    changed = {f for f in git('diff', '--name-only', since) + new if f.endswith(('.css', '.js')) and f != 'sw.js'}
    pages = sorted(f for f in set(tracked + new) if f.endswith('.html') and (ROOT / f).is_file())

    # Scripts that load another file by name ("discovery.js?v=…") change when that file does.
    scripts = sorted(f for f in set(tracked + new) if f.endswith('.js') and f != 'sw.js' and (ROOT / f).is_file())
    for _ in range(4):
        before = len(changed)
        for script in scripts:
            source = (ROOT / script).read_text(encoding='utf-8')
            updated = NAMED.sub(lambda m: f'{m.group(1)}{m.group(2)}?v={version}{m.group(1)}' if m.group(2) in changed else m.group(0), source)
            if updated != source:
                (ROOT / script).write_text(updated, encoding='utf-8')
                changed.add(script)
        if len(changed) == before:
            break

    referenced = {}                      # page -> set of 'path?v=…' it loads
    for page in pages:
        html = (ROOT / page).read_text(encoding='utf-8')
        refs = set()

        def stamp(match):
            path = resolve(page, html, match.group(2))
            if match.group(2).startswith(('http:', 'https:', '//')) or not (ROOT / path).is_file():
                return match.group(0)
            query = '?v=' + version if path in changed else (match.group(3) or '')
            refs.add(path + query)
            return match.group(1) + match.group(2) + query + match.group(4)

        updated = ASSET.sub(stamp, html)
        referenced[page] = refs
        if updated != html:
            (ROOT / page).write_text(updated, encoding='utf-8')

    worker = ROOT / 'sw.js'
    source = worker.read_text(encoding='utf-8')
    shell = re.search(r"const SHELL=\[(.*?)\];", source, re.S)
    entries = re.findall(r"'([^']+)'", shell.group(1))
    public = re.findall(r"'([^']*)'", re.search(r"const PUBLIC_PAGES=\[(.*?)\];", source).group(1))
    public_files = {(p + 'index.html') if p == '' or p.endswith('/') else p for p in public} | {e for e in entries if e.endswith('.html')}
    wanted = set().union(*(referenced.get(p, set()) for p in public_files))
    wanted_paths = {w.split('?')[0] for w in wanted}
    kept = [e for e in entries if not e.split('?')[0].endswith(('.css', '.js')) or e.split('?')[0] not in wanted_paths]
    rebuilt = kept + sorted(wanted)
    missing = [e for e in rebuilt if not ((ROOT / e.split('?')[0]).exists())]
    if missing:
        sys.exit('sw.js lists files that do not exist: ' + ', '.join(missing))
    source = source[:shell.start(1)] + ','.join(f"'{e}'" for e in rebuilt) + source[shell.end(1):]
    source = re.sub(r"const CACHE='[^']+';", f"const CACHE='weinbergers-public-v{version}';", source)
    worker.write_text(source, encoding='utf-8')
    size = sum((ROOT / e.split('?')[0]).stat().st_size for e in rebuilt if (ROOT / e.split('?')[0]).is_file())
    print(f'{len(changed)} changed CSS/JS files stamped ?v={version} across {len(pages)} pages; '
          f'sw.js lists {len(rebuilt)} files, {size / 1048576:.1f} MB')


if __name__ == '__main__':
    main()
