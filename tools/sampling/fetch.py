from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import zipfile

from tools.download import download
from tools.sampling import WAV_DIR

WAV_DIR.mkdir(parents=True, exist_ok=True)
urls = json.loads(Path("tools/sampling/urls.json").read_text())


def fetch(name):
    download(urls[name], WAV_DIR / name, minimum=10000, timeout=35)


for name, kit in [("jazz", "virtuosity-jazz"), ("perc", "virtuosity-percussion")]:
    url = f"https://audizer.com/sample-packs/{kit}-wav.zip"
    with zipfile.ZipFile(download(url, ".cache/" + name + ".zip", timeout=0)) as archive:
        for path in archive.namelist():
            if path.endswith(".wav"):
                target = WAV_DIR / Path(path).name.split(" - ")[-1]
                target.write_bytes(archive.read(path))

print(len(urls), flush=True)
with ThreadPoolExecutor(8) as pool:
    list(pool.map(fetch, urls))
