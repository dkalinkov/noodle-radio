# Noodle Radio

The playable demo lives in `dist/` and at the project root. A refresh loads the current HTML. The static launcher serves only the player and its listening sample. No client requests are needed for instruments or artwork.

## Sound and power

Open the info button next to the Tokyo clock and select **Low power** to reduce instrument layers, chorus modulation and movement. The setting is saved in this browser when local storage is available. Use `?power=low` or `?power=auto` for a single visit. A change to the sound takes effect as the next bars are generated. Existing audio can play for up to about ten seconds first.

The default mode watches the time taken to make each bar. It skips the first block of each song because that block also includes composition and any warm-up for a live join. Two measured bars in a row above 5.5% of their playing time or one above 16% enable the lighter mix. Automatic recovery requires 16 consecutive measured bars below 2.2%. Devices reporting two or fewer logical processors or at most 2 GiB of RAM start and remain in the lighter mode. These thresholds guide the renderer. They do not cap CPU or measure battery use.

Both modes use the same neural composition, harmony, rhythm and duration for a given seed. Low power keeps the main instrument takes and the modelled clavinet. It drops some additional resonances, halves the number of vaporwave pad voices, fades the modulated chorus, slows the spectrum display and keeps the mascot still. Replay on a fixed mode reproduces the performance. Adaptive changes can affect the timbre during playback.

## Dancing to the music

The [template](mockup/noodle-radio.html) clips the original 1254 × 1254 illustration into moving parts. The standalone file embeds the image once. [dance.js](../src/player/mascot/dance.js) sets each pose from the station and the fractional beat. The hand, front sneaker and cord pivot with the bowl, while the other foot stays planted. Pause eases the parts back to their resting positions.

The worker sends each bar's index, section and original frame count with the audio. [player.js](../src/player/main.js) records its scheduled start and checks Web Audio's output timestamp in the same draw loop as the spectrum. This follows the small changes in bar length on Sunset Express, Night Market and Last Train. The final bar keeps its original beat length even when its tail overlaps the next song. The title and dance change together when the new intro reaches the listener.

Reduced motion keeps the mascot, decorations and spectrum still. Hiding the tab stops the draw loop. Audio scheduling continues and the next visible frame picks up the current beat.

## Tokyo lighting

[tokyo.js](../src/player/tokyo/tokyo.js) reads the clock in `Asia/Tokyo` and blends the sky and skyline colors between fixed times of day. The clock and lighting update at the next minute boundary. The timer stops in a hidden tab and reads the current time again when the page becomes visible. There is no network lookup or extra animation loop.

Tap the clock to preview the lighting or open the player with `?light=morning`, `?light=day`, `?light=sunset` or `?light=night`. With a seeded song, append `&light=night` to the link. The preview leaves the clock and music alone. Choose **Follow Tokyo time** to resume the cycle.

[tokyo.html](../src/player/tokyo/tokyo.html) contains the clock and skyline. [pack.cjs](../tools/build/pack.cjs) uses pngjs at build time to remove the flat pink background behind the mascot. The original drawing stays intact, and the player still needs just one embedded sprite.

## Collectible sleeves

[song.js](../src/shared/song.js) supplies the player and composer with identical song metadata before any instruments load. [sleeves.js](../src/player/collection/sleeves.js) draws six families of SVG illustrations with a separate random stream. The player regenerates the sleeve when the station or seed changes. Automatic changes use the same audible bar as the song title. Opening the crate keeps the selected record in view even as the radio moves on.

[crate.js](../src/player/collection/crate.js) stores station names and unsigned 32-bit seeds in a versioned list under `noodle-records-v1`. The version identifies the song and cover generators. Preserve the old mappings or provide a migration if those generators change. Each page of the crate draws at most five saved thumbnails. PNG downloads embed the bundled fonts and rasterize the selected jacket only on request.

## Live radio

The player defaults to personal playback. Press **Go live** or open `?station=lofi&live=1` and press Play. A valid station and seed take precedence over the live flag. The HTTP demo updates seeded and live links once the new song reaches the speakers. An unseeded personal session keeps its random start on reload. Opening the standalone file directly also supports live playback.

[broadcast.js](../src/radio/broadcast.js) runs in both the page and the worker. A UTC hour and station seed a search for 15 contrasting songs whose estimated durations add up to within 0.1% of an hour. The search keeps the closest complete set if it reaches its limit. The duration estimate uses the same eight-bar counts and overlaps as the composer, with an allowance for rubato. Integer frame boundaries partition the hour exactly. A new listener can find the current song without rendering the preceding ones.

[radio.js](../src/radio/playlist.js) distributes the small timing adjustment across a live song’s bars before synthesis. The original pitch, arrangement and relative bar lengths are preserved. A private replay uses the score’s original duration. During a join, the worker advances the band’s random choices and sample history through the earlier bars, renders one preceding bar to restore room and sustain, then returns the requested bar. Arrivals during an overlap also get the preceding song’s tail. Small differences in effects tails can remain shortly after joining.

[player.js](../src/player/main.js) waits for the audio device to resume, measures wall time again when the audio is ready and starts the buffer at the corresponding offset. Playback, progress, the sleeve and the dance use the same Web Audio timeline. Each bar carries its position in the score so a gap in playback never advances the song clock. A difference of more than 350 ms from UTC triggers a fresh join. The existing draw, visibility and audio callbacks check for drift, including after device sleep. Pause in live mode discards the queue and follows the station’s current cover. Personal pause preserves the queue. This design assumes a common build and synchronized device clocks and requires no server, accounts or network time requests.

## Editing the music

Use Node from the project root. Find the template in `src/player/`, sample banks in `assets/samples/` and the learned data in `assets/models/`. Install build and test dependencies with `npm ci` at the project root. The instrument banks are already built. The 32 kHz cue sheets cues.json, keys.json and touch.json index notes.mp3, keys.mp3 and touch.mp3 respectively. Keep the six files together. Open the info button next to the Tokyo clock for the musicians, sources and licenses.

- stations.js defines the station names and tempo ranges.
- composer.js builds one score per seed using Tonal. See [the library comparison](libraries.md).
- sides.js uses the written hooks from records.json to build arrangements for Lo-fi, Vaporwave and Techno Funk. Each song pairs two themes, changes key, and chooses a new groove, arrangement and instrument mix from the seed. Lo-fi opens by default.
- melody.js generates a theme, answer, bridge variation and reprise over the harmony. The beam search weighs chord tones, contours and learned probabilities for note intervals.
- director.js uses the active station’s network from models.json to propose pitches and onset times. It scores up to six alternatives for each four-bar phrase before rendering. It can recall a previous hook, write a new answer or leave a sparse arrangement intact.
- acoustic.js uses a fractional-delay string model for the clavinet, guitar and bass. A separate set of decaying resonances adds hammer attack and sustain to keys and vibraphone.
- ensemble.js chooses the timing of the bass and keys together, using the drummer as a reference. It models touch for a four-note chord and how much of each note to hold.
- production.js layers sampled instruments, hand-played drum patterns from drumming.json and synthesized voices on three stereo buses. Each renderer keeps its tape, delay, room and filter state across buffers.
- radio.js plays the score with real instrument samples, room effects and an overlapped ending. The last chord of a song rings into the next intro.
- worker.js returns one bar per request. Metadata for the first block of a song includes its seed and precise playback duration.
- player.js transfers the three decoded banks to a single worker. It keeps at most one render request in flight and schedules up to six seconds plus one more bar in Web Audio. Pause stops refills. An already requested bar can finish. Rendering resumes on demand.
- pack.cjs bundles the standalone player and a separate instrumented test build.
- check.cjs exercises the offline player using Playwright and local Chromium.

```bash
npm run build
cd dist/test
node ../../tests/engine/validate.cjs 400
node ../../tests/browser/check.cjs
node ../../tests/browser/links.cjs
node ../../tests/browser/lighting.cjs
node ../../tests/browser/crate.cjs
node ../../tests/browser/live.cjs
node ../../tests/browser/pressure.cjs
node ../../tests/browser/through.cjs 8
```

The listening-link test checks a bar of movement on each of the three example songs, pause and resume, motion preferences, a simulated hidden tab, replay and a station change. The last test plays through a song and checks that the audio, title, sleeve and dance advance together while the open crate keeps its selection. Its optional speed argument accelerates Web Audio playback for testing. Omit it for normal speed.

Select the station at the top. The forward button skips to a fresh song on that station. The circular arrow plays the current composition again from its original seed.

Open the app with ?station=lofi&seed=23 to play Rain Notes. Other station names in URLs are vaporwave, techno, sunset, market and train. Omitting the seed starts a fresh song unless the link requests live playback.

## Listening comparison

From `dist/test/`, run `node ../../tools/sampling/audition.cjs` after building the HTML. This opens two offline Chromium pages and captures the worker output before playback. The previous version defaults to ../../previous/ensemble/Noodle-Radio.html and can be overridden with the first argument. The resulting Noodle-Radio.mp3 plays 12 seconds per take, old first, across Lo-fi, Vaporwave and Techno Funk. Each pair uses the same seed and section. FFmpeg matches loudness and adds short fades at the edges.

## Rendering a separate sampler of just the new music

Run these commands from `dist/test/`.

```bash
ffmpeg -v error -y -i ../../assets/samples/notes.mp3 -f f32le notes.bin
ffmpeg -v error -y -i ../../assets/samples/keys.mp3 -f f32le keys.bin
ffmpeg -v error -y -i ../../assets/samples/touch.mp3 -f f32le touch.bin
node ../../tools/sampling/render.cjs full | tee logs.txt
node ../../tests/engine/boundary.cjs
bash ../../tools/sampling/clips.sh
```

The full render writes two complete songs and the start of a third for each station. Three-voices.mp3 takes 25 seconds each from Rain Notes (Lo-fi at 0:00), Crystal Suite (Vaporwave at 0:25) and Turbo Hook (Techno Funk at 0:50). Each excerpt starts at the first verse. The audio credits are included in the MP3 comment. The browser independently generates each performance.

For a faster check, `node ../../tools/sampling/render.cjs 2 421` renders only two bars per station using seed 421. These files are separate from the sampler inputs.

## Updating the local demo

Run `npm run build` from the root to update the player. To publish a regenerated listening comparison, copy `dist/test/Noodle-Radio.mp3` to the root separately.

## Rebuilding the instrument bank

Only needed when changing the recordings. Requires Python 3, NumPy, SciPy, SoundFile, curl and FFmpeg. See credits.txt and urls.json for sources. The downloads are several hundred MB. Run the following from the project root, then regenerate the HTML and sampler.

```bash
python -m tools.sampling.fetch
python -m tools.sampling.prepare
python -m tools.sampling.prepare-sides
python -m tools.sampling.prepare-touch
```

The prepare-sides.py step also requires mido. It fetches a pinned version of the electric piano samples and the Groove MIDI Dataset, then regenerates keys.mp3, keys.json, takes.txt and drumming.json. The prepare-touch.py step builds the articulation samples. Both of these scripts also run independently.

## Rebuilding the performance model

Run `python -m tools.training.learn` with NumPy and mido. This downloads the public Jazz Trio Database v0.2 annotations, verifies the archive digest and fits trio.json. The HTML embeds these statistics. It needs no external model files or server during playback.

## Training the station networks

The player already contains all the weights. To recreate them, run the following after `learn.py` has downloaded trio.zip. Python needs NumPy and mido. The training script reads the sketches in assets/models/records.json and the additional melodies in studies.txt. See [training notes](libraries.md) for what the data represents.

```bash
python -m tools.training.phrases
OPENBLAS_NUM_THREADS=1 python -m tools.training.train
npm run build
```

## Resource checks

Run these commands in `dist/test/` after a build.

- `node ../../tools/profiling/speed.cjs` generates about two minutes per station offline in Chromium and measures elapsed time per second of audio. Add `Noodle-Radio.html 115 low` for the low-power path.
- `node ../../tools/profiling/measure.cjs 24` profiles real-time playback of Crystal Suite on Linux, first using the archived player and then both new modes. Each trial starts an isolated Chromium instance with GPU acceleration disabled. The script samples renderer proportional set size and sums CPU time across the browser’s processes. A reading of 100% is one logical core. Pass `skip` as the second argument to omit the archive.
- `node ../../tests/browser/pressure.cjs` checks touch input, the saved power preference, pause during startup, dozens of station changes, bounded scheduling and continuity under Chromium CPU throttling.
- `node ../../tests/browser/live.cjs` checks two days of schedules for all six stations and compares real Web Audio joins in two offline Chromium contexts. It covers staggered starts, Low power, mobile touch input, station switches, personal playback, simulated sleep and a handoff at UTC New Year.
- `node ../../tests/engine/recovery.cjs` requires the three .bin files from the sampler instructions. It tests the worker using simulated render times, checks pitch for isolated physical models, and checks deterministic replay after recovery. It exercises joins during the opening crossfade, at the second bar and three quarters of the way through each of six songs.

## Local test results

The original engine comparison below predates the dancing mascot. It ran offline on an Intel Core Ultra 7 255H using Chromium 159.0.8154.58 with GPU acceleration disabled. For the 24-second playback test, the song was Crystal Suite, seed 30. The page was visible and the volume was set to 72%. CPU is summed across Chromium processes and expressed as a percentage of one logical core. Memory is the mean proportional set size of the renderer processes during playback. These measurements vary with browser memory reclamation and scheduling.

| Playback | CPU | Renderer memory | Click to track display |
| --- | ---: | ---: | ---: |
| Previous build | 12.71% | 419 MiB | 815 ms |
| Automatic, full sound | 9.43% | 225 MiB | 731 ms |
| Low power | 3.93% | 196 MiB | 809 ms |

An 18-second comparison during mascot development used the same song, browser and settings at 1366 × 768. The static player averaged 8.72% of one core and 191 MiB. The dancing player averaged 14.43% and 214 MiB, or 3.42% and 208 MiB with Low power enabled. The faster stations draw more frequently. These short desktop trials do not measure phone battery use.

A separate offline generation test produced 694.2 seconds across the six stations. Full mode took 7.29 ms of elapsed worker round-trip time per second of music, averaged across those tracks, excluding initial instrument decoding. The compact decoded bank occupies 35.84 MiB. The rest of the renderer footprint includes the page, graphics, buffers, browser allocations and temporary data.

The structural checks covered 400 scores per station. The audio checks covered 12 handoffs, accelerated continuous playback and simulated recovery from slow generation. Touch and throttling tests used desktop Chromium emulation. Device thermals and battery life on physical phones are unmeasured.
