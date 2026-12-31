"""Check the committed font subsets before building with Hugo."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

from check_cards import verify_rendered
from performance import check_performance

ROOT = Path(__file__).resolve().parents[1]

if __name__ == "__main__":
    subprocess.run([sys.executable, "scripts/subsets.py", "--check"], cwd=ROOT, check=True)
    subprocess.run(
        [os.environ.get("HUGO_BIN", "hugo"), "--panicOnWarning", "--printPathWarnings", *sys.argv[1:]],
        cwd=ROOT, check=True,
    )
    parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
    parser.add_argument("-d", "--destination", default=os.getenv("HUGO_PUBLISHDIR", "public"))
    options, _ = parser.parse_known_args()
    verify_rendered(ROOT / options.destination)
    check_performance(ROOT / options.destination)
