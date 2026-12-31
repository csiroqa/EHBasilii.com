"""Check the committed font subsets before building with Hugo."""
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]

if __name__ == "__main__":
    subprocess.run([sys.executable, "scripts/subsets.py", "--check"], cwd=ROOT, check=True)
    subprocess.run(
        [os.environ.get("HUGO_BIN", "hugo"), "--panicOnWarning", "--printPathWarnings", *sys.argv[1:]],
        cwd=ROOT, check=True,
    )
