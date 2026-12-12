from pathlib import Path
import json,zipfile,subprocess
from concurrent.futures import ThreadPoolExecutor
Path('in').mkdir(exist_ok=True)
urls=json.load(open('urls.json'))
def fetch(k):
 path=Path('in',k)
 if path.exists() and path.stat().st_size>10000:return
 r=subprocess.run(['curl','-fsSL','--max-time','35','--retry','2',urls[k],'-o',str(path)],capture_output=True)
 if r.returncode or path.stat().st_size<10000:raise RuntimeError(k+': '+r.stderr.decode(errors='replace')[-160:])
for nm,kit in [('jazz','virtuosity-jazz'),('perc','virtuosity-percussion')]:
 if not Path(nm+'.zip').exists():
  subprocess.run(['curl','-fsSL','--retry','2','https://audizer.com/sample-packs/'+kit+'-wav.zip','-o',nm+'.zip'],check=True)
 f=zipfile.ZipFile(nm+'.zip')
 for p in f.namelist():
  if p.endswith('.wav'):Path('in',Path(p).name.split(' - ')[-1]).write_bytes(f.read(p))

print(len(urls),flush=True)
with ThreadPoolExecutor(8) as pool:list(pool.map(fetch,urls))
