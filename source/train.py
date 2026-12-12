"""Train a timing head and a gap-conditioned interval head for each station."""

import base64
import json
import subprocess
from pathlib import Path

import numpy as np

from phrases import collect

rng = np.random.default_rng(92173)
dim = 40
offsets = np.cumsum([0] + [20, 13] * 4)
records = json.loads(
    subprocess.check_output(
        [
            "node",
            "-e",
            """const text=require('fs').readFileSync('sides.js','utf8')
console.log(JSON.stringify(new Function(text+';return records')()))""",
        ]
    )
)
lessons = []
for line in Path("studies.txt").read_text().splitlines():
    if line.startswith("["):
        lessons.append([])
    elif line and not line.startswith("#"):
        notes = []
        for i, bar in enumerate(line.split("|")):
            for token in bar.split():
                s, p = map(int, token.split(":"))
                notes.append((16 * i + s, p))
        lessons[-1].extend(collect(notes))
for i, group in enumerate(records):
    for _, line in group:
        notes = [tuple(map(int, token.split()[:2])) for token in line.split(",")]
        lessons[i + 3].extend(collect(notes))

data = np.load("phrases.npy")
# Hold out entire performances before any fitting.
train = data[data[:, 12] % 17 != 0]
test = data[data[:, 12] % 17 == 0]


def batch(rows):
    x = np.zeros((len(rows), 148), np.float32)
    x[np.arange(len(rows))[:, None], rows[:, :9] + offsets] = 1
    return x, rows[:, 9], rows[:, 10]


def softmax(z):
    p = np.exp(z - z.max(axis=1, keepdims=True))
    return p / p.sum(axis=1, keepdims=True)


def forward(params, x, t):
    E, T, G, P = params
    h = np.tanh(x @ E)
    u = np.tanh(h + G[t])
    return h, u, softmax(h @ T), softmax(u @ P)


def loss(params, rows):
    x, t, p = batch(rows)
    h, u, a, b = forward(params, x, t)
    idx = np.arange(len(x))
    return np.round(-np.log([a[idx, t], b[idx, p]]).mean(axis=1), 3)


def fit(params, draw, steps, lr, written=0):
    params = [p.copy() for p in params]
    m, v = ([np.zeros_like(p) for p in params] for _ in range(2))
    for k in range(1, steps + 1):
        x, t, p = batch(draw())
        idx = np.arange(len(t))
        E, T, G, P = params
        h, u, dt, dp = forward(params, x, t)
        dt[idx, t] -= 1
        dp[idx, p] -= 1
        # Keep the pitch prior close to piano playing while letting written
        # studies strongly influence the spacing of notes.
        if written:
            dp[-written:] *= 0.13
        du = (dp @ P.T) * (1 - u * u)
        dh = (dt @ T.T + du) * (1 - h * h)
        dg = np.zeros_like(G)
        for j in range(len(G)):
            dg[j] = du[t == j].sum(axis=0)
        grads = [x.T @ dh, h.T @ dt, dg, u.T @ dp]
        rate = lr * (1 - 0.82 * (k / steps) ** 2) * np.sqrt(1 - 0.999**k) / (1 - 0.9**k)
        for w, a, b, g in zip(params, m, v, grads):
            g = g / len(t) + 0.00013 * w
            a *= 0.9
            a += 0.1 * g
            b *= 0.999
            b += 0.001 * g * g
            w -= rate * a / (np.sqrt(b) + 1e-8)
    return params


def pack(w):
    scale = float(np.max(np.abs(w)) / 127)
    values = np.rint(w / scale).astype(np.int8)
    return [scale, base64.b64encode(values.tobytes()).decode()]


init = [
    rng.normal(size=s).astype("f") * 0.085
    for s in ((148, dim), (dim, 12), (12, dim), (dim, 19))
]
choose = lambda a, n: a[rng.integers(len(a), size=n)]
print("training, test", len(train), len(test), flush=True)
shared = fit(init, lambda: choose(train, 384), 7400, 0.007)
print("held out onset, pitch NLL (nats)", loss(shared, test), flush=True)
models = []
for i, study in enumerate(lessons):
    examples = np.array(study, dtype=np.int16)

    # Match the timing statistics of each set of hooks when sampling the
    # broader jazz corpus. Keep the written material a minority of the batch.
    def pool(data):
        ref = np.bincount(examples[:, 9], minlength=12) + 1
        observed = np.bincount(data[:, 9], minlength=12)
        w = np.minimum(50, (ref / ref.sum()) / (observed / observed.sum()))[data[:, 9]]
        return data[rng.choice(len(data), size=70000, replace=True, p=w / w.sum())]

    source = pool(train)

    study_count = [54, 65, 21, 55, 66, 79][i]

    def draw():
        count = study_count
        return np.vstack((choose(source, 256 - count)[:, :11], choose(examples, count)))

    model = fit(shared, draw, 420, 0.0024, written=study_count)
    packed = [pack(w) for w in model]
    decoded = [
        np.frombuffer(base64.b64decode(b), dtype=np.int8).reshape(w.shape) * s
        for (s, b), w in zip(packed, model)
    ]
    held = pool(test)[:16384]
    print(
        i,
        len(study),
        "genre-weighted test, shared/fine-tuned/8-bit",
        loss(shared, held),
        loss(model, held),
        loss(decoded, held),
        flush=True,
    )
    models.append(packed)
Path("models.json").write_text(
    json.dumps(dict(width=dim, models=models), separators=(",", ":"))
)
