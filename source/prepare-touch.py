"""Build the offline articulation layer from isolated, CC0 instrument recordings."""

import json, re, subprocess
from pathlib import Path
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf
from scipy import signal

folder = Path("articulations")
folder.mkdir(exist_ok=True)


def fetch(url, file):
    if not file.exists():
        subprocess.run(
            ["curl", "-fsSL", "--retry", "3", "--max-time", "60", url, "-o", str(file)],
            check=True,
        )
    return file


rev = "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e"
vs = json.loads(
    fetch(
        "https://api.github.com/repos/sgossner/VCSL/git/trees/" + rev + "?recursive=1",
        Path("vs.json"),
    ).read_text()
)
todo = {}
for file in vs["tree"]:
    path = file["path"]
    if not path.endswith(".wav"):
        continue
    name = Path(path).name
    url = "https://raw.githubusercontent.com/sgossner/VCSL/" + rev + "/" + quote(path)
    if "Vibes_soft" in name and "v2_" in name:
        todo[url] = ("vibes", 3.65, 0, True)
    if "Vibes_hard" in name and "v2_" in name:
        todo[url] = ("vibes", 2.45, 1, True)
    if "BrettTenor_Vib_Main" in name:
        todo[url] = ("reed", 3.55, 0, True)
    if (
        "JHPiano_NoSusRel_Close" in name
        and "vl2" in name
        and re.search(r"_(C|E|G#)[345]_", name)
    ):
        todo[url] = ("damper", 0.62, 0, False)
    if "HiHat_HitC" in name and re.search(r"_v[13]_", name):
        todo[url] = ("closed", 0.46, int("v3" in name), False)
    if "Snare2_HitSN" in name and re.search(r"_v[35]_", name):
        todo[url] = ("rim", 0.53, int("v5" in name), False)
    if "Player_PedOff_00" in name and name.endswith(("0.wav", "1.wav")):
        todo[url] = ("pedal", 0.45, 0, False)
for name, url in json.loads(Path("urls.json").read_text()).items():
    if "noise_muted" in name:
        todo[url] = ("ghost", 0.25, 0, False)
    if "fingering1" in name:
        todo[url] = ("shift", 0.28, 0, False)
    if "meatbass" in name and "vl2_rr2" in name:
        todo[url] = ("plucked", 1.68, 0, True)


def local(url):
    return folder / url.split("/")[-1]


with ThreadPoolExecutor(6) as pool:
    list(pool.map(lambda url: fetch(url, local(url)), todo))
SR = 32000
mark = np.zeros(4000)
mark[1600:1664] = np.sin(np.pi * np.arange(64) / 64) ** 2 * 0.82
parts = [mark]
pos = len(mark)
cues = {}
for url, (name, duration, layer, tuned) in todo.items():
    path = local(url)
    if name == "plucked" and path.name.startswith(("a0_", "c1_")):
        continue
    x, sr = sf.read(path, always_2d=True)
    x = x[: int((duration + 0.65) * sr)].mean(axis=1)
    x = signal.sosfilt(
        signal.butter(
            2,
            [32 if name == "plucked" else 76, 12600],
            fs=sr,
            btype="bandpass",
            output="sos",
        ),
        x,
    )
    x = signal.resample_poly(x, SR, sr)
    onset = max(0, np.argmax(np.abs(x) > np.max(np.abs(x)) * 0.04) - 98)
    x = x[onset : onset + round(SR * duration)].copy()
    x[:45] *= np.linspace(0, 1, 45)
    fade = min(len(x) // 3, 9700)
    x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    note = 0
    corr = 0
    if tuned:
        z = x[:SR]
        p = np.abs(np.fft.rfft(z * np.hanning(len(z)), n=SR * 8))
        trough = 0.1 * np.max(p)
        peaks = signal.find_peaks(p, height=trough, distance=175)[0]
        hz = peaks[0] / 8
        midi = 69 + 12 * np.log2(hz / 440)
        note = round(midi)
        corr = round(midi - note, 3)
        print(
            name,
            path.name,
            note,
            corr,
            sorted(peaks / 8, key=lambda k: -p[int(k * 8)])[:3],
        )
        if (
            name == "vibes"
            and not 54 <= note <= 91
            or name == "reed"
            and not 45 <= note <= 80
            or name == "plucked"
            and not 27 <= note <= 45
        ):
            continue
    elif name == "damper":
        item = path.stem.split("_")[3].replace("%23", "#")
        note = (int(item[-1]) + 1) * 12 + {"C": 0, "E": 4, "G#": 8}[item[:-1]]
    x *= 0.77 / np.max(abs(x))
    rms = round(SR * (0.19 if tuned else 0.055))
    power = np.cumsum(np.r_[0.0, x * x])
    gain = 0.17 / np.sqrt(np.max(power[rms:] - power[:-rms]) / rms)
    cues.setdefault(name, []).append([pos, len(x), note, layer, corr, round(gain, 4)])
    parts.extend([x, np.zeros(2000)])
    pos += len(x) + 2000
print({k: len(v) for k, v in cues.items()})
Path("touch.json").write_text(json.dumps(cues, separators=(",", ":")))
subprocess.run(
    [
        "ffmpeg",
        "-v",
        "error",
        "-y",
        "-f",
        "f32le",
        "-ar",
        str(SR),
        "-ac",
        "1",
        "-i",
        "-",
        "-c:a",
        "libmp3lame",
        "-q:a",
        "2",
        "touch.mp3",
    ],
    input=np.concatenate(parts).astype("<f4").tobytes(),
    check=True,
)
