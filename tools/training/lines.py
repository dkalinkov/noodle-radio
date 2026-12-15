"""Prepare chord-aware melody examples from POP909 and the Weimar Jazz Database.

Requires numpy, mido and Python 3. Every row describes one note of a melody
on a sixteenth grid: the notes before it, the chord and key under it, and the
interval it moves by.
"""

import io
import json
import re
import sqlite3
import zipfile
from bisect import bisect_right
from pathlib import Path

import mido
import numpy as np

from tools.download import download

HISTORY = 6
LONGEST = 24
WIDEST = 12
# Columns after the history of (interval, gap) pairs.
GAP, FROM, AT, AFTER, CHORD, FAMILY, KEY, MODE, REGISTER, RUN, MOVE, PIECE, SOURCE = (
    range(2 * HISTORY, 2 * HISTORY + 13)
)
PITCH = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
FAMILIES = "MmDho"


def pop909_archive():
    return download(
        "https://github.com/music-x-lab/POP909-Dataset/archive/d83e6edba6872a704f5d3b8b32f5cb540088dae6.zip",
        ".cache/in/pop909.zip",
        digest="fe3d861f6eeaee6b40987e64ae26552b4c7b824f6fa40d29b0c5e5ebd62b03ea",
        timeout=0,
    )


def weimar_database():
    return download(
        "https://jazzomat.hfm-weimar.de/download/downloads/wjazzd.db",
        ".cache/in/wjazzd.db",
        digest="af6a0d9debf042c3581565bd75baad591d32e166cd2ec7298519883de614bf12",
        timeout=0,
    )


def pitch_class(name):
    return (PITCH[name[0]] + name.count("#") - name.count("b")) % 12


def collect(notes, chord_at, key, piece=0, source=0):
    """Rows for a monophonic line of (tick, pitch). Zero marks an empty history slot."""
    if len(notes) < 2:
        return
    middle = float(np.median([p for _, p in notes]))
    context = [0] * (2 * HISTORY)
    run = 0
    for n in range(1, len(notes)):
        (before, last), (tick, pitch) = notes[n - 1], notes[n]
        gap = min(LONGEST, tick - before)
        move = pitch - last
        if abs(move) > WIDEST:
            context = [0] * (2 * HISTORY)
            run = 0
            continue
        after = min(LONGEST, notes[n + 1][0] - tick) if n + 1 < len(notes) else LONGEST
        chord = chord_at(tick)
        register = int(np.clip(round((last - middle) / 2), -6, 6)) + 6
        yield [
            *context,
            gap,
            before % 16,
            tick % 16,
            after,
            (last - chord[0]) % 12 if chord else 12,
            chord[1] if chord else len(FAMILIES),
            (last - key[0]) % 12 if key else 12,
            key[1] if key else 0,
            register,
            min(run, 15),
            move + WIDEST,
            piece,
            source,
        ]
        context = [move + WIDEST + 1, gap, *context[:-2]]
        run = 0 if gap >= 6 else run + 1


def family(quality):
    """Reduce a chord quality from either dataset to one of five families."""
    q = quality.split("/")[0]
    if re.match(r"^(m7b5|hdim)", q):
        return 3
    if re.match(r"^(o|dim)", q):
        return 4
    if re.match(r"^(-|min|m(?!aj))", q):
        return 1
    if re.match(r"^(maj|j|6|$)", q) or q.startswith("sus2") or q == "sus4":
        return 0
    return 2


def pop909():
    """Vocal melodies with chord and key labels, aligned to the annotated beats."""
    outer = zipfile.ZipFile(pop909_archive())
    root = outer.namelist()[0] + "POP909/"
    for number in range(1, 910):
        folder = f"{root}{number:03d}/"
        text = lambda name: outer.read(folder + name).decode().split("\n")
        beats = np.array(
            [
                [float(x) for x in row.split()]
                for row in text("beat_midi.txt")
                if row.strip()
            ]
        )
        if len(beats) < 32:
            continue
        # Use whichever downbeat estimate marks every fourth beat.
        phase = None
        for column in (2, 1):
            marks = np.flatnonzero(beats[:, column] > 0)
            if len(marks) > 8 and np.mean(np.diff(marks) == 4) > 0.9:
                phase = int(np.bincount(marks % 4).argmax())
                break
        if phase is None:
            continue
        chords = []
        for row in text("chord_midi.txt"):
            parts = row.split()
            if len(parts) == 3 and parts[2] != "N":
                name, _, quality = parts[2].partition(":")
                chords.append(
                    (
                        float(parts[0]),
                        float(parts[1]),
                        pitch_class(name),
                        family(quality),
                    )
                )
        keys = []
        for row in text("key_audio.txt"):
            parts = row.split()
            if len(parts) == 3:
                name, _, mode = parts[2].partition(":")
                keys.append(
                    (float(parts[0]), pitch_class(name), int(mode.startswith("min")))
                )
        if not chords or not keys:
            continue
        mid = mido.MidiFile(file=io.BytesIO(outer.read(f"{folder}{number:03d}.mid")))
        tempo = [(0, 500000)]
        for track in mid.tracks:
            t = 0
            for e in track:
                t += e.time
                if e.type == "set_tempo":
                    tempo.append((t, e.tempo))
        tempo.sort()

        def seconds(tick):
            total, last, rate = 0.0, 0, 500000
            for at, value in tempo:
                if at >= tick:
                    break
                total += (at - last) * rate / (1e6 * mid.ticks_per_beat)
                last, rate = at, value
            return total + (tick - last) * rate / (1e6 * mid.ticks_per_beat)

        onsets = []
        for track in mid.tracks:
            if track.name.strip() != "MELODY":
                continue
            t = 0
            for e in track:
                t += e.time
                if e.type == "note_on" and e.velocity:
                    onsets.append((seconds(t), e.note))
        if len(onsets) < 40:
            continue
        times = np.array([t for t, _ in onsets])
        index = np.interp(times, beats[:, 0], np.arange(len(beats)) - phase)
        grid = np.rint(4 * index).astype(int)
        notes = {}
        for (time, pitch), tick in zip(onsets, grid):
            if beats[0, 0] <= time <= beats[-1, 0] and tick not in notes:
                notes[tick] = (pitch, time)
        ordered = sorted(notes.items())
        start = [c[0] for c in chords]

        def chord_at(tick, ordered=dict(ordered), chords=chords, start=start):
            time = ordered[tick][1]
            i = bisect_right(start, time + 0.02) - 1
            return chords[i][2:] if i >= 0 and time < chords[i][1] + 0.05 else None

        # A song can change key. Start a new line at each change.
        segment, home = [], None
        for tick, (pitch, time) in ordered:
            current = [k for k in keys if k[0] <= time + 0.5] or keys[:1]
            if current[-1][1:] != home:
                yield from collect(segment, chord_at, home, number, 0)
                segment, home = [], current[-1][1:]
            segment.append((tick, pitch))
        yield from collect(segment, chord_at, home, number, 0)


def weimar():
    """Transcribed jazz solos with the chord changes they were played over."""
    db = sqlite3.connect(weimar_database())
    solos = db.execute(
        "select melid, key from solo_info where signature = '4/4'"
    ).fetchall()
    for melid, label in solos:
        m = re.match(r"^([A-G][b#]?)-(maj|min|dor|mix|blues)$", label or "")
        if not m:
            continue
        key = (pitch_class(m[1]), int(m[2] in ("min", "dor")))
        changes, current = {}, None
        for bar, beat, chord in db.execute(
            "select bar, beat, chord from beats where melid = ? order by onset",
            (melid,),
        ):
            if chord:
                c = re.match(r"^([A-G][b#]?)(.*)$", chord)
                current = (pitch_class(c[1]), family(c[2])) if c else None
            changes[bar, beat] = current
        notes, where = {}, {}
        for pitch, bar, beat, tatum, division in db.execute(
            "select pitch, bar, beat, tatum, division from melody where melid = ? order by onset",
            (melid,),
        ):
            if not 1 <= beat <= 4:
                continue
            # A swung offbeat is the third triplet. Write it as a straight eighth.
            step = (
                tatum - 1
                if division == 3
                else min(3, round(4 * (tatum - 1) / division))
            )
            tick = bar * 16 + (beat - 1) * 4 + step
            if tick not in notes:
                notes[tick] = round(pitch)
                where[tick] = (bar, beat)
        yield from collect(
            sorted(notes.items()), lambda t: changes.get(where[t]), key, melid, 1
        )


def numerals(chart):
    """Chords of a written chart in C as (root, family)."""
    out = []
    for symbol in chart.split():
        m = re.match(r"^([b#]?)(VII|VI|IV|V|III|II|I)(.*)$", symbol)
        degree = [0, 2, 4, 5, 7, 9, 11][
            ["I", "II", "III", "IV", "V", "VI", "VII"].index(m[2])
        ]
        root = (degree + (m[1] == "#") - (m[1] == "b")) % 12
        out.append((root, family(m[3])))
    return out


def written(station):
    """The station's own hooks, as examples with their written changes."""
    records = json.loads(Path("assets/models/records.json").read_text())[station]
    for index, (chart, line) in enumerate(records):
        minor = int(bool(re.match(r"^(Im9|bVImaj9)", chart)))
        chords = numerals(chart)
        notes = [tuple(map(int, token.split()[:2])) for token in line.split(",")]
        yield from collect(notes, lambda t: chords[(t // 16) % 4], (0, minor), index, 2)


if __name__ == "__main__":
    rows = []
    for name, source in (("POP909", pop909), ("Weimar", weimar)):
        before = len(rows)
        rows.extend(source())
        print(name, len(rows) - before, flush=True)
    data = np.asarray(rows, dtype=np.int16)
    print(
        data.shape,
        "gaps",
        np.bincount(data[:, GAP]),
        "moves",
        np.bincount(data[:, MOVE]),
    )
    print(
        "families",
        np.bincount(data[:, FAMILY]),
        "pieces",
        len(set(map(tuple, data[:, [PIECE, SOURCE]]))),
    )
    np.save(".cache/lines.npy", data)
