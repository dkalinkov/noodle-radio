# Noodle Radio on Cloudflare

[noodle.ntropic-labs.com](https://noodle.ntropic-labs.com/) serves the player and [desktop wallpapers](https://noodle.ntropic-labs.com/#wallpapers) from [GitHub Pages](https://dkalinkov.github.io/noodle-radio/). The Worker maps the homepage and wallpaper image paths to the Pages project directory. The player reads the station, seed and lighting from the listener’s address bar.

Pushing the radio to `master` updates both addresses through the existing Pages workflow. Only changes to the Worker or its domain require a Cloudflare deploy.

From the repository root, use Node.js and the Cloudflare CLI (`cf` 1.1.0 or compatible) signed into the account that manages `ntropic-labs.com`. If you have multiple accounts, set `CLOUDFLARE_ACCOUNT_ID` to the one that owns the zone.

```sh
node tools/cloudflare/build.mjs
cd .cache/cloudflare
cf deploy --prebuilt --dry-run
cf deploy --prebuilt
```
