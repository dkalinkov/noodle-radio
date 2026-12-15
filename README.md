# Noodle Radio 🍜

**Six stations broadcasting from an imaginary ramen shop in Tokyo.**

Press **Play** and your browser writes, performs and mixes a song. As the last chord rings out, the band starts the next one. Listen on your own or join the live broadcast. The whole radio fits in one HTML file and works offline.

**[Play Noodle Radio](https://dkalinkov.github.io/noodle-radio/)** · [Join live Lo-fi](https://dkalinkov.github.io/noodle-radio/?station=lofi&live=1) · [Start here](#start-here) · [Listening guide](#listening-guide) · [Play with the band](#play-with-the-band) · **[Documentation](#documentation)** · [Roadmap](#roadmap)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/player-night.webp">
  <img src="docs/images/player-day.webp" alt="Noodle Radio, with a headphone-wearing bowl of ramen dancing above the Tokyo skyline and six stations to choose from." width="100%">
</picture>

## Documentation

Start with **[How Noodle Radio works](docs/how-it-works.md)**. Seven [SVG diagrams](docs/diagrams) follow **Rain Notes** from its upright piano melody to the moment the next song fades in. The guide includes examples you can run to check the notes and timing yourself.

Jump straight to [what the models learned](docs/how-it-works.md#2-what-the-models-learned), [how two listeners stay in sync](docs/how-it-works.md#6-how-two-listeners-hear-the-same-broadcast) or [what makes the bowl dance](docs/how-it-works.md#7-what-moves-the-shop).

- The [engine guide](docs/engine.md) covers editing the music, rebuilding instruments, training the six station networks and measuring performance.
- The [library comparison](docs/libraries.md) explains why the composer uses Tonal and how the training data shapes each station’s sound.
- The [artwork notes](docs/artwork.md) include the original illustration prompts for the noodle mascot and record sleeves.

## Start here

Open [Noodle Radio](https://noodle.ntropic-labs.com/) or [GitHub Pages](https://dkalinkov.github.io/noodle-radio/) and press **Play**. Both addresses play the same live broadcast. Your browser keeps a separate record collection and settings for each address.

The first page load includes the instruments, trained models, artwork and fonts. You can disconnect once it finishes loading.

To listen offline later, open a local copy of `Noodle-Radio.html` in your browser.

To build it from source, use Node.js 24 or another [supported version](package.json) and run these commands from the project root.

```sh
npm ci
npm run build
```

Open `dist/Noodle-Radio.html` directly to play offline. To host the website, publish the contents of `dist/` with the HTML file renamed to `index.html`. Keep `wallpapers/` beside it for the gallery. The build also writes a copy of the player at the project root for the local demo.

### Local demo

Use `npm run dev` to build the player and serve it through `lan-run`. If you don’t have that launcher, run `node serve.cjs` after building.

Open [localhost:8787](http://localhost:8787/) or the Wi-Fi address printed in the terminal. The server tries the next free port if 8787 is busy. Set `PORT` to pick one. After editing the source, run `npm run build` and refresh the page.

## Listening guide

Press **Play** for a fresh song on Lo-fi, or pick a record below. Each link pairs a station with a **seed**, a number that brings back the same song and cover.

The original bowl and Tokyo skyline are the default. To see the outfits, scenery and extra moves in the **Watch for** column, tap the gear beside the clock and turn on **Station looks** in **Settings**. The radio remembers your choice in this browser when storage is available.

The links open the public player. For an offline file or another host, append the query to the player’s address. For example, `?station=lofi&seed=23` plays **Rain Notes**.

| Station | Record | BPM | Listen for | Watch for |
| --- | --- | ---: | --- | --- |
| Lo-fi | [Rain Notes](https://dkalinkov.github.io/noodle-radio/?station=lofi&seed=23&light=morning) | 75 | 0:13 · Upright piano starts the verse over kick, soft snare and hi-hat | A double nod in round glasses under the sparrows |
| Vaporwave | [Crystal Suite](https://dkalinkov.github.io/noodle-radio/?station=vaporwave&seed=30&light=sunset) | 64 | 1:45 · Vibraphone takes over from tenor sax | Mirrored shades and a slow wave by the palms |
| Techno Funk | [Turbo Hook](https://dkalinkov.github.io/noodle-radio/?station=techno&seed=12&light=night) | 144 | 0:53 · The clavinet riff returns at the drop | A lightning badge and a high kick above the equalizer |
| Sunset Express | [Cherry Lane](https://dkalinkov.github.io/noodle-radio/?station=sunset&seed=421) | 95 | 0:18 · Tenor sax answers the piano | A golden scarf and a two-step by the bridge |
| Night Market | [Sweet Bounce](https://dkalinkov.github.io/noodle-radio/?station=market&seed=9673) | 114 | 0:15 · Piano picks up the guitar line | A festival headband and a wrist flick under the lanterns |
| Last Train | [Pale Glass](https://dkalinkov.github.io/noodle-radio/?station=train&seed=8852) | 73 | 1:06 · Tenor sax leads the second verse | A conductor’s cap and a shuffle above the tracks |

For a quick listen, the [72-second comparison](Noodle-Radio.mp3) pairs two versions of the first three songs. Each pair plays 12 seconds from the previous engine followed by 12 seconds from the newer one.

### Daily Special

Open the [Daily Special](https://noodle.ntropic-labs.com/#daily) or tap the chalkboard beside the mascot. Everyone gets the same numbered record. The station rotates at midnight in Tokyo, even when your shop clock shows local time.

Tap **Stamp card** to save the record and collect its stamp. You can earn one per Tokyo day. Each card holds six stamps. Tap any stamp to revisit its record, even if you’ve removed it from your saved records. Missing a day keeps your collection intact.

**Copy link** shares that exact edition. Friends can play it later, but only today’s special earns a stamp. Your stamps stay in this browser at the address you used. If storage is unavailable, new stamps last until you close the tab.

### Mixtapes

Open [Midnight in Shibuya](https://noodle.ntropic-labs.com/#tape=1.3n.4u.5c.0bp.17gp.26tw&name=Midnight+in+Shibuya) for all six records above. Press **Play tape** or pick a track to start there. **Save tape** adds a copy to your crate.

1. Tap a record cover and choose **Mixtapes**. The first tape starts with that record. If you already have tapes, choose **New tape**.
2. Name it, then choose **Add records**. Pick from your saved records, up to 24 tracks in all. Tap **Done** and use the arrows to change the order.
3. Choose **Save tape** and **Copy link**. The link holds the name and track list. Anyone with the link can play that version, even if you edit your copy later.

Tapes loop. **Next** skips to the next track and **Replay** restarts the current one. Choose a station or **Go live** to leave the tape. To open a shared tape offline, append everything from `#tape=` onward to your local player’s address.

### Play with the band

Open **Band** beside the waveform. Try **Rain Notes** with an upright bass and a vibraphone lead. Flip the switches to hear the lead, chords, bass or drums on their own. Choose **Original** to let the band pick the instrument again.

Tap a pad to start your own one-bar drum loop. Each pair of columns is one beat. Try **Clear pads**, then put the kick on 1 and 3, the snare on 2 and 4 and the hi-hat on each **&**. You can also move between pads with the arrow keys and press Space to toggle a hit.

Changes come in on the next bar. **Reset all** restores the original arrangement. Your mix carries over within a station or across a mixtape. It clears when you switch to a different station manually or reload. Only you hear the edits, even in live mode. Saved records and shared links keep the original song.

### Listen together

Open [live Lo-fi](https://dkalinkov.github.io/noodle-radio/?station=lofi&live=1) in two tabs. Press **Play** in one, then start the other a minute later. Both should be playing the same phrase. To listen with a friend, send them the live link.

Each browser calculates the station’s schedule from UTC and joins at the current bar. It works offline when listeners have the same build and their clocks agree. Bluetooth and audio hardware can put listeners slightly apart.

| Control | Personal listening | Live radio |
| --- | --- | --- |
| Pause and resume | Continue where you stopped | Catch up to the broadcast |
| Switch stations | Start a fresh song | Join the other station live |
| Replay | Restart the song | Restart it in personal mode |
| Next or play a saved record | Play the next song or your selection | Switch to personal mode and play it |

Press **Go live** to join at any time. Tap the yellow **Live** button to keep the current song and play it from the beginning.

### Around the shop

- **[Desktop wallpapers](https://noodle.ntropic-labs.com/#wallpapers).** Tap **Wallpapers** below the player to preview eight Tokyo scenes while you listen. Choose **Mascot** for the bowl and skyline or **Poster** to add the Noodle Radio lettering. Download a 1920 × 1200 or 2560 × 1600 PNG. The gallery loads only when you open it on the website.
- **Record crate.** Tap the cover to save a song, replay a favorite or download a 1440 × 1440 PNG. Your collection lives in this browser at the address you used. If storage is blocked or full, unsaved changes last only in this tab.
- **Clock and sky.** The shop opens on Tokyo time by default. Tap the clock or open **Settings → Clock & lighting**. Choose **Follow local time** to match the clock and sky to your device for this visit. You can also preview a time of day, then choose **Follow Tokyo time** or **Follow local time** to resume the daily cycle.
- **Sounds of Tokyo.** Tap the cloud with a music note beside the clock. Try **Tokyo rain** with **Rain Notes**, then bring up **Passing trains**. Tap an icon to toggle that sound, drag its slider to set the level or choose **All off**. Your mix stays with you across stations and resets when you reload.
- **Motion and power.** The bowl nods to Lo-fi, sways to Vaporwave and bounces to Techno Funk. Reduced motion keeps the animation still. Open **Settings** with the gear beside the clock and select **Low power** for fewer instrument layers and less movement.

## How it works

Each station has a small neural network that suggests pitches and timing. A composer chooses four-bar phrases, remembers hooks and arranges the band. A Web Worker turns the score into stereo audio one bar at a time, combining recorded notes and drum hits with modeled strings and keys. Web Audio schedules playback and tells the dancing bowl which beat has reached your speakers.

See [how a seed becomes Rain Notes](docs/how-it-works.md#3-how-a-seed-becomes-a-song) or [why the next record starts at 4:14](docs/how-it-works.md#5-why-the-title-changes-at-414).

### Project structure

| To work on | Start with |
| --- | --- |
| Songwriting and instruments | [Composition and performance](src/engine), [trained models](assets/models), [sample banks](assets/samples) |
| Continuous playback and live sync | [Playlists and UTC schedules](src/radio), [audio worker and Web Audio](src/audio), [shared types](src/shared) |
| Controls, mascot, clock and sleeves | [Player](src/player) and [artwork](assets/images) |
| Building, training and profiling | [Build script](tools/build/pack.cjs), [training scripts](tools/training) and [profiling tools](tools/profiling) |

## Verification

Run `npm run check` for both TypeScript targets, ESLint, Prettier and the standard tests. The browser tests use Playwright with Chromium at `/usr/bin/chromium`. Set `CHROMIUM_PATH` to use a different installation.

| Command | What it checks |
| --- | --- |
| `npm test` | Seeded scores, UTC boundaries, offline playback, daily stamps, mixtape sharing, band edits, ambience, station art and dance moves, Tokyo and local lighting, and cover export |
| `npm run test:playback` | Two listeners, sleep and recovery, rapid station changes and automatic song transitions |
| `npm run test:scores` | Pitch, duration and variety across 400 songs per station |
| `npm run test:audio` | Sample integrity, tuning, live joins and stereo reference renders for all six stations. Requires FFmpeg |

The [tests](tests) build a separate player under `.cache/test/`. The standalone release includes no test hooks.

## Roadmap

### Now playing

- [Daily Special](#daily-special) brings a new numbered record and a stamp to collect each Tokyo day.
- [Mixtapes](#mixtapes) collect up to 24 songs from all six stations on a cassette you can share with one link.
- [Play with the band](#play-with-the-band) on all six stations. Swap instruments, switch parts on or off and program an eight-step drum loop. [See how edits stay in time](docs/engine.md#band-controls).
- [Sounds of Tokyo](docs/engine.md#sounds-of-tokyo) adds rain, ramen shop chatter, passing trains and vinyl crackle. Each sound starts off and works offline.
- Optional [station looks](#listening-guide) give each station its own skyline details, outfit and [dance moves](docs/engine.md#dancing-to-the-music). Watch for an extra move every other bar.

### Next up · Share your mix

Send a link that plays your instrument choices and drum pattern with the record.

Keep the radio playable offline as a single file. Test longer sessions on physical phones for battery use, heat and background playback.

## Credits

The player includes the [instrument credits](assets/samples/credits.txt), [drum performances](assets/samples/takes.txt), [Jazz Trio Database, POP909, song outline and Tonal licenses](assets/licenses) and [font licenses](assets/fonts). Tap the gear beside the clock, then **Credits** to explore the musicians, recordings and research. **Session notes & licenses** includes the original notices, even when you’re offline.
