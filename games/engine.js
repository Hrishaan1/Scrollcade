// Small helpers shared by the built-in games. No dependencies.

export function rr(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

export function createSurface(canvas) {
  const ctx = canvas.getContext('2d', { alpha: false });
  const surface = { ctx, w: 0, h: 0, dpr: 1, onResize: null };

  const measure = () => {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (!w || !h) return;
    if (w === surface.w && h === surface.h && dpr === surface.dpr) return;
    surface.w = w;
    surface.h = h;
    surface.dpr = dpr;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    surface.onResize?.();
  };

  const ro = new ResizeObserver(measure);
  ro.observe(canvas);
  measure();
  surface.measure = measure;
  surface.destroy = () => ro.disconnect();
  return surface;
}

export function createLoop(step) {
  let raf = 0;
  let last = 0;
  let running = false;

  const frame = (now) => {
    if (!running) return;
    if (!last) last = now;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    step(dt);
    raf = requestAnimationFrame(frame);
  };

  return {
    start() {
      if (running) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    },
    stop() {
      running = false;
      cancelAnimationFrame(raf);
    },
    get running() {
      return running;
    },
  };
}

export function attachSwipe(el, onSwipe, onTap) {
  let id = null;
  let sx = 0;
  let sy = 0;
  let moved = false;

  const down = (e) => {
    id = e.pointerId;
    sx = e.clientX;
    sy = e.clientY;
    moved = false;
    el.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (e.pointerId !== id) return;
    if (Math.hypot(e.clientX - sx, e.clientY - sy) > 16) moved = true;
  };
  const up = (e) => {
    if (e.pointerId !== id) return;
    id = null;
    if (!moved) {
      onTap?.(e);
      return;
    }
    const dx = e.clientX - sx;
    const dy = e.clientY - sy;
    if (Math.abs(dx) > Math.abs(dy)) onSwipe?.({ x: Math.sign(dx), y: 0 });
    else onSwipe?.({ x: 0, y: Math.sign(dy) });
  };
  const cancel = () => { id = null; };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', cancel);

  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
    el.removeEventListener('pointercancel', cancel);
  };
}

export function attachTap(el, onTap) {
  return attachSwipe(el, null, onTap);
}

export function attachDrag(el, onMove, onTap) {
  let dragging = false;
  let moved = false;
  let id = null;

  const down = (e) => {
    id = e.pointerId;
    dragging = true;
    moved = false;
    el.setPointerCapture?.(e.pointerId);
    onMove?.(e.clientX, e.clientY);
  };
  const move = (e) => {
    if (!dragging || e.pointerId !== id) return;
    moved = true;
    onMove?.(e.clientX, e.clientY);
  };
  const up = (e) => {
    if (e.pointerId !== id) return;
    dragging = false;
    id = null;
    if (!moved) onTap?.(e);
  };

  el.addEventListener('pointerdown', down);
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', () => { dragging = false; });

  return () => {
    el.removeEventListener('pointerdown', down);
    el.removeEventListener('pointermove', move);
    el.removeEventListener('pointerup', up);
  };
}

const audio = { ctx: null, enabled: true };

export const sfx = {
  get enabled() { return audio.enabled; },
  setEnabled(value) { audio.enabled = Boolean(value); },
  unlock() {
    if (!audio.ctx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return;
      try { audio.ctx = new Ctor(); } catch { return; }
    }
    if (audio.ctx.state === 'suspended') audio.ctx.resume().catch(() => {});
  },
  tone(freq, opts = {}) {
    if (!audio.enabled || !audio.ctx) return;
    const { dur = 0.08, type = 'sine', vol = 0.035, slide = 0 } = opts;
    const t0 = audio.ctx.currentTime;
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(audio.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },
};
