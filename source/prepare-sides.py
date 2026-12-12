"""Rebuild keys.mp3 and the performance maps. Python 3, mido, numpy, scipy, soundfile, ffmpeg."""
import csv, json, zipfile, subprocess, hashlib, re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
import mido, soundfile as sf, numpy as np
from scipy import signal
folder=Path('assets')
folder.mkdir(exist_ok=True)
rev='8c3e581acda3594b553948ff0222d4f84a698376'
repo='sfzinstruments/GregSullivan.E-Pianos'
def pull(url,file):
    path=folder/file
    if not path.exists():
        subprocess.run(['curl','-fsSL','--retry','3','--max-time','60',url,'-o',str(path)],check=True)
    return path
def instrument(path,local):
    return pull('https://raw.githubusercontent.com/'+repo+'/'+rev+'/'+quote(path),local)
tree=json.loads(pull('https://api.github.com/repos/'+repo+'/git/trees/'+rev+'?recursive=1','ep.json').read_text())
mapping=instrument('Wurlitzer EP200/Wurlitzer EP200.sfz','w.sfz').read_text()
clips={}
for row in tree['tree']:
    p=row['path']
    if not p.endswith('.flac'):continue
    stem=Path(p).stem
    if p.startswith('Pianet T/') and (stem.endswith('_P') or stem.endswith('_FF')):
        note=int(stem.split('_')[0])
        if 45<=note<=81:clips[p]=('pianet',note,int(stem.endswith('_FF')),0)
    if p.startswith('Wurlitzer') and (stem.endswith('mp') or stem.endswith('pp')):
        line=next((x for x in mapping.splitlines() if 'sample='+stem+'.' in x),None)
        if not line: continue
        note=int(re.search(r'pitch_keycenter=(\d+)',line)[1])
        correction=re.search(r'tune=([\-\d.]+)',line)
        if 43<=note<=80: clips[p]=('wurli',note,int(stem.endswith('mp')),-float(correction[1])/100 if correction else 0)
def receive(p):return instrument(p,Path(p).name)
with ThreadPoolExecutor(7) as pool:list(pool.map(receive,clips))
R=32000
mark=np.zeros(4000)
mark[1600:1664]=np.sin(np.pi*np.arange(64)/64)**2*.82
parts=[mark];pos=len(mark); cues={}
for p,(name,note,layer,corr) in sorted(clips.items()):
    x,sr=sf.read(receive(p),always_2d=True)
    x=x.mean(axis=1)
    x=signal.sosfilt(signal.butter(2,[70,7500],fs=sr,btype='bandpass',output='sos'),x)
    x=signal.resample_poly(x,R,sr)
    start=max(0,np.argmax(abs(x)>.04*np.max(abs(x)))-84)
    x=x[start:start+round(R*4.2)]
    x[:45]*=np.linspace(0,1,45)
    fade=min(len(x)//3,11400)
    x[-fade:]*=np.cos(np.linspace(0,np.pi/2,fade))**2
    x*=.78/np.max(abs(x))
    power=np.cumsum(np.r_[0.,x*x])
    gain=.17/np.sqrt(np.max(power[6000:]-power[:-6000])/6000)
    cues.setdefault(name,[]).append([pos,len(x),note,layer,corr,round(gain,4)])
    parts.extend([x,np.zeros(2100)])
    pos+=len(x)+2100
    f=440*2**((note-69)/12)
    z=np.abs(np.fft.rfft(x[:24000]*np.hanning(min(24000,len(x))),n=R*4))
    a,b=round(f*.95*4),round(f*1.05*4)
    peak=(a+np.argmax(z[a:b]))/4
    print(name,note,layer,round(len(x)/R,1),round(gain,2),'cents',round(1200*np.log2(peak/f)),corr)
Path('keys.json').write_text(json.dumps(cues,separators=(',',':')))
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(R),'-ac','1','-i','-','-c:a','libmp3lame','-q:a','2','keys.mp3'],input=np.concatenate(parts).astype('<f4').tobytes(),check=True)
archive=pull('https://storage.googleapis.com/magentadata/datasets/groove/groove-v1.0.0-midionly.zip','groove.zip')
assert hashlib.sha256(archive.read_bytes()).hexdigest()=='651cbc524ffb891be1a3e46d89dc82a1cecb09a57c748c7b45b844c4841dcc1e'
with zipfile.ZipFile(archive) as z:
    import io
    records=list(csv.DictReader(io.StringIO(z.read('groove/info.csv').decode())))
    maps={}
    lines=[]
    for i,start,count in [(1049,2,16),(1103,2,16),(851,3,16),(574,1,16),(4,1,12),(877,3,16),(3,2,12),(6,2,12),(13,2,16),(490,2,16),(1080,3,16),(40,3,16)]:
        path=records[i]['midi_filename']
        m=mido.MidiFile(file=io.BytesIO(z.read('groove/'+path)))
        tick=0
        events=[]
        for e in mido.merge_tracks(m.tracks):
            tick+=e.time
            if e.type=='note_on' and e.velocity:
                events.append((tick*4/m.ticks_per_beat,e.note,e.velocity))
        bars=[]
        for j in range(start,start+count):
            bar=[[round((t-16*j)*1000),n,v] for t,n,v in events if -.43<=t-16*j<15.57]
            assert bar, (i,j)
            bars.append(bar)
        maps[i]=bars
        lines.append(f'{path} (bars {start+1} to {start+count})')
Path('drumming.json').write_text(json.dumps(maps,separators=(',',':')))
Path('takes.txt').write_text('\n'.join(lines)+'\n')
