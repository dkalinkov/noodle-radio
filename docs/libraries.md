# Choosing a composition library for Noodle Radio

## Decision

Use [Tonal](https://github.com/tonaljs/tonal) inside the audio worker. Its [voicing algorithm](https://raw.githubusercontent.com/tonaljs/tonal/main/packages/voicing/README.md) can choose how to play a whole chord progression with small movements between chords. That lets the piano and guitar stay in a comfortable register while a separate musician plays bass. We can keep the character of the actual instrument recordings.

## What I tried

| Library | Local experiment | Fit for this player |
| --- | --- | --- |
| [Tonal 6.19.1](https://github.com/tonaljs/tonal) | Converted a progression to E-flat, generated four-note voicings, and turned a five-beat Euclidean rhythm into onset positions. | Handles harmony, pitch and rhythm together. The bundled browser file is about 126 KiB. |
| [Scribbletune 5.5.5](https://scribbletune.com/documentation/core/clip) | Passed four pitches and a rhythm string to clip and inspected its note and rest events. | A good fit for a future pattern editor. The player already has timed note events and needed smooth movement between chord shapes. |
| [Total Serialism 2.10.4](https://github.com/tmhglnd/total-serialism) | Generated a 16-step Euclidean rhythm with five pulses. | Strong for sequence manipulation. Tonal covered the specific rhythms used here, so one dependency was enough. |

## Other options reviewed

- [Strudel](https://strudel.cc/learn/tonal/) can express chord voicings and rhythms in live code. It would be interesting for a station where listeners can edit the band as it plays.
- [Tone.js](https://tonejs.github.io/) provides Web Audio playback, scheduling and effects. The existing worker and sample player already handle those jobs.
- [Magenta.js](https://github.com/magenta/magenta-js/blob/master/music/README.md) offers learned melodies with TensorFlow.js and trained checkpoints. That needs a separate model distribution and performance plan for the offline player.

## How a song is made

Sunset Express, Night Market and Last Train choose a seed, key, tempo and groove. A song-specific plan combines short harmonic phrases into sections. Tonal turns the scale degrees into chords and finds playable shapes. A melodic idea combines a rhythm and a pitch contour. Repeating that idea over different chords produces a related question and answer. A contrasting bridge, solos, reduced instrumentation and a final cadence give the song a beginning and end. The next track must change key, opening progression, groove and tempo by at least four beats per minute.

Lo-fi, Vaporwave and Techno Funk use eight written sketches per station to guide melodic contours and rhythm. Each song selects two compatible sketches. A search over candidate notes generates four related phrases against the song’s chords. The arrangement repeats phrases, edits the responses and strips away parts at transitions. [Tonal](https://github.com/tonaljs/tonal) supplies the chord voicings. The time and force of drum hits come from twelve performances in the [Groove MIDI Dataset](https://magenta.withgoogle.com/datasets/groove). Electric piano samples come from [Greg Sullivan](https://github.com/sfzinstruments/GregSullivan.E-Pianos). See [credits.txt](../assets/samples/credits.txt) and [takes.txt](../assets/samples/takes.txt) for full attribution.

The generator uses a finite musical vocabulary. Related chord progressions and rhythmic figures can return. The player renders individual notes locally, so it needs no inference service, music API or streaming catalogue.

## Reproduction

esbuild bundles the required modules from the pinned tonal 6.19.1 npm package. The original MIT notice is included in assets/licenses/tonal.LICENSE and in the built page.

From the project root, run `npm run test:scores` to check 400 consecutive scores per station. The melody check compares intervals relative to the first note of the verse so moving a melody into a different key alone does not count as a new melody. The three new stations also have a check for variation in onset patterns. These are structural measures. Listening is still the best way to judge how different the songs feel.

## Fitting a small model for playback

The [Jazz Trio Database](https://github.com/HuwCheston/Jazz-Trio-Database) provides beat-level annotations and transcribed piano MIDI. Its [paper](https://doi.org/10.5334/tismir.186) describes the extraction process. The model uses aggregate statistics from 1,294 performances. The source recordings are outside the player.

- The melody search uses a smoothed table of 405,459 transitions. Each row describes the next melodic interval given the previous two. Less frequent contexts draw more heavily from the one-interval and overall distributions. The browser balances this likelihood against the written contour and placement of chord tones.
- A joint distribution fitted to 218,954 matched beats gives the timing of the bass and piano relative to the drummer. Separate quantiles describe how the four fingers land on a chord and how velocity and note length vary with melodic direction and spacing. These are approximations built from automatic annotations.
- The model supplies feel to all six stations. Only the three newer stations use the interval search for their tunes. All tracks retain fixed, replayable seeds.

The model and isolated instrument samples fit in one offline HTML file. I chose this approach for fast startup on a phone. A browser-based [ACE-Step XL implementation](https://github.com/Emb1ter/ai-music-js) lists about 5.63 GB of weights for its standard audio path and requires WebGPU. That option has a different audience and device budget.

## Neural phrase generation

All six stations now pass their draft scores through a second composition stage. The input to each station’s network is a history of four pitch intervals and four note spacings plus the last attack’s position within the bar. A 40-unit tanh layer predicts the next spacing. A second head conditions on the chosen spacing to predict the next interval. The browser samples these distributions with chord, range and rhythmic constraints. It retains the main rhythmic landmarks of each written sketch.

The director considers complete four-bar phrases. It evaluates large leaps, repeated pitches, whether passing notes resolve, the register of the peak, the answer to the opening figure and the last note. It can bring the hook back and vary the end of a related phrase. If no proposal passes, the draft is available. These are musical rules, with no neural processing at audio sample rate.

The base network uses upper-line examples extracted from the same Jazz Trio Database annotations. There were 705,781 interval and timing examples. The split held out 42,544 examples by performance and trained on 663,237. The six adaptations mix original station studies with resampled training examples matched to each study’s attack spacing. Written examples have a smaller weight for pitch than for rhythm. This gives each station its own phrasing while keeping the broader pitch vocabulary. The style studies are small and hand-authored. The training data does not represent six large genre catalogues.

Each network has 7,640 weights. Eight-bit packing with per-matrix scales gives 61,811 bytes including Base64 and JSON for the set. Only one network is unpacked at a time. Training runs during development. The browser uses the bundled weights on the CPU and never sends listening data anywhere.

The training script reports average negative log likelihood in nats on held-out examples weighted for each station’s target rhythm. Compared with the shared model, timing loss fell across all six weighted sets. Pitch loss changed by less than 0.02 nats in either direction. This check compares prediction on reweighted jazz annotations. Listening is still needed to evaluate groove, realism and variety.
