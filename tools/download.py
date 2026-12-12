"""Publish complete instrument and training downloads to the local cache."""

from hashlib import sha256
from pathlib import Path
import subprocess
from tempfile import NamedTemporaryFile
from zipfile import is_zipfile


def download(url, path, *, minimum=1, digest=None, timeout=60):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)

    def valid(file):
        if not file.is_file() or file.stat().st_size < minimum:
            return False
        if path.suffix == ".zip" and not is_zipfile(file):
            return False
        if digest:
            checksum = sha256()
            with file.open("rb") as stream:
                for block in iter(lambda: stream.read(1024 * 1024), b""):
                    checksum.update(block)
            return checksum.hexdigest() == digest
        return True

    if valid(path):
        return path
    with NamedTemporaryFile(dir=path.parent, delete=False) as tmp:
        pending = Path(tmp.name)
    try:
        subprocess.run(
            ["curl", "-fsSL", "--retry", "3", "--max-time", str(timeout), "-o", str(pending), url],
            check=True,
        )
        if not valid(pending):
            raise ValueError(f"Invalid download for {path}")
        pending.replace(path)
    finally:
        pending.unlink(missing_ok=True)
    return path


def trio_archive():
    return download(
        "https://github.com/HuwCheston/Jazz-Trio-Database/releases/download/v02/jazz-trio-database-v02.zip",
        ".cache/trio.zip",
        digest="42c3df0700e0cd6e73231b9ed111283600750305e2e9cf451f80664d1ec90025",
        timeout=0,
    )
