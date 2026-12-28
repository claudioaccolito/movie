// Piano di montaggio e disegno di ogni fotogramma su canvas.
import { localScore } from './media.js';

export const STYLES = {
  cinema:   { trans: ['fade', 'fade', 'zoom'], T: 1.0, title: 'italic 600 {s}px "Playfair Display", serif', bars: true, frame: false, zoom: .12 },
  dinamico: { trans: ['slide', 'zoom', 'wipe', 'slideUp'], T: .45, title: '400 {s}px "Archivo Black", sans-serif', bars: false, frame: false, zoom: .2 },
  ricordi:  { trans: ['fade', 'slide'], T: .8, title: '600 {s}px Caveat, cursive', bars: false, frame: true, zoom: .06 },
  super8:   { trans: ['flash', 'fade', 'flash'], T: .35, title: '400 {s}px "Archivo Black", sans-serif', bars: false, frame: false, zoom: .1, film: true }
};

export const dayKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const fmtDay = d => { const s = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s[0].toUpperCase() + s.slice(1); };
export function rangeText(items) {
  if (!items.length) return '';
  const a = items[0].date, b = items[items.length - 1].date, o = { day: 'numeric', month: 'long', year: 'numeric' };
  if (dayKey(a) === dayKey(b)) return a.toLocaleDateString('it-IT', o);
  if (a.getFullYear() === b.getFullYear()) return `${a.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} – ${b.toLocaleDateString('it-IT', o)}`;
  return `${a.toLocaleDateString('it-IT', o)} – ${b.toLocaleDateString('it-IT', o)}`;
}

const ease = x => x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

// Sceglie i file da usare: inclusi, senza difetti (se richiesto), poi i migliori per stare nella durata.
export function selectItems(items, o) {
  let pool = items.filter(i => i.include && !(o.skipBad && i.flags.some(f => f === 'mossa' || f === 'doppione')));
  if (o.target > 0) {
    const est = i => i.kind === 'video' ? Math.min(i.dur, o.clip) : o.dur;
    let total = pool.reduce((s, i) => s + est(i), 0) + 4;
    if (total > o.target) {
      const ranked = [...pool].sort((a, b) => localScore(a) - localScore(b));
      const drop = new Set();
      for (const it of ranked) { if (total <= o.target || pool.length - drop.size <= 3) break; drop.add(it); total -= est(it); }
      pool = pool.filter(i => !drop.has(i));
    }
  }
  return pool;
}

export function plan(items, o) {
  const st = STYLES[o.style];
  const beat = o.bpm && o.beat ? 60 / o.bpm : 0;
  const snap = x => beat ? Math.max(beat * 2, Math.round(x / beat) * beat) : x;
  const T = st.T, segs = [];
  const titleDur = snap(3.5);
  segs.push({ kind: 'title', start: 0, dur: titleDur + T, it: items[0] });
  let t = titleDur, prevDay = null, n = 0;
  for (const it of items) {
    let d = it.kind === 'video' ? Math.min(it.dur, o.clip) : snap(o.dur);
    const day = dayKey(it.date);
    const seg = { kind: it.kind, it, start: t, dur: d + T, trans: st.trans[n++ % st.trans.length], dayCard: o.dayCards && day !== prevDay ? day : null, seed: n };
    if (it.kind === 'video') seg.vStart = it.dur > d ? Math.min((it.dur - d) / 2, 2) : 0;
    segs.push(seg); prevDay = day; t += d;
  }
  return { segs, total: t + T + 1.2, T, st, o };
}

export const activeSegs = (P, t) => P.segs.filter(s => t >= s.start && t < s.start + s.dur);

function cover(sw, sh, w, h) { const k = Math.max(w / sw, h / sh); return [sw * k, sh * k]; }
function contain(sw, sh, w, h) { const k = Math.min(w / sw, h / sh); return [sw * k, sh * k]; }

// Sfondo sfocato calcolato in piccolo e ingrandito: costa pochissimo anche su un telefono.
// Per le foto si calcola una volta sola.
const blurs = new WeakMap();
let vblur = null;
function blurred(src, ar, dark) {
  const still = typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap;
  const hit = still && blurs.get(src);
  if (hit && hit.dark === dark) return hit.c;
  const c = still ? document.createElement('canvas') : (vblur ||= document.createElement('canvas'));
  c.width = ar > 1 ? 128 : Math.round(128 * ar); c.height = ar > 1 ? Math.round(128 / ar) : 128;
  const g = c.getContext('2d'), m = 8;
  g.filter = `blur(4px) brightness(${dark}) saturate(1.2)`;
  g.drawImage(src, -m, -m, c.width + m * 2, c.height + m * 2);
  if (still) blurs.set(src, { c, dark });
  return c;
}

function drawMedia(cx, seg, src, p, P) {
  const W = cx.canvas.width, H = cx.canvas.height, it = seg.it;
  const sw = it.w, sh = it.h;
  const mismatch = (sw / sh > 1.15) !== (W / H > 1.15) || P.st.frame;
  const rnd = (seg.seed * 9301 + 49297) % 233280 / 233280;
  const f = it.ai?.focus || it.focus || { x: .5, y: .45 };
  const z = P.st.zoom, s = 1 + (rnd > .4 ? z * ease(p) : z * (1 - ease(p)));
  if (mismatch) {
    const [bw, bh] = cover(sw, sh, W, H);
    cx.save(); cx.imageSmoothingQuality = 'high';
    cx.drawImage(blurred(src, sw / sh, .5), (W - bw * 1.15) / 2, (H - bh * 1.15) / 2, bw * 1.15, bh * 1.15); cx.restore();
    const [cw, ch] = contain(sw, sh, W * (P.st.frame ? .8 : 1), H * (P.st.frame ? .76 : 1));
    cx.save(); cx.translate(W / 2, H / 2);
    const s2 = 1 + (s - 1) * .4; cx.scale(s2, s2);
    if (P.st.frame) {
      cx.rotate((rnd - .5) * .07);
      const pad = Math.max(10, Math.min(cw, ch) * .04);
      cx.shadowColor = 'rgba(0,0,0,.55)'; cx.shadowBlur = 40; cx.fillStyle = '#fbf8f2';
      cx.fillRect(-cw / 2 - pad, -ch / 2 - pad, cw + pad * 2, ch + pad * 3.4); cx.shadowBlur = 0;
      cx.translate(0, -pad * .7);
    }
    cx.drawImage(src, -cw / 2, -ch / 2, cw, ch); cx.restore();
  } else {
    const [bw, bh] = cover(sw, sh, W, H);
    const dw = bw * s, dh = bh * s;
    const ox = clamp(W / 2 - (f.x - .5) * (dw - W) * 2 - dw / 2, W - dw, 0);
    const oy = clamp(H / 2 - (f.y - .5) * (dh - H) * 2 - dh / 2, H - dh, 0);
    const k = ease(clamp(p * 1.4));
    cx.drawImage(src, (W - dw) / 2 + (ox - (W - dw) / 2) * k, (H - dh) / 2 + (oy - (H - dh) / 2) * k, dw, dh);
  }
}

function text(cx, str, x, y, size, font, opts = {}) {
  cx.font = font.replace('{s}', Math.round(size));
  cx.textAlign = opts.align || 'center'; cx.textBaseline = 'middle';
  cx.fillStyle = opts.color || '#fff'; cx.shadowColor = 'rgba(0,0,0,.55)'; cx.shadowBlur = size / 4;
  const maxW = cx.canvas.width * (opts.maxW || .86), words = String(str).split(/\s+/), lines = [];
  let cur = '';
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (cx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w; } else cur = t; }
  lines.push(cur);
  lines.forEach((l, i) => cx.fillText(l, x, y + (i - (lines.length - 1) / 2) * size * 1.12));
  cx.shadowBlur = 0;
}

function drawSeg(cx, seg, src, t, P) {
  const W = cx.canvas.width, H = cx.canvas.height, U = Math.min(W, H);
  const lt = t - seg.start, p = clamp(lt / seg.dur), inP = clamp(lt / P.T);
  cx.save();
  if (seg.start > 0 && inP < 1) {
    const e = ease(inP);
    if (seg.trans === 'fade') cx.globalAlpha = e;
    else if (seg.trans === 'zoom') { cx.globalAlpha = e; cx.translate(W / 2, H / 2); cx.scale(1.25 - .25 * e, 1.25 - .25 * e); cx.translate(-W / 2, -H / 2); }
    else if (seg.trans === 'slide') cx.translate(W * (1 - e), 0);
    else if (seg.trans === 'slideUp') cx.translate(0, H * (1 - e));
    else if (seg.trans === 'wipe') { cx.beginPath(); cx.arc(W / 2, H / 2, Math.hypot(W, H) / 2 * e, 0, 7); cx.clip(); }
  }
  if (P.st.film) { const j = Math.sin(t * 41.3) * U * .0025, k = Math.cos(t * 29.7) * U * .002; cx.translate(j, k); }
  if (seg.kind === 'title') {
    if (src) {
      cx.save(); cx.imageSmoothingQuality = 'high';
      const [bw, bh] = cover(seg.it.w, seg.it.h, W, H), s = 1.1 + .08 * p;
      cx.drawImage(blurred(src, seg.it.w / seg.it.h, .45), (W - bw * s) / 2, (H - bh * s) / 2, bw * s, bh * s); cx.restore();
    } else { cx.fillStyle = '#0d0b0d'; cx.fillRect(0, 0, W, H); }
    const a = clamp((lt - .3) / .9), base = cx.globalAlpha;
    cx.globalAlpha = base * a;
    text(cx, P.o.title, W / 2, H / 2 - U * .05 + (1 - ease(a)) * U * .03, U * .1, P.st.title);
    const b = clamp((lt - .9) / .9);
    cx.globalAlpha = base * b;
    cx.fillStyle = '#ff4433'; cx.fillRect(W / 2 - U * .05 * b, H / 2 + U * .055, U * .1 * b, Math.max(3, U * .005));
    text(cx, P.o.subtitle.toUpperCase(), W / 2, H / 2 + U * .11, U * .034, '600 {s}px "Instrument Sans", sans-serif', { color: '#efe7de' });
  } else if (src) {
    cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H);
    drawMedia(cx, seg, src, p, P);
    if (seg.dayCard) {
      const a = clamp((lt - P.T * .6) / .5) * clamp((P.T + 3 - lt) / .5);
      if (a > 0) {
        cx.save(); cx.globalAlpha *= a;
        const g = cx.createLinearGradient(0, H * .55, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.72)');
        cx.fillStyle = g; cx.fillRect(0, H * .55, W, H * .45);
        const cap = P.o.captions[seg.dayCard], x0 = W * .065, yb = H * (P.st.bars ? .8 : .86);
        const off = (1 - ease(a)) * -U * .03;
        cx.fillStyle = '#ff4433'; cx.fillRect(x0 + off, (cap ? yb - U * .1 : yb - U * .045), U * .05, Math.max(3, U * .005));
        text(cx, fmtDay(seg.it.date), x0 + off, cap ? yb - U * .06 : yb, U * .032, '600 {s}px "Instrument Sans", sans-serif', { align: 'left', color: '#ffd9cf' });
        if (cap) text(cx, cap, x0 + off, yb, U * .058, P.st.title, { align: 'left', maxW: .8 });
        cx.restore();
      }
    }
  }
  if (seg.trans === 'flash' && seg.start > 0 && inP < 1) { cx.globalAlpha = 1; cx.fillStyle = `rgba(255,244,230,${(1 - inP) * .85})`; cx.fillRect(-W, -H, W * 3, H * 3); }
  cx.restore();
}

/* ---------- effetto pellicola (stile Super 8) ---------- */
let noise = null;
function grain() {
  if (noise) return noise;
  noise = document.createElement('canvas'); noise.width = noise.height = 160;
  const g = noise.getContext('2d'), d = g.createImageData(160, 160);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return noise;
}
function filmLook(cx, t, P) {
  const W = cx.canvas.width, H = cx.canvas.height, U = Math.min(W, H);
  cx.save();
  cx.globalCompositeOperation = 'soft-light'; cx.fillStyle = 'rgba(255,160,80,.35)'; cx.fillRect(0, 0, W, H);
  const leak = Math.max(0, Math.sin(t * .9) * Math.sin(t * .37));
  if (leak > .2) {
    cx.globalCompositeOperation = 'screen';
    const lx = W * (.85 + .1 * Math.sin(t * .5)), g = cx.createRadialGradient(lx, H * .2, 0, lx, H * .2, W * .6);
    g.addColorStop(0, `rgba(255,120,60,${(leak - .2) * .55})`); g.addColorStop(1, 'rgba(255,120,60,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, W, H);
  }
  cx.globalCompositeOperation = 'source-over';
  const v = cx.createRadialGradient(W / 2, H / 2, U * .35, W / 2, H / 2, Math.hypot(W, H) * .62);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.55)');
  cx.fillStyle = v; cx.fillRect(0, 0, W, H);
  cx.globalCompositeOperation = 'overlay'; cx.globalAlpha = .22;
  const n = grain(), f = Math.floor(t * 24);
  const pat = cx.createPattern(n, 'repeat');
  pat.setTransform(new DOMMatrix([U / 500, 0, 0, U / 500, (f * 53) % 160, (f * 97) % 160]));
  cx.fillStyle = pat; cx.fillRect(0, 0, W, H);
  cx.restore();
  const seg = activeSegs(P, t).filter(s => s.it && s.kind !== 'title').pop();
  if (seg) {
    const d = seg.it.date, txt = `'${String(d.getFullYear()).slice(2)}  ${d.getMonth() + 1}  ${d.getDate()}`;
    cx.save(); cx.font = `700 ${Math.round(U * .042)}px ui-monospace, "SF Mono", Menlo, Consolas, monospace`;
    cx.textAlign = 'right'; cx.textBaseline = 'alphabetic'; cx.fillStyle = '#ff9a3c'; cx.shadowColor = 'rgba(255,110,30,.9)'; cx.shadowBlur = U * .012;
    cx.fillText(txt, W - U * .06, H - U * .06); cx.restore();
  }
}

export function drawFrame(cx, t, P, srcs) {
  const W = cx.canvas.width, H = cx.canvas.height;
  cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H);
  for (const seg of activeSegs(P, t)) drawSeg(cx, seg, srcs.get(seg), t, P);
  if (P.st.film) filmLook(cx, t, P);
  if (P.st.bars) { const b = H * (W > H ? .075 : .05); cx.fillStyle = '#000'; cx.fillRect(0, 0, W, b); cx.fillRect(0, H - b, W, b); }
  const end = P.total - 1.4;
  if (t > end) { cx.fillStyle = `rgba(0,0,0,${clamp((t - end) / 1.2)})`; cx.fillRect(0, 0, W, H); }
}
