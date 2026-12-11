import nibble from './games/nibble.js';
import flit from './games/flit.js';
import brickline from './games/brickline.js';
import dashline from './games/dashline.js';
import stilt from './games/stilt.js';
import { sfx } from './games/engine.js';

const BUILTINS = [nibble, flit, brickline, dashline, stilt];

const MAX_HTML_BYTES = 2 * 1024 * 1024;
const MAX_ZIP_BYTES = 15 * 1024 * 1024;
const MAX_ENTRY_BYTES = 8 * 1024 * 1024;
const MAX_UNPACKED_BYTES = 40 * 1024 * 1024;
const MAX_FINAL_BYTES = 5 * 1024 * 1024;

const $ = (sel) => document.querySelector(sel);
const feed = $('#feed');
const player = $('#player');
const playerStage = $('#playerStage');
const playerTitle = $('#playerTitle');
const playerHowto = $('#playerHowto');
const playerMeta = $('#playerMeta');
const playerScore = $('#playerScore');
const closeBtn = $('#closeBtn');
const soundBtn = $('#soundBtn');
const playerSoundBtn = $('#playerSoundBtn');
const addBtn = $('#addBtn');
const fileInput = $('#fileInput');
const toastEl = $('#toast');
const sheetLayer = $('#sheetLayer');
const sheetTitle = $('#sheetTitle');
const sheetText = $('#sheetText');
const sheetInput = $('#sheetInput');
const sheetActions = $('#sheetActions');

const readStorage = (key) => {
  try { return localStorage.getItem(key); } catch { return null; }
};

const storedMute = readStorage('scrollcade:muted');

const state = {
  uploads: [],
  cards: [],
  active: null,
  playerOpen: false,
  muted: storedMute === null ? true : storedMute === '1',
  soundChosen: storedMute !== null,
  reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
};

let playerInstance = null;
let playerFrame = null;
let metaTimer = 0;
let historyOpen = false;
let pendingReload = false;
let toastTimer = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

/* ---------------- Sound ---------------- */

function applySound(persist = false) {
  const on = !state.muted;
  for (const btn of [soundBtn, playerSoundBtn]) {
    if (!btn) continue;
    btn.setAttribute('aria-pressed', String(on));
    btn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
  }
  sfx.setEnabled(on);
  if (persist) {
    try { localStorage.setItem('scrollcade:muted', state.muted ? '1' : '0'); } catch {}
  }
}

function toggleSound() {
  state.muted = !state.muted;
  state.soundChosen = true;
  if (!state.muted) sfx.unlock();
  applySound(true);
  if (!state.muted) sfx.tone(420, { dur: 0.07, type: 'triangle', vol: 0.025, slide: 120 });
}

/* ---------------- Feed cards ---------------- */

const TIP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 5.5v13l10-6.5z" fill="currentColor" stroke="none"/></svg>';

function makeMeta(title, sub) {
  const meta = el('div', 'card-meta');
  meta.append(el('h2', null, title), el('p', null, sub));
  return meta;
}

function makeTip() {
  const tip = el('div', 'tip');
  tip.innerHTML = TIP_ICON;
  tip.append(el('span', null, 'Tap to play'));
  return tip;
}

function createBuiltinCard(game) {
  const card = { id: game.id, kind: 'builtin', game, el: null, canvas: null, instance: null };
  const node = el('section', 'card');
  node.dataset.game = game.id;
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', `${game.title}. ${game.howto} Tap to play fullscreen.`);

  const canvas = el('canvas', 'game-canvas');
  canvas.setAttribute('aria-hidden', 'true');

  node.append(canvas, makeMeta(game.title, game.howto), makeTip());
  node.addEventListener('click', () => openPlayer(card));
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPlayer(card);
    }
  });

  card.el = node;
  card.canvas = canvas;
  return card;
}

function createUploadCard(upload) {
  const card = { id: `upload-${upload.id}`, kind: 'upload', upload, el: null, frame: null, host: null, frameLoaded: false };

  const node = el('section', 'card');
  node.dataset.upload = upload.id;
  node.setAttribute('role', 'button');
  node.setAttribute('tabindex', '0');
  node.setAttribute('aria-label', `${upload.name}. Uploaded game. Tap to play fullscreen.`);

  const host = el('div', 'frame-host is-loading');
  const frame = el('iframe');
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.setAttribute('title', upload.name);
  frame.setAttribute('aria-hidden', 'true');
  frame.setAttribute('tabindex', '-1');
  host.append(frame);

  const meta = makeMeta(upload.name, 'Your game. Stored on this device.');
  const tip = makeTip();
  const menu = el('button', 'card-menu', '···');
  menu.type = 'button';
  menu.setAttribute('aria-label', `Options for ${upload.name}`);
  menu.addEventListener('click', (event) => {
    event.stopPropagation();
    openUploadMenu(card);
  });

  const stop = (event) => event.stopPropagation();
  menu.addEventListener('pointerdown', stop);

  frame.addEventListener('load', () => {
    host.classList.remove('is-loading');
  });

  node.append(host, meta, tip, menu);
  node.addEventListener('click', () => openPlayer(card));
  node.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openPlayer(card);
    }
  });

  card.el = node;
  card.frame = frame;
  card.host = host;
  card.titleEl = meta.querySelector('h2');
  card.menu = menu;
  return card;
}

const io = new IntersectionObserver((entries) => {
  if (state.playerOpen) return;
  let best = null;
  let bestRatio = 0.55;
  for (const entry of entries) {
    if (entry.isIntersecting && entry.intersectionRatio >= bestRatio) {
      best = entry.target.__card;
      bestRatio = entry.intersectionRatio;
    }
  }
  if (best) activate(best);
}, { root: feed, threshold: [0.55, 0.75, 0.95] });

function watch(card) {
  card.el.__card = card;
  io.observe(card.el);
}

function activate(card) {
  if (!card || state.active === card) return;
  const prev = state.active;
  state.active = card;
  if (prev) sleep(prev);

  if (card.kind === 'builtin') {
    if (!card.instance) {
      try {
        card.instance = card.game.create(card.canvas, {});
      } catch (error) {
        console.error('Game failed to start:', error);
        toast(`${card.game.title} could not start.`);
        return;
      }
    }
    card.instance.setMode('attract');
    card.instance.resume();
    if (state.reduceMotion) {
      window.clearTimeout(card.pauseTimer);
      card.pauseTimer = window.setTimeout(() => {
        if (state.active === card && !state.playerOpen) card.instance?.pause();
      }, 500);
    }
  } else {
    loadUploadFrame(card);
  }
}

function sleep(card) {
  window.clearTimeout(card.pauseTimer);
  if (card.kind === 'builtin') {
    card.instance?.pause();
  } else {
    unloadUploadFrame(card);
  }
}

function loadUploadFrame(card) {
  if (card.frameLoaded) return;
  card.host.classList.add('is-loading');
  card.frame.srcdoc = card.upload.html;
  card.frameLoaded = true;
}

function unloadUploadFrame(card) {
  if (!card.frameLoaded) return;
  card.frameLoaded = false;
  card.host.classList.remove('is-loading');
  card.frame.removeAttribute('srcdoc');
  card.frame.src = 'about:blank';
}

function buildFeed() {
  for (const game of BUILTINS) {
    const card = createBuiltinCard(game);
    state.cards.push(card);
    feed.append(card.el);
    watch(card);
  }
}

function addUploadToFeed(upload, reveal) {
  const card = createUploadCard(upload);
  state.cards.push(card);
  feed.append(card.el);
  watch(card);
  if (reveal) {
    card.el.scrollIntoView({ behavior: state.reduceMotion ? 'auto' : 'smooth', block: 'start' });
  }
  return card;
}

/* ---------------- Fullscreen player ---------------- */

function openPlayer(card) {
  if (state.playerOpen) return;
  state.playerOpen = true;
  document.body.classList.add('playing');
  player.style.pointerEvents = 'auto';

  if (state.active?.kind === 'builtin') state.active.instance?.pause();
  if (state.active?.kind === 'upload') unloadUploadFrame(state.active);

  playerTitle.textContent = card.kind === 'builtin' ? card.game.title : card.upload.name;
  playerHowto.textContent = card.kind === 'builtin'
    ? card.game.howto
    : 'Your uploaded game. It stays on this device.';
  playerScore.hidden = true;
  playerScore.textContent = '0';
  playerMeta.classList.remove('is-faded');
  player.hidden = false;

  // The feed is always silent. The first tap into a game turns sound on once.
  if (!state.soundChosen) {
    state.soundChosen = true;
    state.muted = false;
    applySound(true);
  }
  if (!state.muted) sfx.unlock();

  requestAnimationFrame(() => {
    player.classList.add('is-open');

    if (card.kind === 'builtin') {
      const canvas = el('canvas', 'game-canvas');
      playerStage.append(canvas);
      try {
        playerInstance = card.game.create(canvas, {
          onScore(value) {
            playerScore.hidden = false;
            playerScore.textContent = String(value);
          },
        });
        playerInstance.setMode('play');
      } catch (error) {
        console.error('Game failed to start:', error);
        toast('This game could not start.');
      }
    } else {
      const frame = el('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.setAttribute('title', card.upload.name);
      frame.srcdoc = card.upload.html;
      playerStage.append(frame);
      playerFrame = frame;
      window.setTimeout(() => frame.focus(), 180);
    }

    if (!historyOpen) {
      try {
        history.pushState({ scrollcadePlayer: true }, '');
        historyOpen = true;
      } catch {}
    }

    window.clearTimeout(metaTimer);
    metaTimer = window.setTimeout(() => playerMeta.classList.add('is-faded'), 3800);
  });
}

function teardownPlayer() {
  window.clearTimeout(metaTimer);
  if (playerInstance) {
    playerInstance.destroy();
    playerInstance = null;
  }
  if (playerFrame) {
    playerFrame.removeAttribute('srcdoc');
    playerFrame.remove();
    playerFrame = null;
  }
  playerStage.replaceChildren();
  playerScore.hidden = true;
  player.classList.remove('is-open');
  playerMeta.classList.add('is-faded');
  document.body.classList.remove('playing');
  player.style.pointerEvents = 'none';
  window.setTimeout(() => {
    if (!state.playerOpen) player.hidden = true;
  }, 200);
}

function closePlayer(viaHistory = false) {
  if (!state.playerOpen) return;
  state.playerOpen = false;
  teardownPlayer();

  if (state.active) {
    if (state.active.kind === 'builtin') {
      state.active.instance?.setMode('attract');
      state.active.instance?.resume();
    } else {
      loadUploadFrame(state.active);
    }
  }

  if (historyOpen) {
    historyOpen = false;
    if (!viaHistory) {
      try { history.back(); } catch {}
    }
  }
}

window.addEventListener('popstate', () => {
  if (state.playerOpen) {
    historyOpen = false;
    closePlayer(true);
  } else {
    historyOpen = false;
  }
});

closeBtn.addEventListener('click', () => closePlayer());

/* ---------------- Sheet dialogs ---------------- */

let sheetResolve = null;
let sheetOpen = false;
let sheetToken = 0;

function showSheet({ title, text = '', input = null, actions = [] }) {
  sheetToken += 1;
  sheetTitle.textContent = title;
  sheetText.textContent = text;
  sheetText.hidden = !text;
  sheetInput.hidden = !input;
  if (input) {
    sheetInput.value = input.value || '';
    sheetInput.maxLength = input.maxLength || 60;
    sheetInput.placeholder = input.placeholder || '';
  }
  sheetActions.replaceChildren();
  sheetLayer.hidden = false;
  sheetLayer.classList.add('is-open');
  sheetOpen = true;

  return new Promise((resolve) => {
    sheetResolve = resolve;
    for (const action of actions) {
      const classes = 'sheet-btn'
        + (action.primary ? ' primary' : '')
        + (action.danger ? ' danger' : '');
      const btn = el('button', classes, action.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        if (input && action.primary) {
          const value = sheetInput.value.trim();
          if (!value) {
            sheetInput.value = '';
            sheetInput.placeholder = 'Type a name';
            sheetInput.focus();
            return;
          }
          closeSheet(value);
          return;
        }
        closeSheet(action.value ?? null);
      });
      sheetActions.append(btn);
    }
    window.setTimeout(() => {
      if (!sheetOpen) return;
      if (input) {
        sheetInput.focus();
        sheetInput.select();
      } else {
        sheetActions.querySelector('button')?.focus();
      }
    }, 80);
  });
}

function closeSheet(value = null) {
  if (!sheetOpen) {
    if (sheetResolve) {
      const resolve = sheetResolve;
      sheetResolve = null;
      resolve(value);
    }
    return;
  }
  sheetOpen = false;
  const token = sheetToken;
  sheetLayer.classList.remove('is-open');
  const resolve = sheetResolve;
  sheetResolve = null;
  resolve?.(value);
  window.setTimeout(() => {
    if (token === sheetToken && !sheetOpen) sheetLayer.hidden = true;
  }, 200);
}

sheetLayer.querySelector('.sheet-scrim').addEventListener('click', () => closeSheet(null));

function openUploadMenu(card) {
  showSheet({
    title: card.upload.name,
    text: 'Uploaded game. Stored on this device only.',
    actions: [
      { label: 'Rename', value: 'rename' },
      { label: 'Delete', value: 'delete', danger: true },
      { label: 'Cancel', value: null },
    ],
  }).then(async (choice) => {
    if (choice === 'rename') await renameUpload(card);
    if (choice === 'delete') await deleteUpload(card);
  });
}

async function renameUpload(card) {
  const name = await showSheet({
    title: 'Rename game',
    text: 'This changes the title on the card.',
    input: { value: card.upload.name, maxLength: 40 },
    actions: [
      { label: 'Save', primary: true },
      { label: 'Cancel', value: null },
    ],
  });
  if (!name) return;
  const next = name.slice(0, 40);
  const updated = { ...card.upload, name: next };
  try {
    await dbPut(updated);
  } catch {
    toast('Could not save the new name.');
    return;
  }
  card.upload = updated;
  card.titleEl.textContent = next;
  card.menu.setAttribute('aria-label', `Options for ${next}`);
  card.el.setAttribute('aria-label', `${next}. Uploaded game. Tap to play fullscreen.`);
  toast('Renamed.');
}

async function deleteUpload(card) {
  const choice = await showSheet({
    title: `Delete “${card.upload.name}”?`,
    text: 'This removes it from this device. You cannot undo this.',
    actions: [
      { label: 'Delete game', value: 'yes', danger: true },
      { label: 'Keep it', value: null, primary: true },
    ],
  });
  if (choice !== 'yes') return;

  try {
    await dbDelete(card.upload.id);
  } catch {
    toast('Could not delete the game.');
    return;
  }

  const index = state.cards.indexOf(card);
  io.unobserve(card.el);
  card.el.remove();
  state.cards.splice(index, 1);
  state.uploads = state.uploads.filter((u) => u.id !== card.upload.id);

  if (state.active === card) {
    state.active = null;
    const next = state.cards[Math.max(0, index - 1)];
    if (next) activate(next);
  }
  toast('Game deleted.');
}

/* ---------------- Toast ---------------- */

function toast(message, action = null) {
  toastEl.replaceChildren(el('span', null, message));
  if (action) {
    const btn = el('button', null, action.label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      hideToast();
      action.onClick();
    });
    toastEl.append(btn);
  }
  toastEl.hidden = false;
  requestAnimationFrame(() => toastEl.classList.add('is-open'));
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(hideToast, action ? 12000 : 3200);
}

function hideToast() {
  toastEl.classList.remove('is-open');
  window.clearTimeout(toastTimer);
  window.setTimeout(() => {
    if (!toastEl.classList.contains('is-open')) toastEl.hidden = true;
  }, 180);
}

/* ---------------- Local storage (IndexedDB) ---------------- */

let dbPromise = null;

function db() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('This browser has no local database.'));
        return;
      }
      const request = indexedDB.open('scrollcade', 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('games')) {
          database.createObjectStore('games', { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error('Could not open local storage.'));
    });
  }
  return dbPromise;
}

async function dbAll() {
  const database = await db();
  return new Promise((resolve, reject) => {
    const request = database.transaction('games', 'readonly').objectStore('games').getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}

async function dbPut(record) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('games', 'readwrite');
    tx.objectStore('games').put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function dbDelete(id) {
  const database = await db();
  return new Promise((resolve, reject) => {
    const tx = database.transaction('games', 'readwrite');
    tx.objectStore('games').delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/* ---------------- Upload pipeline ---------------- */

const textDecoder = new TextDecoder();
const textEncoder = new TextEncoder();

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function validateHtml(html) {
  if (!html || !html.trim()) throw new Error('That file is empty.');
  if (!/<\s*(!doctype\s+html|html|head|body|script|canvas|div)\b/i.test(html)) {
    throw new Error('That file does not look like a web page. It needs normal HTML markup.');
  }
  if (!/<\s*script\b/i.test(html)) {
    throw new Error('That page has no script, so it cannot run a game.');
  }
  return html;
}

function mimeFor(path) {
  const ext = path.split('.').pop().toLowerCase();
  const map = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
    webp: 'image/webp', svg: 'image/svg+xml', ico: 'image/x-icon', bmp: 'image/bmp',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4',
    mp4: 'video/mp4', webm: 'video/webm',
    woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf',
    css: 'text/css', js: 'text/javascript', json: 'application/json', txt: 'text/plain',
    glb: 'model/gltf-binary', gltf: 'model/gltf+json',
  };
  return map[ext] || 'application/octet-stream';
}

function toDataUrl(path, bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mimeFor(path)};base64,${btoa(binary)}`;
}

function normalizePath(path) {
  return path.replace(/\\/g, '/').replace(/^\.\//, '');
}

function resolvePath(fromFile, reference) {
  const clean = reference.split(/[?#]/)[0];
  if (!clean) return '';
  const baseParts = fromFile.split('/');
  baseParts.pop();
  const parts = clean.startsWith('/') ? [] : baseParts;
  for (const segment of clean.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') parts.pop();
    else parts.push(segment);
  }
  return parts.join('/');
}

function attrValue(tag, name) {
  const match = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  if (!match) return null;
  return match[2] ?? match[3] ?? null;
}

function inlineCssUrls(css, cssPath, files) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (whole, _quote, url) => {
    if (/^(data:|https?:|\/\/|#)/i.test(url)) return whole;
    const asset = files.get(resolvePath(cssPath, url));
    if (!asset) return whole;
    return `url("${toDataUrl(resolvePath(cssPath, url), asset)}")`;
  });
}

async function replaceAsync(source, pattern, replacer) {
  const matches = [...source.matchAll(pattern)];
  if (!matches.length) return source;
  let output = '';
  let last = 0;
  for (const match of matches) {
    output += source.slice(last, match.index);
    output += await replacer(match[0], match);
    last = match.index + match[0].length;
  }
  output += source.slice(last);
  return output;
}

async function inflateEntry(method, data) {
  if (method === 0) return data;
  if (method !== 8) {
    throw new Error('That ZIP uses a compression method this app cannot read. Re-zip it with normal (deflate) compression.');
  }
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('This browser cannot unpack ZIP files. Use a single .html file instead.');
  }
  const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

async function readZip(file) {
  const buffer = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const u16 = (offset) => view.getUint16(offset, true);
  const u32 = (offset) => view.getUint32(offset, true);

  let eocd = -1;
  const start = Math.max(0, buffer.length - 66000);
  for (let i = buffer.length - 22; i >= start; i -= 1) {
    if (u32(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('That ZIP file is damaged or not a ZIP. Try zipping the folder again.');

  const count = u16(eocd + 10);
  const directoryOffset = u32(eocd + 16);
  if (count === 0xffff || directoryOffset === 0xffffffff) {
    throw new Error('That ZIP is too large. Keep it under 15 MB.');
  }
  if (count > 400) throw new Error('That ZIP has too many files. Keep it under 400.');

  let pointer = directoryOffset;
  let unpacked = 0;
  const files = new Map();

  for (let i = 0; i < count; i += 1) {
    if (pointer + 46 > buffer.length || u32(pointer) !== 0x02014b50) {
      throw new Error('That ZIP file is damaged. Try zipping the folder again.');
    }
    const flags = u16(pointer + 8);
    const method = u16(pointer + 10);
    const compressedSize = u32(pointer + 20);
    const declaredSize = u32(pointer + 24);
    const nameLength = u16(pointer + 28);
    const extraLength = u16(pointer + 30);
    const commentLength = u16(pointer + 32);
    const localOffset = u32(pointer + 42);
    const name = normalizePath(textDecoder.decode(buffer.subarray(pointer + 46, pointer + 46 + nameLength)));
    pointer += 46 + nameLength + extraLength + commentLength;

    if (flags & 0x1) throw new Error('That ZIP is password protected. Remove the password and try again.');
    if (!name || name.endsWith('/')) continue;
    if (name.startsWith('__MACOSX/') || name.endsWith('.DS_Store')) continue;
    if (declaredSize > MAX_ENTRY_BYTES) {
      throw new Error(`“${name}” is too big. Keep each file under 8 MB.`);
    }
    unpacked += declaredSize;
    if (unpacked > MAX_UNPACKED_BYTES) {
      throw new Error('That ZIP is too big when unpacked. Keep the whole game under 40 MB.');
    }

    if (localOffset + 30 > buffer.length || u32(localOffset) !== 0x04034b50) {
      throw new Error('That ZIP file is damaged. Try zipping the folder again.');
    }
    const localName = u16(localOffset + 26);
    const localExtra = u16(localOffset + 28);
    const dataStart = localOffset + 30 + localName + localExtra;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    const data = await inflateEntry(method, raw);
    if (data.length > MAX_ENTRY_BYTES) {
      throw new Error(`“${name}” is too big when unpacked.`);
    }
    files.set(name, data);
  }

  return files;
}

async function zipToHtml(file) {
  const files = await readZip(file);
  const indexKey = [...files.keys()]
    .filter((path) => /(^|\/)index\.html?$/i.test(path))
    .sort((a, b) => a.length - b.length)[0];

  if (!indexKey) {
    throw new Error('That ZIP has no index.html. Put the game’s index.html at the top of the ZIP, or inside one folder.');
  }

  let html = textDecoder.decode(files.get(indexKey));

  html = await replaceAsync(html, /<link\b[^>]*>/gi, async (tag) => {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = attrValue(tag, 'href');
    if (!href || /^(data:|https?:|\/\/)/i.test(href)) return tag;
    const asset = files.get(resolvePath(indexKey, href));
    if (!asset) return tag;
    let css = textDecoder.decode(asset);
    css = inlineCssUrls(css, resolvePath(indexKey, href), files);
    return `<style>\n${css}\n</style>`;
  });

  html = await replaceAsync(html, /<script\b([^>]*?)\bsrc\s*=\s*("([^"]*)"|'([^']*)')([^>]*)>\s*<\/script>/gi, async (tag, _before, _attr, dq, sq, _after) => {
    const src = dq ?? sq;
    if (!src || /^(data:|https?:|\/\/)/i.test(src)) return tag;
    const path = resolvePath(indexKey, src);
    const asset = files.get(path);
    if (!asset) return tag;
    const code = textDecoder.decode(asset).replace(/<\/script/gi, '<\\/script');
    return `<script${_before}${_after}>\n${code}\n</script>`;
  });

  html = html.replace(/\b(src|poster|href)\s*=\s*("([^"]*)"|'([^']*)')/gi, (whole, attr, _q, dq, sq) => {
    const url = dq ?? sq;
    if (!url || /^(data:|https?:|blob:|mailto:|tel:|#|\/\/|javascript:)/i.test(url)) return whole;
    const path = resolvePath(indexKey, url);
    const asset = files.get(path);
    if (!asset || /\.html?$/i.test(path)) return whole;
    return `${attr}="${toDataUrl(path, asset)}"`;
  });

  const missingScripts = [...html.matchAll(/<script\b[^>]*\bsrc\s*=\s*("([^"]*)"|'([^']*)')[^>]*>/gi)]
    .map((match) => match[2] ?? match[3])
    .filter((src) => src && !/^(data:|https?:|\/\/)/i.test(src));
  if (missingScripts.length) {
    throw new Error(`The ZIP is missing a script the game needs: ${missingScripts[0]}.`);
  }

  if (!/<\s*script\b/i.test(html)) {
    throw new Error('That game has no running script after unpacking.');
  }

  return html;
}

async function handleFile(file) {
  try {
    let html = '';
    let label = file.name.replace(/\.(html?|zip)$/i, '').trim();
    if (!label) label = 'My game';

    if (/\.html?$/i.test(file.name)) {
      if (file.size > MAX_HTML_BYTES) {
        throw new Error(`That file is ${mb(file.size)}. A single .html game must be under 2 MB.`);
      }
      html = await file.text();
      html = validateHtml(html);
    } else if (/\.zip$/i.test(file.name)) {
      if (file.size > MAX_ZIP_BYTES) {
        throw new Error(`That ZIP is ${mb(file.size)}. The limit is 15 MB.`);
      }
      html = await zipToHtml(file);
      html = validateHtml(html);
      if (textEncoder.encode(html).length > MAX_FINAL_BYTES) {
        throw new Error('That game is too big after its files are packed in. Keep it under 5 MB.');
      }
    } else {
      throw new Error('Choose an .html file, or a .zip that holds index.html and its assets.');
    }

    const record = {
      id: newId(),
      name: label.slice(0, 40),
      html,
      size: textEncoder.encode(html).length,
      createdAt: Date.now(),
    };

    await dbPut(record);
    state.uploads.push(record);
    addUploadToFeed(record, true);
    toast(`Added “${record.name}”.`);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The file could not be read.';
    showSheet({
      title: 'That game will not run',
      text: message,
      actions: [{ label: 'OK', primary: true, value: 'ok' }],
    });
  }
}

addBtn.addEventListener('click', () => fileInput.click());
fileInput.addEventListener('change', () => {
  const file = fileInput.files && fileInput.files[0];
  fileInput.value = '';
  if (file) handleFile(file);
});

/* ---------------- Sound buttons, keys, visibility ---------------- */

soundBtn.addEventListener('click', toggleSound);
playerSoundBtn.addEventListener('click', toggleSound);

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (sheetOpen) closeSheet(null);
  else if (state.playerOpen) closePlayer();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (state.playerOpen) playerInstance?.pause();
    else if (state.active?.kind === 'builtin') state.active.instance?.pause();
  } else {
    if (state.playerOpen) playerInstance?.resume();
    else if (state.active?.kind === 'builtin' && !state.reduceMotion) state.active.instance?.resume();
  }
});

/* ---------------- Service worker ---------------- */

async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.register('./sw.js');
    const offerUpdate = (worker) => {
      if (!worker) return;
      toast('A new version of Scrollcade is ready.', {
        label: 'Reload',
        onClick: () => {
          pendingReload = true;
          worker.postMessage({ type: 'SKIP_WAITING' });
        },
      });
    };

    if (registration.waiting) offerUpdate(registration.waiting);

    registration.addEventListener('updatefound', () => {
      const worker = registration.installing;
      if (!worker) return;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
      });
    });

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (pendingReload) window.location.reload();
    });
  } catch (error) {
    console.warn('Service worker registration failed:', error);
  }
}

/* ---------------- Start ---------------- */

async function init() {
  applySound();
  buildFeed();
  activate(state.cards[0]);
  registerServiceWorker();

  try {
    const uploads = await dbAll();
    uploads.sort((a, b) => a.createdAt - b.createdAt);
    state.uploads = uploads;
    for (const upload of uploads) addUploadToFeed(upload, false);
  } catch {
    toast('Local storage is blocked, so uploaded games cannot be saved.');
  }
}

init();
