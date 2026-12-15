"""Build the Lo-fi instrument layer: upright piano, archtop guitar, nylon guitar, Harmon-muted trumpet, folk harp and dry 1970s-style kit, all CC0."""

import json, subprocess
from pathlib import Path
from urllib.parse import quote
from concurrent.futures import ThreadPoolExecutor
import numpy as np, soundfile as sf
from scipy import signal
from tools.download import download

SR = 32000
folder = Path(".cache/dust")
piano = folder / "piano"
drums = folder / "drums"
archtop = folder / "archtop"
nylon = folder / "nylon"
harmon = folder / "harmon"
harp = folder / "harp"

# The archive needs bsdtar (libarchive) to unpack.
archive = download(
    "https://freepats.zenvoid.org/Piano/UprightPianoKW/UprightPianoKW-SFZ+FLAC-20220221.7z",
    folder / "piano.7z",
    digest="3a66da3b25a2fd9499d90bcf09f1aee4431825796e249361b48af59b1201e703",
    timeout=600,
)
takes = piano / "UprightPianoKW-SFZ+FLAC-20220221" / "samples"
if not takes.is_dir():
    piano.mkdir(parents=True, exist_ok=True)
    subprocess.run(["bsdtar", "-xf", str(archive), "-C", str(piano)], check=True)

kit = (
    "https://raw.githubusercontent.com/sfzinstruments/karoryfer.gogodze-phu-vol-ii/"
    "69a0274cdc39c99c3098cde1bc3789690de86d62/Samples/"
)
# Each drum is a blend of its close microphone, the overheads and the kit's
# single "retro" microphone, which gives the dusty middle.
blends = {
    "thump": {"kick_mic": 1, "retro_mic": 0.55},
    "crack": {"snare_mic": 1, "retro_mic": 0.7, "oh_mic": 0.3},
    "knock": {"snare_mic": 1, "retro_mic": 0.6, "oh_mic": 0.25},
    "tick": {"oh_mic": 1, "retro_mic": 0.6, "snare_mic": 0.25},
}
hits = [
    ("thump", "ks_vl3_rr1", 0, 0.5),
    ("thump", "ks_vl4_rr1", 0, 0.5),
    ("thump", "ks_vl4_rr2", 0, 0.5),
    ("thump", "ks_vl5_rr1", 1, 0.5),
    ("crack", "sc_vl3_rr1", 0, 0.5),
    ("crack", "sc_vl4_rr1", 0, 0.5),
    ("crack", "sc_vl4_rr2", 0, 0.5),
    ("crack", "sc_vl5_rr1", 1, 0.5),
    ("crack", "sc_vl5_rr2", 1, 0.5),
    ("knock", "ss_vl3_rr1", 0, 0.3),
    ("knock", "ss_vl3_rr2", 0, 0.3),
    ("tick", "hc_vl2_rr1", 0, 0.3),
    ("tick", "hc_vl2_rr2", 0, 0.3),
    ("tick", "hc_vl3_rr1", 1, 0.3),
    ("tick", "hc_vl3_rr2", 1, 0.3),
    ("tick", "hc_vl3_rr3", 1, 0.3),
]
wanted = {(mic, hit) for name, hit, _, _ in hits for mic in blends[name]}


def local(mic, hit):
    return drums / f"{mic}-{hit}.wav"


with ThreadPoolExecutor(6) as pool:
    list(pool.map(lambda item: download(f"{kit}{item[0]}/{item[1]}.wav", local(*item)), sorted(wanted)))

guitar = (
    "https://raw.githubusercontent.com/sfzinstruments/karoryfer.shinyguitar/"
    "57243cca85277dbcc120ce17c6178032f93c80f3/Samples/electric/"
)
# Magnetic pickup takes from E2 to Eb5: soft (vl1) every 2-3 semitones, firm (vl2) every tritone.
archtop_soft = [
    ("e2", 40),
    ("gb2", 42),
    ("a2", 45),
    ("c3", 48),
    ("eb3", 51),
    ("gb3", 54),
    ("a3", 57),
    ("c4", 60),
    ("eb4", 63),
    ("gb4", 66),
    ("a4", 69),
    ("c5", 72),
    ("eb5", 75),
]
archtop_firm = [
    ("gb2", 42),
    ("c3", 48),
    ("gb3", 54),
    ("c4", 60),
    ("gb4", 66),
    ("c5", 72),
]
archtop_files = [(name, "vl1") for name, _ in archtop_soft] + [(name, "vl2") for name, _ in archtop_firm]
with ThreadPoolExecutor(6) as pool:
    list(
        pool.map(
            lambda item: download(f"{guitar}{item[0]}_{item[1]}_rr1_2.wav", archtop / f"{item[0]}-{item[1]}.wav"),
            archtop_files,
        )
    )

nylon_base = (
    "https://raw.githubusercontent.com/facebookincubator/Meta-open-sound/"
    "514c926efecdb3c7812bf00eedf8e5c8d61dd681/systems/instruments/meta-nylon-guitar/ogg/"
)
# Meta Nylon Guitar (CC0): fingerstyle (Vel01Finger) every 2-3 semitones E2-Eb5, light pick (Vel02Pick) every tritone C3-C5.
nylon_takes = [
    (0, 40, "INSGuitarNylon_StringLowE_Vel01Finger_E2_01.ogg", "145ce2503392ccf2d042e3f4cdbcebeec8acf45178850eae8ab1988e6fafb623"),
    (0, 42, "INSGuitarNylon_StringLowE_Vel01Finger_Fs2_01.ogg", "136b7f80f042e2dadabce120839a6c0db35fadb9aecae5fecbb05d82c92b8a7c"),
    (0, 45, "INSGuitarNylon_StringA_Vel01Finger_A2_01.ogg", "bdccb28f3c24422351d9f8aece2c53efbb8b8ef69df571457aadc6612a882d9d"),
    (0, 48, "INSGuitarNylon_StringA_Vel01Finger_C3_01.ogg", "1d2fc1967e765530d1182f11896fef16a52427b81eae3a5e3386aa56828bc2a2"),
    (0, 51, "INSGuitarNylon_StringD_Vel01Finger_Ds3_01.ogg", "6c0cff1892497b1c9790d35c3cea48793813b002b3de64ef496b7496abc80010"),
    (0, 54, "INSGuitarNylon_StringD_Vel01Finger_Fs3_01.ogg", "02469d96231bb334bbc8d9bd1a036facae393736311d0e204bc0a638c48f3c31"),
    (0, 57, "INSGuitarNylon_StringG_Vel01Finger_A3_01.ogg", "b920b3aa7eb3597acd7a7f1498f082785feb537a548fcf20cb076aee1ebca96c"),
    (0, 60, "INSGuitarNylon_StringB_Vel01Finger_C4_01.ogg", "61921298564aa209f0e228dcf48e47fb5cb612e048c88cd66d99a212a33ed55f"),
    (0, 63, "INSGuitarNylon_StringB_Vel01Finger_Ds4_01.ogg", "fc759679f42854eef0a3e2d136a42d8a2c38fbf4a9966a180706c8f5e03fbdb0"),
    (0, 66, "INSGuitarNylon_StringHighE_Vel01Finger_Fs4_01.ogg", "4af385c3178a8f091a9eca1deb01bb15b65b468ef156f5075338e8aeeb2ee039"),
    (0, 69, "INSGuitarNylon_StringHighE_Vel01Finger_A4_01.ogg", "3fdd6e8979442633ed2093a8584df66b03109e3926714fa91b6eeeed062ee03c"),
    (0, 72, "INSGuitarNylon_StringHighE_Vel01Finger_C5_01.ogg", "df6ebe090857222e3f7679f696f1c54a69248211f9b3f7e561e617fbf4350d13"),
    (0, 75, "INSGuitarNylon_StringHighE_Vel01Finger_Ds5_01.ogg", "99ac9b46b246ba7c7ae7485acb896a344964a17706b56b87cea7eaea787c1b5d"),
    (1, 48, "INSGuitarNylon_StringA_Vel02Pick_C3_01.ogg", "c1424fe2599a57723468eec00275114217e4e854427405fa1213c68fcbd075a4"),
    (1, 54, "INSGuitarNylon_StringD_Vel02Pick_Fs3_01.ogg", "12dde0952a437debf6ed5a6854dc37023d1f1d434bfa215563d4aa6bff182a4e"),
    (1, 60, "INSGuitarNylon_StringB_Vel02Pick_C4_01.ogg", "fc3beb04968e9689e5227d578a2f94af41026878c6dea15ffc81bd2992f9b543"),
    (1, 66, "INSGuitarNylon_StringHighE_Vel02Pick_Fs4_01.ogg", "fe8de0b661d676caab284d415cc16fffca01b3d310ef3c79e73b4d2dc1bc3a86"),
    (1, 72, "INSGuitarNylon_StringHighE_Vel02Pick_C5_01.ogg", "821972fb813dad74b53ecfe615c60877f9138fa7a0a6a1b68132bb374a684867"),
]

harmon_base = (
    "https://raw.githubusercontent.com/sgossner/VSCO-2-CE/"
    "440300901dfe9275fd84e0b7763af1f8443ae62e/Brass/Trumpet/harmonM-sus/"
)
# VSCO-2-CE Harmon-muted trumpet (CC0): sustained soft (v1) and loud (v3) across Bb3-A5 (Yamaha labels: C3 = MIDI 60).
harmon_takes = [
    (0, 58, "Sum_SHTrumpet_harmonM-sus_A#2_v1_rr1.wav", "61771fba9b5704bdbfbd5752c7516746d03bfadddcf719c8f4360b552d239a4c"),
    (0, 60, "Sum_SHTrumpet_harmonM-sus_C3_v1_rr1.wav", "60da8ae12ad6fdd7467d7af7d20c938eb0773ac00cb4eed44395954df22e0716"),
    (0, 63, "Sum_SHTrumpet_harmonM-sus_D#3_v1_rr1.wav", "b560b73ace7ebab2fd510022cd6f6c10fd79a8d1519b42fa076ae346f5272612"),
    (0, 68, "Sum_SHTrumpet_harmonM-sus_G#3_v1_rr1.wav", "bd529722d3da5e56e42b1248faf174082bc14d367ad5a62a45e60298658276df"),
    (0, 70, "Sum_SHTrumpet_harmonM-sus_A#3_v1_rr1.wav", "50451b0cd5633f6f6343d6b597ae0c9398c4e098d93a9d5bc2efa9fde960121a"),
    (0, 74, "Sum_SHTrumpet_harmonM-sus_D4_v1_rr1.wav", "12dfc0823d1c8cb9baaf20315decd3262fbac4d2cbd0df18e39c8d9279d4126d"),
    (0, 77, "Sum_SHTrumpet_harmonM-sus_F4_v1_rr1.wav", "eb29b08cf5f2f15ffdffd5dae6c7a4660c213014b58a226458b8fda260243676"),
    (0, 81, "Sum_SHTrumpet_harmonM-sus_A4_v1_rr1.wav", "d005e7443e885797cf028577abd1bd776e925052cd638f31476d87e0ce94e32d"),
    (1, 58, "Sum_SHTrumpet_harmonM-sus_A#2_v3_rr1.wav", "b997eb2c0ec5e47fbbd1b826776d7d4d344f2d7d4a20314fe163a44cd8865673"),
    (1, 60, "Sum_SHTrumpet_harmonM-sus_C3_v3_rr1.wav", "4d73eb4ec4708e6d1b463af8c15df65a17fa9b4acc34acffdc085f45a4f16855"),
    (1, 63, "Sum_SHTrumpet_harmonM-sus_D#3_v3_rr1.wav", "edb40bbf6fc3d31dcbe572b6c35bb6e8ee7e9d5e9c9b6866ac4d74d329d621d8"),
    (1, 68, "Sum_SHTrumpet_harmonM-sus_G#3_v3_rr1.wav", "74ab0ea151167d9568c3bbd30c6dbf649c04308008831ef033ce61766078941b"),
    (1, 70, "Sum_SHTrumpet_harmonM-sus_A#3_v3_rr1.wav", "299c083a40b57c048026a46934e488100f0a6fac83179bf6df9cca06a227391f"),
    (1, 74, "Sum_SHTrumpet_harmonM-sus_D4_v3_rr1.wav", "c486f641f1aabb8540b106364529f1696e9cdad36365e0964b961ef7ba71b732"),
    (1, 77, "Sum_SHTrumpet_harmonM-sus_F4_v3_rr1.wav", "3c376468515a5e50305acfe617a3d130859739ea9ef782629fe723861c867761"),
    (1, 81, "Sum_SHTrumpet_harmonM-sus_A4_v3_rr1.wav", "74e91567a018c92dec3f4a2ef0b7f611acd85178288e764aff3327baa91f4fc5"),
]

harp_base = (
    "https://raw.githubusercontent.com/sgossner/VCSL/"
    "c1ea7bcc3c7309650ab0da9d15c9cd1fbc4a4c7e/Chordophones/Composite%20Chordophones/Folk%20Harp/"
)
# VCSL Etherealwinds Harp II CE (CC0): medium (v2) C3-G#5 and firm (v3) C3-C5 (Yamaha labels: C2 = MIDI 48).
harp_takes = [
    (0, 48, "EWHarp_Normal_C2_v2_RR1.wav", "086c0b5fcc3e41bee173e53620d38f21a7dee4f59dfd75d8c8bbdf409ecbc5ee"),
    (0, 52, "EWHarp_Normal_E2_v2_RR1.wav", "b5ec62efd11ef2d3c1dab1bc54f24ad57dc0c61e0113a7d5cff639c6a90728b5"),
    (0, 54, "EWHarp_Normal_F#2_v2_RR1.wav", "c872acf29a7863663a8bcdb6e4511fdfb53117e2793a5effcae2f5a264c33615"),
    (0, 58, "EWHarp_Normal_A#2_v2_RR1.wav", "cd8f81c7991dd71dae19d701f9dc69bd52e33f497114ce95b61dbfbb63a8db29"),
    (0, 60, "EWHarp_Normal_C3_v2_RR1.wav", "bfc5a2cae93793ac46bfe50c1b71d1e64e29eba34e71164c47c29e67488abd96"),
    (0, 64, "EWHarp_Normal_E3_v2_RR1.wav", "ed514f90376b971b75d7ff605e6b97a1767599d312ef60bf18e91f2d6c9b43c3"),
    (0, 66, "EWHarp_Normal_F#3_v2_RR1.wav", "4a6ed3a36a0dcefb0ddd1b8b9543a7034d0bb9b6cc01fdebcda0f010cdd4733e"),
    (0, 70, "EWHarp_Normal_A#3_v2_RR1.wav", "2f10237e6926a8b4726046020abe14c80969d705fb0db66e83c6d0ac22d978f8"),
    (0, 72, "EWHarp_Normal_C4_v2_RR1.wav", "79774644727f61bd535e4b49f7eae0c31b0cac4d2714d33d8f6cd84e5db081d3"),
    (0, 76, "EWHarp_Normal_E4_v2_RR1.wav", "42cddd3ab551907e72893de8493b9a5aab1617dc43c3210bfed9335a5b1992e5"),
    (0, 80, "EWHarp_Normal_G#4_v2_RR1.wav", "bd48c4e67fc45ca92f3a29b7ac8727f8e2f53bf079dac553c6fce0768e19ce11"),
    (1, 48, "EWHarp_Normal_C2_v3_RR1.wav", "c09832e4c32664e05e69b62c8b5baf378a8959708cd8f81c6ba0ee4e52414e89"),
    (1, 54, "EWHarp_Normal_F#2_v3_RR1.wav", "3176bdfe956457b5502686ef785f98ad5182186382697b6214b34e624cf0c883"),
    (1, 60, "EWHarp_Normal_C3_v3_RR1.wav", "f5263188078d1e297d6c8500e9238b61dbe0b9ac848da901880c408c38b1d37b"),
    (1, 66, "EWHarp_Normal_F#3_v3_RR1.wav", "a8c00777b28e3bb7d5841d6585a8cdf56c3003bba2304c9df8ddbb3a796492c6"),
    (1, 72, "EWHarp_Normal_C4_v3_RR1.wav", "acfaa686ee6ca4c85f2bb537f753ab4ed4d9244972d51ac8bdfb678d05375e66"),
]

with ThreadPoolExecutor(4) as pool:
    list(
        pool.map(
            lambda item: download(f"{item[0]}{quote(item[1])}", item[2], digest=item[3]),
            [(nylon_base, fn, nylon / fn, sha) for _, _, fn, sha in nylon_takes]
            + [(harmon_base, fn, harmon / fn, sha) for _, _, fn, sha in harmon_takes]
            + [(harp_base, fn, harp / fn, sha) for _, _, fn, sha in harp_takes],
        )
    )

names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
# Every soft take from A2 to F#6, and a firm take every half octave.
soft = ["A2", "C3", "D#3", "F#3", "A3", "C4", "D#4", "F#4", "A4", "C5", "D#5", "F#5", "A5", "C6", "D#6", "F#6"]
firm = ["C3", "F#3", "B3", "F#4", "C5", "F#5", "C6"]


def shape(x, sr, duration, low, lead=98, high=12600, thresh=0.04, max_fade=9700):
    x = signal.sosfilt(signal.butter(2, [low, high], fs=sr, btype="bandpass", output="sos"), x)
    x = signal.resample_poly(x, SR, sr)
    onset = max(0, np.argmax(np.abs(x) > np.max(np.abs(x)) * thresh) - lead)
    x = x[onset : onset + round(SR * duration)].copy()
    x[:45] *= np.linspace(0, 1, 45)
    fade = min(len(x) // 3, max_fade)
    x[-fade:] *= np.cos(np.linspace(0, np.pi / 2, fade)) ** 2
    return x * (0.77 / np.max(abs(x)))


def measure_cents(x, note, start=0.0, end=1.0):
    z = x[round(SR * start) : min(len(x), round(SR * end))]
    p = np.abs(np.fft.rfft(z * np.hanning(len(z)), n=SR * 8))
    hz = 440 * 2 ** ((note - 69) / 12)
    band = slice(round(hz * 2 ** (-0.7 / 12) * 8), round(hz * 2 ** (0.7 / 12) * 8))
    peak = (band.start + np.argmax(p[band])) / 8
    return round(float(12 * np.log2(peak / hz)), 3)


def loudness(x, window):
    n = round(SR * window)
    power = np.cumsum(np.r_[0.0, x * x])
    return round(0.17 / np.sqrt(np.max(power[n:] - power[:-n]) / n), 4)


mark = np.zeros(4000)
mark[1600:1664] = np.sin(np.pi * np.arange(64) / 64) ** 2 * 0.82
parts = [mark]
pos = len(mark)
cues = {}


def add(name, x, note, layer, cents, window):
    global pos
    cues.setdefault(name, []).append([pos, len(x), note, layer, cents, loudness(x, window)])
    parts.extend([x, np.zeros(2000)])
    pos += len(x) + 2000


for layer, keys in enumerate([soft, firm]):
    for key in keys:
        note = names.index(key[:-1]) + 12 * (int(key[-1]) + 1)
        x, sr = sf.read(takes / f"{key}v{'LH'[layer]}.flac", always_2d=True)
        duration = float(np.clip(3.4 - (note - 45) * 0.04, 1.6, 3.4)) - 0.3 * layer
        x = shape(x[: int((duration + 0.65) * sr)].mean(axis=1), sr, duration, 60)
        # Measure the tuning near the written pitch.
        cents = measure_cents(x, note)
        print("parlor", key, note, layer, cents)
        add("parlor", x, note, layer, cents, 0.19)

for name, hit, layer, duration in hits:
    mix = None
    for mic, level in blends[name].items():
        x, sr = sf.read(local(mic, hit), always_2d=True)
        x = x.mean(axis=1) * level
        mix = x if mix is None else mix[: len(x)] + x[: len(mix)]
    add(name, shape(mix, sr, duration, 30 if name == "thump" else 76, 40), 0, layer, 0, 0.055)

for layer, (vl, takes_list) in enumerate([("vl1", archtop_soft), ("vl2", archtop_firm)]):
    for key, note in takes_list:
        x, sr = sf.read(archtop / f"{key}-{vl}.wav", always_2d=True)
        duration = (
            float(np.clip(2.05 - (note - 40) * (0.7 / 35), 1.35, 2.05))
            if layer == 0
            else float(np.clip(1.15 - (note - 42) * (0.2 / 30), 0.95, 1.15))
        )
        x = shape(x[: int((duration + 0.65) * sr)].mean(axis=1), sr, duration, 60)
        cents = measure_cents(x, note)
        print("archtop", key, note, layer, cents)
        add("archtop", x, note, layer, cents, 0.19)

for layer, note, fn, _ in nylon_takes:
    x, sr = sf.read(nylon / fn, always_2d=True)
    duration = (
        float(np.clip(1.45 - (note - 40) * (0.45 / 35), 1.00, 1.45))
        if layer == 0
        else float(np.clip(0.95 - (note - 48) * (0.15 / 24), 0.80, 0.95))
    )
    x = shape(x[: int((duration + 0.65) * sr)].mean(axis=1), sr, duration, 60, high=8500)
    # Measure tuning in the steady body rather than the initial pluck.
    cents = measure_cents(x, note, 0.15, 0.95)
    print("nylon", fn, note, layer, cents)
    add("nylon", x, note, layer, cents, 0.19)

for layer, note, fn, _ in harmon_takes:
    x, sr = sf.read(harmon / fn, always_2d=True)
    duration = 1.75 if layer == 0 else 1.00
    x = shape(
        x[: int((duration + 0.65) * sr)].mean(axis=1),
        sr,
        duration,
        110,
        lead=98,
        high=7000,
        thresh=0.10,
        max_fade=11200,
    )
    cents = measure_cents(x, note, 0.15, min(duration - 0.15, 1.15))
    print("harmon", fn, note, layer, cents)
    add("harmon", x, note, layer, cents, 0.19)

for layer, note, fn, _ in harp_takes:
    x, sr = sf.read(harp / fn, always_2d=True)
    duration = (
        float(np.clip(1.25 - (note - 48) * (0.40 / 32), 0.85, 1.25))
        if layer == 0
        else float(np.clip(0.95 - (note - 48) * (0.20 / 24), 0.75, 0.95))
    )
    head = x[: int((duration + 0.65) * sr)]
    # Spaced mics cancel if summed to mono; keep the louder channel per take.
    channel = 0 if np.sum(head[:, 0] ** 2) >= np.sum(head[:, 1] ** 2) else 1
    x = shape(head[:, channel], sr, duration, 60, high=9500)
    cents = measure_cents(x, note, 0.05, min(duration - 0.05, 0.95))
    print("harp", fn, note, layer, cents)
    add("harp", x, note, layer, cents, 0.19)

print({k: len(v) for k, v in cues.items()}, round(pos / SR, 1), "seconds")
Path("assets/samples/dust.json").write_text(json.dumps(cues, separators=(",", ":")))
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
        "assets/samples/dust.mp3",
    ],
    input=np.concatenate(parts).astype("<f4").tobytes(),
    check=True,
)
