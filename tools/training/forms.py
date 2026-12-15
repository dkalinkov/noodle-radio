"""Learn song-level outlines and aggregate melody behaviour from POP909.

Requires numpy, mido and Python 3. Combines POP909 MIDI/beat/key annotations
with human phrase-structure labels (MIT-licensed hierarchical-structure-analysis),
writes minified aggregate statistics and diverse 4-bar-unit blueprints to
assets/models/forms.json, and prints summary tables.
"""

import difflib
import io
import json
import re
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

import mido
import numpy as np

from tools.download import download

POP909_URL = (
    "https://github.com/music-x-lab/POP909-Dataset/archive/"
    "d83e6edba6872a704f5d3b8b32f5cb540088dae6.zip"
)
POP909_DIGEST = "fe3d861f6eeaee6b40987e64ae26552b4c7b824f6fa40d29b0c5e5ebd62b03ea"

HSA_URL = (
    "https://github.com/Dsqvival/hierarchical-structure-analysis/archive/"
    "3a8d0d096e8dd2f62e38e48500bf0b230eeca585.zip"
)
HSA_DIGEST = "1799e7a56ba48d3f9d27833505b9b1d80539b2668bd9333867ab4d927ce3a6a0"

OUT_PATH = Path("assets/models/forms.json")
MAX_BLUEPRINTS = 400
MIN_UNITS = 10
MAX_UNITS = 30
# Lo-fi songGroups(3, tempo) for 72..84 BPM returns 7..13 eight-bar groups,
# so lofi.ts only ever requests even unit counts from 14 to 26.
REACHABLE_UNITS = frozenset(range(14, 27, 2))

PITCH = dict(C=0, D=2, E=4, F=5, G=7, A=9, B=11)
END_BUCKETS = ("1-2", "3-4", "5-8", "9+")
SIL_BUCKETS = ("0", "1-2", "3-4", "5-8", "9-16", "17+")


def pitch_class(name):
    return (PITCH[name[0]] + name.count("#") - name.count("b")) % 12


def parse_midi_tracks(raw_bytes):
    """Extract (onset_sec, pitch, velocity) lists for MELODY, BRIDGE and PIANO."""
    mid = mido.MidiFile(file=io.BytesIO(raw_bytes))
    tpb = mid.ticks_per_beat
    tempo = [(0, 500000)]
    for track in mid.tracks:
        t = 0
        for event in track:
            t += event.time
            if event.type == "set_tempo":
                tempo.append((t, event.tempo))
    tempo.sort()

    t_ticks, t_secs, t_rates = [0], [0.0], [500000]
    for at, value in tempo:
        if at == t_ticks[-1]:
            t_rates[-1] = value
        else:
            t_secs.append(
                t_secs[-1] + (at - t_ticks[-1]) * t_rates[-1] / (1e6 * tpb)
            )
            t_ticks.append(at)
            t_rates.append(value)
    t_ticks = np.asarray(t_ticks, dtype=np.float64)
    t_secs = np.asarray(t_secs, dtype=np.float64)
    t_rates = np.asarray(t_rates, dtype=np.float64)

    def ticks_to_secs(arr):
        idx = np.clip(np.searchsorted(t_ticks, arr, side="right") - 1, 0, len(t_ticks) - 1)
        return t_secs[idx] + (arr - t_ticks[idx]) * t_rates[idx] / (1e6 * tpb)

    out = {"MELODY": [], "BRIDGE": [], "PIANO": []}
    for track in mid.tracks:
        name = track.name.strip()
        if name not in out:
            continue
        t = 0
        notes = []
        for event in track:
            t += event.time
            if event.type == "note_on" and event.velocity > 0:
                notes.append((t, event.note, event.velocity))
        if notes:
            secs = ticks_to_secs(np.asarray([n[0] for n in notes], dtype=np.float64))
            out[name] = [(float(s), n[1], n[2]) for s, n in zip(secs, notes)]
    return out


def parse_hsa_melody(text):
    """Return list of (tick_16th, pitch, dur_16th) for non-rest notes."""
    notes = []
    cur = 0
    for row in text.splitlines():
        if not row.strip():
            continue
        pitch, dur = map(int, row.split())
        if pitch > 0:
            notes.append((cur, pitch, dur))
        cur += dur
    return notes


def hsa_chord_beats(text):
    """Return total quarter-beat count in an HSA finalized_chord.txt file."""
    return sum(int(row.split()[-1]) for row in text.splitlines() if row.strip())


def terciles(values):
    """Map a song's per-unit values to 0, 1 or 2 by within-song terciles."""
    arr = np.asarray(values, dtype=np.float64)
    q1, q2 = np.quantile(arr, [1.0 / 3.0, 2.0 / 3.0])
    return [0 if v <= q1 else (1 if v <= q2 else 2) for v in arr]


def canon_rhythm_pattern(bar_onsets):
    """Restricted growth string over 'a'..'d' for a 4-bar onset-pattern tuple."""
    seen = {}
    out = []
    for pat in bar_onsets:
        if pat not in seen:
            seen[pat] = "abcd"[len(seen)]
        out.append(seen[pat])
    return "".join(out)


def find_pickup(notes, onsets, boundary):
    """Return index in `notes` where a pickup into `boundary` starts, or None."""
    lo = int(np.searchsorted(onsets, boundary - 8, side="left"))
    hi = int(np.searchsorted(onsets, boundary, side="left"))
    if lo == hi or hi >= len(notes) or notes[hi][0] > boundary + 4:
        return None
    for j in range(hi - 1, lo - 1, -1):
        gap_next = notes[j + 1][0] - (notes[j][0] + notes[j][2])
        if gap_next > 2:
            break
        if j == 0:
            return j
        prev_t, _, prev_d = notes[j - 1]
        gap_prev = notes[j][0] - (prev_t + prev_d)
        if gap_prev >= 2:
            return j
        if prev_d >= 4 and gap_prev >= 1 and notes[j][2] <= 2 and (boundary - notes[j][0]) <= 4:
            return j
    return None


def collapse_section_roles(outline):
    """Collapse a blueprint's 4-bar roles to 8-bar section level (e.g. i A A B x A B B o)."""
    body = outline.split("|")[0]
    roles = [body[k] for k in range(0, len(body), 4)]
    runs = []
    for r in roles:
        if runs and runs[-1][0] == r:
            runs[-1][1] += 1
        else:
            runs.append([r, 1])
    return " ".join(r for r, cnt in runs for _ in range((cnt + 1) // 2))


def collapse_rle_roles(outline):
    """Run-length collapse of a blueprint's roles (e.g. i A B x A B o)."""
    body = outline.split("|")[0]
    roles = [body[k] for k in range(0, len(body), 4)]
    out = []
    for r in roles:
        if not out or out[-1] != r:
            out.append(r)
    return " ".join(out)


def select_diverse_blueprints(unique_outlines, target=MAX_BLUEPRINTS):
    """Select a deterministic, diverse subset preserving length, hook and form mix."""
    if len(unique_outlines) <= target:
        return sorted(unique_outlines)
    ordered = sorted(
        unique_outlines,
        key=lambda bp: (
            len(bp.split("|")[0]) // 4,
            bp.split("|")[1],
            collapse_rle_roles(bp),
            collapse_section_roles(bp),
            bp,
        ),
    )
    n = len(ordered)
    indices = [int((i + 0.5) * n / target) for i in range(target)]
    return sorted(ordered[i] for i in indices)


def round_probs(counts, keys, digits=4):
    total = sum(counts[k] for k in keys)
    if total == 0:
        return {k: 0.0 for k in keys}
    return {k: round(counts[k] / total, digits) for k in keys}


def round_vec(arr, digits=4):
    total = float(np.sum(arr))
    if total == 0:
        return [0.0] * len(arr)
    return [round(float(x) / total, digits) for x in arr]


def analyse():
    pop_path = download(POP909_URL, ".cache/in/pop909.zip", digest=POP909_DIGEST, timeout=0)
    hsa_path = download(HSA_URL, ".cache/in/hsa.zip", digest=HSA_DIGEST, timeout=0)

    pop = zipfile.ZipFile(pop_path)
    proot = pop.namelist()[0] + "POP909/"
    hsa = zipfile.ZipFile(hsa_path)
    hroot = hsa.namelist()[0] + "POP909/"

    skipped = Counter()
    all_blueprints = []
    hook_tiers = Counter()

    # Aggregate melody accumulators across all kept songs (in 10..30 units)
    rhythm_pat = defaultdict(Counter)
    end_dur = defaultdict(Counter)
    end_sil = defaultdict(Counter)
    land_last = defaultdict(lambda: np.zeros(12, dtype=int))
    contour = defaultdict(lambda: np.zeros(4, dtype=np.float64))

    for number in range(1, 910):
        sid = f"{number:03d}"
        beats = np.array(
            [
                [float(x) for x in row.split()]
                for row in pop.read(f"{proot}{sid}/beat_midi.txt").decode().splitlines()
                if row.strip()
            ]
        )
        if len(beats) < 32:
            skipped["too_few_beats"] += 1
            continue
        phase = None
        for col in (2, 1):
            marks = np.flatnonzero(beats[:, col] > 0)
            if len(marks) > 8 and np.mean(np.diff(marks) == 4) > 0.9:
                phase = int(np.bincount(marks % 4).argmax())
                break
        if phase is None:
            skipped["not_4_4"] += 1
            continue

        # POP909 key annotations (timestamps in seconds)
        pop_keys = []
        for row in pop.read(f"{proot}{sid}/key_audio.txt").decode().splitlines():
            parts = row.split()
            if len(parts) == 3:
                kname, _, kmode = parts[2].partition(":")
                pop_keys.append((float(parts[0]), pitch_class(kname), int(kmode.startswith("min"))))
        if not pop_keys:
            skipped["no_key"] += 1
            continue

        # HSA human phrase-structure labels (human_label2 merges 1-2 bar tails into phrases)
        label_str = hsa.read(f"{hroot}{sid}/human_label2.txt").decode().strip()
        toks = [(c, int(n)) for c, n in re.findall(r"([A-Za-z])(\d+)", label_str)]
        if not toks:
            skipped["no_labels"] += 1
            continue
        label_bars = sum(n for _, n in toks)

        ch_bars = hsa_chord_beats(hsa.read(f"{hroot}{sid}/finalized_chord.txt").decode()) / 4.0
        pop_bars = (len(beats) - phase) / 4.0
        if abs(ch_bars - label_bars) > 4:
            skipped["chord_label_bar_mismatch"] += 1
            continue
        if abs(pop_bars - label_bars) > max(10, 0.15 * label_bars):
            skipped["midi_label_bar_mismatch"] += 1
            continue

        hsa_notes = parse_hsa_melody(hsa.read(f"{hroot}{sid}/melody.txt").decode())
        tracks = parse_midi_tracks(pop.read(f"{proot}{sid}/{sid}.mid"))
        mel = tracks["MELODY"]
        if len(mel) < 40 or len(hsa_notes) < 40 or not tracks["PIANO"]:
            skipped["too_few_notes"] += 1
            continue

        # Align POP909 MIDI beat-grid timeline to HSA barline-corrected 16th grid
        beat_idx = np.arange(len(beats)) - phase
        mel_bt = 4.0 * np.interp([n[0] for n in mel], beats[:, 0], beat_idx)
        sm = difflib.SequenceMatcher(
            None, [p for _, p, _ in hsa_notes], [n[1] for n in mel], autojunk=False
        )
        anchors = []
        for a, b, sz in sm.get_matching_blocks():
            if sz < 2:
                continue
            for k in range(sz):
                anchors.append(
                    (float(mel_bt[b + k]), float(hsa_notes[a + k][0]), float(mel[b + k][0]))
                )
        if len(anchors) < 0.7 * len(hsa_notes):
            skipped["melody_alignment_failed"] += 1
            continue
        abt = np.asarray([x[0] for x in anchors], dtype=np.float64)
        aht = np.asarray([x[1] for x in anchors], dtype=np.float64)
        asec = np.asarray([x[2] for x in anchors], dtype=np.float64)
        slope = (aht[-1] - aht[0]) / max(1.0, abt[-1] - abt[0])
        if np.median(np.abs(np.diff(aht - abt))) > 1.5 or not (0.85 <= slope <= 1.15):
            skipped["alignment_drift"] += 1
            continue

        # Quantise phrases to 4-bar units (round half-up to nearest 4 bars; drop < 2 bars)
        phrases = []
        b_cur = 0
        for c, n in toks:
            if n >= 2:
                u = max(1, (n + 2) // 4)
                phrases.append((c, b_cur, b_cur + n, u))
            b_cur += n
        total_units = sum(u for _, _, _, u in phrases)
        if total_units < MIN_UNITS or total_units > MAX_UNITS:
            skipped["length_out_of_range"] += 1
            continue

        mel_idx = [i for i, (c, _, _, _) in enumerate(phrases) if c.isupper()]
        if not mel_idx:
            skipped["no_melodic_phrases"] += 1
            continue
        first_mel, last_mel = mel_idx[0], mel_idx[-1]

        # Re-letter melodic phrases A, B, C, D in order of first appearance.
        # Non-repeating HSA 'X' passages get unique keys so unrelated X tags never merge as a repeat.
        letter_map = {}
        next_letter = 0
        x_uid = 0
        phrase_roles = []
        units = []  # (role, orig_key, bar_start, bar_end)
        for i, (c, b0, b1, u) in enumerate(phrases):
            if not c.isupper():
                role = "i" if i < first_mel else ("o" if i > last_mel else "x")
                orig_key = None
            else:
                if c == "X":
                    x_uid += 1
                    orig_key = ("X", x_uid)
                else:
                    orig_key = ("R", c)
                if orig_key not in letter_map:
                    letter_map[orig_key] = "ABCD"[min(next_letter, 3)]
                    next_letter += 1
                role = letter_map[orig_key]
            phrase_roles.append((role, orig_key))
            span = b1 - b0
            for k in range(u):
                units.append((role, orig_key, b0 + k * span / u, b0 + (k + 1) * span / u))

        # Map all three MIDI tracks onto HSA bar indices
        sh0 = aht[0] - abt[0]
        sh1 = aht[-1] - abt[-1]

        def sec_to_hsa_tick(secs_arr):
            bt = 4.0 * np.interp(secs_arr, beats[:, 0], beat_idx)
            ht = np.interp(bt, abt, aht)
            left = bt < abt[0]
            right = bt > abt[-1]
            ht[left] = bt[left] + sh0
            ht[right] = bt[right] + sh1
            return ht

        track_bars = {}
        all_vels_by_bar = defaultdict(list)
        piano_onsets_by_bar = Counter()
        for name in ("MELODY", "BRIDGE", "PIANO"):
            ev = tracks[name]
            if not ev:
                track_bars[name] = Counter()
                continue
            ht = sec_to_hsa_tick(np.asarray([e[0] for e in ev], dtype=np.float64))
            bars = np.floor(ht / 16.0).astype(int)
            ctr = Counter()
            for b, (_, _, vel) in zip(bars, ev):
                if 0 <= b < label_bars + 2:
                    ctr[int(b)] += 1
                    all_vels_by_bar[int(b)].append(vel)
                    if name == "PIANO":
                        piano_onsets_by_bar[int(b)] += 1
            track_bars[name] = ctr

        # Index barline-aligned melody notes by bar
        notes_by_bar = defaultdict(list)
        for t, p, d in hsa_notes:
            notes_by_bar[t // 16].append((t, p, d))

        # Per-unit voices, piano onset density, mean velocity
        voices_vals, dens_vals, loud_vals = [], [], []
        for _, _, us, ue in units:
            b_lo = int(np.floor(us + 1e-6))
            b_hi = max(b_lo + 1, int(np.ceil(ue - 1e-6)))
            bs = range(b_lo, b_hi)
            nb = len(bs)
            mel_b = sum(1 for b in bs if track_bars["MELODY"][b] > 0)
            br_b = sum(1 for b in bs if track_bars["BRIDGE"][b] > 0)
            v_code = (1 if mel_b * 2 >= nb else 0) + (2 if br_b * 2 >= nb else 0)
            voices_vals.append(v_code)
            dens_vals.append(sum(piano_onsets_by_bar[b] for b in bs) / nb)
            vs = [v for b in bs for v in all_vels_by_bar[b]]
            loud_vals.append(float(np.mean(vs)) if vs else 0.0)

        d_terc = terciles(dens_vals)
        l_terc = terciles(loud_vals)

        # Hook letter rule: highest mean MELODY pitch among true repeating themes
        # occurring >= 2 phrases and reaching into the last third of the song.
        occ_key = Counter()
        last3_key = set()
        pitches_key = defaultdict(list)
        role_of_key = {}
        u_pos = 0
        for (_, b0, b1, u), (role, orig_key) in zip(phrases, phrase_roles):
            if orig_key is not None:
                role_of_key[orig_key] = role
                occ_key[orig_key] += 1
                if (u_pos + u) > total_units * 2.0 / 3.0:
                    last3_key.add(orig_key)
                for b in range(b0, b1):
                    for _, p, _ in notes_by_bar[b]:
                        pitches_key[orig_key].append(p)
            u_pos += u

        cands = [
            k for k in occ_key
            if k[0] == "R" and occ_key[k] >= 2 and k in last3_key and pitches_key[k]
        ]
        if cands:
            tier = "repeat_last_third"
        else:
            cands = [k for k in occ_key if k[0] == "R" and occ_key[k] >= 2 and pitches_key[k]]
            if cands:
                tier = "repeat_any"
            else:
                cands = [k for k in occ_key if pitches_key[k]]
                tier = "any_melodic"
        if not cands:
            skipped["no_melody_in_phrases"] += 1
            continue

        hook_key = max(
            cands, key=lambda k: (float(np.mean(pitches_key[k])), -"ABCD".index(role_of_key[k]))
        )
        hook_letter = role_of_key[hook_key]
        hook_tiers[tier] += 1

        outline = (
            "".join(
                f"{units[i][0]}{voices_vals[i]}{d_terc[i]}{l_terc[i]}"
                for i in range(total_units)
            )
            + "|"
            + hook_letter
        )
        all_blueprints.append(outline)

        # ---- Melody statistics ----
        onsets = np.asarray([t for t, _, _ in hsa_notes], dtype=np.int64)

        def key_at(ht):
            sec = float(np.interp(ht, aht, asec))
            cur_k = pop_keys[0][1:]
            for ks, kt, km in pop_keys:
                if ks <= sec + 0.5:
                    cur_k = (kt, km)
                else:
                    break
            return cur_k

        mel_bar_set = set()
        for (_, b0, b1, _), (_, orig_key) in zip(phrases, phrase_roles):
            if orig_key is not None:
                for b in range(b0, b1):
                    mel_bar_set.add(b)

        for (_, b0, b1, _), (_, orig_key) in zip(phrases, phrase_roles):
            if orig_key is None:
                continue
            cls = "hook" if orig_key == hook_key else "verse"

            # 4-bar phrases aligned to phrase start b0
            for k in range((b1 - b0) // 4):
                ub0 = b0 + 4 * k
                ub1 = ub0 + 4
                S, E = ub0 * 16, ub1 * 16

                bar_onsets = []
                bar_pitches = []
                unit_notes = []
                for kb in range(4):
                    bn = notes_by_bar[ub0 + kb]
                    bar_onsets.append(tuple(t - (ub0 + kb) * 16 for t, _, _ in bn))
                    bar_pitches.append(tuple(p for _, p, _ in bn))
                    unit_notes.extend(bn)

                # Rhythm repetition inside 4-bar phrase
                if any(bar_onsets):
                    rhythm_pat[cls][canon_rhythm_pattern(bar_onsets)] += 1

                # Contour: bar 1-4 holding the highest note (split ties evenly)
                if unit_notes:
                    mx = max(p for _, p, _ in unit_notes)
                    peak_bars = [
                        kb for kb in range(4) if bar_pitches[kb] and max(bar_pitches[kb]) == mx
                    ]
                    w = 1.0 / len(peak_bars)
                    for kb in peak_bars:
                        contour[cls][kb] += w

                # Phrase ending duration, inter-phrase silence, tonal landing
                pick_s = find_pickup(hsa_notes, onsets, S)
                pick_e = find_pickup(hsa_notes, onsets, E)
                lo_idx = pick_s if pick_s is not None else int(np.searchsorted(onsets, S, side="left"))
                hi_idx = pick_e if pick_e is not None else int(np.searchsorted(onsets, E, side="left"))
                if lo_idx < hi_idx:
                    lt, lp, ld = hsa_notes[hi_idx - 1]
                    bkt = "1-2" if ld <= 2 else ("3-4" if ld <= 4 else ("5-8" if ld <= 8 else "9+"))
                    end_dur[cls][bkt] += 1

                    # Silence to next consecutive melodic phrase's first note
                    if hi_idx < len(hsa_notes) and ub1 in mel_bar_set:
                        sil = max(0, hsa_notes[hi_idx][0] - (lt + ld))
                        sbkt = (
                            "0" if sil == 0
                            else "1-2" if sil <= 2
                            else "3-4" if sil <= 4
                            else "5-8" if sil <= 8
                            else "9-16" if sil <= 16
                            else "17+"
                        )
                        end_sil[cls][sbkt] += 1

                    # Tonal landing: last note scale degree
                    tonic, mode = key_at(lt)
                    land_last[(cls, mode)][(lp - tonic) % 12] += 1

    # Deduplicate blueprints deterministically and keep a diverse subset <= MAX_BLUEPRINTS,
    # then drop unit counts Lo-fi can never request while preserving order.
    unique_blueprints = sorted(set(all_blueprints))
    kept_blueprints = [
        bp
        for bp in select_diverse_blueprints(unique_blueprints, MAX_BLUEPRINTS)
        if len(bp.split("|")[0]) // 4 in REACHABLE_UNITS
    ]

    # Build compact melody statistics dict
    classes = ("verse", "hook")
    rhythm_out = {}
    for cl in classes:
        tot = sum(rhythm_pat[cl].values())
        top_keys = [k for k, v in rhythm_pat[cl].most_common() if v / tot >= 0.02]
        dist = {k: round(rhythm_pat[cl][k] / tot, 4) for k in top_keys}
        other = sum(v for k, v in rhythm_pat[cl].items() if k not in dist)
        dist["other"] = round(other / tot, 4)
        rhythm_out[cl] = dist

    melody_json = {
        "rhythm": rhythm_out,
        "phrase": {
            "endDur": {cl: round_probs(end_dur[cl], END_BUCKETS) for cl in classes},
            "sil": {cl: round_probs(end_sil[cl], SIL_BUCKETS) for cl in classes},
        },
        "land": {
            "last": {
                "maj": {cl: round_vec(land_last[(cl, 0)]) for cl in classes},
                "min": {cl: round_vec(land_last[(cl, 1)]) for cl in classes},
            },
        },
        "peak": {cl: round_vec(contour[cl]) for cl in classes},
    }

    payload = {"blueprints": kept_blueprints, "melody": melody_json}
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(payload, separators=(",", ":"))
    OUT_PATH.write_text(text)

    # ---- Summary report printout ----
    print(f"POP909 songs scanned: 909 | used: {len(all_blueprints)} | skipped: {sum(skipped.values())}")
    print("Skipped reasons:", dict(skipped.most_common()))
    print(
        f"Unique blueprints: {len(unique_blueprints)} | kept: {len(kept_blueprints)} "
        f"| {OUT_PATH} size: {OUT_PATH.stat().st_size} bytes"
    )
    print("Hook selection tiers:", dict(hook_tiers))

    def summarise_blueprints(label, bps):
        hooks = Counter(bp.split("|")[1] for bp in bps)
        lens = Counter(len(bp.split("|")[0]) // 4 for bp in bps)
        sec8 = Counter(collapse_section_roles(bp) for bp in bps)
        rle = Counter(collapse_rle_roles(bp) for bp in bps)
        dec_rest = np.zeros((10, 2), dtype=np.float64)
        dec_dl = np.zeros((10, 3), dtype=np.float64)
        role_dl = defaultdict(lambda: [0.0, 0.0, 0])
        voices_c = Counter()
        for bp in bps:
            body = bp.split("|")[0]
            n = len(body) // 4
            for i in range(n):
                r, v, d, l = body[4 * i], int(body[4 * i + 1]), int(body[4 * i + 2]), int(body[4 * i + 3])
                voices_c[v] += 1
                dec = min(9, int(10 * i / n))
                dec_rest[dec, 0] += int(v in (0, 2))
                dec_rest[dec, 1] += 1
                dec_dl[dec, 0] += d
                dec_dl[dec, 1] += l
                dec_dl[dec, 2] += 1
                role_dl[r][0] += d
                role_dl[r][1] += l
                role_dl[r][2] += 1
        print(f"\n=== BLUEPRINTS ({label}, n={len(bps)}) ===")
        print("Hook letter distribution:", {k: (hooks[k], round(100 * hooks[k] / len(bps), 1)) for k in "ABCD"})
        print("Voice codes (0=none,1=MEL,2=BRG,3=both):", dict(sorted(voices_c.items())))
        print("Length distribution (units -> count):", sorted(lens.items()))
        print("Top 15 section-level collapsed role sequences:")
        for pat, cnt in sec8.most_common(15):
            print(f"  {cnt:3d}  {pat}")
        print("Top 10 run-length collapsed role sequences:")
        for pat, cnt in rle.most_common(10):
            print(f"  {cnt:3d}  {pat}")
        print("Mean density & loud by role:")
        for r in ("i", "A", "B", "C", "D", "x", "o"):
            if role_dl[r][2]:
                print(
                    f"  {r}: dens={role_dl[r][0]/role_dl[r][2]:.2f} "
                    f"loud={role_dl[r][1]/role_dl[r][2]:.2f} n={role_dl[r][2]}"
                )
        print("By song decile (melody-rest%, mean dens, mean loud):")
        for dec in range(10):
            print(
                f"  d{dec} ({dec*10:2d}-{(dec+1)*10:3d}%): "
                f"rest={100*dec_rest[dec,0]/dec_rest[dec,1]:5.1f}% "
                f"dens={dec_dl[dec,0]/dec_dl[dec,2]:.2f} "
                f"loud={dec_dl[dec,1]/dec_dl[dec,2]:.2f}"
            )

    summarise_blueprints("all unique", unique_blueprints)
    summarise_blueprints("kept subset", kept_blueprints)

    print("\n=== MELODY STATISTICS ===")
    print("Rhythm patterns:", json.dumps(melody_json["rhythm"]))
    print("Phrase endings & silence:", json.dumps(melody_json["phrase"]))
    print("Tonal landing (last note):")
    for mode in ("maj", "min"):
        for cl in classes:
            print(f"   last {mode} {cl}: {[round(100*x, 1) for x in melody_json['land']['last'][mode][cl]]}")
    print("Contour peak bar (1-4):", json.dumps(melody_json["peak"]))

    print("\n=== SAMPLE KEPT BLUEPRINTS (6 diverse examples) ===")
    step = max(1, len(kept_blueprints) // 6)
    for bp in kept_blueprints[::step][:6]:
        print(" ", bp)


if __name__ == "__main__":
    analyse()
