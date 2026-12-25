// Dimostrazione nella pagina iniziale: scene disegnate al volo e montate col vero motore di Rullino.
// Nessuna foto reale, nessun file esterno.
import { plan, drawFrame, activeSegs } from './render.js';

function scene(kind, w = 960, h = 640) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'), lin = (y0, y1, stops) => { const l = g.createLinearGradient(0, y0, 0, y1); stops.forEach(([o, col]) => l.addColorStop(o, col)); return l; };
  let r = 7 + kind.length * 13;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
  if (kind === 'tramonto') {
    g.fillStyle = lin(0, h * .62, [[0, '#2b1b4a'], [.45, '#c4416b'], [1, '#ffb26b']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffe2a8'; g.beginPath(); g.arc(w * .62, h * .56, h * .11, 0, 7); g.fill();
    g.fillStyle = lin(h * .62, h, [[0, '#7a3c6b'], [1, '#1d1430']]); g.fillRect(0, h * .62, w, h);
    g.fillStyle = 'rgba(255,214,150,.55)';
    for (let i = 0; i < 26; i++) { const y = h * .64 + i * h * .014, ww = w * (.16 - i * .004) * (0.6 + rnd() * .6); g.fillRect(w * .62 - ww / 2, y, ww, 2.5); }
  } else if (kind === 'montagna') {
    g.fillStyle = lin(0, h, [[0, '#7fb6ff'], [1, '#e6f0ff']]); g.fillRect(0, 0, w, h);
    const ridge = (y, amp, col, snow) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, h); let x = 0, pts = [];
      while (x <= w) { const yy = y - rnd() * amp; pts.push([x, yy]); g.lineTo(x, yy); x += w / 7; }
      g.lineTo(w, h); g.fill();
      if (snow) { g.fillStyle = '#fff'; for (const [px, py] of pts) if (py < y - amp * .55) { g.beginPath(); g.moveTo(px, py); g.lineTo(px - 26, py + 30); g.lineTo(px + 26, py + 30); g.fill(); } }
    };
    ridge(h * .55, h * .35, '#6c7fa8', true); ridge(h * .72, h * .22, '#3e5677', false); ridge(h * .9, h * .16, '#233650', false);
  } else if (kind === 'citta') {
    g.fillStyle = lin(0, h, [[0, '#0b1030'], [1, '#3b2a5a']]); g.fillRect(0, 0, w, h);
    g.fillStyle = '#f5eed8'; g.beginPath(); g.arc(w * .82, h * .18, h * .06, 0, 7); g.fill();
    for (let x = 0; x < w;) {
      const bw = 50 + rnd() * 90, bh = h * (.25 + rnd() * .5);
      g.fillStyle = '#121735'; g.fillRect(x, h - bh, bw - 4, bh);
      for (let y = h - bh + 12; y < h - 10; y += 18) for (let xx = x + 8; xx < x + bw - 14; xx += 14) if (rnd() > .55) { g.fillStyle = rnd() > .3 ? '#ffd27a' : '#ff8a5c'; g.fillRect(xx, y, 6, 9); }
      x += bw;
    }
  } else if (kind === 'spiaggia') {
    g.fillStyle = lin(0, h * .45, [[0, '#4cc3f0'], [1, '#bdeeff']]); g.fillRect(0, 0, w, h * .45);
    g.fillStyle = lin(h * .45, h * .7, [[0, '#0f8fb8'], [1, '#43d1c9']]); g.fillRect(0, h * .45, w, h * .25);
    g.fillStyle = '#f3dcae'; g.beginPath(); g.moveTo(0, h * .68); g.quadraticCurveTo(w * .5, h * .62, w, h * .7); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(0, h * .665, w, 4);
    const ux = w * .3, uy = h * .58;
    g.strokeStyle = '#6b4a2c'; g.lineWidth = 6; g.beginPath(); g.moveTo(ux, uy); g.lineTo(ux + 10, h * .9); g.stroke();
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#fff' : '#ff4433'; g.beginPath(); g.moveTo(ux, uy); g.arc(ux, uy, 120, Math.PI + i * Math.PI / 6, Math.PI + (i + 1) * Math.PI / 6); g.fill(); }
  } else {
    g.fillStyle = lin(0, h, [[0, '#1a0f1f'], [1, '#3a1830']]); g.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      const x = rnd() * w, y = rnd() * h * .9, rr = 10 + rnd() * 50, col = ['255,200,120', '255,110,90', '255,240,200', '160,190,255'][i % 4];
      const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, `rgba(${col},.9)`); gr.addColorStop(1, `rgba(${col},0)`);
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, rr, 0, 7); g.fill();
    }
  }
  return c;
}

const KINDS = [['spiaggia', 0, 10], ['tramonto', 0, 20], ['montagna', 1, 11], ['citta', 1, 22], ['festa', 2, 21]];

function demoPlan(style) {
  const items = KINDS.map(([k, day, hour], i) => {
    const c = scene(k);
    return { id: 'demo' + i, kind: 'photo', w: c.width, h: c.height, date: new Date(2026, 7, 12 + day, hour), focus: { x: .55, y: .5 }, img: c, flags: [] };
  });
  return plan(items, {
    style, dur: style === 'dinamico' ? 2 : 3, clip: 6, dayCards: true, beat: false, bpm: 0,
    title: 'La nostra estate', subtitle: '12 – 14 agosto', captions: { '2026-08-12': 'Si parte', '2026-08-13': 'Più in alto', '2026-08-14': 'Ultima sera' }
  });
}
const srcs = (P, t) => { const m = new Map(); for (const s of activeSegs(P, t)) m.set(s, s.it.img); return m; };

export function startDemo(canvas) {
  const cx = canvas.getContext('2d'), P = demoPlan('cinema');
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) { drawFrame(cx, P.segs[2].start + 1, P, srcs(P, P.segs[2].start + 1)); return () => {}; }
  let run = true, vis = true, t0 = performance.now();
  const io = new IntersectionObserver(([e]) => { vis = e.isIntersecting; if (vis) loop(); });
  io.observe(canvas);
  function loop() {
    if (!run || !vis) return;
    const t = ((performance.now() - t0) / 1000) % (P.total - .3);
    drawFrame(cx, t, P, srcs(P, t));
    requestAnimationFrame(loop);
  }
  loop();
  return () => { run = false; io.disconnect(); };
}

// Un fotogramma per stile, per le schede dello stile.
export function styleStills(canvases) {
  const pick = { cinema: 4, dinamico: 6, ricordi: 2, super8: 7 };
  for (const c of canvases) {
    const P = demoPlan(c.dataset.style), segs = P.segs.filter(s => s.kind === 'photo'), seg = segs[(pick[c.dataset.style] ?? 2) % segs.length], t = seg.start + seg.dur * .6;
    drawFrame(c.getContext('2d'), t, P, srcs(P, t));
  }
}
