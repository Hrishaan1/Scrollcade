// Flit — a flappy-like. Tap to flap through the gaps.
import { createSurface, createLoop, attachTap, rr, sfx } from './engine.js';

export default {
  id: 'flit',
  title: 'Flit',
  howto: 'Tap to flap. Slip through the gaps.',
  accent: '#f3c58c',
  create(canvas, api = {}) {
    const surface = createSurface(canvas);
    const ctx = surface.ctx;

    let mode = 'attract';
    let bird = { x: 0, y: 0, vy: 0, r: 10, rot: 0 };
    let pipes = [];
    let score = 0;
    let dead = false;
    let ready = false;
    let resetIn = 0;
    let spawnIn = 0;
    let world = 0;
    let flapCooldown = 0;

    function report() { api.onScore?.(score); }

    function layout() {
      reset();
    }

    function reset() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      bird = { x: w * 0.3, y: h * 0.4, vy: 0, r: Math.max(9, w * 0.034), rot: 0 };
      pipes = [];
      score = 0;
      dead = false;
      ready = mode === 'play';
      resetIn = 0;
      spawnIn = 0.7;
      report();
    }

    function spawn() {
      const w = surface.w;
      const h = surface.h;
      const gap = Math.max(112, h * 0.27);
      const margin = Math.max(56, h * 0.08);
      const center = margin + gap / 2 + Math.random() * (h * 0.82 - margin * 1.5 - gap);
      pipes.push({
        x: w + 10,
        w: Math.max(52, w * 0.15),
        gapY: center,
        gap,
        scored: false,
      });
    }

    function die() {
      if (dead) return;
      dead = true;
      resetIn = 1.2;
      if (mode === 'play') sfx.tone(160, { dur: 0.18, type: 'sawtooth', vol: 0.04, slide: -70 });
    }

    function flap() {
      if (dead) {
        reset();
        return;
      }
      if (ready) {
        ready = false;
        spawnIn = 1.1;
      }
      bird.vy = -surface.h * 0.78;
      if (mode === 'play') sfx.tone(640, { dur: 0.05, type: 'triangle', vol: 0.03, slide: 120 });
    }

    function step(dt) {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      if (dead) {
        if (mode === 'attract') {
          resetIn -= dt;
          if (resetIn <= 0) reset();
        }
        // let the bird fall a little for feedback
        bird.vy += h * 2.6 * dt;
        bird.y = Math.min(h * 0.82 - bird.r, bird.y + bird.vy * dt);
        return;
      }

      if (ready) {
        bird.y = h * 0.42 + Math.sin(performance.now() / 320) * 6;
        bird.vy = 0;
        return;
      }

      const speed = w * 0.46;
      world += speed * dt;

      spawnIn -= dt;
      if (spawnIn <= 0) {
        spawn();
        spawnIn = Math.max(1.15, 1.65 - (w > 500 ? 0 : 0.15));
      }

      for (const p of pipes) p.x -= speed * dt;
      pipes = pipes.filter((p) => p.x + p.w > -20);

      bird.vy += h * 2.9 * dt;
      bird.y += bird.vy * dt;
      bird.rot = Math.max(-0.5, Math.min(1.1, bird.vy / (h * 0.9)));

      flapCooldown -= dt;

      if (mode === 'attract') {
        const next = pipes.find((p) => p.x + p.w > bird.x - bird.r);
        const target = next ? next.gapY + next.gap * 0.12 : h * 0.4;
        if (flapCooldown <= 0 && (bird.y > target + bird.r * 1.4 || bird.y > h * 0.55)) {
          flap();
          flapCooldown = 0.14;
        }
      }

      if (bird.y + bird.r >= h * 0.82) {
        bird.y = h * 0.82 - bird.r;
        die();
      }
      if (bird.y - bird.r < 0) {
        bird.y = bird.r;
        bird.vy = Math.max(0, bird.vy);
      }

      for (const p of pipes) {
        if (!p.scored && p.x + p.w < bird.x - bird.r) {
          p.scored = true;
          score += 1;
          report();
          if (mode === 'play') sfx.tone(760, { dur: 0.06, type: 'square', vol: 0.025 });
        }
        const insideX = bird.x + bird.r > p.x && bird.x - bird.r < p.x + p.w;
        if (insideX) {
          const top = p.gapY - p.gap / 2;
          const bottom = p.gapY + p.gap / 2;
          if (bird.y - bird.r * 0.8 < top || bird.y + bird.r * 0.8 > bottom) die();
        }
      }
    }

    function drawPipe(p, h) {
      const top = p.gapY - p.gap / 2;
      const bottom = p.gapY + p.gap / 2;
      const lip = Math.min(16, p.w * 0.24);
      const fill = '#2d4a49';
      const edge = 'rgba(159, 232, 192, 0.16)';
      ctx.fillStyle = fill;
      rr(ctx, p.x, 0, p.w, top - lip, 6); ctx.fill();
      rr(ctx, p.x - 4, top - lip, p.w + 8, lip, 6); ctx.fill();
      ctx.fillStyle = edge;
      rr(ctx, p.x - 4, top - 6, p.w + 8, 5, 2.5); ctx.fill();
      ctx.fillStyle = fill;
      rr(ctx, p.x, bottom + lip, p.w, h - bottom - lip, 6); ctx.fill();
      rr(ctx, p.x - 4, bottom, p.w + 8, lip, 6); ctx.fill();
      ctx.fillStyle = edge;
      rr(ctx, p.x - 4, bottom + 1, p.w + 8, 5, 2.5); ctx.fill();
    }

    function draw() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0d1520');
      sky.addColorStop(0.65, '#101a24');
      sky.addColorStop(1, '#0b1118');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // distant hills
      for (let layer = 0; layer < 2; layer += 1) {
        const base = h * (0.66 + layer * 0.05);
        const amp = h * (0.05 + layer * 0.015);
        ctx.fillStyle = layer === 0 ? 'rgba(40, 62, 68, 0.35)' : 'rgba(52, 80, 84, 0.28)';
        ctx.beginPath();
        ctx.moveTo(0, h);
        const shift = (world * (0.06 + layer * 0.05)) % (w * 0.6);
        for (let x = -w * 0.6; x < w * 1.1; x += 12) {
          const y = base - Math.sin((x + shift) * 0.011 + layer) * amp - Math.sin((x + shift) * 0.027) * amp * 0.35;
          ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fill();
      }

      // ground
      ctx.fillStyle = '#0a0f14';
      ctx.fillRect(0, h * 0.82, w, h * 0.18);

      for (const p of pipes) drawPipe(p, h);

      // bird
      ctx.save();
      ctx.translate(bird.x, bird.y);
      ctx.rotate(bird.rot * 0.5);
      ctx.fillStyle = 'rgba(243, 197, 140, 0.16)';
      ctx.beginPath();
      ctx.arc(0, 0, bird.r * 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#f3c58c';
      ctx.beginPath();
      ctx.ellipse(0, 0, bird.r * 1.1, bird.r * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0d1520';
      ctx.beginPath();
      ctx.arc(bird.r * 0.38, -bird.r * 0.2, Math.max(1.4, bird.r * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e9a764';
      ctx.beginPath();
      ctx.moveTo(bird.r * 0.85, bird.r * 0.05);
      ctx.lineTo(bird.r * 1.55, bird.r * 0.22);
      ctx.lineTo(bird.r * 0.85, bird.r * 0.4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      if (ready) {
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(233,237,245,0.82)';
        ctx.font = '600 17px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Tap to start', w / 2, h * 0.56);
        ctx.fillStyle = 'rgba(233,237,245,0.42)';
        ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Keep tapping to flap', w / 2, h * 0.56 + 25);
      }

      if (dead && mode === 'play') {
        ctx.fillStyle = 'rgba(7, 11, 16, 0.66)';
        ctx.fillRect(0, h / 2 - 62, w, 124);
        ctx.fillStyle = '#e9edf5';
        ctx.textAlign = 'center';
        ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Down!', w / 2, h / 2 - 6);
        ctx.fillStyle = 'rgba(233,237,245,0.62)';
        ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Tap to try again', w / 2, h / 2 + 26);
      }
    }

    const loop = createLoop((dt) => {
      step(dt);
      draw();
    });

    const detach = attachTap(canvas, () => {
      if (mode !== 'play') return;
      flap();
    });

    surface.onResize = layout;
    layout();
    loop.start();

    return {
      setMode(next) {
        mode = next;
        reset();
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
