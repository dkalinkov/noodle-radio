# Noodle Radio

> An infinite supply of freshly cooked music. 🍜

Imagine a Tokyo ramen shop with its own 24/7 radio station. The same bowl of noodles wears headphones at the counter through the morning rush, the sunset and the last train home.

Noodle Radio makes continuous music in the browser. Press Play for Lo-fi, or tune in to Vaporwave, Techno Funk, Sunset Express, Night Market or Last Train. The player runs offline once loaded. A song’s seed determines the score, so you can replay it or share the same composition.

See [how Noodle Radio works](docs/how-it-works.md) in seven diagrams, from the first notes of a song to a synchronized live broadcast. The [roadmap](#roadmap) covers what’s next.

## Start here

Use Node.js 24 or newer. The tools also support Node 20.19+ and 22.13+ on their respective release lines. Run these commands from the project root.

```bash
npm ci
npm run build
```

Open `dist/Noodle-Radio.html` directly for offline playback or publish that single file on a static host. The build also refreshes `Noodle-Radio.html` at the project root for the local demo. The player embeds all music data, artwork, fonts and licenses.

On this machine, `npm run dev` builds the player and starts it through `lan-run`. The launcher prints the localhost and Wi-Fi addresses. It tries port 8787 first and chooses a free port if another copy is running. Set `PORT` to choose a specific port. The server exposes only the player and the listening comparison.

The local demo runs as the user service `noodle-radio-demo.service` on port 8787. While it’s running, use `npm run build` and refresh the page after edits. T3 Code has shortcuts for installing dependencies, building, running and testing.

## Listening guide

Press **Play** for a personal session or **Go live** to hear what’s playing on the station right now. Try [live Lo-fi](http://localhost:8787/?station=lofi&live=1) in two tabs and press Play a minute apart. Both tabs should be playing the same phrase. To listen with a friend on Wi-Fi, open the LAN address printed by the launcher and copy the link while live.

Switching stations keeps you live. Pause stops the sound on your device while the cover follows the broadcast. Play rejoins the current song. Tap the yellow **Live** button or **Replay** to start the song from the beginning in personal mode. **Next** and playing a record from the crate also switch to personal mode. Tap **Go live** to catch up again.

The broadcast works offline with the same build and reasonably accurate device clocks. Every browser plays the score locally. Clock differences, audio hardware and Bluetooth latency can put listeners slightly apart.

The sky follows Tokyo time. Tap the clock to try **Pastel morning**, **Pink afternoon**, **Golden hour** or **Neon night** while a song plays. Choose **Follow Tokyo time** to return to the daily cycle. The clock always shows the actual time in Tokyo.

- Start the morning with [Rain Notes](http://localhost:8787/?station=lofi&seed=23&light=morning) on Lo-fi. The bowl pairs a relaxed nod with a heel lift at 75 BPM.
- Watch the sunset with [Crystal Suite](http://localhost:8787/?station=vaporwave&seed=30&light=sunset) on Vaporwave. The bowl sways from side to side over each bar at 64 BPM.
- After dark, try [Turbo Hook](http://localhost:8787/?station=techno&seed=12&light=night) on Techno Funk at 144 BPM. The bowl bounces on the kick and lifts a sneaker on the offbeat.

Tap the album cover beside Play to open the **Record crate**. Choose **Save** to keep a song, or **Download cover** for a 1440 × 1440 PNG. Pick any saved sleeve to see it up close, then press **Play** to listen. Press **Saved** to remove it from the crate.

The crate lives in this browser at the address you used. The localhost demo, Wi-Fi demo and offline file can have different collections. If browser storage is blocked or full, changes stay in this tab. The player tries to save them again the next time you add or remove a record. Closing or reloading the tab discards any changes that still haven’t been saved.

The [comparison recording](Noodle-Radio.mp3) plays twelve seconds from the previous engine and twelve from the current engine for each song in that order. The player generates music independently of this recording. Open the info button near the clock to select Low power.

## Where development left off

The aim is expressive, genre-specific music that can run for hours on everyday devices. Composition, performance and mixing happen in one browser worker. Six compact networks propose melody and timing. A director selects four-bar phrases, remembers hooks and checks how the phrases resolve. Physical string and tine models complement isolated instrument recordings. The player adjusts the mix if generation slows down.

The current engine passed checks on 2,400 scores, twelve song transitions and offline Chromium playback. A useful next test is a longer listening session on a physical phone to check battery use, temperature, background playback and whether the songs still feel varied. The existing mobile checks use desktop browser emulation.

- The [engine guide](docs/engine.md) covers station logic, training, performance budgets and test results. The [library notes](docs/libraries.md) explain the model and data choices.
- The [visual template](src/player/index.html), [artwork prompts](docs/artwork.md), fonts, licenses and images are tracked separately. Edit the player in `src/player/` and artwork in `assets/`, then rebuild.
- The [music credits](assets/samples/credits.txt) and [drum takes](assets/samples/takes.txt) describe the source material. Keep the credits bundled with the player.

## Roadmap

### What works today

The spectrum responds to the audio, and the star and sticker move to the beat. **Next song** generates a fresh composition on the current station. **Replay** brings the current song back from the beginning. A link such as `?station=lofi&seed=23` lets someone else hear the same composition on their own time.

**Dancing noodle mascot.** The headphone-wearing bowl now dances to all six stations. Try the [listening examples](#listening-guide), then switch to Sunset Express for a two-step, Night Market for a finger snap on beats two and four or Last Train for a gentle shuffle. The mascot settles on pause and follows the audible song through replay, skips and automatic changes. Reduced motion and Low power keep it still. Hiding the tab stops the animation while the music continues.

**Tokyo day and night.** A lavender morning fades into the original pink afternoon. The sun sets beside Tokyo Tower, then windows light up and the lettering glows against the night sky. The lighting follows Tokyo time even when playback is paused. It catches up when you return to the tab and works offline.

**Collectible album covers.** Each song has a sleeve and a catalogue number. The station and seed determine the illustration, palette and lettering. A replay or a listening link brings back the same artwork. The [Record crate](#listening-guide) keeps favorite songs and covers on this device and works offline.

**Shared live broadcast and personal listening.** Each of the six stations has its own UTC schedule shared by all its listeners. [Go live](#listening-guide) joins mid-song and catches up after sleep. Personal sessions still work independently, and seeded links open a specific composition.

### Next priority

**Play with the band.** Let listeners change instruments, edit rhythms and bring parts in or out while the music plays. Apply changes on the next bar so the band stays together.

### More ways to listen

- **Ambient soundscapes.** Give Tokyo rain, ramen shop chatter, passing trains and vinyl crackle their own optional volume controls.
- **A world for each station.** Give each station its own illustration, colors, mascot outfit and atmosphere. Extend the music-reactive animation into the scene with details like steam rising on a snare hit or a sign pulsing with the bass.

### Collect and share

- **Shareable mixtapes.** Put an ordered list of songs into one link. A friend can open it and play through the sequence in their browser.
- **Daily limited-edition records.** Release a special composition and matching collectible cover each Tokyo day. Use the Tokyo date to give everyone the same daily pick.

Keep the site deployable as static files. Generate the music locally, preserve offline personal listening and keep sharing independent of accounts or a backend. Check the cost of new visuals and sound layers in Low power mode and on a physical phone.

## Project structure

The player and synthesis worker use strict TypeScript with separate browser and worker type checks. [esbuild](tools/build/pack.cjs) bundles them into a single page. The worker starts from an embedded script, so opening the file offline needs no module server. The page uses the DOM and Web Audio directly.

| Directory | Responsibility |
| --- | --- |
| [src/player](src/player) | Template, styles, controls, Tokyo sky, animation and record crate |
| [src/audio](src/audio) | Transport, Web Audio scheduling, sample decoding and synthesis worker |
| [src/radio](src/radio) | UTC schedule, live joins and continuous playlists |
| [src/engine](src/engine) | Composition, station arrangements, instruments, performance and mixing |
| [src/shared](src/shared) | Song identities, timing, station definitions and messages between the page and worker |
| [assets](assets) | Sample banks, models, artwork, typefaces, licenses and credits |
| [tools](tools) | Build, profiling, sampling and Python training scripts |
| [tests](tests) | Node engine checks and offline browser tests using Playwright |

## Verification

Run `npm run check` for both type checks, ESLint, Prettier and the standard tests. Use `npm run format` to apply the formatting rules. Browser tests use Chromium at `/usr/bin/chromium` by default. Set `CHROMIUM_PATH` to use another local installation.

| Command | Coverage |
| --- | --- |
| `npm test` | 120 scores, reference songs, UTC boundaries, Play during loading, offline playback, controls, motion, all 1,440 minutes of Tokyo lighting, collection and PNG export |
| `npm run test:playback` | Two listeners, background audio interruptions, sleep, underruns, clock changes, rapid switching, touch controls and an accelerated song change |
| `npm run test:scores` | 400 songs per station, including pitch, duration and variety |
| `npm run test:audio` | MP3 integrity, FFmpeg decoding, pitch and recovery, live joins and stereo sample comparisons for all six stations |

`npm run build:test` generates the release plus a separate player with test hooks and a Node engine bundle under `.cache/test/`. The test commands do this automatically. Generated files and archived builds in `previous/` stay local. See the [engine guide](docs/engine.md) for profiling, sampling and model training.
