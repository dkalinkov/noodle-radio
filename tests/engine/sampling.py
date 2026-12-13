"""Rebuild the main bank offline with short synthetic takes in a disposable tree."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import numpy as np
import soundfile as sf

ROOT = Path(__file__).resolve().parents[2]


class SamplingTest(unittest.TestCase):
    def test_prepare(self):
        cache = ROOT / ".cache"
        cache.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(dir=cache) as temp:
            inputs = Path(temp, ".cache/in")
            output = Path(temp, "assets/samples")
            inputs.mkdir(parents=True)
            output.mkdir(parents=True)

            # Use the download manifest plus the kit names extracted from ZIPs.
            files = list(json.loads((ROOT / "tools/sampling/urls.json").read_text()))
            for name in (
                "Kick", "Snare", "Cross Stick", "Closed Hat", "Pedal Hat", "Half Hat",
                "Floor Tom", "Rack Tom", "Flat Ride", "Crash", "Open Hi Conga", "Low Conga",
            ):
                files.extend(f"{name} ({layer}).wav" for layer in ("soft", "medium", "hard"))
            tone = Path(temp, "tone.wav")
            sf.write(tone, 0.5 * np.sin(2 * np.pi * 880 * np.arange(12000) / 48000), 48000)
            for name in files:
                os.link(tone, inputs / name)

            subprocess.run(
                [sys.executable, "-m", "tools.sampling.prepare"],
                cwd=temp, env={**os.environ, "PYTHONPATH": str(ROOT)}, check=True,
            )
            expected = json.loads((ROOT / "assets/samples/cues.json").read_text())
            actual = json.loads((output / "cues.json").read_text())
            self.assertEqual(actual.keys(), expected.keys())
            for voice, takes in expected.items():
                # Positions, lengths and gain depend on the input recording.
                self.assertEqual([x[2:5] for x in actual[voice]], [x[2:5] for x in takes], voice)
            self.assertGreater((output / "notes.mp3").stat().st_size, 0)


if __name__ == "__main__":
    unittest.main()
