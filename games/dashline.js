// Dashline — a one-input endless runner. Tap to jump.
import { createSurface, createLoop, attachTap, rr, sfx } from './engine.js';

export default {
  id: 'dashline',
  title: 'Dashline',
  howto: 'Tap to jump. Clear the posts.',
  accent: '#c7b8f0',
  create(canvas, api = {}) {
    const surface = createSurface(canvas);
    const ctx = surface.ctx;

    let mode = 'attract';
    let ground = 0;
    let player = { x: 0, y: 0, vy: 0, w: 24, h: 32 };
    let posts = [];
    let score = 0;
    let distance = 0;
    let speed = 320;
    let spawnIn = 1.4;
    let dead = false;
    let resetIn = 0;
    let runPhase = 0;
    let lastScore = 0;

    function report() { api.onScore?.(score); }

    function layout() {
      reset();
    }

    function reset() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      ground = h * 0.78;
      player.w = Math.max(19, w * 0.062);
      player.h = player.w * 1.35;
      player.x = w * 0.25;
      player.y = ground;
      player.vy = 0;
      posts = [];
      score = 0;
      distance = 0;
      speed = Math.max(280, w * 0.72);
      spawnIn = 1.5;
      dead = false;
      resetIn = 0;
      lastScore = 0;
      report();
    }

    function jump() {
      if (dead) {
        reset();
        return;
      }
      if (player.y < ground - 0.5) return;
      player.vy = -surface.h * 1.02;
      if (mode === 'play') sfx.tone(520, { dur: 0.06, type: 'triangle', vol: 0.03, slide: 140 });
    }

    function spawnPost() {
      const w = surface.w;
      const tall = Math.random() < 0.35;
      const height = tall ? Math.max(46, w * 0.14) : Math.max(28, w * 0.085);
      const width = Math.max(15, w * 0.042);
      posts.push({ x: w + 30, w: width, h: height });
    }

    function step(dt) {
      const h = surface.h;
      if (!surface.w || !h) return;

      if (dead) {
        if (mode === 'attract') {
          resetIn -= dt;
          if (resetIn <= 0) reset();
        }
        return;
      }

      speed = Math.min(surface.w * 1.15, speed + dt * 16);
      distance += speed * dt;
      const nextScore = Math.floor(distance / 14);
      if (nextScore !== score) {
        score = nextScore;
        report();
      }

      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawnPost();
        spawnIn = (230 + Math.random() * 210) / speed;
      }

      for (const p of posts) p.x -= speed * dt;
      posts = posts.filter((p) => p.x + p.w > -10);

      player.vy += h * 3.5 * dt;
      player.y += player.vy * dt;
      if (player.y > ground) {
        player.y = ground;
        player.vy = 0;
      }
      runPhase += dt * (player.y >= ground ? speed * 0.035 : 2);

      if (mode === 'attract' && player.y >= ground) {
        const next = posts.find((p) => p.x + p.w > player.x - player.w / 2);
        if (next) {
          const gap = next.x - (player.x + player.w / 2);
          const lead = speed * 0.34 + 20;
          if (gap < lead && gap > 0) jump();
        }
      }

      // collision
      const px = player.x - player.w / 2 + 3;
      const pw = player.w - 6;
      const py = player.y - player.h;
      for (const p of posts) {
        if (px + pw > p.x && px < p.x + p.w && py + player.h > ground - p.h) {
          dead = true;
          resetIn = mode === 'attract' ? 0.9 : 1.4;
          lastScore = score;
          if (mode === 'play') sfx.tone(140, { dur: 0.2, type: 'sawtooth', vol: 0.04, slide: -60 });
          break;
        }
      }
    }

    function draw() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0c1019');
      sky.addColorStop(0.7, '#111722');
      sky.addColorStop(1, '#0a0d13');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // stars / dust
      ctx.fillStyle = 'rgba(233,237,245,0.16)';
      for (let i = 0; i < 22; i += 1) {
        const x = ((i * 97 + distance * 0.05) % (w + 30)) - 15;
        const y = (i * 61) % (ground * 0.62) + h * 0.06;
        ctx.fillRect(x, y, 1.7, 1.7);
      }

      // distant skyline
      const shift = (distance * 0.18) % (w + 80);
      ctx.fillStyle = 'rgba(38, 50, 66, 0.5)';
      for (let i = -1; i < 7; i += 1) {
        const bw = w * 0.13;
        const bh = h * (0.07 + ((i + 3) % 4) * 0.025);
        const bx = i * (bw + 14) - shift;
        rr(ctx, bx, ground - bh - 12, bw, bh + 12, 4);
        ctx.fill();
      }

      // ground
      ctx.fillStyle = '#121923';
      ctx.fillRect(0, ground, w, h - ground);
      ctx.fillStyle = '#1d2a37';
      ctx.fillRect(0, ground, w, 2);

      // moving dashes
      ctx.fillStyle = 'rgba(233,237,245,0.12)';
      const dashGap = 64;
      const dashShift = distance % dashGap;
      for (let x = -dashShift; x < w; x += dashGap) {
        rr(ctx, x, ground + 18, 24, 2.5, 1.2);
        ctx.fill();
      }

      // posts
      for (const p of posts) {
        ctx.fillStyle = '#c7b8f0';
        ctx.globalAlpha = 0.9;
        rr(ctx, p.x, ground - p.h, p.w, p.h, 5);
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        rr(ctx, p.x + 3, ground - p.h + 3, Math.max(2, p.w - 6), 3, 1.5);
        ctx.fill();
      }

      // player
      const airborne = player.y < ground - 0.5;
      const bob = airborne ? 0 : Math.sin(runPhase) * 1.4;
      const px = player.x - player.w / 2;
      const py = player.y - player.h + bob;

      ctx.fillStyle = 'rgba(199, 184, 240, 0.14)';
      ctx.beginPath();
      ctx.ellipse(player.x, ground + 2, player.w * 0.75, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // legs
      ctx.fillStyle = '#e9edf5';
      const legSwing = airborne ? 3 : Math.sin(runPhase) * 5;
      rr(ctx, px + player.w * 0.24, ground - Math.max(4, player.h * 0.18), 3.2, Math.max(4, player.h * 0.18) - (airborne ? 2 : 0), 1.4);
      rr(ctx, px + player.w * 0.62 + legSwing * 0.2, ground - Math.max(4, player.h * 0.18), 3.2, Math.max(4, player.h * 0.18), 1.4);
      ctx.fill();

      const body = ctx.createLinearGradient(px, py, px, py + player.h);
      body.addColorStop(0, '#d9cdf7');
      body.addColorStop(1, '#a795d8');
      ctx.fillStyle = body;
      rr(ctx, px, py, player.w, player.h * 0.82, player.w * 0.3);
      ctx.fill();

      ctx.fillStyle = '#0d1117';
      ctx.beginPath();
      ctx.arc(px + player.w * 0.68, py + player.h * 0.3, Math.max(1.4, player.w * 0.08), 0, Math.PI * 2);
      ctx.fill();

      if (dead && mode === 'play') {
        ctx.fillStyle = 'rgba(8, 11, 17, 0.72)';
        ctx.fillRect(0, h / 2 - 64, w, 128);
        ctx.fillStyle = '#e9edf5';
        ctx.textAlign = 'center';
        ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Tripped', w / 2, h / 2 - 10);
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
      if (dead) reset();
      else jump();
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
