# Noodle Radio

Noodle Radio makes continuous music in the browser. Press Play for Lo-fi, or tune in to Vaporwave, Techno Funk, Sunset Express, Night Market or Last Train. The player runs offline once loaded. A song’s seed determines the score, so you can replay it or share the same composition.

## Start here

Use Node.js 20 or newer. From the project root, run `npm ci` once for the test tools. Run `npm run build` to produce the self-contained `Noodle-Radio.html`. Open the file directly for offline playback.

On this machine, `npm run dev` builds the player and starts it through `lan-run`. The launcher prints the localhost and Wi-Fi addresses. It tries port 8787 first and chooses a free port if another copy is running. Set `PORT` to choose a specific port. The server exposes only the player and the listening comparison.

The local demo runs as the user service `noodle-radio-demo.service` on port 8787. While it’s running, use `npm run build` and refresh the page after edits. T3 Code has shortcuts for installing dependencies, building, running and testing.

## Listening guide

- [Rain Notes](http://localhost:8787/?station=lofi&seed=23) plays on Lo-fi.
- [Crystal Suite](http://localhost:8787/?station=vaporwave&seed=30) plays on Vaporwave.
- [Turbo Hook](http://localhost:8787/?station=techno&seed=12) plays on Techno Funk.

The [comparison recording](Noodle-Radio.mp3) plays twelve seconds from the previous engine and twelve from the current engine for each song in that order. The player generates music independently of this recording. Open the info button near the clock to select Low power.

## Where development left off

The aim is expressive, genre-specific music that can run for hours on everyday devices. Composition, performance and mixing happen in one browser worker. Six compact networks propose melody and timing. A director selects four-bar phrases, remembers hooks and checks how the phrases resolve. Physical string and tine models complement isolated instrument recordings. The player adjusts the mix if generation slows down.

The current engine passed checks on 2,400 scores, twelve song transitions and offline Chromium playback. A useful next test is a longer listening session on a physical phone to check battery use, temperature, background playback and whether the songs still feel varied. The existing mobile checks use desktop browser emulation.

- The [engine guide](source/README.md) covers station logic, training, performance budgets and test results. The [library notes](source/LIBRARIES.md) explain the model and data choices.
- The [visual template](source/mockup/noodle-radio.html), [artwork prompts](source/mockup/prompts.md), fonts, licenses and images live under `source/mockup/`. Edit the template, scripts and styles under `source/`, then rebuild.
- The [music credits](source/credits.txt) and [drum takes](source/takes.txt) describe the source material. Keep the credits bundled with the player.

## Verification

Run `npm test` for score, transport and listening-link checks. Run `npm run test:playback` for rapid switching, touch controls and automatic song changes. These tests use Chromium at `/usr/bin/chromium`.

The generated HTML and older builds under `previous/` stay local. The current build and tests need no archived files. For comparisons in another checkout, supply the earlier HTML to `source/audition.cjs` or use `node measure.cjs 24 skip` from `source/` to profile just the current player.
