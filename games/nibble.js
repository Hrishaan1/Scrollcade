// Nibble — a snake-like. Swipe to turn, eat the dots, do not bite yourself.
import { createSurface, createLoop, attachSwipe, rr, sfx } from './engine.js';

export default {
  id: 'nibble',
  title: 'Nibble',
  howto: 'Swipe to turn. Eat the dot. Avoid your tail.',
  accent: '#9fe8c0',
  create(canvas, api = {}) {
    const surface = createSurface(canvas);
    const ctx = surface.ctx;

    const STEP_START = 0.15;
    const STEP_MIN = 0.08;
    let mode = 'attract';
    let cols = 15;
    let rows = 20;
    let cell = 20;
    let ox = 0;
    let oy = 0;
    let snake = [];
    let dir = { x: 1, y: 0 };
    let queue = [];
    let food = { x: 8, y: 8 };
    let score = 0;
    let stepEvery = STEP_START;
    let acc = 0;
    let dead = false;
    let resetIn = 0;
    let pulse = 0;

    function report() { api.onScore?.(score); }

    function placeFood() {
      let tries = 0;
      do {
        food = { x: (Math.random() * cols) | 0, y: (Math.random() * rows) | 0 };
        tries += 1;
      } while (tries < 300 && snake.some((s) => s.x === food.x && s.y === food.y));
    }

    function layout() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      cell = Math.max(10, Math.floor(Math.min((w - 28) / 15, (h - 170) / 22)));
      cols = Math.max(8, Math.floor((w - 24) / cell));
      rows = Math.max(8, Math.floor((h - 170) / cell));
      ox = (w - cols * cell) / 2;
      oy = 92 + (h - 170 - rows * cell) / 2;
      reset();
    }

    function reset() {
      const midY = Math.max(2, Math.floor(rows / 2));
      const midX = Math.max(3, Math.floor(cols / 2) - 1);
      snake = [
        { x: midX, y: midY },
        { x: midX - 1, y: midY },
        { x: midX - 2, y: midY },
      ];
      dir = { x: 1, y: 0 };
      queue = [];
      score = 0;
      stepEvery = STEP_START;
      acc = 0;
      dead = false;
      resetIn = 0;
      placeFood();
      report();
    }

    function safe(x, y, ignoreTail) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) return false;
      const limit = snake.length - (ignoreTail ? 1 : 0);
      for (let i = 0; i < limit; i += 1) {
        if (snake[i].x === x && snake[i].y === y) return false;
      }
      return true;
    }

    function autoTurn() {
      const head = snake[0];
      const options = [
        { x: 1, y: 0 },
        { x: -1, y: 0 },
        { x: 0, y: 1 },
        { x: 0, y: -1 },
      ].filter((d) => !(d.x === -dir.x && d.y === -dir.y));

      let best = null;
      let bestScore = Infinity;
      for (const d of options) {
        const nx = head.x + d.x;
        const ny = head.y + d.y;
        if (!safe(nx, ny, true)) continue;
        const distance = Math.abs(nx - food.x) + Math.abs(ny - food.y);
        if (distance < bestScore) {
          bestScore = distance;
          best = d;
        }
      }
      if (best) dir = best;
    }

    function tick() {
      if (queue.length) {
        const next = queue.shift();
        if (!(next.x === -dir.x && next.y === -dir.y)) dir = next;
      } else if (mode === 'attract') {
        autoTurn();
      }

      const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };
      if (!safe(head.x, head.y, false)) {
        if (mode === 'attract') {
          dead = true;
          resetIn = 0.9;
          return;
        }
        dead = true;
        sfx.tone(180, { dur: 0.22, type: 'sawtooth', vol: 0.04, slide: -90 });
        return;
      }

      const ate = head.x === food.x && head.y === food.y;
      snake.unshift(head);
      if (ate) {
        score += 10;
        stepEvery = Math.max(STEP_MIN, stepEvery - 0.004);
        placeFood();
        report();
        if (mode === 'play') sfx.tone(520, { dur: 0.07, type: 'triangle', vol: 0.04, slide: 160 });
      } else {
        snake.pop();
      }
    }

    function draw() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      ctx.fillStyle = '#0b1210';
      ctx.fillRect(0, 0, w, h);

      // playing field
      ctx.fillStyle = 'rgba(255,255,255,0.038)';
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < cols; x += 1) {
          ctx.fillRect(ox + x * cell + cell / 2 - 1, oy + y * cell + cell / 2 - 1, 2, 2);
        }
      }

      // food
      const fx = ox + food.x * cell + cell / 2;
      const fy = oy + food.y * cell + cell / 2;
      const glow = 0.65 + Math.sin(pulse * 3) * 0.12;
      ctx.fillStyle = `rgba(243, 197, 140, ${0.14 * glow})`;
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3c58c';
      ctx.beginPath();
      ctx.arc(fx, fy, cell * 0.26, 0, Math.PI * 2);
      ctx.fill();

      // snake
      for (let i = snake.length - 1; i >= 0; i -= 1) {
        const seg = snake[i];
        const t = i / Math.max(1, snake.length - 1);
        const size = cell - Math.max(2, cell * 0.14);
        ctx.fillStyle = i === 0 ? '#a7edc4' : `rgba(127, 206, 165, ${0.9 - t * 0.45})`;
        rr(ctx, ox + seg.x * cell + (cell - size) / 2, oy + seg.y * cell + (cell - size) / 2, size, size, cell * 0.32);
        ctx.fill();
      }

      // eyes
      const head = snake[0];
      if (head) {
        const hx = ox + head.x * cell + cell / 2;
        const hy = oy + head.y * cell + cell / 2;
        const ex = dir.y !== 0 ? cell * 0.2 : dir.x * cell * 0.13;
        const ey = dir.x !== 0 ? cell * 0.2 : dir.y * cell * 0.13;
        ctx.fillStyle = '#0b1210';
        ctx.beginPath();
        ctx.arc(hx + ex + (dir.x === 0 ? -cell * 0.04 : 0), hy + ey - (dir.x === 0 ? cell * 0.02 : 0), Math.max(1.2, cell * 0.075), 0, Math.PI * 2);
        ctx.arc(hx + ex + (dir.x === 0 ? cell * 0.04 : 0), hy + ey + (dir.x === 0 ? cell * 0.02 : 0), Math.max(1.2, cell * 0.075), 0, Math.PI * 2);
        ctx.fill();
      }

      if (dead && mode === 'play') {
        ctx.fillStyle = 'rgba(8, 12, 10, 0.7)';
        ctx.fillRect(0, h / 2 - 64, w, 128);
        ctx.fillStyle = '#e9edf5';
        ctx.textAlign = 'center';
        ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Game over', w / 2, h / 2 - 8);
        ctx.fillStyle = 'rgba(233,237,245,0.62)';
        ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Tap to try again', w / 2, h / 2 + 24);
      }
    }

    const loop = createLoop((dt) => {
      pulse += dt;
      if (!dead) {
        acc += dt;
        while (acc >= stepEvery) {
          acc -= stepEvery;
          tick();
          if (dead) break;
        }
      } else if (mode === 'attract') {
        resetIn -= dt;
        if (resetIn <= 0) reset();
      }
      draw();
    });

    const detach = attachSwipe(canvas, (d) => {
      if (mode !== 'play' || dead) return;
      const last = queue.length ? queue[queue.length - 1] : dir;
      if (d.x === -last.x && d.y === -last.y) return;
      if (d.x === last.x && d.y === last.y) return;
      if (queue.length < 2) queue.push(d);
    }, () => {
      if (mode !== 'play') return;
      if (dead) reset();
    });

    surface.onResize = layout;
    layout();
    loop.start();

    return {
      setMode(next) {
        mode = next;
        if (mode === 'attract' && dead) reset();
      },
      pause() { loop.stop(); },
      resume() { loop.start(); },
      destroy() {
        loop.stop();
        detach();
        surface.destroy();
      },
    };
  },
};
