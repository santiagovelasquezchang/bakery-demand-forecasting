"""Build one self-contained HTML file of the portal demo (src/web/portal-demo.html).

The output has every stylesheet, script and image inlined, so anyone can open it by
double-clicking it: no server, no hosting. Changes still save in that browser only.
Only the Google Fonts load from the internet; without a connection the page falls back
to system fonts and works the same.

    python3 scripts/build_portal_standalone.py   ->   dist/portal-demo-standalone.html
"""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
WEB = ROOT / "src" / "web"
OUT = ROOT / "dist" / "portal-demo-standalone.html"


def data_uri(path: Path) -> str:
    return "data:image/svg+xml;base64," + base64.b64encode(path.read_bytes()).decode()


def inline_images(text: str) -> str:
    return re.sub(r"assets/img/([a-z0-9-]+\.svg)", lambda m: data_uri(WEB / "assets" / "img" / m.group(1)), text)


def main() -> None:
    html = (WEB / "portal-demo.html").read_text()

    def css(m):
        return "<style>\n" + inline_images((WEB / m.group(1)).read_text()) + "\n</style>"

    def js(m):
        code = inline_images((WEB / m.group(1)).read_text())
        if re.search(r"</script", code, re.I):
            raise SystemExit(f"{m.group(1)} contains a closing script tag; escape it as <\\/script>")
        return "<script>\n" + code + "\n</script>"

    html = re.sub(r'<link rel="stylesheet" href="(css/[^"]+)">', css, html)
    html = re.sub(r'<script src="(js/[^"]+)"></script>', js, html)
    # The demo shop is a separate set of pages, so the single file has no link to it.
    html = re.sub(r'\s*<a class="link-btn" href="index.html"[^>]*>Abrir la tienda demo</a>', "", html)
    html = inline_images(html)

    # Check the page's own markup (template strings inside scripts build links at run time).
    markup = re.sub(r"<script>.*?</script>", "", html, flags=re.S)
    left = re.findall(r'(?:src|href)="(?!https?:|data:|#)([^"]+)"', markup)
    if left:
        raise SystemExit(f"Still pointing at local files: {sorted(set(left))}")

    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(html)
    print(f"{OUT.relative_to(ROOT)}  {OUT.stat().st_size / 1024:.0f} KB")


if __name__ == "__main__":
    main()
