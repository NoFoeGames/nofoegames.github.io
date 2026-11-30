# NoFoe Games

The website for games by NoFoe, published with GitHub Pages at https://nofoegames.github.io.

| Path | What it is |
|---|---|
| `index.html`, `style.css` | Home page |
| `g4v1n/` | G4V1N, playable in the browser and installable as an app (PWA) |
| `privacy.html` | Privacy policy for the site and all games (linked from app store listings) |
| `sitemap.xml`, `robots.txt` | Tell search engines which pages exist. Add new pages to the sitemap |
| `app-ads.txt` | Ad network verification for the phone apps (fill in once AdMob is set up) |
| `img/` | Cover art and screenshots |

## Releasing a new version of G4V1N

The game's code lives in its own project folder next to this one. After tagging a release there:

```sh
./update-g4v1n.sh v1.2
git add g4v1n && git commit -m "G4V1N v1.2" && git push
```

The page in `g4v1n/index.html` is the site's own (it adds the app icon, manifest and offline
support), so only the game's `.js` files are copied over.

## Adding another game

Give it its own folder (e.g. `next-game/`) with its own `manifest.webmanifest`, icons and
`sw.js`, and add a card for it on the home page. Use a unique prefix for anything it saves in
local storage (G4V1N uses `g4v1n.`), because every game on the site shares the same storage.
