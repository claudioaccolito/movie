// Lettura dei file, date di scatto, miniature e analisi locale (nitidezza, doppioni, punto d'interesse).
// Niente di quanto qui sotto usa la rete.
import { Input, BlobSource, ALL_FORMATS, CanvasSink, AudioBufferSink } from '../vendor/mediabunny.min.mjs';
import { isHeic, heicToJpeg } from './heic.js';

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|3gp)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif|bmp|heic|heif)$/i;

export const isVideo = f => f.type.startsWith('video/') || VIDEO_EXT.test(f.name);
export const isImage = f => f.type.startsWith('image/') || IMAGE_EXT.test(f.name);

/* ---------- date dai metadati EXIF ---------- */
function exifDate(buf) {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xFFD8) return null;
  let o = 2;
  while (o < v.byteLength - 10) {
    const m = v.getUint16(o), len = v.getUint16(o + 2);
    if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) return tiffDate(v, o + 10);
    if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break;
    o += 2 + len;
  }
  return null;
}
function tiffDate(v, t) {
  try {
    const le = v.getUint16(t) === 0x4949;
    const u16 = p => v.getUint16(p, le), u32 = p => v.getUint32(p, le);
    const str = p => { let s = ''; for (let i = 0; i < 19; i++) { const c = v.getUint8(p + i); if (!c) break; s += String.fromCharCode(c); } return s; };
    const ifd = (p, want) => {
      const out = {}, n = u16(p);
      for (let i = 0; i < n; i++) {
        const e = p + 2 + i * 12, tag = u16(e);
        if (want.includes(tag)) out[tag] = tag === 0x8769 ? u32(e + 8) : str(t + u32(e + 8));
      }
      return out;
    };
    const i0 = ifd(t + u32(t + 4), [0x0132, 0x8769]);
    let s = i0[0x0132];
    if (i0[0x8769]) { const ex = ifd(t + i0[0x8769], [0x9003, 0x9004]); s = ex[0x9003] || ex[0x9004] || s; }
    const m = s && s.match(/(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
    if (m && +m[1] > 1971) return new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
  } catch { /* EXIF illeggibile: si usa la data del file */ }
  return null;
}

// HEIC/HEIF: il blocco EXIF è un elemento dentro il contenitore ISOBMFF.
// Cerca "Exif\0\0" seguito da un'intestazione TIFF all'inizio e alla fine del file.
async function heifExifDate(file) {
  const parts = [[0, Math.min(file.size, 1 << 20)], [Math.max(0, file.size - (1 << 19)), file.size]];
  for (const [a, b] of parts) {
    const buf = await file.slice(a, b).arrayBuffer(), u = new Uint8Array(buf), v = new DataView(buf);
    for (let i = 0; i < u.length - 12; i++) {
      if (u[i] === 0x45 && u[i + 1] === 0x78 && u[i + 2] === 0x69 && u[i + 3] === 0x66 && u[i + 4] === 0 && u[i + 5] === 0) {
        const t = i + 6;
        if ((u[t] === 0x49 && u[t + 1] === 0x49) || (u[t] === 0x4D && u[t + 1] === 0x4D)) { const d = tiffDate(v, t); if (d) return d; }
      }
    }
  }
  return null;
}

/* ---------- import ---------- */
const WORK = 2400; // lato lungo della copia di lavoro: basta per 1080p con lo zoom
async function workCopy(file) {
  let bmp;
  try { bmp = await createImageBitmap(file); } // rispetta l'orientamento EXIF
  catch { await new Promise(r => setTimeout(r, 300)); bmp = await createImageBitmap(file); }
  const w = bmp.width, h = bmp.height, k = Math.min(1, WORK / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k); canvas.height = Math.round(h * k);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  const blob = await new Promise(r => canvas.toBlob(r, 'image/jpeg', .9));
  if (!blob) throw new Error('memoria insufficiente');
  return { blob, w, h, canvas };
}

let seq = 0;
export async function importFile(file, maxThumb = 240) {
  const it = { id: 'm' + (++seq), name: file.name, file, kind: isVideo(file) ? 'video' : 'photo', include: true, flags: [] };
  if (it.kind === 'photo') {
    let date = null;
    const heic = isHeic(file);
    try { date = heic ? await heifExifDate(file) : exifDate(await file.slice(0, 256 * 1024).arrayBuffer()); } catch {}
    it.date = date || new Date(file.lastModified);
    it.dateSource = date ? 'EXIF' : 'file';
    // Copia di lavoro in memoria, ridotta: l'originale si apre una volta sola. Su Android i file
    // della galleria possono diventare illeggibili dopo un po', e decodificare 50 MP costa caro.
    const { blob, w, h, canvas } = heic ? await heicToJpeg(file, WORK) : await workCopy(file);
    it.src = blob; it.w = w; it.h = h;
    it.thumb = toCanvas(canvas, maxThumb);
    canvas.width = canvas.height = 0; // libera subito la memoria
  } else {
    const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('video non decodificabile');
    it.dur = await input.computeDuration();
    let date = null;
    try { date = (await input.getMetadataTags())?.creationTime || null; } catch {}
    if (date && (date.getFullYear() < 1995 || date > new Date(Date.now() + 864e5))) date = null;
    it.date = date || new Date(file.lastModified);
    it.dateSource = date ? 'metadati' : 'file';
    const sink = new CanvasSink(track, { width: maxThumb, height: Math.round(maxThumb * 3 / 4), fit: 'contain' });
    const w = await sink.getCanvas(Math.min(1, it.dur / 3));
    it.w = await track.getDisplayWidth(); it.h = await track.getDisplayHeight();
    it.thumb = toCanvas(w.canvas, maxThumb, it.w / it.h);
    it.hasAudio = !!(await input.getPrimaryAudioTrack());
  }
  analyse(it);
  return it;
}

export function toCanvas(src, w, ar) {
  const sw = src.width, sh = src.height;
  const ratio = ar || sw / sh;
  const c = document.createElement('canvas');
  c.width = w; c.height = Math.max(1, Math.round(w / ratio));
  const g = c.getContext('2d');
  if (ar) { // la sorgente è "contain": ritaglia le bande
    const k = Math.min(sw / ratio, sh);
    const cw = k * ratio, ch = k;
    g.drawImage(src, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, c.width, c.height);
  } else g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

/* ---------- analisi locale ---------- */
// Nitidezza: varianza del laplaciano. Doppioni: dHash a 64 bit. Punto d'interesse: baricentro dei bordi.
function analyse(it) {
  const W = 96, H = Math.max(8, Math.round(96 * it.thumb.height / it.thumb.width));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(it.thumb, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data, L = new Float32Array(W * H);
  let lum = 0;
  for (let i = 0; i < W * H; i++) { L[i] = .299 * d[i * 4] + .587 * d[i * 4 + 1] + .114 * d[i * 4 + 2]; lum += L[i]; }
  let sum = 0, sq = 0, n = 0, ex = 0, ey = 0, et = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x, lap = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - W] - L[i + W];
    sum += lap; sq += lap * lap; n++;
    const e = Math.abs(lap); ex += x * e; ey += y * e; et += e;
  }
  const mean = sum / n;
  it.sharp = sq / n - mean * mean;
  it.bright = lum / (W * H) / 255;
  it.focus = et > 0 ? { x: ex / et / W, y: ey / et / H } : { x: .5, y: .45 };
  it.focus.x = .5 + (it.focus.x - .5) * .7; it.focus.y = .5 + (it.focus.y - .5) * .7; // prudente
  // dHash 9x8
  g.drawImage(it.thumb, 0, 0, 9, 8);
  const h = g.getImageData(0, 0, 9, 8).data;
  let hash = 0n;
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
    const a = h[(y * 9 + x) * 4] + h[(y * 9 + x) * 4 + 1], b = h[(y * 9 + x + 1) * 4] + h[(y * 9 + x + 1) * 4 + 1];
    hash = (hash << 1n) | (a > b ? 1n : 0n);
  }
  it.hash = hash;
}

const hamming = (a, b) => { let x = a ^ b, c = 0; while (x) { c += Number(x & 1n); x >>= 1n; } return c; };

// Segna foto mosse e doppioni rispetto alla foto precedente dello stesso momento.
export function markQuality(items) {
  const photos = items.filter(i => i.kind === 'photo');
  const sharp = photos.map(p => p.sharp).sort((a, b) => a - b);
  const median = sharp[Math.floor(sharp.length / 2)] || 0;
  let prev = null;
  for (const it of items) {
    it.flags = it.flags.filter(f => f !== 'mossa' && f !== 'doppione');
    if (it.kind !== 'photo') { prev = null; continue; }
    if (photos.length >= 4 && it.sharp < Math.min(60, median * .25)) it.flags.push('mossa');
    if (prev && Math.abs(it.date - prev.date) < 10 * 60e3 && hamming(it.hash, prev.hash) <= 6) {
      // tiene la più nitida
      if (it.sharp >= prev.sharp && !prev.flags.includes('doppione')) prev.flags.push('doppione');
      else it.flags.push('doppione');
    }
    prev = it;
  }
}
export function localScore(it) {
  let s = 1;
  if (it.kind === 'photo') s += Math.min(1, Math.log10(1 + it.sharp) / 3);
  if (it.bright < .12 || it.bright > .93) s -= .4;
  if (it.flags.includes('mossa')) s -= .8;
  if (it.flags.includes('doppione')) s -= .8;
  if (it.ai?.score) s += (it.ai.score - 3) * .5;
  if (it.kind === 'video') s += .3;
  return s;
}

/* ---------- fotogrammi a piena risoluzione, su richiesta ---------- */
const cache = new Map(); // chiave -> Promise<ImageBitmap>
const live = new Map();  // chiave -> ImageBitmap pronta e ancora aperta
function drop(key, p) { live.delete(key); p.then(b => b.close?.()).catch(() => {}); }
// Immagine già pronta, oppure null. Non restituisce mai un'immagine già liberata.
export const readyBitmap = (it, maxDim) => live.get(it.id + '@' + maxDim) || null;
export function photoBitmap(it, maxDim) {
  const key = it.id + '@' + maxDim;
  if (cache.has(key)) { const p = cache.get(key); cache.delete(key); cache.set(key, p); return p; }
  const p = (async () => {
    const k = Math.min(1, maxDim / Math.max(it.w, it.h));
    const size = k < 1 ? { resizeWidth: Math.round(it.w * k), resizeHeight: Math.round(it.h * k), resizeQuality: 'medium' } : {};
    let b;
    try { b = await createImageBitmap(it.src, size); }
    catch {
      await new Promise(r => setTimeout(r, 200));
      try { b = await createImageBitmap(it.src); } catch { it.broken = true; return it.thumb; } // mai fermare tutto per una foto
    }
    if (cache.get(key) === p) live.set(key, b);
    return b;
  })();
  cache.set(key, p);
  while (cache.size > 10) { const [k0, p0] = cache.entries().next().value; cache.delete(k0); drop(k0, p0); }
  return p;
}
export function dropBitmaps() { for (const [k, p] of cache) drop(k, p); cache.clear(); }

// Lettore sequenziale di fotogrammi di un video per l'esportazione.
export async function openVideoReader(it, maxDim) {
  const input = new Input({ source: new BlobSource(it.file), formats: ALL_FORMATS });
  const track = await input.getPrimaryVideoTrack();
  const k = Math.min(1, maxDim / Math.max(it.w, it.h));
  const sink = new CanvasSink(track, { width: Math.round(it.w * k / 2) * 2, height: Math.round(it.h * k / 2) * 2, fit: 'fill', poolSize: 3 });
  return { sink, input };
}

// Audio originale di un video come AudioBuffer (solo il tratto usato).
export async function videoAudio(it, start, end) {
  const input = new Input({ source: new BlobSource(it.file), formats: ALL_FORMATS });
  const track = await input.getPrimaryAudioTrack();
  if (!track || !(await track.canDecode())) return [];
  const sink = new AudioBufferSink(track), out = [];
  for await (const w of sink.buffers(start, end)) out.push(w);
  return out;
}

// Miniatura JPEG senza metadati per l'AI (ricodificata da canvas: niente EXIF, niente GPS).
export async function aiThumb(it, size = 512) {
  const src = it.kind === 'photo' ? await photoBitmap(it, size) : it.thumb;
  const k = Math.min(1, size / Math.max(src.width, src.height));
  const c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  return new Promise(res => c.toBlob(res, 'image/jpeg', .8));
}
