# Noodle Radio

For an illustrated tour, follow [Rain Notes from seed to speakers](how-it-works.md). This guide covers how to edit, train, profile and test the engine.

The playable demo lives in `dist/` and at the project root. A refresh loads the current HTML. The static launcher serves only the player and its listening sample. The page embeds all instruments and artwork. The controls, clock and Tokyo sky initialize before the four MP3 banks arrive. Pressing Play during loading opens the audio device immediately and starts decoding once the page has finished parsing.

## Sound and power

Tap the gear beside the clock and turn on **Low power** in **Settings** to reduce instrument layers, chorus modulation and movement. The setting is saved in this browser when local storage is available. Use `?power=low` or `?power=auto` for a single visit. A change to the sound takes effect as the next bars are generated. Existing audio can play for up to about ten seconds first.

The default mode watches the time taken to make each bar. It skips the first block of each song because that block also includes composition and any warm-up for a live join. Two measured bars in a row above 5.5% of their playing time or one above 16% enable the lighter mix. Automatic recovery requires 16 consecutive measured bars below 2.2%. Devices reporting two or fewer logical processors or at most 2 GiB of RAM start and remain in the lighter mode. These thresholds guide the renderer. They do not cap CPU or measure battery use.

Both modes use the same neural composition, harmony, rhythm and duration for a given seed. Low power keeps the main instrument takes and the modelled clavinet. It drops some additional resonances, halves the number of vaporwave pad voices, fades the modulated chorus, slows the spectrum display and keeps the mascot still. Replay on a fixed mode reproduces the performance. Adaptive changes can affect the timbre during playback.

## Band controls

The [Band panel](../src/player/band/band.ts) sends the [mix](../src/shared/band.ts) for this station to the transport. Each part can follow the score or sit out. Lead, chords and bass can also take a different instrument. The [drum loop](../src/engine/performance/beat.ts) represents each row as eight bits, starting with beat one in the lowest bit. It uses the station’s timing and adds small variations in touch. The step indicator shares the mascot’s draw loop and rests in Low power and reduced motion.

The [transport](../src/audio/transport.ts) groups rapid taps until about 600 ms before the next downbeat when there is already audio queued. The worker silently advances through the score and renders the current bar with the previous mix to recover notes that ring into the next bar. Replacement instruments use a separate random stream. Muted parts keep advancing through the original performance choices, so bringing a part back preserves its place in the arrangement.

The [scheduler](../src/audio/scheduler.ts) keeps the old audio ready until the edited bar arrives. It replaces only future buffers, blending the first 15 ms with the old room sound. If the device has already committed to that bar, the music continues and the edit moves to the following bar. A live edit uses the current UTC slot and preserves the broadcast timing. The mix stays in memory while the listener remains on the station.

## Sounds of Tokyo

The [sound controls](../src/player/sounds/sounds.ts) sit beside the shop clock. All four layers start silent. Tapping an icon switches that layer between silence and its last level. The settings stay in this tab across song and station changes. A reload starts with the music alone.

The [synthesizer](../src/audio/ambience/scenes.ts) makes stereo loops at 16 kHz. Filtered noise and short resonances suggest rain on an awning. Twelve overlapping voices form the shop murmur, with occasional ceramic clinks. Pairs of axles cross a rail joint as the train moves across the stereo field and its motor pitch drops. A small mark in the vinyl passes the needle once every 1.8 seconds. The loops have different lengths and a 350 ms crossfade at each seam.

The [mixer](../src/audio/ambience/mixer.ts) launches a separate worker on demand and terminates it when the requested loops are ready. Together the four audio buffers hold about 8 MiB. Web Audio repeats them without a timer. Each layer has its own gain and feeds the same master volume as the music. Switching a sound off fades it out and releases its source. With all layers off, the music worker and audio graph run as usual.

## Dancing to the music

The [template](../src/player/index.html) clips the original 1254 × 1254 illustration into moving parts. The standalone file embeds the image once. The hand, front sneaker and cord pivot with the bowl, while the other foot stays planted. Pausing returns the parts to their resting positions.

**Station looks** starts off. When enabled, the player sets `data-station` on the poster using the same [station names](../src/shared/routes.ts) as listening links. CSS shows the matching [scenery](../src/player/tokyo/tokyo.html) behind the rooftops and [outfit](../src/player/mascot/outfits.html) on the bowl. The accessories use the original drawing’s coordinates, so the glasses and headphones move together at any screen size. The skyline takes its colors from the shop clock.

[dance.ts](../src/player/mascot/dance.ts) sets each pose from the station and the fractional beat. With **Station looks** enabled, it adds a short gesture every eight beats. On Lo-fi, for example, the bowl gives an extra nod just after the last offbeat. Joining live in the middle of that nod works because the player can calculate the pose directly from the beat.

The worker sends each bar's index, section and original frame count with the audio. [scheduler.ts](../src/audio/scheduler.ts) records its scheduled start and checks Web Audio's output timestamp in the same draw loop as the spectrum. This follows the small changes in bar length on Sunset Express, Night Market and Last Train. The final bar keeps its original beat length even when its tail overlaps the next song. The title and dance change together when the new intro reaches the listener.

Reduced motion keeps the mascot, decorations and spectrum still. Hiding the tab stops the draw loop. Audio scheduling continues and the next visible frame picks up the current beat.

## Tokyo and local time

[tokyo.ts](../src/player/tokyo/tokyo.ts) uses `Asia/Tokyo` by default. Choose **Follow local time** to use the device’s time zone, including daylight saving changes. The same color stops blend the sky and skyline in either mode. A single timer updates the clock and lighting at each minute boundary. It stops in hidden tabs and refreshes when the page becomes visible. No location permission or network connection is needed.

The clock choice lasts until you reload or reopen the player. Every visit starts on Tokyo time unless the link explicitly requests local time with `?light=local`. With a seeded song, append `&light=local` to the link.

The four previews (`?light=morning`, `?light=day`, `?light=sunset` and `?light=night`) hold the sky at a fixed palette while the chosen clock keeps running. Choose either clock mode to resume the daily cycle. Live playback always follows UTC.

The [clock](../src/player/tokyo/clock.html) and [skyline](../src/player/tokyo/tokyo.html) are separate template fragments. [pack.cjs](../tools/build/pack.cjs) uses pngjs at build time to remove the flat pink background behind the mascot. The original drawing stays intact, and the player still needs just one embedded sprite.

## Collectible sleeves

[song.ts](../src/shared/song.ts) supplies the player and composer with identical song metadata before any instruments load. [sleeves.ts](../src/player/collection/sleeves.ts) draws six families of SVG illustrations with a separate random stream. The player regenerates the sleeve when the station or seed changes. Automatic changes use the same audible bar as the song title. Opening the crate keeps the selected record in view even as the radio moves on.

[crate.ts](../src/player/collection/crate.ts) stores station names and unsigned 32-bit seeds in a versioned list under `noodle-records-v1`. The version identifies the song and cover generators. Preserve the old mappings or provide a migration if those generators change. Each page of the crate draws at most five saved thumbnails. PNG downloads embed the bundled fonts and rasterize the selected jacket only on request.

## Daily Special and stamp cards

[daily.ts](../src/player/collection/daily.ts) counts Tokyo calendar days from 1 January 2020, edition 1. The station cycles through Lo-fi, Vaporwave, Techno Funk, Sunset Express, Night Market and Last Train. Adding the edition number to `0xda110000` gives the song seed. The pair identifies the edition in saved records and mixtapes, so the sleeve and PNG export can print the date and [station seal](../src/player/collection/stamp.ts) without storing an image. Keep the epoch, rotation and seed offset stable across releases.

`#daily` opens today’s record. **Copy link** uses a fixed date such as `#daily=2026-12-13`. The player rejects impossible and future dates. The [stamp card](../src/player/collection/stamp-card.ts) checks the Tokyo date again when the listener stamps. Midnight updates eligibility and the chalkboard without changing the open record or interrupting playback. The timer stops in hidden tabs and resynchronizes when the page returns.

`noodle-stamps-v1` stores the collected edition numbers separately from saved records. Removing a record leaves its stamp intact. As with the crate, storage failures keep pending stamps in memory, and other tabs receive updates through storage events. Each browser uses its own clock and collection.

## Mixtapes

[tape.ts](../src/player/collection/tape.ts) uses the same representation for a shared URL fragment and each entry in `noodle-tapes-v1`. In `#tape=1.3n.4u.5c&name=After+Hours`, the first number is the format version. Each following token starts with a station ID and ends with a base-36 seed. For example, `3n` means Lo-fi, seed 23. The player validates the version, name, track count and seed bounds before opening a link. [cassette.ts](../src/player/collection/cassette.ts) uses those values to draw the same cassette everywhere.

[Transport](../src/audio/transport.ts) sends the track list and starting index to the worker on selection or a band edit. [The playlist](../src/radio/playlist.ts) renders one score at a time and wraps the index after the last song. A slow outro can ring across two bars of a faster intro. The worker keeps the unused part of the tail for the second bar. Each new track carries its tape index to the scheduler so repeated records, the station artwork and **Next** all follow the audible position.

## Live radio

The player defaults to personal playback. Press **Go live** or open `?station=lofi&live=1` and press Play. A valid station and seed take precedence over the live flag. The HTTP demo updates seeded and live links once the new song reaches the speakers. An unseeded personal session keeps its random start on reload. Opening the standalone file directly also supports live playback.

[broadcast.ts](../src/radio/broadcast.ts) runs in both the page and the worker. A UTC hour and station seed a search for 15 contrasting songs whose estimated durations add up to within 0.1% of an hour. The search keeps the closest complete set if it reaches its limit. The duration estimate uses the same eight-bar counts and overlaps as the composer, with an allowance for rubato. Integer frame boundaries partition the hour exactly. A new listener can find the current song without rendering the preceding ones.

[playlist.ts](../src/radio/playlist.ts) distributes the small timing adjustment across a live song’s bars before synthesis. The original pitch, arrangement and relative bar lengths are preserved. A private replay uses the score’s original duration. During a join, the worker advances the band’s random choices and sample history through the earlier bars, renders one preceding bar to restore room and sustain, then returns the requested bar. Arrivals during an overlap also get the preceding song’s tail. Small differences in effects tails can remain shortly after joining.

[transport.ts](../src/audio/transport.ts) waits for the audio device to resume, measures wall time again when the audio is ready and starts the buffer at the corresponding offset. Playback, progress, the sleeve and the dance use the same Web Audio timeline. Each bar carries its position in the score so a gap in playback never advances the song clock. A difference of more than 350 ms from UTC triggers a fresh join. If the device interrupts a live stream, the player discards queued audio and rejoins at the current UTC position when the device resumes, even in a hidden tab. Pause in live mode discards the queue and follows the station’s current cover. Personal pause preserves the queue. This design assumes a common build and synchronized device clocks and requires no server, accounts or network time requests.

## Editing the music

Install the build and test dependencies with `npm ci` at the project root. Edit the player in `src/player/` and the engine in `src/engine/`. Imports in TypeScript use `.js` suffixes. TypeScript and esbuild resolve them to the corresponding `.ts` sources. See [music.ts](../src/shared/music.ts) for the score and transport types and [messages.ts](../src/shared/messages.ts) for messages between the page and the audio worker.

The repository includes both the trained data in `assets/models/` and the prepared instruments in `assets/samples/`. The 32 kHz cue sheets cues.json, keys.json, touch.json and dust.json index notes.mp3, keys.mp3, touch.mp3 and dust.mp3 respectively. Keep the eight files together. Tap the gear beside the clock and choose **Credits** for the musicians, sources and licenses.

- [stations.ts](../src/shared/stations.ts) defines the station names and tempo ranges.
- [composer.ts](../src/engine/composition/composer.ts) builds one score per seed using Tonal. See [the library comparison](libraries.md).
- [sides.ts](../src/engine/stations/sides.ts) uses the written hooks from records.json to build arrangements for Vaporwave and Techno Funk. Each song pairs two themes, changes key, and chooses a new groove, arrangement and instrument mix from the seed. It hands Lo-fi songs to lofi.ts. Lo-fi opens by default.
- [lofi.ts](../src/engine/stations/lofi.ts) builds a Lo-fi song from one of the song outlines in forms.json with the same number of bars, trimming multi-unit intros to one four-bar unit and repeating the last hook with the units that come off. It also chooses the song's instruments and gives each melodic theme its own chord loop. See [Lo-fi score fields](#lo-fi-score-fields).
- [changes.ts](../src/engine/stations/changes.ts) picks two four-bar chord loops for each Lo-fi song from changes.json. The loops were counted from soul, jazz and R&B songs. See [the Lo-fi pilot](#training-the-lo-fi-pilot).
- [lines.ts](../src/engine/composition/lines.ts) writes the Lo-fi phrases with two networks from lines.json. One places the notes in time. The other hears the chord and key and chooses each pitch. Lo-fi skips the director's second pass.
- [melody.ts](../src/engine/composition/melody.ts) generates a theme, answer, bridge variation and reprise over the harmony. The beam search weighs chord tones, contours and learned probabilities for note intervals.
- [director.ts](../src/engine/composition/director.ts) uses the active station’s network from models.json to propose pitches and onset times. It scores up to six alternatives for each four-bar phrase before rendering. It can recall a previous hook, write a new answer or leave a sparse arrangement intact.
- [acoustic.ts](../src/engine/instruments/acoustic.ts) uses a fractional-delay string model for the clavinet, guitar and bass. A separate set of decaying resonances adds hammer attack and sustain to keys and vibraphone.
- [ensemble.ts](../src/engine/performance/ensemble.ts) chooses the timing of the bass and keys together, using the drummer as a reference. It models touch for a four-note chord and how much of each note to hold.
- [production.ts](../src/engine/performance/production.ts) layers sampled instruments, hand-played drum patterns from drumming.json and synthesized voices on three stereo buses. Lo-fi adds a fourth bus for the lead and sets its drums, bass and layers from an energy level per four bars (`lofiEnergies`). Each renderer keeps its tape, delay, room and filter state across buffers.
- [perform.ts](../src/engine/performance/perform.ts) renders the score with real instrument samples and room effects. The playlist overlaps successive songs. The last chord of a song rings into the next intro.
- [worker.ts](../src/audio/worker.ts) sends requests to [renderer.ts](../src/audio/renderer.ts), which returns one bar per request and adjusts quality to keep up with playback. Metadata for the first block of a song includes its seed and precise playback duration.
- [banks.ts](../src/audio/banks.ts) transfers the four decoded banks to a single worker. After converting the samples to 16-bit integers, the worker releases the temporary float buffers with `ArrayBuffer.transfer(0)` when available. Older browsers reclaim them during garbage collection. The transport keeps at most one render request in flight and schedules up to six seconds plus one more bar in Web Audio. Pause stops refills. An already requested bar can finish. Rendering resumes on demand.
- [pack.cjs](../tools/build/pack.cjs) bundles the standalone player. With `--test` it also builds a separate player with access to playback state for Playwright.
- [check.cjs](../tests/browser/check.cjs) exercises the offline player using Playwright and local Chromium.

```bash
npm run check
npm run test:scores
npm run test:audio
npm run test:playback
```

The [score and audio references](../tests/engine/reference.json) come from the reviewed JavaScript player at `fdf8025`, except Lo-fi's, which were replaced once its new composer and arrangement had been reviewed by ear. For each seeded song we hash the score separately from the rendered audio. The audio checks cover a full song and the next intro, five Low power bars, a late live join and a join just before a handoff. The digest includes the bar metadata and both channels of 32 kHz float samples. Check any change against the earlier song before replacing a reference. A change to an original MP3 fails the audio suite. If FFmpeg decodes the same files differently, only the exact sample comparisons report a skip. The tests still verify the sync marks, check every take for truncation and silence, and test pitch, recovery and live continuity.

The listening-link test checks a bar of movement on each of the three example songs, pause and resume, motion preferences, a simulated hidden tab, replay and a station change. The last test plays through a song and checks that the audio, title, sleeve and dance advance together while the open crate keeps its selection. The song change test accelerates Web Audio by a factor of eight. After `npm run build:test`, run `node tests/browser/through.cjs` to run it at normal speed.

Select the station at the top. The forward button skips to a fresh song on that station. The circular arrow plays the current composition again from its original seed.

Open the app with `?station=lofi&seed=23` to play Rain Notes. Other station names in URLs are vaporwave, techno, sunset, market and train. Omitting the seed starts a fresh song unless the link requests live playback.

## Lo-fi score fields

A Lo-fi score carries the song outline on every bar, so the arrangement can read it while it renders. The other stations leave these fields out. Each value applies to the whole four-bar unit that holds the bar.

| Field | Meaning |
| --- | --- |
| `role` | The unit's role in the outline: `i` intro, `x` interlude, `o` outro, or a theme from `A` to `D` |
| `hook` | True when the role is the song's hook |
| `voices` | Which melodies play: 0 none, 1 the main melody, 2 the second melody, 3 both. The lead plays the main melody. The second melodic instrument plays the second melody, or the chord instrument when the song has none. |
| `density` | How busy the accompaniment is, 0 to 2, by thirds of the original song's range |
| `loud` | How loud the unit is, 0 to 2, by thirds of the original song's range |
| `run` | Position of the unit within a run of consecutive units with the same role, counting from 0 |
| `runLength` | Number of units in that run |
| `occurrence` | How many earlier runs of the same role the song has had |
| `lastOccurrence` | True for the last run of this role in the song |
| `counter` | True when both melodies play and the song has a second melodic instrument |

The score's `palette` lists the song's instruments: the chord instrument (`keys`: upright piano `parlor`, `pianet`, `archtop`, or `nylon` guitar), the `lead` (`archtop`, `parlor`, `vibes`, `wurli`, `guitar`, `tenor` sax, `nylon` guitar, or `harmon`-muted trumpet), the `bass` (`upright` or `bass`), the synth with one of three tones (`synth`, `synthTone`), and the optional `second` melodic instrument (including `harp`, never clashing with `lead` or `keys`), `pad` and second chord instrument (`comp`, including `nylon` and `harp`). Roughly 15–20% of songs leave the synth out (`synth: false`) and always keep `pad` on so intros, outros and drumless interludes retain a sustained bed; wind leads (`tenor` and `harmon`) play without the synth shadow. [production.ts](../src/engine/performance/production.ts) turns `density` and `loud` into one energy level per unit with `lofiEnergies`: a four-bar intro plays its beat behind a low-pass wall (`lofiWalls`) that sweeps open into the first melodic unit at energy 2 (keeping the kick in), the full kit (energy 3) enters within the next one to two units, interludes and quiet sections after the first hook can drop back to energy 1 for contrast, and energy 4 is reserved for the final hook and held for at most four units.

## Listening comparison

Run `npm run build:test` from the root, then run `node ../../tools/sampling/audition.cjs` from `.cache/test/`. This opens two offline Chromium pages and captures the worker output before playback. It looks for an older player in `../../previous/ensemble/Noodle-Radio.html`. Pass the path to your archived build as the first argument to use a different file. The resulting Noodle-Radio.mp3 plays 12 seconds per take, old first, across Lo-fi, Vaporwave and Techno Funk. Each pair uses the same seed and section. FFmpeg matches loudness and adds short fades at the edges.

## Rendering a separate sampler of just the new music

From the project root, run the following commands.

```bash
npm run build:test
node tools/sampling/decode.cjs
cd .cache/test
node ../../tools/sampling/render.cjs full | tee logs.txt
node ../../tests/engine/boundary.cjs
bash ../../tools/sampling/clips.sh
```

The full render writes two complete songs and the start of a third for each station. Three-voices.mp3 takes 25 seconds each from Rain Notes (Lo-fi at 0:00), Crystal Suite (Vaporwave at 0:25) and Turbo Hook (Techno Funk at 0:50). Each excerpt starts at the first verse. The audio credits are included in the MP3 comment. The browser independently generates each performance.

For a faster check, `node ../../tools/sampling/render.cjs 2 421` renders only two bars per station using seed 421. These files are separate from the sampler inputs.

## Publishing the player

The [Pages workflow](../.github/workflows/pages.yml) runs on pushes to `master` and can also be started manually in GitHub Actions. It builds the standalone file, checks startup and offline playback in Chrome, then publishes it as `index.html` at [Noodle Radio](https://dkalinkov.github.io/noodle-radio/). The local build keeps the filename `Noodle-Radio.html`.

## Updating the local demo

Run `npm run build` from the root to update the player, then refresh the page. If the `noodle-radio-demo.service` user service is running, it already serves the root copy on port 8787. Otherwise follow the [local demo instructions](../README.md#local-demo). To publish a regenerated listening comparison, copy `.cache/test/Noodle-Radio.mp3` to the root separately.

## Rebuilding the instrument bank

Only needed when changing the recordings. Requires Python 3, NumPy, SciPy, SoundFile, curl and FFmpeg. See [credits.txt](../assets/samples/credits.txt) and [urls.json](../tools/sampling/urls.json) for sources. Run `python tests/engine/sampling.py` from the project root to test the main bank rebuild offline. It substitutes short tones for the recordings and checks the resulting cue sheet in a temporary directory.

For a real rebuild, the fetch step downloads several hundred MB of recordings into `.cache/in/`. Run the following from the project root, then regenerate the HTML and sampler.

```bash
python -m tools.sampling.fetch
python -m tools.sampling.prepare
python -m tools.sampling.prepare-sides
python -m tools.sampling.prepare-touch
python -m tools.sampling.prepare-dust
```

The prepare-sides.py step also requires mido. It fetches a pinned version of the electric piano samples and the Groove MIDI Dataset, then regenerates keys.mp3, keys.json, takes.txt and drumming.json. The prepare-touch.py step builds the articulation samples. Both of these scripts also run independently.

The prepare-dust.py step also runs on its own. It downloads Lo-fi's upright piano, dry kit, archtop guitar, nylon guitar, Harmon-muted trumpet and folk harp into `.cache/dust/`, checks each source's digest and regenerates dust.mp3 and dust.json. It needs bsdtar from libarchive to unpack the piano's 7z archive. One way to keep these packages apart from the system Python is a virtual environment in `.cache/`, which Git ignores. The sampling tools here use `.cache/venv-audio` with NumPy, SciPy and SoundFile:

```bash
.cache/venv-audio/bin/python -m tools.sampling.prepare-dust
```

## Rebuilding the performance model

From the project root, run `python -m tools.training.learn` with NumPy and mido. This downloads the public Jazz Trio Database v0.2 annotations, verifies the archive digest and fits trio.json. The HTML embeds these statistics. It needs no external model files or server during playback.

## Training the station networks

The player already contains all the weights. To recreate them, run the following from the root after `learn.py` has downloaded `.cache/trio.zip`. Python needs NumPy and mido. The training script reads the sketches in `assets/models/records.json` and the additional melodies in `tools/training/studies.txt`. See [training notes](libraries.md) for what the data represents.

```bash
python -m tools.training.phrases
OPENBLAS_NUM_THREADS=1 python -m tools.training.train
npm run build
```

## Training the Lo-fi pilot

Lo-fi is the first station to learn its harmony, melody and song form from other people's music. The other five stations still use the networks above. Python needs NumPy and mido. The first run downloads about 360 MB into `.cache/in/` and checks each file's digest.

```bash
python -m tools.training.changes
python -m tools.training.lines
OPENBLAS_NUM_THREADS=1 python -m tools.training.tune
python -m tools.training.forms
npm run build
```

The training scripts here run from `.cache/venv`, which holds NumPy and mido, for example `.cache/venv/bin/python -m tools.training.forms`.

- [changes.py](../tools/training/changes.py) reads [Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon) and keeps songs tagged neo soul, R&B, jazz, bossa nova and similar whose chords are mostly sevenths. It finds each loop's key, keeps loops that at least three artists repeat, and spells them with the extensions the player already voices. The result is 66 major and 72 minor loops in changes.json.
- [lines.py](../tools/training/lines.py) lines up 460,483 melody notes with their chord and key on a sixteenth grid. They come from the vocal melodies of [POP909](https://github.com/music-x-lab/POP909-Dataset) and the solos of the [Weimar Jazz Database](https://jazzomat.hfm-weimar.de/).
- [tune.py](../tools/training/tune.py) holds out one piece in thirteen and trains a rhythm network with 13,208 weights and a pitch network with 57,705. It then adapts both to Lo-fi with examples resampled to match the spacing of the station's written hooks. Add `--compare` to also train a pitch network that cannot hear the chord or key.
- [forms.py](../tools/training/forms.py) downloads POP909 and the phrase labels of [hierarchical-structure-analysis](https://github.com/Dsqvival/hierarchical-structure-analysis) at pinned commits and lines up each song's MIDI with its labels. 808 of the 909 songs pass its checks for 4/4 time, matching bar counts, melody alignment and a length of 10 to 30 four-bar units. It writes the 172 reachable outlines (even lengths from 14 to 26 units) from its 400-outline subset and the melody statistics to forms.json, about 15 KB, and prints summary tables. It does not change the networks.

On held-out pieces the pitch network scores 1.842 nats per note. The chord-blind comparison scores 1.997. These numbers measure prediction. Listening is still the test of whether a song is better.

To hear the pilot against the previous engine, build the test player from the earlier commit and pass it to the audition tool. `CASES` lists station and seed pairs and `SECONDS` sets the length of each take.

```bash
npm run build:test
cd .cache/test
CASES=3:23,3:1050182001,3:2832254898 SECONDS=45 node ../../tools/sampling/audition.cjs path/to/earlier/Noodle-Radio.html
```

## Resource checks

Run `npm run build:test` at the project root, then run the commands below from `.cache/test/`.

- `node ../../tools/profiling/speed.cjs` generates about two minutes per station offline in Chromium and measures elapsed time per second of audio. Add `Noodle-Radio.html 115 low` for the low-power path.
- `node ../../tools/profiling/measure.cjs 24` profiles real-time playback of Crystal Suite on Linux, first using the archived player and then both new modes. Each trial starts an isolated Chromium instance with GPU acceleration disabled. The script samples renderer proportional set size and sums CPU time across the browser’s processes. A reading of 100% is one logical core. Pass `skip` as the second argument to omit the archive.
- `node ../../tests/browser/pressure.cjs` checks touch input, the saved power preference, pause during startup, dozens of station changes, bounded scheduling and continuity under Chromium CPU throttling.
- `node ../../tests/browser/live.cjs` checks two days of schedules for all six stations and compares real Web Audio joins in two offline Chromium contexts. It covers staggered starts, Low power, mobile touch input, station switches, personal playback, simulated sleep and a handoff at UTC New Year.
- `node ../../tests/engine/recovery.cjs` requires the four .bin files from the sampler instructions. It tests the worker using simulated render times, checks pitch for isolated physical models, and checks deterministic replay after recovery. It exercises joins during the opening crossfade, at the second bar and three quarters of the way through each of six songs.

## Local test results

For the TypeScript migration, the six seeded scores and all stereo reference renders matched the reviewed player at `fdf8025` exactly. On this machine, Chromium 159 generated 694.2 seconds across all six stations. Worker round trips averaged 7.40 ms per second of music in the earlier player, 7.32 ms in the TypeScript build and 6.45 ms in Low power. These timings include the first block of each song and exclude sample decoding. The compact instrument bank remained 35.84 MiB. Short benchmarks can vary from run to run.

### Earlier measurements

The original engine comparison below predates the dancing mascot. It ran offline on an Intel Core Ultra 7 255H using Chromium 159.0.8154.58 with GPU acceleration disabled. For the 24-second playback test, the song was Crystal Suite, seed 30. The page was visible and the volume was set to 72%. CPU is summed across Chromium processes and expressed as a percentage of one logical core. Memory is the mean proportional set size of the renderer processes during playback. These measurements vary with browser memory reclamation and scheduling.

| Playback | CPU | Renderer memory | Click to track display |
| --- | ---: | ---: | ---: |
| Previous build | 12.71% | 419 MiB | 815 ms |
| Automatic, full sound | 9.43% | 225 MiB | 731 ms |
| Low power | 3.93% | 196 MiB | 809 ms |

An 18-second comparison during mascot development used the same song, browser and settings at 1366 × 768. The static player averaged 8.72% of one core and 191 MiB. The dancing player averaged 14.43% and 214 MiB, or 3.42% and 208 MiB with Low power enabled. The faster stations draw more frequently. These short desktop trials do not measure phone battery use.

A separate offline generation test produced 694.2 seconds across the six stations. Full mode took 7.29 ms of elapsed worker round-trip time per second of music, averaged across those tracks, excluding initial instrument decoding. The compact decoded bank occupies 35.84 MiB. The rest of the renderer footprint includes the page, graphics, buffers, browser allocations and temporary data.

The structural checks covered 400 scores per station. The audio checks covered 12 handoffs, accelerated continuous playback and simulated recovery from slow generation. Touch and throttling tests used desktop Chromium emulation. Device thermals and battery life on physical phones are unmeasured.
