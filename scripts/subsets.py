"""Generate CJK fonts or --gentium, or verify all committed subsets with --check."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "static/fonts"
MAP = ROOT / "data/fonts.json"
CJK = re.compile(r"[⺀-ㇿ㐀-䶿一-鿿豈-﫿！-￯𠀀-𲎯，。、；：？！—…·′″‹›─]")


def characters(path):
    return set(CJK.findall(path.read_text(encoding="utf-8")))


def plan():
    shared = characters(ROOT / "hugo.toml")
    common = {"SC": shared | characters(ROOT / "i18n/zh.toml"),
              "JP": shared | characters(ROOT / "i18n/ja.toml")}
    pages, jobs = {}, {}
    for path in sorted((ROOT / "content").rglob("*.md")):
        text = path.read_text(encoding="utf-8")
        if re.search(r"(?mi)^draft\s*[:=]\s*true\s*$", text.split("---", 2)[1] if text.startswith("---") else ""):
            continue
        lang = path.stem.split(".")[-1] if "." in path.stem else "zh"
        region = "JP" if lang == "ja" else "SC"
        chars = set(CJK.findall(text))
        common[region].update(chars)
        if lang not in ("zh", "ja") or not chars:
            continue
        key = hashlib.sha256((region + "".join(sorted(chars))).encode()).hexdigest()[:16]
        pages[path.relative_to(ROOT / "content").as_posix()] = key
        jobs[f"page-subsets/{key}.woff2"] = ("Serif", "Regular", region, chars)
    for region, chars in common.items():
        for family in (("Serif", "Sans") if region == "SC" else ("Serif",)):
            for weight in ("Regular", "Bold"):
                name = f"SourceHan{family}{region}-{weight}.woff2"
                jobs[f"source-han-{family.lower()}-{region.lower()}/{name}"] = (family, weight, region, chars)
    return pages, jobs


def verify(path, family, weight, region, chars):
    with TTFont(path) as font:
        expected = "Source Han " + family + (" SC" if region == "SC" else "")
        if font["name"].getDebugName(1) != expected or font["OS/2"].usWeightClass != (700 if weight == "Bold" else 400):
            raise ValueError(f"Wrong face: {path}")
        missing = chars - set(map(chr, font.getBestCmap()))
        if missing:
            raise ValueError(f"{path} missing {sorted(missing)}")


def gentium(source=None):
    # Latin, combining marks, Greek, polytonic Greek and editorial punctuation.
    coverage = set(range(0x20, 0x250)) | set(range(0x2B0, 0x400))
    coverage.update(range(0x1E00, 0x2070))
    coverage.update((0x2190, 0x2192, 0xFE0F))
    required = set(range(0x391, 0x3AA)) - {0x3A2}
    required.update(range(0x3B1, 0x3CA))
    required.update(map(ord, "ἀἙᾧῆῥίήά\u0301\u0313\u0314\u0342\u0345"))
    for style in ("Regular", "Italic", "Bold", "BoldItalic"):
        path = FONTS / "gentium-book-plus" / f"GentiumBookPlus-{style}.woff2"
        if source:
            with TTFont(source / f"{path.stem}.ttf", recalcTimestamp=False) as font:
                options = subset.Options()
                options.layout_features = ["*"]
                worker = subset.Subsetter(options=options)
                worker.populate(unicodes=coverage)
                worker.subset(font)
                font.flavor = "woff2"
                font.save(path)
        with TTFont(path) as font:
            missing = required.difference(font.getBestCmap())
            if missing:
                raise ValueError(f"{path} missing {sorted(map(chr, missing))}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--gentium", action="store_true", help="Rebuild Gentium Book Plus from TTFs in --fonts")
    parser.add_argument("--fonts", type=Path, default=os.getenv("SOURCE_HAN_DIR", "C:/Windows/Fonts"))
    args = parser.parse_args()
    if args.gentium:
        gentium(args.fonts)
        return
    pages, jobs = plan()
    if args.check:
        gentium()
        if json.loads(MAP.read_text("utf-8")) != pages:
            raise SystemExit("Stale data/fonts.json. Run python scripts/subsets.py")
        for name, job in jobs.items():
            verify(FONTS / name, *job)
    else:
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            for name, (family, weight, region, chars) in jobs.items():
                target = Path(tmp) / name
                target.parent.mkdir(parents=True, exist_ok=True)
                source = args.fonts / f"SourceHan{family}-{weight}.ttc"
                with TTFont(source, fontNumber=2 if region == "SC" else 0, recalcTimestamp=False) as font:
                    options = subset.Options()
                    options.layout_features = ["*"]
                    worker = subset.Subsetter(options=options)
                    worker.populate(text="".join(sorted(chars)))
                    worker.subset(font)
                    font.flavor = "woff2"
                    font.save(target)
                verify(target, family, weight, region, chars)
            for name in jobs:
                dest = FONTS / name
                dest.parent.mkdir(parents=True, exist_ok=True)
                (Path(tmp) / name).replace(dest)
            MAP.write_text(json.dumps(pages, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(jobs)} fonts for {len(pages)} CJK pages.")


if __name__ == "__main__":
    main()
