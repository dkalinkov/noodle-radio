"""Trim, voice and level-match isolated instrument takes. Build a mono MP3 and cue sheet."""
import numpy as np, soundfile as sf
from scipy import signal
from pathlib import Path
from tools.sampling import WAV_DIR
import re, json,subprocess
SR=32000
# A sync mark outside the cue list lets the player measure MP3 priming on any decoder.
pilot=np.zeros(4000)
pilot[1600:1664]=np.sin(np.pi*np.arange(64)/64)**2*.82
parts=[pilot]
pos=len(pilot)
cues={}
def add(track,file,seconds,note=0,vel=0,correction=0,hi=50,lo=13500):
 global pos
 x,sr=sf.read(WAV_DIR / (file+'.wav'),always_2d=True)
 x=x[:int((seconds+.35)*sr)].mean(1)
 x=signal.sosfilt(signal.butter(2,[hi,lo],fs=sr,btype='bandpass',output='sos'),x)
 x=signal.resample_poly(x,SR,sr)
 onset=np.argmax(np.abs(x)>np.max(np.abs(x))*(.033 if track!='tenor' else .11))
 first=max(0,onset-90)
 x=x[first:first+round(seconds*SR)].copy()
 x[:26]*=np.linspace(0,1,26)
 fade=min(len(x)//3,int(SR*min(.24,seconds/6)))
 x[-fade:]*=np.cos(np.linspace(0,np.pi/2,fade))**2
 # Match perceived note weight while preserving the original attack and decay envelope.
 window=round(SR*(.055 if note==0 else .19))
 power=np.cumsum(np.r_[0.,x*x])
 loud=((power[window:]-power[:-window]).max()/window)**.5
 x*=.795/np.max(abs(x))
 energy=np.cumsum(np.r_[0.,x*x])
 gain=.17/np.sqrt(np.max(energy[window:]-energy[:-window])/window)
 cues.setdefault(track,[]).append([pos,len(x),note,vel,correction,round(gain,4)])
 parts.extend([x,np.zeros(2000)])
 pos+=len(x)+2000
def pitch(t,octave):
 return int(t[-1])*12+octave+{'c':0,'d':2,'eb':3,'e':4,'f#':6,'gb':6,'g#':8,'a':9,'a#':10}[t[:-1].lower()]
for p in sorted(WAV_DIR.glob('*.wav')):
 f=p.stem
 if f.startswith('vc-JHPiano'):
  n=pitch(f.split('_')[3],12)
  if 44<=n<=82:add('piano',f,3.55,n,int('vl3' in f),hi=72,lo=11800)
 if f.startswith('vc-Brett'):
  n=pitch(f.split('_')[3],24)
  if 48<=n<=74:add('tenor',f,2.4,n,hi=110,lo=9500)
 if f.startswith('emilyguitar-') and re.search(r'-[aceg]b?[345]_',f):
  n=pitch(f.split('-')[1].split('_')[0],12)
  if 48<=n<=78 and not ('_mf' in f and n>72):add('guitar',f,1.58 if '_mf' not in f else .94,n,int('_mf' in f),hi=100,lo=5000)
 if f.startswith('swagbass-') and 'noise' not in f and '-g2_' not in f:
  n=pitch(f.split('-')[1].split('_')[0],0)
  if 27<=n<=45:
   add('bass',f,1.4,n,int('_f_' in f),{27:-.07,30:-.09,33:.055,36:.015,38:.06,39:.055,42:-.04,45:.03}[n],hi=37,lo=4400)
 if f.startswith('meatbass-'):
  n=pitch(f.split('-')[1].split('_')[0],12)
  if 27<=n<=45 and 'rr2' not in f:
   add('upright',f,2.1,n,int('vl3' in f),{27:-.175,30:-.06,33:-.11,36:-.15,39:-.05,42:.05,45:0}[n],hi=37,lo=8000)
for label,name,dur,layers in [
 ('kick','Kick',.85,3),('snare','Snare',.8,3), ('stick','Cross Stick',.55,3),
 ('hat','Closed Hat',.45,3),('foot','Pedal Hat',.5,2),('open','Half Hat',1.1,2),
 ('floor','Floor Tom',1.1,2),('tom','Rack Tom',1,2),('ride','Flat Ride',2.45,2),
 ('crash','Crash',3,1),('conga','Open Hi Conga',.68,2),('low','Low Conga',.78,2)]:
 for i,layer in enumerate(['soft','medium','hard'][:layers]):
  add(label,name+' ('+layer+')',dur,vel=i,hi=34 if label=='kick' else 70 if label in ['snare','conga','low','floor','tom'] else 260)
for suffix,key in [('Up','up'),('Down','down')]:
 add(key,'vc-Mid_ShakerLowFaster_'+suffix+'_rr1',.21,hi=550)
for i in [1,2]:
 add('muted','emilyguitar-muted3_rr'+str(i),.2,hi=120,lo=5200)
 add('brush','brush-snare_edge_vl'+str(3*i+2)+'_rr1_top',.75,vel=i-1,hi=120)
 add('swish','brush-stir_dl2_rr'+str(i),4.45,hi=170)
x=np.concatenate(parts)
print('seconds',len(x)/SR,'takes',sum(map(len,cues.values())))
print({k:len(v) for k,v in cues.items()})
Path('assets/samples/cues.json').write_text(json.dumps(cues,separators=(',',':')))
subprocess.run(['ffmpeg','-v','error','-y','-f','f32le','-ar',str(SR),'-ac','1','-i','-','-c:a','libmp3lame','-q:a','2','assets/samples/notes.mp3'],input=x.astype('<f4').tobytes(),check=True)
