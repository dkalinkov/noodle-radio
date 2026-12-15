"""Train a rhythm network and a chord-aware pitch network for a station.

Run tools.training.lines first. Requires numpy and Python 3.
"""

import base64
import json
import sys
from pathlib import Path

import numpy as np

from . import lines
from .lines import (
    AFTER,
    AT,
    CHORD,
    FAMILY,
    FROM,
    GAP,
    HISTORY,
    KEY,
    LONGEST,
    MODE,
    MOVE,
    PIECE,
    REGISTER,
    RUN,
    SOURCE,
)

rng = np.random.default_rng(40517)
MOVES, GAPS = 2 * lines.WIDEST + 1, LONGEST
history_gaps = [(2 * k + 1, GAPS + 1) for k in range(HISTORY)]
history_moves = [(2 * k, MOVES + 1) for k in range(HISTORY)]
# Each input is a column and how many values it takes.
RHYTHM = [*history_gaps, (FROM, 16), (RUN, 16)]
PITCH = [
    *history_moves,
    *history_gaps,
    (GAP, GAPS + 1),
    (AT, 16),
    (AFTER, GAPS + 1),
    (CHORD, 13),
    (FAMILY, 6),
    ("key", 26),
    (REGISTER, 13),
    (RUN, 16),
]
HARMONY = (CHORD, FAMILY, "key")


def encode(rows, inputs, blind=False):
    """One-hot inputs. With blind set, hide the chord and key."""
    width = sum(size for _, size in inputs)
    x = np.zeros((len(rows), width), np.float32)
    at = 0
    for column, size in inputs:
        if not (blind and column in HARMONY):
            value = (
                rows[:, KEY] + 13 * rows[:, MODE]
                if column == "key"
                else rows[:, column]
            )
            x[np.arange(len(rows)), at + value] = 1
        at += size
    return x


def start(inputs, hidden, outputs):
    sizes = [sum(size for _, size in inputs), *hidden, outputs]
    params = []
    for i, (a, b) in enumerate(zip(sizes, sizes[1:])):
        params.append(
            rng.normal(size=(a, b)).astype("f") * (0.08 if i == 0 else 1 / np.sqrt(a))
        )
        if i:
            params.append(np.zeros(b, "f"))
    return params


def forward(params, x):
    """Summed input embeddings, tanh layers and a softmax."""
    acts = [np.tanh(x @ params[0])]
    for i in range(1, len(params) - 2, 2):
        acts.append(np.tanh(acts[-1] @ params[i] + params[i + 1]))
    z = acts[-1] @ params[-2] + params[-1]
    p = np.exp(z - z.max(axis=1, keepdims=True))
    return acts, p / p.sum(axis=1, keepdims=True)


def loss(params, x, y, chunk=8192):
    total = 0.0
    for i in range(0, len(x), chunk):
        p = forward(params, x[i : i + chunk])[1]
        total -= np.log(p[np.arange(len(p)), y[i : i + chunk]] + 1e-9).sum()
    return round(total / len(x), 3)


def fit(params, draw, steps, lr, decay=0.00008):
    """Adam on minibatches. draw returns inputs, targets and a weight per row."""
    params = [p.copy() for p in params]
    m, v = ([np.zeros_like(p) for p in params] for _ in range(2))
    for k in range(1, steps + 1):
        x, y, weight = draw()
        acts, d = forward(params, x)
        d[np.arange(len(y)), y] -= 1
        d *= weight[:, None] / len(y)
        grads = [None] * len(params)
        for i in range(len(params) - 2, 0, -2):
            below = acts[(i - 1) // 2]
            grads[i] = below.T @ d
            grads[i + 1] = d.sum(axis=0)
            d = (d @ params[i].T) * (1 - below * below)
        grads[0] = x.T @ d
        rate = lr * (1 - 0.85 * (k / steps) ** 2) * np.sqrt(1 - 0.999**k) / (1 - 0.9**k)
        for w, a, b, g in zip(params, m, v, grads):
            g = g + decay * w * (w.ndim > 1)
            a *= 0.9
            a += 0.1 * g
            b *= 0.999
            b += 0.001 * g * g
            w -= rate * a / (np.sqrt(b) + 1e-8)
    return params


def pack(w):
    scale = float(np.max(np.abs(w)) / 127) or 1.0
    return [
        scale,
        base64.b64encode(np.rint(w / scale).astype(np.int8).tobytes()).decode(),
    ]


def unpack(packed, like):
    return [
        np.frombuffer(base64.b64decode(b), dtype=np.int8).reshape(w.shape).astype("f")
        * s
        for (s, b), w in zip(packed, like)
    ]


def studies(name):
    """Hand-written studies for a station. They carry no chords."""
    rows, active = [], False
    for line in Path("tools/training/studies.txt").read_text().splitlines():
        if line.startswith("["):
            active = line.strip("[]") == name
        elif active and line and not line.startswith("#"):
            notes = []
            for i, bar in enumerate(line.split("|")):
                for token in bar.split():
                    s, p = map(int, token.split(":"))
                    notes.append((16 * i + s, p))
            rows.extend(lines.collect(notes, lambda t: None, (0, 0), len(rows), 2))
    return rows


def matched(data, examples):
    """Resample the corpus so its note spacing matches the station's own lines."""
    ref = np.bincount(examples[:, GAP], minlength=GAPS + 1) + 1.0
    seen = np.bincount(data[:, GAP], minlength=GAPS + 1) + 1.0
    w = np.minimum(40, (ref / ref.sum()) / (seen / seen.sum()))[data[:, GAP]]
    # Jazz solos are a third of the mix whatever the size of each corpus.
    for source, share in ((0, 0.65), (1, 0.35)):
        mask = data[:, SOURCE] == source
        w[mask] *= share / w[mask].sum()
    return data[rng.choice(len(data), size=120000, replace=True, p=w / w.sum())]


def targets(rows):
    return rows[:, GAP] - 1, rows[:, MOVE]


def main(station="lofi", side=0, study="Lo-fi", share=28):
    data = np.load(".cache/lines.npy")
    held = data[:, PIECE] % 13 == 0
    train, test = data[~held], data[held]
    print("training, held out", len(train), len(test), flush=True)
    xr, xp = encode(test, RHYTHM), encode(test, PITCH)
    yr, yp = targets(test)

    def sample(rows, inputs, which, blind=False):
        def draw():
            batch = rows[rng.integers(len(rows), size=512)]
            return (
                encode(batch, inputs, blind),
                targets(batch)[which],
                np.ones(len(batch), "f"),
            )

        return draw

    rhythm = fit(start(RHYTHM, [64], GAPS), sample(train, RHYTHM, 0), 9000, 0.004)
    print("held out rhythm NLL (nats)", loss(rhythm, xr, yr), flush=True)
    pitch = fit(start(PITCH, [112, 56], MOVES), sample(train, PITCH, 1), 16000, 0.004)
    print("held out pitch NLL", loss(pitch, xp, yp), flush=True)
    own = np.array(list(lines.written(side)) + studies(study), dtype=np.int16)
    pool, check = matched(train, own), matched(test, own)[:20000]

    def blend(inputs, which, pitch_weight):
        def draw():
            batch = np.vstack(
                (
                    pool[rng.integers(len(pool), size=256 - share)],
                    own[rng.integers(len(own), size=share)],
                )
            )
            weight = np.ones(len(batch), "f")
            weight[-share:] = pitch_weight
            return encode(batch, inputs), targets(batch)[which], weight

        return draw

    # The station's own lines shape where notes fall far more than which
    # notes they are, so the wider pitch vocabulary survives.
    tuned_rhythm = fit(rhythm, blend(RHYTHM, 0, 1), 500, 0.0012)
    tuned_pitch = fit(pitch, blend(PITCH, 1, 0.15), 500, 0.0012)
    packed = dict(
        rhythm=[pack(w) for w in tuned_rhythm], pitch=[pack(w) for w in tuned_pitch]
    )
    small_rhythm, small_pitch = unpack(packed["rhythm"], rhythm), unpack(
        packed["pitch"], pitch
    )
    cr, cp = encode(check, RHYTHM), encode(check, PITCH)
    for label, r, p in (
        ("shared", rhythm, pitch),
        ("tuned", tuned_rhythm, tuned_pitch),
        ("8-bit", small_rhythm, small_pitch),
    ):
        print(
            station,
            label,
            "rhythm, pitch NLL on matched held-out notes",
            loss(r, cr, targets(check)[0]),
            loss(p, cp, targets(check)[1]),
            flush=True,
        )
    # Where a phrase tends to enter the bar after a rest.
    entry = np.bincount(
        np.concatenate(
            (
                pool[pool[:, GAP] >= 8][:, AT],
                np.repeat(own[own[:, GAP] >= 8][:, AT], 40),
            )
        ),
        minlength=16,
    )
    packed["entry"] = np.rint(1000 * entry / entry.sum()).astype(int).tolist()
    packed["sizes"] = dict(
        rhythm=[w.shape[1] for w in tuned_rhythm if w.ndim > 1],
        pitch=[w.shape[1] for w in tuned_pitch if w.ndim > 1],
    )
    path = Path("assets/models/lines.json")
    models = json.loads(path.read_text()) if path.exists() else {}
    models[station] = packed
    path.write_text(json.dumps(models, separators=(",", ":")))
    print(
        "weights",
        sum(w.size for w in tuned_rhythm),
        sum(w.size for w in tuned_pitch),
        "bytes",
        path.stat().st_size,
    )
    # A few held-out notes with the packed networks' answers, so the browser
    # code can be checked against this script.
    sample_rows = test[:: len(test) // 8][:8]
    expected = {}
    for name, inputs, net in (
        ("rhythm", RHYTHM, small_rhythm),
        ("pitch", PITCH, small_pitch),
    ):
        x = encode(sample_rows, inputs)
        acts = forward(net, x)[0]
        logits = acts[-1] @ net[-2] + net[-1]
        expected[name] = [
            dict(rows=np.flatnonzero(row).tolist(), logits=np.round(z, 4).tolist())
            for row, z in zip(x, logits.astype(float))
        ]
    Path("tests/engine/lines.json").write_text(
        json.dumps(expected, separators=(",", ":"))
    )
    if "--compare" in sys.argv:
        deaf = fit(
            start(PITCH, [112, 56], MOVES), sample(train, PITCH, 1, True), 16000, 0.004
        )
        print(
            "held out pitch NLL without chord or key",
            loss(deaf, encode(test, PITCH, True), yp),
            flush=True,
        )


if __name__ == "__main__":
    main()
