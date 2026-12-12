"""Fit aggregate distributions from JTD v0.2. Requires numpy, mido, Python 3."""

import io, json, zipfile
from tools.download import trio_archive
from pathlib import Path
import numpy as np
import mido

z = zipfile.ZipFile(trio_archive())
sync = np.zeros((4, 9, 9))
interval = np.zeros((19, 19, 19))
touch = [[] for _ in range(4)]
art = [[[] for _ in range(3)] for _ in range(3)]
n = 0
for file in sorted(x for x in z.namelist() if x.endswith("beats.csv")):
    # Joint phase of the two players relative to the drummer. Clip out
    # ambiguous matches, including swung offbeats assigned to the next beat.
    for row in z.read(file).decode().splitlines()[1:]:
        _, _, p, b, d, q = row.split(",")
        if not (p and b and d and q):
            continue
        i, j = round((float(b) - float(d)) * 100), round((float(p) - float(d)) * 100)
        if abs(i) <= 4 and abs(j) <= 4:
            sync[int(float(q)) - 1, i + 4, j + 4] += 1
    mid = mido.MidiFile(
        file=io.BytesIO(z.read(file.replace("beats.csv", "piano_midi.mid")))
    )
    n += 1
    notes = []
    active = {}
    t = 0
    tempo = next(e.tempo for e in mid.tracks[0] if e.type == "set_tempo")
    seconds = tempo / (1000000 * mid.ticks_per_beat)
    for e in mid.tracks[1]:
        t += e.time
        if e.type == "note_on" and e.velocity:
            active[e.note] = [t * seconds, e.note, e.velocity, 0.12]
            notes.append(active[e.note])
        elif e.type in ["note_off", "note_on"] and e.note in active:
            note = active.pop(e.note)
            note[3] = t * seconds - note[0]
    groups = []
    for note in notes:
        if not groups or note[0] - groups[-1][0][0] > 0.044:
            groups.append([])
        groups[-1].append(note)
    line = []
    for g in groups:
        if len(g) == 4:
            avg = sum(x[2] for x in g) / 4
            if avg > 35:
                for j, (start, pitch, vel, dur) in enumerate(
                    sorted(g, key=lambda x: x[1])
                ):
                    touch[j].append(
                        (
                            round((start - g[0][0]) * 1000),
                            round(vel / avg * 100),
                            round(dur * 1000),
                        )
                    )
        top = max(g, key=lambda x: x[1])
        if top[1] >= 54 and top[2] >= 31:
            line.append(top)
    # Condition melodic motion on two previous intervals. No pitches or
    # complete phrases are retained in the file consumed by the browser.
    for a, b, c, d in zip(line, line[1:], line[2:], line[3:]):
        if (
            not 0.06 <= min(b[0] - a[0], c[0] - b[0], d[0] - c[0])
            or max(b[0] - a[0], c[0] - b[0], d[0] - c[0]) > 0.72
        ):
            continue
        x, y, w = b[1] - a[1], c[1] - b[1], d[1] - c[1]
        if max(abs(x), abs(y), abs(w)) <= 9:
            interval[x + 9, y + 9, w + 9] += 1
            r = d[0] - c[0]
            art[int(r > 0.17) + int(r > 0.33)][int(y > 0) + int(y >= 0)].append(
                (round(c[3] / r * 100), round(c[2] / b[2] * 100))
            )
    if n % 300 == 0:
        print(n, flush=True)


# Empirical Bayes smoothing with one-step and unconditional backoff.
def norm(t):
    return t / t.sum(-1, keepdims=True)


prior = norm(interval.sum((0, 1)) + 1)
conditional = norm(interval.sum(0) + 160 * prior)
P = norm(interval + 46 * conditional)


def quantile(points):
    return (
        np.rint(np.percentile(points, [10, 25, 40, 50, 60, 75, 90], axis=0))
        .astype(int)
        .tolist()
    )


result = dict(
    trios=n,
    beats=int(sync.sum()),
    transitions=int(interval.sum()),
    sync=sync.astype(int).reshape(4, -1).tolist(),
    touch=[quantile(t) for t in touch],
    art=[[quantile(a) for a in row] for row in art],
    cost=np.rint(-np.log(P) * 16).astype(int).tolist(),
)
print(
    n,
    result["beats"],
    result["transitions"],
    result["touch"],
    result["art"][1],
    flush=True,
)
Path("assets/models/trio.json").write_text(json.dumps(result, separators=(",", ":")))
