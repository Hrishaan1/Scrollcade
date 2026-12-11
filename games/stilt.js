// Stilt — a one-input stacking runner. Tap to add a block under you.
import { createSurface, createLoop, attachTap, rr, sfx } from './engine.js';

export default {
  id: 'stilt',
  title: 'Stilt',
  howto: 'Tap to stack a block. Clear what comes.',
  accent: '#e3b7a0',
  create(canvas, api = {}) {
    const surface = createSurface(canvas);
    const ctx = surface.ctx;

    const MAX_BLOCKS = 4;
    const ACCENT = '#e3b7a0';

    let mode = 'attract';
    let ground = 0;
    let blockH = 26;
    let blockW = 48;
    let playerX = 0;
    let playerW = 22;
    let playerH = 34;
    let feet = 0;
    let vy = 0;
    let stack = [];
    let obstacles = [];
    let debris = [];
    let score = 0;
    let cleared = 0;
    let distance = 0;
    let speed = 320;
    let spawnIn = 1.5;
    let dead = false;
    let resetIn = 0;
    let tapGap = 0;
    let runPhase = 0;
    let lastScore = 0;

    function report() { api.onScore?.(score); }

    function layout() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      ground = h * 0.8;
      blockH = Math.max(16, Math.min(h * 0.052, 34));
      blockW = Math.max(38, Math.min(w * 0.12, 62));
      playerW = Math.max(16, Math.min(w * 0.052, 26));
      playerH = playerW * 1.55;
      playerX = w * 0.32;
      reset();
    }

    function reset() {
      const w = surface.w;
      if (!w) return;
      stack = [];
      obstacles = [];
      debris = [];
      feet = ground;
      vy = 0;
      score = 0;
      cleared = 0;
      distance = 0;
      speed = Math.max(260, w * 0.62);
      spawnIn = 1.5;
      dead = false;
      resetIn = 0;
      tapGap = 0;
      runPhase = 0;
      lastScore = 0;
      report();
    }

    function supportY() {
      return stack.length ? stack[stack.length - 1].y : ground;
    }

    function addBlock() {
      if (dead || stack.length >= MAX_BLOCKS) return;
      const index = stack.length;
      stack.push({ y: ground - (index + 1) * blockH, vy: 0, pop: 1 });
      if (mode === 'play') sfx.tone(330 + index * 42, { dur: 0.05, type: 'triangle', vol: 0.03, slide: 70 });
    }

    function tap() {
      if (tapGap > 0) return;
      tapGap = 0.07;
      if (dead) {
        if (mode === 'play') reset();
        return;
      }
      addBlock();
    }

    function spawnObstacle() {
      const w = surface.w;
      const tall = Math.random() < 0.32;
      obstacles.push({
        x: w + 24,
        w: Math.max(16, w * 0.045),
        h: blockH * (tall ? 2 : 1),
        spent: false,
        scored: false,
      });
    }

    function knockBlock(obstacle) {
      obstacle.spent = true;
      if (!stack.length) return;
      const block = stack.shift();
      debris.push({
        x: playerX - blockW / 2,
        y: block.y,
        w: blockW,
        h: blockH - 2,
        vx: -Math.max(200, speed * 1.05),
        vy: -surface.h * 0.28,
        rot: 0,
        vrot: (Math.random() < 0.5 ? -1 : 1) * 5,
        life: 0.95,
      });
      if (mode === 'play') sfx.tone(210, { dur: 0.14, type: 'sawtooth', vol: 0.035, slide: -100 });
    }

    function die() {
      if (dead) return;
      dead = true;
      lastScore = score;
      resetIn = mode === 'attract' ? 1.0 : 1.6;
      if (mode === 'play') sfx.tone(130, { dur: 0.24, type: 'sawtooth', vol: 0.04, slide: -50 });
    }

    function updateBlocks(dt) {
      const g = surface.h * 3.4;
      for (let i = 0; i < stack.length; i += 1) {
        const b = stack[i];
        b.pop = Math.max(0, b.pop - dt * 5);
        const target = ground - (i + 1) * blockH;
        if (b.y < target - 0.4) {
          b.vy += g * dt;
          b.y = Math.min(target, b.y + b.vy * dt);
          if (b.y >= target) b.vy = 0;
        } else {
          b.y = target;
          b.vy = 0;
        }
      }

      const support = supportY();
      vy += g * dt;
      feet += vy * dt;
      if (feet > support) {
        feet = support;
        vy = 0;
      }
    }

    function updateDebris(dt) {
      const g = surface.h * 2;
      for (const d of debris) {
        d.x += d.vx * dt;
        d.y += d.vy * dt;
        d.vy += g * dt;
        d.rot += d.vrot * dt;
        d.life -= dt;
      }
      debris = debris.filter((d) => d.life > 0 && d.x + d.w > -80);
    }

    function step(dt) {
      const h = surface.h;
      if (!surface.w || !h) return;
      tapGap = Math.max(0, tapGap - dt);
      updateBlocks(dt);
      updateDebris(dt);

      if (dead) {
        if (mode === 'attract') {
          resetIn -= dt;
          if (resetIn <= 0) reset();
        }
        return;
      }

      speed = Math.min(surface.w * 1.3, speed + dt * 11);
      distance += speed * dt;
      const nextScore = Math.floor(distance / 16) + cleared * 12;
      if (nextScore !== score) {
        score = nextScore;
        report();
      }

      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawnObstacle();
        spawnIn = Math.max(0.6, (250 + Math.random() * 220) / speed);
      }

      const towerLeft = playerX - blockW / 2;
      const towerRight = playerX + blockW / 2;

      for (const o of obstacles) o.x -= speed * dt;

      for (const o of obstacles) {
        if (!o.spent && o.x < towerRight && o.x + o.w > towerLeft) knockBlock(o);
        if (!o.scored && o.x + o.w < towerLeft) {
          o.scored = true;
          cleared += 1;
        }
      }
      obstacles = obstacles.filter((o) => o.x + o.w > -30);

      // The player touches an obstacle when the feet are inside its span.
      const left = playerX - playerW / 2 + 2;
      const right = playerX + playerW / 2 - 2;
      for (const o of obstacles) {
        const top = ground - o.h;
        if (right > o.x && left < o.x + o.w && feet > top + 3) {
          die();
          break;
        }
      }

      // Build ahead of the hit: the demo taps early, then tops up.
      if (mode === 'attract' && !dead) {
        let next = null;
        for (const o of obstacles) {
          if (o.x + o.w > playerX && (!next || o.x < next.x)) next = o;
        }
        const gapTime = next ? Math.max(0, (next.x - playerX) / speed) : 99;
        const want = gapTime < 1.05 ? 3 : 2;
        if (tapGap <= 0 && stack.length < want && (gapTime < 1.05 || stack.length < 2)) addBlock();
      }

      runPhase += dt * (feet < supportY() - 0.5 ? 3 : speed * 0.03);
    }

    function draw() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0b0f16');
      sky.addColorStop(0.65, '#101722');
      sky.addColorStop(1, '#0a0d13');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // dust
      ctx.fillStyle = 'rgba(233,237,245,0.14)';
      for (let i = 0; i < 20; i += 1) {
        const x = ((i * 113 + distance * 0.04) % (w + 40)) - 20;
        const y = (i * 79) % (ground * 0.6) + h * 0.05;
        ctx.fillRect(x, y, 1.6, 1.6);
      }

      // far pillars
      const shift = (distance * 0.15) % (w + 120);
      ctx.fillStyle = 'rgba(35, 46, 62, 0.55)';
      for (let i = -1; i < 6; i += 1) {
        const bw = w * 0.05;
        const bh = h * (0.1 + ((i + 2) % 3) * 0.04);
        const bx = i * (w * 0.22 + 20) - shift;
        rr(ctx, bx, ground - bh, bw, bh + 2, 3);
        ctx.fill();
      }

      // ground
      ctx.fillStyle = '#121923';
      ctx.fillRect(0, ground, w, h - ground);
      ctx.fillStyle = '#1d2a37';
      ctx.fillRect(0, ground, w, 2);

      ctx.fillStyle = 'rgba(233,237,245,0.1)';
      const dashGap = 58;
      const dashShift = distance % dashGap;
      for (let x = -dashShift; x < w; x += dashGap) {
        rr(ctx, x, ground + 20, 20, 2.4, 1.2);
        ctx.fill();
      }

      // obstacles
      for (const o of obstacles) {
        const top = ground - o.h;
        ctx.fillStyle = o.spent ? 'rgba(150, 104, 94, 0.55)' : '#b07a6c';
        rr(ctx, o.x, top, o.w, o.h, 5);
        ctx.fill();
        ctx.fillStyle = o.spent ? 'rgba(233,237,245,0.12)' : 'rgba(233,237,245,0.28)';
        rr(ctx, o.x + 3, top + 4, Math.max(2, o.w - 6), 3, 1.5);
        ctx.fill();
      }

      // the stack under the player
      const towerLeft = playerX - blockW / 2;
      for (let i = 0; i < stack.length; i += 1) {
        const b = stack[i];
        const lift = b.pop * 1.6;
        const y = b.y - lift;
        ctx.fillStyle = '#1b2331';
        rr(ctx, towerLeft, y, blockW, blockH - 2, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(227, 183, 160, 0.2)';
        ctx.lineWidth = 1;
        rr(ctx, towerLeft + 0.5, y + 0.5, blockW - 1, blockH - 3, 4);
        ctx.stroke();
        ctx.fillStyle = 'rgba(227, 183, 160, 0.5)';
        rr(ctx, towerLeft + 4, y + 4, blockW - 8, 2, 1);
        ctx.fill();
      }

      // knocked blocks, dragged away with the obstacle
      for (const d of debris) {
        ctx.save();
        ctx.globalAlpha = Math.max(0, Math.min(1, d.life * 1.6));
        ctx.translate(d.x + d.w / 2, d.y + d.h / 2);
        ctx.rotate(d.rot);
        ctx.fillStyle = '#222c3c';
        rr(ctx, -d.w / 2, -d.h / 2, d.w, d.h, 4);
        ctx.fill();
        ctx.strokeStyle = 'rgba(227, 183, 160, 0.3)';
        ctx.lineWidth = 1;
        rr(ctx, -d.w / 2 + 0.5, -d.h / 2 + 0.5, d.w - 1, d.h - 1, 4);
        ctx.stroke();
        ctx.restore();
      }

      // player
      const support = supportY();
      const airborne = feet < support - 0.5;
      const bob = airborne ? 0 : Math.sin(runPhase) * 1.3;
      const px = playerX - playerW / 2;
      const py = feet - playerH + bob;

      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(playerX, support + 1, playerW * 0.6, 3, 0, 0, Math.PI * 2);
      ctx.fill();

      const body = ctx.createLinearGradient(px, py, px, py + playerH);
      body.addColorStop(0, '#e9edf5');
      body.addColorStop(1, '#b9c2d2');
      ctx.fillStyle = body;
      rr(ctx, px, py, playerW, playerH * 0.78, playerW * 0.32);
      ctx.fill();

      ctx.fillStyle = ACCENT;
      ctx.beginPath();
      ctx.arc(playerX, py + playerW * 0.3, playerW * 0.36, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0d1117';
      ctx.beginPath();
      ctx.arc(playerX + playerW * 0.16, py + playerW * 0.28, Math.max(1.2, playerW * 0.07), 0, Math.PI * 2);
      ctx.fill();

      const legSwing = airborne ? 3 : Math.sin(runPhase) * 4.5;
      ctx.fillStyle = '#e9edf5';
      rr(ctx, px + playerW * 0.24, py + playerH * 0.7, 3, playerH * 0.32, 1.4);
      rr(ctx, px + playerW * 0.58 + legSwing * 0.22, py + playerH * 0.7, 3, playerH * 0.32, 1.4);
      ctx.fill();

      if (dead && mode === 'play') {
        ctx.fillStyle = 'rgba(8, 11, 17, 0.72)';
        ctx.fillRect(0, h / 2 - 64, w, 128);
        ctx.fillStyle = '#e9edf5';
        ctx.textAlign = 'center';
        ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Fell', w / 2, h / 2 - 10);
        ctx.fillStyle = 'rgba(233,237,245,0.62)';
        ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(`Score ${lastScore} · Tap to retry`, w / 2, h / 2 + 22);
      }
    }

    const loop = createLoop((dt) => {
      step(dt);
      draw();
    });

    const detach = attachTap(canvas, () => {
      if (mode !== 'play') return;
      tap();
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
