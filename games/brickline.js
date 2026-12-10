// Brickline — a breakout-like. Drag the paddle, clear the wall.
import { createSurface, createLoop, attachDrag, rr, sfx } from './engine.js';

const ROW_COLORS = ['#8fb8e8', '#8fe3c0', '#e8d59a', '#e0b4b4', '#b9b0e8'];

export default {
  id: 'brickline',
  title: 'Brickline',
  howto: 'Drag the paddle. Clear every brick.',
  accent: '#8fb8e8',
  create(canvas, api = {}) {
    const surface = createSurface(canvas);
    const ctx = surface.ctx;

    let mode = 'attract';
    let paddle = { x: 0, y: 0, w: 80, h: 12 };
    let ball = { x: 0, y: 0, r: 6, vx: 0, vy: 0, stuck: true };
    let bricks = [];
    let score = 0;
    let lives = 3;
    let dead = false;
    let serveIn = 0;
    let resetIn = 0;
    let trail = [];
    let flash = 0;
    let speed = 380;
    let deadScore = 0;

    function report() { api.onScore?.(score); }

    function buildBricks() {
      const w = surface.w;
      const h = surface.h;
      const cols = 6;
      const rows = 5;
      const side = Math.max(16, w * 0.045);
      const gap = Math.max(5, w * 0.016);
      const top = Math.max(104, h * 0.15);
      const bw = (w - side * 2 - gap * (cols - 1)) / cols;
      const bh = Math.max(13, Math.min(26, bw * 0.36));
      bricks = [];
      for (let r = 0; r < rows; r += 1) {
        for (let c = 0; c < cols; c += 1) {
          bricks.push({
            x: side + c * (bw + gap),
            y: top + r * (bh + gap),
            w: bw,
            h: bh,
            hp: 1,
            tone: ROW_COLORS[r % ROW_COLORS.length],
          });
        }
      }
    }

    function layout() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;
      speed = Math.max(300, h * 0.58);
      paddle.w = Math.max(74, w * 0.28);
      paddle.h = Math.max(11, w * 0.03);
      paddle.y = h - Math.max(82, h * 0.125);
      paddle.x = (w - paddle.w) / 2;
      buildBricks();
      resetRound(true);
    }

    function resetRound(full) {
      if (full) {
        score = 0;
        lives = 3;
        report();
      }
      dead = false;
      resetIn = 0;
      ball.r = Math.max(6, surface.w * 0.018);
      ball.stuck = true;
      ball.vx = 0;
      ball.vy = 0;
      serveIn = 0.85;
      trail = [];
      positionBall();
    }

    function positionBall() {
      ball.x = paddle.x + paddle.w / 2;
      ball.y = paddle.y - ball.r - 2;
    }

    function serve() {
      if (!ball.stuck || dead) return;
      ball.stuck = false;
      const angle = 0.12 + Math.random() * 0.36;
      ball.vx = Math.sin(angle) * speed * (Math.random() < 0.5 ? 1 : -1);
      ball.vy = -Math.cos(angle) * speed;
      if (mode === 'play') sfx.tone(420, { dur: 0.06, type: 'triangle', vol: 0.03, slide: 100 });
    }

    function die() {
      lives -= 1;
      if (lives <= 0) {
        dead = true;
        deadScore = score;
        resetIn = 1.4;
        if (mode === 'play') sfx.tone(150, { dur: 0.24, type: 'sawtooth', vol: 0.04, slide: -60 });
        return;
      }
      ball.stuck = true;
      serveIn = 0.7;
      positionBall();
      trail = [];
      if (mode === 'play') sfx.tone(220, { dur: 0.14, type: 'sine', vol: 0.035, slide: -60 });
    }

    function movePaddleTo(x) {
      paddle.x = Math.max(0, Math.min(surface.w - paddle.w, x - paddle.w / 2));
      if (ball.stuck) positionBall();
    }

    function step(dt) {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      flash = Math.max(0, flash - dt * 3);

      if (dead) {
        if (mode === 'attract') {
          resetIn -= dt;
          if (resetIn <= 0) resetRound(true);
        }
        return;
      }

      if (mode === 'attract') {
        const target = ball.stuck ? paddle.x + paddle.w / 2 : ball.x;
        const diff = target - (paddle.x + paddle.w / 2);
        paddle.x += Math.max(-1, Math.min(1, diff / 26)) * w * 1.7 * dt;
        paddle.x = Math.max(0, Math.min(w - paddle.w, paddle.x));
      }

      if (ball.stuck) {
        positionBall();
        serveIn -= dt;
        if (serveIn <= 0) serve();
        return;
      }

      // substeps keep a fast ball from passing through bricks
      const steps = 3;
      for (let s = 0; s < steps; s += 1) {
        const d = dt / steps;
        ball.x += ball.vx * d;
        ball.y += ball.vy * d;

        if (ball.x - ball.r < 0) {
          ball.x = ball.r;
          ball.vx = Math.abs(ball.vx);
        } else if (ball.x + ball.r > w) {
          ball.x = w - ball.r;
          ball.vx = -Math.abs(ball.vx);
        }
        if (ball.y - ball.r < 0) {
          ball.y = ball.r;
          ball.vy = Math.abs(ball.vy);
        }

        // paddle
        if (
          ball.vy > 0 &&
          ball.y + ball.r >= paddle.y &&
          ball.y - ball.r <= paddle.y + paddle.h + 4 &&
          ball.x >= paddle.x - ball.r &&
          ball.x <= paddle.x + paddle.w + ball.r
        ) {
          ball.y = paddle.y - ball.r;
          const offset = Math.max(-1, Math.min(1, (ball.x - (paddle.x + paddle.w / 2)) / (paddle.w / 2)));
          const angle = offset * 1.05;
          const sp = Math.hypot(ball.vx, ball.vy);
          ball.vx = Math.sin(angle) * sp;
          ball.vy = -Math.abs(Math.cos(angle) * sp);
          if (mode === 'play') sfx.tone(300 + offset * 80, { dur: 0.05, type: 'square', vol: 0.028 });
        }

        // bricks
        for (let i = 0; i < bricks.length; i += 1) {
          const b = bricks[i];
          const nearX = Math.max(b.x, Math.min(ball.x, b.x + b.w));
          const nearY = Math.max(b.y, Math.min(ball.y, b.y + b.h));
          const dx = ball.x - nearX;
          const dy = ball.y - nearY;
          if (dx * dx + dy * dy <= ball.r * ball.r) {
            const fromSide = ball.x < b.x || ball.x > b.x + b.w;
            if (fromSide) ball.vx *= -1;
            else ball.vy *= -1;
            bricks.splice(i, 1);
            score += 10;
            report();
            speed = Math.min(h * 1.15, speed * 1.012);
            flash = 1;
            if (mode === 'play') sfx.tone(660, { dur: 0.05, type: 'triangle', vol: 0.03, slide: 120 });
            break;
          }
        }

        if (ball.y - ball.r > h) {
          die();
          return;
        }
      }

      trail.push({ x: ball.x, y: ball.y });
      if (trail.length > 7) trail.shift();

      if (!bricks.length) {
        buildBricks();
        ball.stuck = true;
        serveIn = 0.8;
        positionBall();
        trail = [];
      }
    }

    function draw() {
      const w = surface.w;
      const h = surface.h;
      if (!w || !h) return;

      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#0c1018');
      bg.addColorStop(1, '#0a0d13');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // faint center line
      ctx.fillStyle = 'rgba(255,255,255,0.03)';
      ctx.fillRect(0, 0, w, 1);

      for (const b of bricks) {
        ctx.fillStyle = b.tone;
        ctx.globalAlpha = 0.86;
        rr(ctx, b.x, b.y, b.w, b.h, Math.min(5, b.h * 0.3));
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        rr(ctx, b.x + 2, b.y + 2, b.w - 4, Math.max(2, b.h * 0.22), 2);
        ctx.fill();
      }

      // paddle
      const grad = ctx.createLinearGradient(paddle.x, 0, paddle.x + paddle.w, 0);
      grad.addColorStop(0, '#cfd8e6');
      grad.addColorStop(0.5, '#e9edf5');
      grad.addColorStop(1, '#cfd8e6');
      ctx.fillStyle = grad;
      rr(ctx, paddle.x, paddle.y, paddle.w, paddle.h, paddle.h / 2);
      ctx.fill();

      // ball trail
      for (let i = 0; i < trail.length; i += 1) {
        const t = trail[i];
        ctx.fillStyle = `rgba(233, 237, 245, ${0.04 + (i / trail.length) * 0.16})`;
        ctx.beginPath();
        ctx.arc(t.x, t.y, ball.r * (0.5 + i / trail.length * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = flash > 0 ? '#ffffff' : '#f5f7fb';
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
      ctx.fill();

      // lives
      for (let i = 0; i < lives; i += 1) {
        ctx.fillStyle = 'rgba(233,237,245,0.5)';
        ctx.beginPath();
        ctx.arc(w - 22 - i * 16, h - Math.max(24, h * 0.05), 4, 0, Math.PI * 2);
        ctx.fill();
      }

      if (ball.stuck && !dead && mode === 'play') {
        ctx.fillStyle = 'rgba(233,237,245,0.5)';
        ctx.textAlign = 'center';
        ctx.font = '13px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Tap the screen to serve', w / 2, paddle.y - 34);
      }

      if (dead && mode === 'play') {
        ctx.fillStyle = 'rgba(8, 11, 17, 0.72)';
        ctx.fillRect(0, h / 2 - 64, w, 128);
        ctx.fillStyle = '#e9edf5';
        ctx.textAlign = 'center';
        ctx.font = '600 24px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText('Wall intact', w / 2, h / 2 - 10);
        ctx.fillStyle = 'rgba(233,237,245,0.62)';
        ctx.font = '15px ui-sans-serif, system-ui, sans-serif';
        ctx.fillText(`Score ${deadScore} · Tap to retry`, w / 2, h / 2 + 22);
      }
    }

    const loop = createLoop((dt) => {
      step(dt);
      draw();
    });

    const detach = attachDrag(canvas, (clientX) => {
      if (mode !== 'play') return;
      const rect = canvas.getBoundingClientRect();
      movePaddleTo(clientX - rect.left);
    }, () => {
      if (mode !== 'play') return;
      if (dead) resetRound(true);
      else if (ball.stuck) serve();
    });

    surface.onResize = layout;
    layout();
    loop.start();

    return {
      setMode(next) {
        mode = next;
        if (mode === 'attract' && dead) resetRound(true);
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
