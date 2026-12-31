"""Check the exact text Hugo emits for each shareable article."""
from html.parser import HTMLParser
from pathlib import Path
import re
import json
import sys
import unicodedata

from fontTools.ttLib import TTFont


class Article(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.lang = ""
        self.shareable = False
        self.depth = self.hidden = 0

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "html":
            self.lang = attrs.get("lang", "")
        if attrs.get("id") == "folio":
            self.shareable = True
            self.parts.extend(attrs.get(key, "") for key in ("data-title", "data-summary"))
        if attrs.get("id") == "content":
            self.container = tag
            self.depth = 1
        elif self.depth and tag == self.container:
            self.depth += 1
        if tag in ("script", "style", "template"):
            self.hidden += 1

    def handle_endtag(self, tag):
        if self.depth and tag == self.container:
            self.depth -= 1
        if tag in ("script", "style", "template"):
            self.hidden = max(0, self.hidden - 1)

    def handle_data(self, text):
        if self.depth and not self.hidden:
            self.parts.append(text)


def verify_rendered(root):
    root = Path(root)
    if not root.is_dir():
        raise SystemExit(f"No Hugo output at {root}")
    coverage = {}
    manifest = json.loads((Path(__file__).resolve().parents[1] / "data/fonts.json").read_text("utf-8"))
    active = {face[style].split("?")[0] for face in manifest.values() for style in ("Regular", "Bold")}
    for path in (root / "fonts").glob("*/*-*.woff2"):
        if path.name.startswith("SourceHan") and "/" + path.relative_to(root).as_posix() not in active:
            print(f"WARN unused font: {path.name}")
            continue
        if path.stem.endswith(("-Regular", "-Bold")):
            with TTFont(path) as font:
                family = re.sub(r"-body(?:-[0-9a-f]{12})?-", "-", path.stem)
                coverage.setdefault(family, set()).update(font.getBestCmap())
    count, errors = 0, []
    for page in root.rglob("*.html"):
        html = page.read_text("utf-8")
        if "data-summary=" not in html or "data-mark=" not in html:
            continue
        article = Article()
        article.feed(html)
        if not article.shareable:
            continue
        count += 1
        chars = {ord(ch) for part in article.parts for ch in part
                 if not ch.isspace() and unicodedata.category(ch) != "Cf"}
        for sans in (False, True):
            han = "SourceHanSerifJP" if article.lang.startswith("ja") else (
                "SourceHanSansSC" if sans else "SourceHanSerifSC")
            families = ["GentiumBookPlus", "SourceSerif4", han]
            if sans:
                families.append("SourceSans3")
            for weight in ("Regular", "Bold"):
                missing = chars.difference(*(coverage[f"{name}-{weight}"] for name in families))
                if missing:
                    detail = " ".join(f"U+{n:04X} {chr(n)}" for n in sorted(missing))
                    errors.append(f"{page.relative_to(root)} {han} {weight}: {detail}")
    if errors:
        raise SystemExit("Missing share card glyphs. Rebuild the font subsets.\n" + "\n".join(errors))
    print(f"Checked share card text on {count} rendered pages.")


if __name__ == "__main__":
    verify_rendered(sys.argv[1])
