"""Build dist/personal-assistant-gemini.zip: the app pre-set for Gemini.

The zip holds the committed app files (no data/, no .env with secrets, no claude.ai artifact),
plus a .env made from .env.example with ASSISTANT_PROVIDER=gemini and an empty key, and
START-HERE-GEMINI.md. Run from personal-agent/:  python scripts/package_gemini.py
"""
import io
import subprocess
import tarfile
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "dist" / "personal-assistant-gemini.zip"
SKIP = ("artifact/", "dist/")  # the claude.ai page and build output aren't part of the app


def gemini_env() -> str:
    lines = []
    for line in (ROOT / ".env.example").read_text().splitlines():
        if line.startswith("ASSISTANT_PROVIDER="):
            line = "ASSISTANT_PROVIDER=gemini"
        lines.append(line)
    text = "\n".join(lines) + "\n"
    assert "ASSISTANT_PROVIDER=gemini" in text and "GEMINI_API_KEY=\n" in text
    return text


def main() -> None:
    # Committed files only, so nothing local (databases, tokens, .env) can slip in.
    tar_bytes = subprocess.run(["git", "archive", "--format=tar", "HEAD", "."],
                               cwd=ROOT, check=True, capture_output=True).stdout
    OUT.parent.mkdir(exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(tar_bytes)) as tar, \
            zipfile.ZipFile(OUT, "w", zipfile.ZIP_DEFLATED) as zf:
        for m in tar.getmembers():
            if m.isfile() and not m.name.startswith(SKIP):
                zf.writestr(f"personal-agent/{m.name}", tar.extractfile(m).read())
        zf.writestr("personal-agent/.env", gemini_env())
        zf.writestr("personal-agent/START-HERE-GEMINI.md",
                    (ROOT / "dist" / "START-HERE-GEMINI.md").read_text())
    print(f"wrote {OUT.relative_to(ROOT)} ({OUT.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
