"""Prepare interval and onset examples. Run learn.py first to fetch trio.zip."""

import hashlib
import io
import zipfile
from pathlib import Path

import mido
import numpy as np

archive = Path("trio.zip")
assert (
    hashlib.sha256(archive.read_bytes()).hexdigest()
    == "42c3df0700e0cd6e73231b9ed111283600750305e2e9cf451f80664d1ec90025"
)


def collect(notes):
    """16 ticks per measure. Zero is an empty history slot."""
    context = [0] * 8
    for (time, key), (end, pitch) in zip(notes, notes[1:]):
        gap = end - time
        jump = pitch - key
        if not 1 <= gap <= 16 or abs(jump) > 9:
            context = [0] * 8
            continue
        yield [*context, time % 16, min(12, gap) - 1, jump + 9]
        context = [jump + 10, min(12, gap), *context[:6]]


def examples(db, file):
    beats = np.array(
        [
            [float(x) for x in (r.split(",")[1], r.split(",")[5])]
            for r in db.read(file).decode().splitlines()[1:]
            if r.split(",")[5]
        ]
    )
    if len(beats) < 12 or np.min(np.diff(beats[:, 0])) <= 0:
        return
    bpm = int(np.clip(60 / np.median(np.diff(beats[:, 0])), 30, 320))
    mid = mido.MidiFile(
        file=io.BytesIO(db.read(file.replace("beats.csv", "piano_midi.mid")))
    )
    dt = next(e.tempo for e in mid.tracks[0] if e.type == "set_tempo") / (
        1000000 * mid.ticks_per_beat
    )
    time = 0
    events = []
    for e in mid.tracks[1]:
        time += e.time
        if e.type == "note_on" and e.velocity >= 33 and e.note >= 54:
            events.append((time * dt, e.note, e.velocity))
    if not events:
        return
    # Keep one upper voice, merging rolled attacks before quantising against
    # the musicians’ local beat grid. Break the history at large gaps/leaps.
    groups = []
    for t, p, v in events:
        if not groups or t - groups[-1][0] > 0.065:
            groups.append([t, p, v])
        elif p > groups[-1][1] and v > groups[-1][2] * 0.59:
            groups[-1][1:] = [p, v]
    phase = np.arange(len(beats)) + beats[0, 1] - 1
    grid = np.rint(4 * np.interp(np.array(groups)[:, 0], beats[:, 0], phase)).astype(
        int
    )
    notes = {}
    for (time, n, _), tick in zip(groups, grid):
        if beats[0, 0] <= time <= beats[-1, 0]:
            notes[tick] = max(notes.get(tick, 0), n)
    for row in collect(list(notes.items())):
        yield row + [bpm]


if __name__ == "__main__":
    with zipfile.ZipFile(archive) as z:
        files = sorted(f for f in z.namelist() if f.endswith("beats.csv"))
        rows = []
        for i, file in enumerate(files):
            for row in examples(z, file):
                rows.append(row + [i])
            if i % 300 == 0:
                print(i, len(rows), flush=True)
    data = np.asarray(rows, dtype=np.int16)
    print(data.shape, np.bincount(data[:, 9]), np.bincount(data[:, 10]))
    np.save("phrases.npy", data)
