// Colonna sonora: musica sintetizzata nel browser, brano dell'utente, audio originale dei video.
import { videoAudio } from './media.js';

export const SR = 48000;
export const MOODS = {
  allegro:    { bpm: 112, root: 60, prog: [[0, 4, 7], [7, 11, 14], [9, 12, 16], [5, 9, 12]], drums: 2, wave: 'triangle', label: 'Allegra' },
  calmo:      { bpm: 80, root: 57, prog: [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [-2, 2, 5, 9]], drums: 0, wave: 'sine', label: 'Calma' },
  nostalgico: { bpm: 88, root: 62, prog: [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], drums: 1, wave: 'triangle', label: 'Nostalgica' },
  epico:      { bpm: 96, root: 50, prog: [[0, 3, 7], [-4, 0, 3], [-7, -3, 0], [-2, 2, 5]], drums: 3, wave: 'sawtooth', label: 'Epica' }
};
const mtof = m => 440 * 2 ** ((m - 69) / 12);

// Il brano si compone battuta per battuta: ogni tipo di battuta (intro, i giri di accordi, finale)
// si sintetizza una volta sola, con la sua coda di riverbero, e poi si ricopia lungo il film.
// Così 4 minuti costano quanto pochi secondi, anche su un telefono.
const TAIL = 3;
let shared = null;
function sharedBuffers() {
  if (shared) return shared;
  const ir = new AudioBuffer({ numberOfChannels: 2, length: SR * 2.5, sampleRate: SR });
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; }
  const noise = new AudioBuffer({ numberOfChannels: 1, length: SR, sampleRate: SR });
  { const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  return (shared = { ir, noise });
}

function renderBar(M, mood, bi, intro, outro) {
  const beat = 60 / M.bpm, bar = beat * 4, { ir, noise } = sharedBuffers();
  const ac = new OfflineAudioContext(2, Math.ceil((bar + TAIL) * SR), SR);
  const master = ac.createGain(); master.gain.value = .55;
  const comp = ac.createDynamicsCompressor(); master.connect(comp); comp.connect(ac.destination);
  const rev = ac.createConvolver(); rev.normalize = true; rev.buffer = ir;
  const rg = ac.createGain(); rg.gain.value = .35; rev.connect(rg); rg.connect(master);
  const bus = ac.createGain(); bus.connect(master); bus.connect(rev);
  const pad = (f, t, d, type, vol, cut) => {
    const o = ac.createOscillator(), g = ac.createGain(), fl = ac.createBiquadFilter();
    o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = cut;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + Math.min(.4, d * .3)); g.gain.setTargetAtTime(0, t + d * .7, d * .15);
    o.connect(fl); fl.connect(g); g.connect(bus); o.start(t); o.stop(t + d + 1);
  };
  const pluck = (f, t, vol) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g); g.connect(bus); o.start(t); o.stop(t + .4); };
  const kick = t => { const o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + .15); g.gain.setValueAtTime(.9, t); g.gain.exponentialRampToValueAtTime(.001, t + .35); o.connect(g); g.connect(master); o.start(t); o.stop(t + .4); };
  const hit = (t, hp, vol, d) => { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noise; f.type = 'highpass'; f.frequency.value = hp; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + d); s.connect(f); f.connect(g); g.connect(bus); s.start(t, Math.random() * .5); s.stop(t + d + .05); };
  const ch = M.prog[bi];
  for (const n of ch) { pad(mtof(M.root + n), 0, bar, M.wave, .07, M.wave === 'sawtooth' ? 1400 : 2400); pad(mtof(M.root + n) * 1.004, 0, bar, M.wave, .04, 1800); }
  pad(mtof(M.root + ch[0] - 24), 0, bar * .95, 'sine', .28, 400);
  if (!intro) for (let i = 0; i < 8; i++) if (M.drums || i % 2 === 0) pluck(mtof(M.root + 12 + ch[(i * 3 + bi) % ch.length]), i * beat / 2, mood === 'calmo' ? .05 : .08);
  if (M.drums && !intro && !outro) for (let i = 0; i < 4; i++) {
    const t = i * beat;
    if (M.drums >= 2 || i % 2 === 0) kick(t);
    if (i % 2 === 1) hit(t, 1800, .25, .18);
    hit(t + beat / 2, 7000, .08, .05);
    if (M.drums >= 2) hit(t, 7000, .05, .04);
    if (M.drums === 3 && i === 3) for (let k = 0; k < 3; k++) hit(t + k * beat / 6, 900, .12, .2);
  }
  return ac.startRendering();
}

export async function genMusic(total, mood) {
  const M = MOODS[mood] || MOODS.allegro, L = M.prog.length, bar = 60 / M.bpm * 4;
  const len = Math.ceil(total * SR), nBars = Math.ceil(total / bar);
  const kinds = new Map(), order = [];
  for (let b = 0; b < nBars; b++) {
    const intro = b === 0, outro = b === nBars - 1 && b > 0, bi = b % L, key = `${intro ? 'i' : outro ? 'o' : 'b'}${bi}`;
    if (!kinds.has(key)) kinds.set(key, renderBar(M, mood, bi, intro, outro));
    order.push(key);
  }
  const bufs = new Map(await Promise.all([...kinds].map(async ([k, p]) => [k, await p])));
  const out = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: SR });
  for (let c = 0; c < 2; c++) {
    const dst = out.getChannelData(c);
    order.forEach((k, b) => {
      const src = bufs.get(k).getChannelData(c), off = Math.round(b * bar * SR), n = Math.min(src.length, len - off);
      for (let i = 0; i < n; i++) dst[off + i] += src[i];
    });
  }
  return out;
}

export function estimateBpm(buf) {
  const d = buf.getChannelData(0), hop = 1024, env = [];
  for (let i = 0; i + hop < Math.min(d.length, buf.sampleRate * 60); i += hop) { let e = 0; for (let j = 0; j < hop; j++) e += d[i + j] ** 2; env.push(Math.sqrt(e / hop)); }
  const on = env.map((v, i) => Math.max(0, v - (env[i - 1] || 0)));
  const fr = buf.sampleRate / hop;
  let best = 120, bs = -1;
  for (let bpm = 70; bpm <= 160; bpm++) { const lag = Math.round(fr * 60 / bpm); let s = 0; for (let i = lag; i < on.length; i++) s += on[i] * on[i - lag]; if (s > bs) { bs = s; best = bpm; } }
  return best;
}

export async function decodeUserTrack(file) {
  const ac = new OfflineAudioContext(2, 1, SR);
  return ac.decodeAudioData(await file.arrayBuffer());
}

// Mix finale: musica + audio dei video (con la musica che si abbassa quando parlano i video).
export async function buildAudio(P, o, onStep = () => {}, signal) {
  const len = Math.ceil(P.total * SR), ac = new OfflineAudioContext(2, len, SR);
  let mbuf = null;
  if (o.music === 'gen') { onStep('Compongo la musica'); mbuf = await genMusic(P.total, o.mood); }
  else if (o.music === 'file' && o.userTrack) mbuf = o.userTrack;
  const mg = ac.createGain(); mg.connect(ac.destination);
  const full = .9;
  if (mbuf) {
    const s = ac.createBufferSource(); s.buffer = mbuf; s.connect(mg); s.start(0);
    mg.gain.setValueAtTime(0, 0); mg.gain.linearRampToValueAtTime(full, .8);
    mg.gain.setValueAtTime(full, Math.max(1, P.total - 3)); mg.gain.linearRampToValueAtTime(0, P.total);
  }
  if (o.vidAudio) {
    const vsegs = P.segs.filter(s => s.kind === 'video' && s.it.hasAudio);
    for (const [i, seg] of vsegs.entries()) {
      if (signal?.aborted) throw new DOMException('annullato', 'AbortError');
      onStep(`Audio dei video ${i + 1} di ${vsegs.length}`);
      let parts = [];
      try { parts = await videoAudio(seg.it, seg.vStart, seg.vStart + seg.dur); } catch { parts = []; }
      if (!parts.length) continue;
      const n = Math.ceil(seg.dur * SR), buf = ac.createBuffer(2, n, SR);
      for (const w of parts) {
        const off = Math.round((w.timestamp - seg.vStart) * SR), src = w.buffer, r = src.sampleRate / SR;
        const m = Math.floor(src.length / r);
        for (let c = 0; c < 2; c++) {
          const from = src.getChannelData(Math.min(c, src.numberOfChannels - 1)), to = buf.getChannelData(c);
          for (let k = Math.max(0, -off); k < m && off + k < n; k++) {
            const x = k * r, i = x | 0, f = x - i; // interpolazione lineare se le frequenze differiscono
            to[off + k] = from[i] * (1 - f) + (from[i + 1] ?? from[i]) * f;
          }
        }
      }
      const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = buf; s.connect(g); g.connect(ac.destination);
      const a = seg.start, b = seg.start + seg.dur, v = o.duck;
      g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v + .25, a + .4); g.gain.setValueAtTime(v + .25, b - .5); g.gain.linearRampToValueAtTime(0, b);
      s.start(a);
      if (mbuf) { mg.gain.setTargetAtTime(full * (1 - v) * .9 + .05, a, .25); mg.gain.setTargetAtTime(full, b - .3, .4); }
    }
  }
  onStep('Mixo l\'audio');
  return ac.startRendering();
}
