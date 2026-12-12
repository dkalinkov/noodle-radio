from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import zipfile

from download import download

folder = Path("in")
folder.mkdir(exist_ok=True)
urls = json.loads(Path("urls.json").read_text())


def fetch(name):
    download(urls[name], folder / name, minimum=10000, timeout=35)


for name, kit in [("jazz", "virtuosity-jazz"), ("perc", "virtuosity-percussion")]:
    url = f"https://audizer.com/sample-packs/{kit}-wav.zip"
    with zipfile.ZipFile(download(url, name + ".zip", timeout=0)) as archive:
        for path in archive.namelist():
            if path.endswith(".wav"):
                target = folder / Path(path).name.split(" - ")[-1]
                target.write_bytes(archive.read(path))

print(len(urls), flush=True)
with ThreadPoolExecutor(8) as pool:
    list(pool.map(fetch, urls))
