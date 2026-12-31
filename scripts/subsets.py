"""Generate CJK fonts or --gentium, or verify all committed subsets with --check."""
import argparse
from collections import Counter
import hashlib
from html import unescape
import json
import os
from pathlib import Path
import re
import tempfile
import tomllib

from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "static/fonts"
MAP = ROOT / "data/fonts.json"
CJK = re.compile(r"[⺀-ㇿ㈀-㏿㐀-䶿一-鿿豈-﫿！-￯𠀀-𲎯，。、；：？！—…·′″‹›─]")


def characters(path):
    return set(CJK.findall(path.read_text(encoding="utf-8")))


def plan():
    config = tomllib.loads((ROOT / "hugo.toml").read_text("utf-8"))
    languages = config.pop("languages")
    shared = set(CJK.findall(str(config)))
    core = {"SC": shared | characters(ROOT / "i18n/zh.toml"),
            "JP": shared | characters(ROOT / "i18n/ja.toml")}
    articles = {"SC": {}, "JP": {}}
    for lang, options in languages.items():
        core["JP" if lang == "ja" else "SC"].update(CJK.findall(str(options)))
    for path in (ROOT / "content").rglob("*.md"):
        text = unescape(path.read_text("utf-8"))
        meta, article = "", text
        if text.startswith(("---\n", "+++\n")):
            meta, _, article = text[4:].partition("\n" + text[:3])
        if re.search(r"(?mi)^draft\s*[:=]\s*true\s*$", meta):
            continue
        region = "JP" if path.stem.endswith(".ja") else "SC"
        preview = article.split("<!--more-->", 1)[0] if "<!--more-->" in article else article[:160]
        core[region].update(CJK.findall(meta + preview))
        articles[region][path] = set(CJK.findall(article))

    jobs = {}
    for region, initial in core.items():
        counts = Counter(ch for chars in articles[region].values() for ch in chars - initial)
        extra = set(counts)
        blocks = [("Serif", "", initial), ("Sans", "", initial | extra)]
        # Isolate large article-specific repertoires, keeping small sets in one shared file.
        for path, chars in sorted(articles[region].items()):
            unique = {ch for ch in chars if counts[ch] == 1}
            if len(unique) >= 100 and len(articles[region]) > 1:
                key = hashlib.sha256(path.relative_to(ROOT).as_posix().encode()).hexdigest()[:12]
                blocks.append(("Serif", f"-body-{key}", unique))
                extra -= unique
        blocks.append(("Serif", "-body", extra))
        for family, suffix, chars in blocks:
            if not chars or (family == "Sans" and region == "JP"):
                continue
            for weight in ("Regular", "Bold"):
                name = f"SourceHan{family}{region}{suffix}-{weight}.woff2"
                jobs[f"source-han-{family.lower()}-{region.lower()}/{name}"] = (family, weight, region, chars)
    return jobs


def unicode_range(chars):
    spans = []
    for code in sorted(map(ord, chars)):
        if spans and spans[-1][1] + 1 == code:
            spans[-1][1] = code
        else:
            spans.append([code, code])
    return ",".join(f"U+{a:X}-{b:X}" if a != b else f"U+{a:X}" for a, b in spans)


def manifest(jobs, fonts):
    faces = {}
    for name, (family, weight, region, chars) in jobs.items():
        key = name.rsplit("-", 1)[0]
        face = faces.setdefault(key, {"family": f"Source Han {family} {region}",
                                      "range": unicode_range(chars) if family == "Serif" else ""})
        digest = hashlib.sha256((fonts / name).read_bytes()).hexdigest()[:16]
        face[weight] = f"/fonts/{name}?v={digest}"
    return faces


def verify(path, family, weight, region, chars):
    with TTFont(path) as font:
        expected = "Source Han " + family + (" SC" if region == "SC" else "")
        if font["name"].getDebugName(1) != expected or font["OS/2"].usWeightClass != (700 if weight == "Bold" else 400):
            raise ValueError(f"Wrong face: {path}")
        actual = set(map(chr, font.getBestCmap()))
        if actual != chars:
            raise ValueError(f"{path} missing {sorted(chars - actual)}, extra {len(actual - chars)}")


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


def western(source):
    # Preserve the original UI repertoire. Include Latin, Greek and symbols
    # from articles, including numeric entities and smart punctuation.
    chars = set("“”‘’…–—«»")
    for path in (ROOT / "content").rglob("*.md"):
        chars.update(unescape(path.read_text("utf-8")))
    for family, folder in (("SourceSans3","source-sans-3"), ("SourceSerif4","source-serif-4")):
        for weight in ("Regular", "Bold"):
            dest = FONTS / folder / f"{family}-{weight}.woff2"
            with TTFont(dest) as old:
                keep = set(old.getBestCmap())
            with TTFont(source / f"{dest.stem}.ttf", recalcTimestamp=False) as font:
                options = subset.Options()
                options.layout_features = ["*"]
                worker = subset.Subsetter(options=options)
                worker.populate(unicodes=keep | set(map(ord, chars)))
                worker.subset(font)
                if not keep.issubset(font.getBestCmap()):
                    raise ValueError(f"Lost existing characters in {dest}")
                font.flavor = "woff2"
                font.save(dest)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true")
    mode.add_argument("--western", action="store_true", help="Extend Source Sans and Serif from TTFs")
    mode.add_argument("--gentium", action="store_true", help="Rebuild Gentium Book Plus from TTFs in --fonts")
    parser.add_argument("--fonts", type=Path, default=os.getenv("SOURCE_HAN_DIR", "C:/Windows/Fonts"))
    args = parser.parse_args()
    if args.western:
        western(args.fonts)
        return
    if args.gentium:
        gentium(args.fonts)
        return
    jobs = plan()
    if args.check:
        gentium()
        for name, job in jobs.items():
            verify(FONTS / name, *job)
        if json.loads(MAP.read_text("utf-8")) != manifest(jobs, FONTS):
            raise SystemExit("Stale data/fonts.json. Run python scripts/subsets.py")
    else:
        with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
            for name, (family, weight, region, chars) in jobs.items():
                try:
                    verify(FONTS / name, family, weight, region, chars)
                    continue
                except (FileNotFoundError, ValueError):
                    pass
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
                if (Path(tmp) / name).exists():
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    (Path(tmp) / name).replace(dest)
            MAP.write_text(json.dumps(manifest(jobs, FONTS), indent=2) + "\n", encoding="utf-8")
    print(f"Verified {len(jobs)} regional font subsets.")


if __name__ == "__main__":
    main()
