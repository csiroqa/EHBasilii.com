"""Generate the FixIt icon subset from a local Hugo build, including dynamic UI."""
import hashlib
from pathlib import Path
import re
import sys

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
THEME = ROOT / "themes/FixIt"
CSS = Path("assets/lib/fontawesome-free/all.min.css")
ICON = re.compile(r'((?:\.fa-[\w-]+,?)+)\{--fa:"\\([a-f0-9]+) ?"\}')


def usage(public):
    names, codes = set(), set()
    for directory, pattern in [(public, "*.html"), (public / "js", "*.js"),
                               (ROOT / "assets", "*.scss"), (THEME / "assets", "*.scss")]:
        for path in directory.rglob(pattern):
            text = path.read_text("utf-8")
            names.update(re.findall(r"\bfa-[\w-]+", text))
            codes.update(int(code, 16) for code in re.findall(r"\\([ef][0-9a-fA-F]{3})\b", text))
    return names, codes


def generate(public):
    if not (public / "index.html").exists():
        raise SystemExit("Build the site with Hugo first.")
    names, codes = usage(public)

    def retain(match):
        if names.intersection(re.findall(r"fa-[\w-]+", match[1])):
            codes.add(int(match[2], 16))
            return match[0]
        return ""

    css = ICON.sub(retain, (THEME / CSS).read_text("utf-8"))
    if len(codes) < 10:
        raise SystemExit("Unexpected Font Awesome format")
    for style in ("solid-900", "regular-400", "brands-400"):
        filename = f"fa-{style}.woff2"
        dest = ROOT / "static/fonts/icons" / filename
        dest.parent.mkdir(parents=True, exist_ok=True)
        with TTFont(THEME / "static/lib/webfonts" / filename, recalcTimestamp=False) as font:
            worker = subset.Subsetter()
            worker.populate(unicodes=codes)
            worker.subset(font)
            font.save(dest)
        digest = hashlib.sha256(dest.read_bytes()).hexdigest()[:12]
        css = css.replace("../webfonts/" + filename, f"/fonts/icons/{filename}?v={digest}")
    (ROOT / CSS).parent.mkdir(parents=True, exist_ok=True)
    (ROOT / CSS).write_text(css, "utf-8", newline="\n")
    print(f"Generated {len(codes)} icon code points.")


if __name__ == "__main__":
    generate(Path(sys.argv[1] if len(sys.argv) > 1 else "public"))
