"""Build the two phone entry points from the same functional menu as the website."""
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = "https://cmcnosky.github.io/weinbergers-deli/"
PLATFORMS = {
    "iphone": ("iPhone", "weinbergers-iphone-jaybird-v61.jpg"),
    "android": ("Android", "weinbergers-android-jaybird-v61.jpg"),
}
for slug, (platform, card) in PLATFORMS.items():
    filename = "menu.html" if slug == "iphone" else "index.html"
    url = PUBLIC + "apps/" + slug + "/" + ("menu.html" if slug == "iphone" else "")
    html = (ROOT / "mobile.html").read_text()
    html = html.replace('<meta charset="utf-8"/>', '<meta charset="utf-8"/><base href="../../"/>')
    html = html.replace('width=device-width, initial-scale=1', 'width=device-width, initial-scale=1, viewport-fit=cover')
    html = html.replace(
        '<meta content="#67162a" name="theme-color"/>',
        '<meta content="#67162a" name="theme-color"/>'
        '<meta content="yes" name="apple-mobile-web-app-capable"/>'
        '<meta content="black-translucent" name="apple-mobile-web-app-status-bar-style"/>'
        '<meta content="Weinberger’s" name="apple-mobile-web-app-title"/>'
        '<link href="apps/try/manifest.webmanifest" rel="manifest"/>'
        '<link href="apps/try/icon-192.png" rel="apple-touch-icon"/>',
    )
    html = html.replace('class="embedded" data-cms-page', f'class="embedded ordering-app" data-platform="{slug}" data-cms-page')
    html = html.replace(PUBLIC + 'mobile.html', url)
    html = html.replace('Weinberger’s Deli — Chicago deli. Grapevine, Texas.', f'Weinberger’s Deli · {platform} menu')
    html = html.replace('weinbergers-main-street-reuben-v62.jpg', card)
    html = html.replace('Gayle’s Super Reuben beside the Weinberger’s Deli sign on Main Street in Grapevine, Texas.', 'The Weinberger’s Deli logo and Jaybird’s Sandwich with the ' + platform + ' app label.')
    # account-menu.js follows mobile.html; tools/sync_versions.py keeps that version current.
    html = re.sub(r'offline\.js\?v=[\d-]+', 'offline.js?v=20261201-8', html)
    html = html.replace('</head>', '<link rel="stylesheet" href="apps/ordering-v2.css"/></head>')
    html = html.replace('<script defer="" src="customer.js', '<script defer src="apps/route-v4.js"></script><script defer="" src="customer.js')
    html = html.replace('href="#menu"', 'href="' + url + '#menu"')
    html = html.replace('src="assets/weinbergers-logo-smooth.svg"', 'src="assets/apps-logo-official-512.png" data-app-logo="" srcset="APP_LOGO_SRCSET" sizes="(max-width: 360px) 138px, 156px"')
    html = html.replace('<span class="bag-label" data-cms-field="mobile-header-9">YOUR ORDER</span>', '<span class="bag-label" data-cms-field="mobile-header-9" data-short-bag-label>Bag</span>')
    html = html.replace('<details class="menu-tools" open>', '<button class="app-builder" disabled data-product="custom-build-your-own">Build your own <span aria-hidden="true">→</span></button><details class="menu-tools">')
    html = html.replace('<h2 id="section-title">The menu</h2>', '<h1 id="section-title">The menu</h1>')
    html = html.replace('aria-label="Mobile navigation"', 'aria-label="App navigation"')
    html = re.sub(r'<button data-action="compare"><span aria-hidden="true">⇄</span>Compare .*?</button>', '', html)
    html = html.replace('APP_LOGO_SRCSET', ', '.join(f'assets/apps-logo-official-{w}.png {w}w' for w in (256,512,1024)))
    html = html.replace('</head>', '<link rel="stylesheet" href="apps/phone-drag-scroll-v1.css"/><script defer src="apps/phone-drag-scroll-v1.js"></script></head>')
    if slug == "android":
        html = html.replace("apps/route-v4.js", "apps/route-v3.js")
    # Preserve the shared layout rules after both platform styles.
    final_css = re.search(r'(<link[^>]*href="lunch\.css[^"]*"[^>]*><link[^>]*href="sections\.css[^"]*"[^>]*>\s*<link[^>]*href="spacing\.css[^"]*"[^>]*>\s*)', html)[0]
    html = html.replace(final_css, '').replace('</head>', final_css + '</head>')
    target = ROOT / 'apps' / slug / filename
    # Keep the ?v= that tools/sync_versions.py gave the app-only files, so regenerating changes nothing.
    if target.exists():
        for path, query in set(re.findall(r'"(apps/[\w./-]+\.(?:css|js))(\?v=[\w.-]+)"', target.read_text())):
            html = html.replace(f'"{path}"', f'"{path}{query}"')
    target.write_text(html)
