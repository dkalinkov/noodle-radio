"""Learn four-bar chord loops for a station from Chordonomicon. Requires Python 3."""

import csv
import json
import re
from collections import defaultdict
from pathlib import Path

from tools.download import download

SOURCE = "https://huggingface.co/datasets/ailsntua/Chordonomicon/resolve/main/chordonomicon_v2.csv"
DIGEST = "9d2f4ccdc876a4e816712f128e4772b2af558c2a2923cce5be3a0364fbad9a8d"
# Spotify artist genres whose harmony sits close to each station.
STYLES = {
    "lofi": r"neo soul|r&b|quiet storm|jazz|bossa|chillhop|lo-fi beats|lo-fi chill|trip hop|downtempo"
    r"|city pop|bedroom soul|indie soul|vapor soul|nu jazz|soul",
}
PITCH = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
NUMERAL = [
    "I",
    "bII",
    "II",
    "bIII",
    "III",
    "IV",
    "#IV",
    "V",
    "bVI",
    "VI",
    "bVII",
    "VII",
]
# How well each chord family on each scale degree belongs to a major or minor
# key. Borrowed chords, secondary dominants and passing diminished chords count
# for less than the seventh chords of the scale itself.
WEIGHT = [
    {
        0: dict(M=1),
        1: dict(D=0.6, o=0.7),
        2: dict(m=1, D=0.7),
        3: dict(M=0.6, o=0.6),
        4: dict(m=1, D=0.7, h=0.5),
        5: dict(M=1, m=0.7, D=0.6),
        6: dict(h=0.7, o=0.6),
        7: dict(D=1, M=0.9, m=0.6),
        8: dict(M=0.6, D=0.6),
        9: dict(m=1, D=0.7),
        10: dict(M=0.6, D=0.7),
        11: dict(h=1, D=0.6, o=0.6),
    },
    {
        0: dict(m=1),
        1: dict(M=0.7, D=0.6),
        2: dict(h=1, m=0.7, D=0.6),
        3: dict(M=1),
        5: dict(m=1, D=0.8),
        6: dict(h=0.5, o=0.5),
        7: dict(D=1, m=0.9),
        8: dict(M=1, D=0.7),
        9: dict(h=0.7),
        10: dict(M=0.9, D=0.7),
        11: dict(o=0.7),
    },
]
SCALE = [{0, 2, 4, 5, 7, 9, 11}, {0, 2, 3, 5, 7, 8, 10}]


def parse(token):
    """Root pitch class, seventh-chord family and whether the source spelled a seventh."""
    m = re.match(r"^([A-G])([sb]?)([^/]*)", token)
    if not m:
        return None
    root = (PITCH[m[1]] + (m[2] == "s") - (m[2] == "b")) % 12
    q = m[3]
    rich = bool(re.search(r"7|9|11|13|6", q)) and "add" not in q
    if q.startswith("dim"):
        kind = "h" if "b7" in q else "o"
    elif q.startswith("minmaj") or q.startswith("aug") or "no3" in q:
        kind = None
    elif q.startswith("min"):
        kind = "m"
    elif q.startswith("maj") or q in ("", "add9", "add13", "sus2", "sus4"):
        kind = "M"
    elif re.match(r"^(7|9|11|13)", q):
        kind = "D"
    else:
        kind = None
    return root, kind, rich


def fit(chords, tonic, minor):
    """Mean belonging of the chords, their weakest member and cadence bonuses."""
    home = "mM"[1 - minor]
    weights = [
        WEIGHT[minor].get((root - tonic) % 12, {}).get(kind, 0)
        for root, kind, _ in chords
    ]
    relative = [((root - tonic) % 12, kind) for root, kind, _ in chords]
    bonus = 0.45 * ((0, home) in relative)
    bonus += 0.2 * ((0, home) in (relative[0], relative[-1]))
    for a, b in zip(relative, relative[1:] + relative[:1]):
        bonus += 0.5 * (a == (7, "D") and b == (0, home))
        bonus += 0.2 * (a[0] == 2 and a[1] in "mh" and b == (7, "D"))
    return (sum(weights) + min(bonus, 1.2)) / len(chords), min(weights)


def key_of(chords, hint=None):
    best = None
    for tonic in range(12):
        for minor in (0, 1):
            s, weakest = fit(chords, tonic, minor)
            if hint == (tonic, minor):
                s += 0.04
            if best is None or s > best[0]:
                best = (s, tonic, minor, weakest)
    return best


def color(loop, minor):
    """Spell each family with the extensions that stay inside the key."""
    out = []
    scale = SCALE[minor]
    for i, (degree, kind) in enumerate(loop):
        later = [c for c in loop[i + 1 :] + loop[:i] if c != (degree, kind)]
        nxt = later[0] if later else (degree, kind)
        inside = lambda step: (degree + step) % 12 in scale
        fall = (degree - nxt[0]) % 12
        if kind == "M" and degree == 7 and not minor:
            q = "13"
        elif kind == "M":
            q = "maj9" if inside(2) else "maj7"
        elif kind == "m":
            q = "m6" if not minor and degree == 5 else "m9" if inside(2) else "m7"
        elif kind == "D":
            if fall == 7 and nxt[1] == "m":
                q = "7b9"
            elif fall == 1 or (inside(2) and inside(9)):
                q = "13"
            else:
                q = "9" if inside(2) else "7b9"
        else:
            q = "m7b5" if kind == "h" else "dim7"
        out.append(NUMERAL[degree] + q)
    return " ".join(out)


def learn(style, path):
    wanted = re.compile(STYLES[style])
    loops = [defaultdict(set), defaultdict(set)]
    songs = 0
    csv.field_size_limit(10**9)
    with open(path, newline="") as f:
        for row in csv.DictReader(f):
            if not wanted.search(row["genres"] + " " + row["main_genre"]):
                continue
            sections = [
                s.split() for s in re.split(r"<[^>]*>", row["chords"]) if s.strip()
            ]
            parsed = [[c for c in map(parse, s) if c] for s in sections]
            whole = [c for s in parsed for c in s if c[1]]
            if len(whole) < 8 or sum(c[2] for c in whole) < 0.4 * len(whole):
                continue
            _, home, mode, _ = key_of(whole)
            songs += 1
            artist = row["artist_id"] or row["id"]
            for chords in parsed:
                for size in (4, 3):
                    # A section starts its loop on the first bar, so count
                    # only the rotation the songwriter chose.
                    for i in range(0, len(chords) - 2 * size + 1, size):
                        cell = chords[i : i + size]
                        if cell != chords[i + size : i + 2 * size] or None in [
                            c[1] for c in cell
                        ]:
                            continue
                        if (
                            len({c[:2] for c in cell}) < 3
                            or sum(c[2] for c in cell) < size - 1
                        ):
                            continue
                        score, tonic, minor, weakest = key_of(cell, (home, mode))
                        # Leave out loops that never settle in one key.
                        if score < 0.9 or weakest < 0.5:
                            continue
                        loop = [((c[0] - tonic) % 12, c[1]) for c in cell]
                        if size == 3:
                            loop.append(loop[-1])
                        if (0, "mM"[1 - minor]) not in loop:
                            continue
                        loops[minor][tuple(loop)].add(artist)
    return songs, loops


def export(style, minimum=3):
    path = download(SOURCE, ".cache/in/chordonomicon_v2.csv", digest=DIGEST, timeout=0)
    songs, loops = learn(style, path)
    result = []
    for minor in (0, 1):
        kept = sorted(
            (
                (len(artists), loop)
                for loop, artists in loops[minor].items()
                if len(artists) >= minimum
            ),
            reverse=True,
        )
        seen = {}
        for count, loop in kept:
            name = color(list(loop), minor)
            seen[name] = seen.get(name, 0) + count
        result.append(sorted(seen.items(), key=lambda x: (-x[1], x[0])))
        print(
            style,
            "minor" if minor else "major",
            len(result[-1]),
            "loops from",
            songs,
            "songs",
        )
        for name, count in result[-1][:12]:
            print(" ", count, name)
    return [[[name, count] for name, count in group] for group in result]


if __name__ == "__main__":
    data = {style: export(style) for style in STYLES}
    Path("assets/models/changes.json").write_text(
        json.dumps(data, separators=(",", ":"))
    )
