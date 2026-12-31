"""Report local homepage asset budgets without counting preload links twice."""
from html.parser import HTMLParser
import json
from pathlib import Path
import re
from urllib.parse import urlsplit

from icons import CSS, ROOT, THEME, usage


class Assets(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = set()

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script" and attrs.get("type") != "application/x-fixit-search":
            url = attrs.get("src")
        elif tag == "link" and attrs.get("rel") == "stylesheet":
            url = attrs.get("href")
        else:
            return
        if url and url.startswith("/"):
            if url in self.urls:
                print("WARN duplicate resource", url)
            self.urls.add(url)


def check_performance(public):
    public = Path(public)
    names, _ = usage(public)
    available = set(re.findall(r"fa-[\w-]+", (ROOT / CSS).read_text("utf-8")))
    known = set(re.findall(r"fa-[\w-]+", (THEME / CSS).read_text("utf-8")))
    missing = (names & known) - available
    if missing:
        raise SystemExit(f"Run python scripts/icons.py {public} and rebuild. Missing icons: {sorted(missing)}")
    if any((public / "fonts/page-subsets").glob("*.woff2")):
        print("WARN obsolete page fonts in output. Check with a clean destination.")
    manifest = json.loads((ROOT / "data/fonts.json").read_text("utf-8"))
    for lang in ("zh", "ja", "en", "fr", "la", "grc"):
        page = public / ("" if lang == "zh" else lang) / "index.html"
        if not page.exists():
            continue
        assets = Assets()
        assets.feed(page.read_text("utf-8"))
        sizes = {"js": 0, "css": 0, "han": 0}
        for url in assets.urls:
            path = public / urlsplit(url).path.lstrip("/")
            if path.suffix in (".js", ".css"):
                sizes[path.suffix[1:]] += path.stat().st_size
        if lang in ("zh", "ja"):
            region = "jp" if lang == "ja" else "sc"
            face = manifest[f"source-han-serif-{region}/SourceHanSerif{region.upper()}"]
            sizes["han"] = sum((public / urlsplit(face[w]).path.lstrip("/")).stat().st_size
                               for w in ("Regular", "Bold"))
        print(lang, "homepage bytes", sizes)
        for key, limit in dict(js=95000, css=280000, han=200000 if lang == "ja" else 750000).items():
            if sizes[key] > limit:
                print(f"WARN {lang} {key} exceeds {limit} bytes")
