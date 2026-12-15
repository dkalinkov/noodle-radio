# How Noodle Radio works

Open [Rain Notes](https://dkalinkov.github.io/noodle-radio/?station=lofi&seed=23) and press **Play**. The browser has everything it needs to write the song, perform it and draw its sleeve. At 0:12.8 the first verse begins. At 4:14 the title changes to **Coffee Tape** while the last chord of Rain Notes is still ringing.

To follow along offline, [build the player](../README.md#start-here), open it and append `?station=lofi&seed=23` to the file URL. You can also [check the examples in Node](#check-the-examples).

[Player](#1-what-ships-in-the-player) · [Training](#2-what-the-models-learned) · [Composition](#3-how-a-seed-becomes-a-song) · [Sound](#4-how-the-band-plays-the-score) · [Playback](#5-why-the-title-changes-at-414) · [Live sync](#6-how-two-listeners-hear-the-same-broadcast) · [Shop](#7-what-moves-the-shop)

## 1. What ships in the player

![The player requests music from a worker in the same HTML file. The worker returns stereo audio and timing for Web Audio.](diagrams/radio.svg)

The [build script](../tools/build/pack.cjs) uses esbuild to bundle two programs into `dist/Noodle-Radio.html`. It also embeds the artwork, styles, fonts, credits, licenses and instruments. The local [demo server](../serve.cjs) serves the file and an optional listening comparison. You can close the server once the page has loaded.

1. **Open the page.** The [player](../src/player/main.ts) reads the link, builds the station buttons and shows a sleeve. The controls work before the four large MP3 sections finish loading.
2. **Press Play.** The [transport](../src/audio/transport.ts) opens the audio device from the click and starts a worker from the embedded script. The [decoder](../src/audio/banks.ts) waits for the page to finish parsing, decodes one bank at a time at 32 kHz and transfers each mono buffer to the worker.
3. **Keep playing.** The [renderer](../src/audio/renderer.ts) keeps one compact 16-bit copy of the instruments across station changes. The worker writes a score for a whole song and renders the sound one bar at a time. The page handles controls, visuals and Web Audio scheduling.

## 2. What the models learned

Training happens in Python before the player is built. The repository includes the [trained files](../assets/models), so an ordinary build needs no training run or dataset download.

![Jazz trio piano performances train a shared network, and five station copies of it go into models.json. Lo-fi learns chord loops, two melody networks and song outlines from Chordonomicon, POP909 and the Weimar Jazz Database. During playback the active station runs only its own networks.](diagrams/training.svg)

[phrases.py](../tools/training/phrases.py) lines up piano notes with the musicians’ beats and extracts the upper melody. [train.py](../tools/training/train.py) holds out entire performances for evaluation, fits a shared network, then fine-tunes six copies. Each gets a different mix of rhythmically similar examples and [written studies](../tools/training/studies.txt). Lo-fi, Vaporwave and Techno Funk also learn from their written hooks.

Lo-fi is a pilot for a different recipe, so models.json leaves its copy out. [changes.py](../tools/training/changes.py) counts four-bar chord loops in soul, jazz and R&B songs. [tune.py](../tools/training/tune.py) trains a rhythm network and a pitch network that hears the chord and key, using melodies from POP909 and the Weimar Jazz Database. [forms.py](../tools/training/forms.py) turns human phrase labels for 808 POP909 songs into song outlines. See [the Lo-fi pilot](libraries.md#lo-fi-pilot-learning-harmony-and-melody-from-other-music).

| What the build includes | Where it comes from | How the radio uses it |
| --- | --- | --- |
| [models.json](../assets/models/models.json) | Five networks with 8-bit weights | Proposes when the next note could land and how far its pitch could move |
| [trio.json](../assets/models/trio.json) | [Statistics](../tools/training/learn.py) fitted to Jazz Trio Database performances | Guides melodic intervals, bass and piano timing, chord touch and note length |
| [records.json](../assets/models/records.json) | Written chord changes and melodic sketches | Supplies hooks for training on Lo-fi, Vaporwave and Techno Funk, and for arrangement on Vaporwave and Techno Funk |
| [drumming.json](../assets/models/drumming.json) | [Drum performances](../tools/sampling/prepare-sides.py) extracted from the Groove MIDI Dataset | Supplies hit times and strengths for Lo-fi, Vaporwave and Techno Funk |
| [changes.json](../assets/models/changes.json) | Four-bar loops counted from [Chordonomicon](https://huggingface.co/datasets/ailsntua/Chordonomicon) | Gives each Lo-fi theme its chords |
| [lines.json](../assets/models/lines.json) | Two networks trained on POP909 and Weimar Jazz Database melodies | Writes the Lo-fi melodies note by note |
| [forms.json](../assets/models/forms.json) | 172 song outlines and melody statistics from POP909 and its phrase labels | Sets the sections, melody entries and energy of each Lo-fi song |
| [Instrument banks and cue sheets](../assets/samples) | Isolated recordings prepared by the [sampling tools](../tools/sampling), in four banks | Locates individual sounds such as a guitar note, a snare hit or a piano damper |

During playback, the worker unpacks the active station’s network. Its inputs describe the last four pitch changes, the gaps between those notes and the position in the bar. It scores 12 possible spacings. Given a spacing, it scores 19 pitch changes from nine semitones down to nine up. The composer supplies the musical context that makes those choices useful. Lo-fi uses the two networks in lines.json instead.

## 3. How a seed becomes a song

The [link reader](../src/player/controls/links.ts) turns `lofi` into station ID `3`. A seed is an unsigned 32-bit integer that starts a repeatable sequence of random choices. The page and the worker both call [songInfo](../src/shared/song.ts) with the station and seed, so they agree on the title, key, tempo and groove before a single note is played. For seed `23`, that gives **Rain Notes** in A at 75 BPM.

An unseeded personal session picks a fresh seed. Replay starts the same sequence again. Composition, performance and artwork each have their own random sequence, so drawing an extra sleeve can never change the next guitar note.

The six stations use three ways of writing a song. All use [Tonal](libraries.md) to identify chord tones and [choose chord shapes](../src/engine/composition/harmony.ts) that let each voice move smoothly to the next chord.

| Stations in the player | IDs and link names | How the song starts |
| --- | --- | --- |
| Lo-fi | `3 lofi` | [Choose a song outline, chord loops and instruments](../src/engine/stations/lofi.ts), then [write each theme](../src/engine/composition/lines.ts) with networks that hear the chord and key |
| Vaporwave, Techno Funk | `4 vaporwave`, `5 techno` | [Choose two sketches](../src/engine/stations/sides.ts), transpose them and [search for related melodies](../src/engine/composition/melody.ts) for the verse, answer and variations |
| Sunset Express, Night Market, Last Train | `0 sunset`, `1 market`, `2 train` | [Choose a form and chord chart](../src/engine/composition/composer.ts), then develop a rhythmic and melodic idea across the changing harmony |

On the five stations other than Lo-fi, the [director](../src/engine/composition/director.ts) then works through the draft four bars at a time. It tries up to six performances of a phrase, using the network to suggest changes. It checks pitch range, chord tones, leaps, repetition and how the phrase resolves. It remembers successful lines so a returning hook can sound familiar.

Lo-fi skips that pass because its phrases are already written against the chords. Each Lo-fi song takes its sections from one of 172 outlines of real songs with the same number of bars. Longer intros are trimmed to four bars, and the removed bars repeat the last hook so the length stays the same. Each theme is a four-bar question and a four-bar answer that opens the same way and comes to rest, and the hook sits higher than the verse. The song also picks its chord instrument, lead and bass once. For Rain Notes those are the archtop guitar, the upright piano and the upright bass.

| Section | Bars | Starts at | Energy |
| --- | --- | --- | --- |
| Intro | 1–4 | 0:00 | 0, muffled beat opens in bar 4 |
| Verse | 5–20 | 0:12.8 | 2, rising to 3 halfway through |
| Hook | 21–36 | 1:04.0 | 3 |
| Break | 37–44 | 1:55.2 | 1, then 2 |
| Verse | 45–52 | 2:20.8 | 1 |
| Hook | 53–60 | 2:46.4 | 3, then 2 |
| Bridge | 61–64 | 3:12.0 | 3 |
| Hook | 65–80 | 3:24.8 | 4 in the first four bars, then 3 |

The energy level, from 0 to 4, comes mostly from how busy and loud the same part of the original song was. The first theme keeps the kick at energy 2, the full kit arrives within a unit or two, and energy 4 belongs to the final hook and lasts at most four units. Energy decides how much of the kit plays, whether the bass holds long notes or moves, and when extra layers join. In Rain Notes, only the first four bars of the last hook reach 4.

![The 80 bars of Rain Notes with their sections and energy from 0 to 4. Below, the upright piano plays the first theme: a question in bars 5 to 8 and an answer in bars 9 to 12 over Dmaj9, Bm9 and Amaj9.](diagrams/rain-notes.svg)

**Listen at 0:12.8.** The four-bar intro has just ended and the upright piano starts the verse on E4. At 75 BPM each bar lasts 3.2 seconds. The verse opens at energy 2, so the kick, soft snare and hi-hat are already playing and the upright bass moves under the chords. At 0:38.4 the full kit arrives halfway through the verse, and at 1:04.0 the hook enters higher up.

## 4. How the band plays the score

A note in the [score](../src/engine/score.ts) has three numbers. In the first bar of the verse, `[8, 69, 6]` means start eight sixteenths into the bar, play MIDI note 69 (A4) and hold it for six sixteenths. The performance code decides how hard to play, how to release the note and where to place it in stereo.

![The Lo-fi mixer keeps drums, bass, chords and lead on four stereo paths. The lead skips the dip on the chords, then both share the tape and echo before the stereo mix. The measured stereo peak envelope of Rain Notes bar 9 spans four beats or 3.2 seconds.](diagrams/performance.svg)

- **Feel.** The [ensemble](../src/engine/performance/ensemble.ts) draws bass and keyboard timing together relative to the drummer. It also varies how the fingers land on a chord. Techno Funk keeps a tighter pulse than Lo-fi.
- **Sound.** The [performer](../src/engine/performance/perform.ts) picks a recorded take by pitch and playing strength, adjusts its speed and shapes its attack and release. [String and tine models](../src/engine/instruments/acoustic.ts) add resonance. The clavinet uses the string model for its entire sound.
- **Mix.** On Vaporwave and Techno Funk, [production](../src/engine/performance/production.ts) groups instruments into three stereo paths and applies station-specific effects. Lo-fi adds a fourth path so the lead skips the filter on the keys. The other stations mix directly into a stereo pair. Both paths preserve sustained notes and [room reflections](../src/engine/mixing/room.ts) across bar boundaries.

The graph shows the louder absolute peak across both channels in each 25 ms window of the rendered bar. One stereo frame holds a left and a right sample. At 32,000 frames per second, this bar contains 102,400 frames.

## 5. Why the title changes at 4:14

At 75 BPM, each beat lasts 0.8 seconds. Rain Notes has 80 four-beat bars of 3.2 seconds each. That adds up to 256 seconds. The [playlist](../src/radio/playlist.ts) holds back the last two seconds and mixes them into the next intro. So **Coffee Tape starts at 254 seconds**, and the tail of Rain Notes finishes at 256.

![At 4:14 the title switches to Coffee Tape. The two songs overlap as Rain Notes fades out and Coffee Tape fades in through 4:16.](diagrams/handoff.svg)

There are three different moments in the life of a bar.

1. **Rendered.** The transport sends a [tune request](../src/shared/messages.ts) with a generation ID, station and seed. Further requests reuse the ID. The worker sends back left and right buffers, the bar’s position and, on the first block of a song, the track details. A new selection changes the ID so a late reply cannot play the wrong station.
2. **Scheduled.** The [scheduler](../src/audio/scheduler.ts) queues the buffers and their timestamps. The transport allows one render request at a time and stops asking once it has at least six seconds queued. One final bar can take it past that threshold. A source finishing triggers a refill even in a hidden tab.
3. **Audible.** The scheduler estimates what the listener hears from Web Audio’s output timestamp, with a latency-based fallback. When that clock reaches the queued intro, the title, cover, progress and dance advance together. If the buffer runs dry, the next bar’s score offset keeps the gap from counting as music.

**Which changes take effect immediately?** The volume and mute controls act on the output after the analyser. They can change the level of music already in the queue, and the spectrum still responds while muted. Switching stations crossfades two Web Audio streams as soon as the new one is ready.

**Where does the rain come from?** Tap the cloud beside the clock and turn on **Tokyo rain**. A separate worker builds a stereo loop from filtered noise and individual drops. The [ambience mixer](engine.md#sounds-of-tokyo) sends it directly to the master volume. You can bring in rain halfway through a bar without changing the song for anyone else.

**What if you change the band?** Switch off the bass in **Rain Notes** halfway through bar 21, where the first hook begins. At 75 BPM bar 22 starts at 1:07.2. The worker prepares that bar without new bass notes and lets the opening notes ring out. Switching the bass back on brings the player in at the current chord. [Band controls](engine.md#band-controls) explains how the scheduler replaces music it has already queued.

**Low power** changes how the worker renders future bars. The [power controls](../src/player/controls/power.ts) can request it, or the worker can switch automatically when bars take too long to render. It reduces extra resonances and effects while preserving the score. Queued audio plays out before the sound changes. See [Sound and power](engine.md#sound-and-power) for thresholds and recovery.

## 6. How two listeners hear the same broadcast

In personal mode, **Next** and automatic advance use the same [successor function](../src/engine/composition/composer.ts). It looks for a different key, title words, groove and opening, with at least four BPM of separation.

**Go live** gives everyone on the station a shared playlist. Each browser calculates it locally from the device clock, so two listeners can stay in sync even offline.

![The Lo-fi hour beginning at midnight UTC on January 1, 2027. At 00:30:00 the eighth song, Sketch Radio, is 41,155 frames into bar 68.](diagrams/live.svg)

**Start with the hour.** [broadcastHour](../src/radio/broadcast.ts) uses the station and UTC hour to generate a sequence of contrasting songs. It looks for a run of 15 whose total duration comes within 0.1% of an hour, keeping the closest run if it reaches its search limit. It scales the boundaries to cover exactly 115,200,000 frames. The page can show the current cover without composing the previous songs.

**Find the beat.** At 00:30:00 UTC on 1 January 2027, Lo-fi is 1.286 seconds into bar 68 of **Sketch Radio**. The worker adjusts the bar lengths to fit the slot before synthesis, preserving pitch. It runs through the earlier performance choices silently, renders the preceding bar to restore sustain and room sound, then returns the requested bar. Joining during a crossfade also needs the previous song’s tail.

**Compensate for startup.** Decoding and synthesis take time. The scheduler checks UTC again when the audio is ready and starts partway through the buffer. Playback more than 350 ms away from the expected position triggers a fresh join. Listeners need the same build and reasonably aligned device clocks. Audio hardware and Bluetooth can still introduce small differences.

| Action | Personal | Live |
| --- | --- | --- |
| Pause, then Play | Keep the queue and resume in place | Discard the queue, follow the current sleeve and rejoin at the current time |
| Change station | Start a new personal song | Join the new station’s current slot |
| Replay or Next | Restart this seed or choose its successor | Leave live mode and perform that action in personal mode |
| Play a different saved record | Start the saved seed | Leave live mode and start the saved seed |

To try it, open [live Lo-fi](https://dkalinkov.github.io/noodle-radio/?station=lofi&live=1) twice and start the second tab a minute later. Both tabs independently calculate the same position. A valid station and seed in the URL take precedence over `live=1`.

## 7. What moves the shop

![The audible beat drives the dancing bowl, the station and seed identify the record, and Tokyo or local time sets the sky independently.](diagrams/shop.svg)

**The beat drives the dance.** The [animation loop](../src/player/mascot/animation.ts) takes the fraction of the current bar that has reached the speakers, multiplies it by four and adds the beats in preceding bars. That follows small changes in tempo and mid-bar joins. The [choreography](../src/player/mascot/dance.ts) turns that beat into a Lo-fi nod, Vaporwave sway or Techno Funk bounce. The spectrum reads the audio analyser. Reduced motion keeps the visuals still. Low power rests the mascot and slows updates. Hiding the tab stops drawing.

**The seed identifies the sleeve.** The [illustrator](../src/player/collection/sleeves.ts) picks a palette, draws an SVG and prints a catalogue number from the station ID and seed. The [crate](../src/player/collection/crate.ts) stores entries like `{"station":"lofi","seed":23}` under `noodle-records-v1` in browser storage. If a write fails, the tab keeps pending edits and retries on the next change. Opening the crate pins the record you are inspecting, even if the radio moves on. Downloading renders that SVG with the bundled fonts to a 1440 × 1440 PNG.

**The shop clock sets the sky.** The [lighting code](../src/player/tokyo/tokyo.ts) reads Tokyo time or your device’s local time each minute and blends the sky and skyline between color stops. It catches up when the tab becomes visible. Two listeners can watch different skies while hearing the same live song.

## Check the examples

From the project root, after `npm ci`, run this with Node. The test build exposes the same engine functions used in the diagrams. The release page keeps those test hooks out of the player.

```sh
npm run build:test
node <<'JS'
const { makeSong, lofiEnergies, successor, broadcastAt, broadcastSong, SR } = require('./.cache/test/engine.cjs')
const song = makeSong(3, 23)
console.log(song.meta.title, song.meta.key, song.meta.tempo, song.form.join(' '))
console.log('Verse', JSON.stringify(song.bars[4].phrase))
console.log('Energy', lofiEnergies(song.bars).filter((_, bar) => bar % 4 === 0).join(' '))
console.log('Handoff', song.meta.duration, makeSong(3, successor(song.meta)).meta.title)

const frame = Date.UTC(2027, 0, 1, 0, 30) * SR / 1000
const slot = broadcastAt(3, frame)
const live = broadcastSong(slot)
let offset = frame - slot.start
let i = 0
while (offset >= live.bars[i].frames) offset -= live.bars[i++].frames
console.log(slot.title, 'bar', i + 1, 'frame', offset)
JS
```

The first line should read `Rain Notes A 75 intro verse hook break verse hook bridge hook`. The second shows the first bar of the verse, starting with `[0,64,4]`. The energy line has one value per four bars: `0 2 2 3 3 3 3 3 3 1 2 1 1 3 2 3 4 3 3 3`. The last two results should read `Handoff 254 Coffee Tape` and `Sketch Radio bar 68 frame 41155`. The diagrams and tables use one-based bar numbers. The engine indexes bars and frames from zero.

For further work, see the [engine guide](engine.md) for reproduction and profiling, [library notes](libraries.md) for model and dataset choices, and the [verification commands](../README.md#verification) for the regression suites.
