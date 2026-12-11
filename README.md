# Scrollcade

A scrollable arcade for the phone. One vertical feed: every panel is a small game.
Scroll and the next game snaps in and starts a silent demo. Tap it to play fullscreen.
Scroll away and it pauses. No menus, no login, no server.

Built-in games are plain canvas and JavaScript. You can also add your own `.html`
game or a `.zip` with `index.html` plus assets. Uploaded games stay on the device in
IndexedDB and run inside a sandboxed iframe.

## Run it locally

From this folder:

```sh
python3 -m http.server 8080
```

Then open <http://localhost:8080>. A local server is needed because service workers
and modules do not load from `file://`.

To try it on a phone on the same Wi-Fi, use the Mac's IP address, for example
`http://192.168.1.20:8080`. Service workers and "Add to Home Screen" install only on
HTTPS (or localhost), so use a tunnel or a deploy for a proper phone install.

## Add a game

1. Tap the **+** button at the top right.
2. Pick an `.html` file (up to 2 MB), or a `.zip` (up to 15 MB) that holds
   `index.html` and its assets.
3. The game appears at the end of the feed. Scroll to it and tap to play.
4. Tap **···** on its card to rename or delete it.

Rules for uploads:

- An `.html` file must have normal HTML markup and at least one `<script>`.
- A `.zip` must have `index.html` at its top level or inside one folder.
- Local CSS, scripts, images, fonts and audio in a ZIP are packed into the page.
  A game that loads files at runtime with `fetch()` or module `import` will not find them.
- Uploaded games run with `sandbox="allow-scripts"` and no same-origin access.
  They cannot read the app, its storage, or your other games. This also means a game
  that expects `localStorage` will get a security error.
- A clear message appears if the file is too big, is not HTML, has no script, has a
  damaged ZIP, or has no `index.html`.

## Folder layout

```
Scrollcade/
├── index.html        page shell, top bar, player overlay
├── styles.css        feed, cards, sheet, safe areas
├── app.js            feed, fullscreen player, uploads, IndexedDB, service worker
├── manifest.json     installable app metadata and icons
├── sw.js             app shell cache and offline fallback
├── icons/
│   ├── icon.svg
│   ├── icon-180.png  iPhone home screen icon
│   ├── icon-192.png
│   └── icon-512.png
├── games/
│   ├── engine.js     canvas sizing, loop, touch input, tiny sound helper
│   ├── nibble.js     Snake-like
│   ├── flit.js       Flappy-like
│   ├── brickline.js  Breakout-like
│   ├── dashline.js   one-input endless runner
│   └── stilt.js      stack blocks under you to clear obstacles
└── README.md
```

## Notes

- The feed is silent. Opening a game turns sound on the first time; the speaker
  button mutes it again, and the choice is remembered.
- Demos stop when the system asks for reduced motion.
- The service worker caches the shell and the five games. It uses network first and
  falls back to cache when offline. A new version shows a **Reload** prompt.
- Nothing leaves the device. There is no analytics, account or backend.
