"""Regenerate only managed CJK files from the Git index."""
from pathlib import Path
import subprocess
import sys
import tempfile


def git(*args, data=None):
    return subprocess.run(["git", *args], input=data, stdout=subprocess.PIPE, check=True).stdout


def main():
    script = "scripts/subsets.py"
    if git("diff", "--name-only", "--", script):
        sys.exit("Stage scripts/subsets.py before updating font subsets.")
    inputs = ["content", "i18n", "hugo.toml", script, "data/fonts.json", "static/fonts/source-han-*"]
    with tempfile.TemporaryDirectory() as directory:
        root = Path(directory)
        files = git("ls-files", "-z", "--", *inputs)
        git("checkout-index", "--prefix=" + root.as_posix() + "/", "--stdin", "-z", data=files)
        (root / "data").mkdir(exist_ok=True)
        manifest = root / "data/fonts.json"
        def outputs():
            yield manifest
            yield from (root / "static/fonts").glob("source-han-*/SourceHan*.woff2")

        original = {file: file.read_bytes() for file in outputs() if file.exists()}
        subprocess.run([sys.executable, script], cwd=root, check=True)
        changed = []
        for output in outputs():
            path = output.relative_to(root)
            generated = output.read_bytes()
            if original.get(output) == generated:
                continue
            working = path.read_bytes() if path.exists() else None
            if working not in (original.get(output), generated):
                sys.exit(f"Unstaged changes in {path}. Resolve them before committing.")
            changed.append(path)
        for path in changed:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes((root / path).read_bytes())
        if changed:
            git("add", "--", *changed)


if __name__ == "__main__":
    main()
