# Noodle Radio 🍜

**Six stations broadcasting from an imaginary ramen shop in Tokyo.**

Press **Play** and your browser writes, performs and mixes a song. As the last chord rings out, the band starts the next one. Listen on your own or join the live broadcast. The whole radio fits in one HTML file and works offline.

[Hear a sample](Noodle-Radio.mp3) · [Start here](#start-here) · [Listening guide](#listening-guide) · [How it works](docs/how-it-works.md) · [Roadmap](#roadmap)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/player-night.webp">
  <img src="docs/images/player-day.webp" alt="Noodle Radio playing Rain Notes on Lo-fi, with a headphone-wearing bowl of ramen dancing above the Tokyo skyline." width="100%">
</picture>

## Start here

If you already have `Noodle-Radio.html`, open it in a browser and press **Play**. That file includes the instruments, trained models, artwork and fonts.

To build it from source, use Node.js 24 or another [supported version](package.json) and run these commands from the project root.

```sh
npm ci
npm run build
```

Open `dist/Noodle-Radio.html` directly or put that single file on a static host. The build also writes a copy at the project root for the local demo.

### Local demo

Use `npm run dev` to build the player and serve it through `lan-run`. If you don’t have that launcher, run `node serve.cjs` after building.

Open [localhost:8787](http://localhost:8787/) or the Wi-Fi address printed in the terminal. The server tries the next free port if 8787 is busy. Set `PORT` to pick one. After editing the source, run `npm run build` and refresh the page.

## Listening guide

Press **Play** for a fresh song on Lo-fi, or pick a record below. Each link pairs a station with a **seed**, a number that brings back the same song and cover.

The links use the local demo on port 8787. For an offline file or another host, append the query to the player’s address. For example, `?station=lofi&seed=23` plays **Rain Notes**.

| Station | Record | BPM | Listen for |
| --- | --- | ---: | --- |
| Lo-fi | [Rain Notes](http://localhost:8787/?station=lofi&seed=23&light=morning) | 75 | 0:26 · Guitar opens the first verse |
| Vaporwave | [Crystal Suite](http://localhost:8787/?station=vaporwave&seed=30&light=sunset) | 64 | 1:45 · Vibraphone takes over from tenor sax |
| Techno Funk | [Turbo Hook](http://localhost:8787/?station=techno&seed=12&light=night) | 144 | 0:53 · The clavinet riff returns at the drop |
| Sunset Express | [Cherry Lane](http://localhost:8787/?station=sunset&seed=421) | 95 | 0:18 · Tenor sax answers the piano |
| Night Market | [Sweet Bounce](http://localhost:8787/?station=market&seed=9673) | 114 | 0:15 · Piano picks up the guitar line |
| Last Train | [Pale Glass](http://localhost:8787/?station=train&seed=8852) | 73 | 1:06 · Tenor sax leads the second verse |

For a quick listen, the [72-second comparison](Noodle-Radio.mp3) pairs two versions of the first three songs. Each pair plays 12 seconds from the previous engine followed by 12 seconds from the newer one.

### Listen together

Open [live Lo-fi](http://localhost:8787/?station=lofi&live=1) in two tabs. Press **Play** in one, then start the other a minute later. Both should be playing the same phrase. To try it with a friend, share the live link from the Wi-Fi address.

Each browser calculates the station’s schedule from UTC and joins at the current bar. It works offline when listeners have the same build and their clocks agree. Bluetooth and audio hardware can put listeners slightly apart.

| Control | Personal listening | Live radio |
| --- | --- | --- |
| Pause and resume | Continue where you stopped | Catch up to the broadcast |
| Switch stations | Start a fresh song | Join the other station live |
| Replay | Restart the song | Restart it in personal mode |
| Next or play a saved record | Play the next song or your selection | Switch to personal mode and play it |

Press **Go live** to join at any time. Tap the yellow **Live** button to keep the current song and play it from the beginning.

### Around the shop

- **Record crate.** Tap the cover to save a song, replay a favorite or download a 1440 × 1440 PNG. Your collection lives in this browser at the address you used. If storage is blocked or full, unsaved changes last only in this tab.
- **Tokyo clock.** The sky follows the time in Tokyo. Tap the clock to preview the morning, pink afternoon, sunset or neon night. Choose **Follow Tokyo time** to return to the daily cycle.
- **Motion and power.** The bowl nods to Lo-fi, sways to Vaporwave and bounces to Techno Funk. Reduced motion keeps the animation still. Open the info button beside the clock and select **Low power** for fewer instrument layers and less movement.

## How it works

Each station has a small neural network that suggests pitches and timing. A composer chooses four-bar phrases, remembers hooks and arranges the band. A Web Worker turns the score into stereo audio one bar at a time, combining recorded notes and drum hits with modeled strings and keys. Web Audio schedules playback and tells the dancing bowl which beat has reached your speakers.

Follow [Rain Notes from seed to speakers](docs/how-it-works.md) in seven SVG diagrams. Compare the draft guitar line with the phrase you hear, then see why the next record starts at 4:14.

### Project structure

| To work on | Start with |
| --- | --- |
| Songwriting and instruments | [Composition and performance](src/engine), [trained models](assets/models), [sample banks](assets/samples) |
| Continuous playback and live sync | [Playlists and UTC schedules](src/radio), [audio worker and Web Audio](src/audio), [shared types](src/shared) |
| Controls, mascot, clock and sleeves | [Player](src/player) and [artwork notes](docs/artwork.md) |
| Building, training and profiling | [Build script](tools/build/pack.cjs), [engine guide](docs/engine.md) and [library choices](docs/libraries.md) |

## Verification

Run `npm run check` for both TypeScript targets, ESLint, Prettier and the standard tests. The browser tests use Playwright with Chromium at `/usr/bin/chromium`. Set `CHROMIUM_PATH` to use a different installation.

| Command | What it checks |
| --- | --- |
| `npm test` | Seeded scores, UTC boundaries, offline playback, controls, movement, Tokyo lighting and cover export |
| `npm run test:playback` | Two listeners, sleep and recovery, rapid station changes and automatic song transitions |
| `npm run test:scores` | Pitch, duration and variety across 400 songs per station |
| `npm run test:audio` | Sample integrity, tuning, live joins and stereo reference renders for all six stations. Requires FFmpeg |

The [tests](tests) build a separate player under `.cache/test/`. The standalone release includes no test hooks.

## Roadmap

### Next up · Play with the band

Let listeners change instruments, edit rhythms and bring parts in or out while a song plays. Apply changes on the next bar so the musicians stay together.

### Later ideas

- Mix in Tokyo rain, ramen shop chatter, passing trains or vinyl crackle.
- Give each station its own scenery, outfit and dance details.
- Share an ordered mixtape in a single link.
- Issue a collectible record each Tokyo day for everyone to discover.

Keep the radio playable offline as a single file. Test longer sessions on physical phones for battery use, heat and background playback.

## Credits

The player includes the [instrument credits](assets/samples/credits.txt), [drum performances](assets/samples/takes.txt), [Jazz Trio Database and Tonal licenses](assets/licenses) and [font licenses](assets/fonts). Open the info button in the shop to see the musicians and recording sources.
