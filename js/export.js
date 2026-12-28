// Codifica MP4 nel browser (WebCodecs + Mediabunny). Nessun dato lascia il dispositivo.
import { Output, Mp4OutputFormat, BufferTarget, CanvasSource, AudioBufferSource, QUALITY_HIGH,
  getFirstEncodableVideoCodec, getFirstEncodableAudioCodec, canEncodeVideo } from '../vendor/mediabunny.min.mjs';
import { drawFrame, activeSegs } from './render.js';
import { photoBitmap, openVideoReader } from './media.js';
import { buildAudio, SR } from './music.js';

export const FPS = 30;

export async function codecSupport(w, h) {
  const out = {};
  for (const c of ['avc', 'av1']) { try { out[c] = await canEncodeVideo(c, { width: w, height: h, frameRate: FPS }); } catch { out[c] = false; } }
  return out;
}

export async function makeVideo(cv, P, o, { onProgress, signal }) {
  const W = cv.width, H = cv.height, cx = cv.getContext('2d');
  const order = o.codec === 'av1' ? ['av1', 'avc'] : ['avc', 'av1'];
  const vcodec = await getFirstEncodableVideoCodec(order, { width: W, height: H, frameRate: FPS });
  if (!vcodec) throw new Error('Questo browser non sa codificare video MP4. Prova Chrome, Edge, Safari o Firefox aggiornati.');

  const wantAudio = o.music !== 'none' || o.vidAudio;
  let audio = null;
  if (wantAudio) audio = await buildAudio(P, o, s => onProgress(0, s), signal);
  const acodec = audio ? await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: SR }) : null;

  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const vsrc = new CanvasSource(cv, { codec: vcodec, bitrate: QUALITY_HIGH, keyFrameInterval: 2 });
  output.addVideoTrack(vsrc, { frameRate: FPS });
  let asrc = null;
  if (audio && acodec) { asrc = new AudioBufferSource({ codec: acodec, bitrate: QUALITY_HIGH }); output.addAudioTrack(asrc); }
  await output.start();
  if (asrc) await asrc.add(audio);

  const maxDim = Math.round(Math.max(W, H) * 1.25);
  const readers = new Map(); // seg -> { gen, last, input }
  const nF = Math.ceil(P.total * FPS);
  const t0 = performance.now(), skipped = new Set();
  try {
    for (let i = 0; i < nF; i++) {
      if (signal?.aborted) throw new DOMException('annullato', 'AbortError');
      const t = i / FPS, srcs = new Map(), act = activeSegs(P, t);
      for (const seg of act) {
        if (seg.kind === 'video') {
          let r = readers.get(seg);
          if (!r) {
            let sink, input;
            try { ({ sink, input } = await openVideoReader(seg.it, maxDim)); } catch { skipped.add(seg.it); }
            const ts = [];
            for (let k = i; k < nF && k / FPS < seg.start + seg.dur; k++) ts.push(seg.vStart + Math.min(k / FPS - seg.start, seg.it.dur - .05));
            r = { gen: sink?.canvasesAtTimestamps(ts), last: null, input };
            readers.set(seg, r);
          }
          // se un video si interrompe, resta l'ultimo fotogramma buono e il film continua
          if (r.gen) try { const nx = await r.gen.next(); if (nx.value) r.last = nx.value.canvas; } catch { r.gen = null; skipped.add(seg.it); }
          srcs.set(seg, r.last || seg.it.thumb);
        } else {
          const it = seg.it;
          srcs.set(seg, it ? (it.kind === 'photo' ? await photoBitmap(it, maxDim) : it.thumb) : null);
        }
      }
      for (const [seg, r] of readers) if (!act.includes(seg)) { try { r.gen?.return(); r.input?.dispose?.(); } catch {} readers.delete(seg); }
      drawFrame(cx, t, P, srcs);
      await vsrc.add(t, 1 / FPS);
      if (i % 5 === 0) {
        const el = (performance.now() - t0) / 1000, left = i > 30 ? el / i * (nF - i) : null;
        onProgress(i / nF, `Fotogramma ${i} di ${nF}` + (left != null ? ` · circa ${fmtSec(left)} alla fine` : ''));
      }
    }
    onProgress(1, 'Chiudo il file');
    await output.finalize();
  } catch (e) {
    try { await output.cancel(); } catch {}
    throw e;
  } finally {
    for (const r of readers.values()) { try { r.gen?.return(); r.input?.dispose?.(); } catch {} }
  }
  const blob = new Blob([output.target.buffer], { type: 'video/mp4' });
  for (const s of P.segs) if (s.it?.broken) skipped.add(s.it);
  return { blob, skipped: skipped.size, vcodec, acodec: asrc ? acodec : null, W, H, secs: P.total, audioDropped: !!(audio && !acodec) };
}

export const fmtSec = s => s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;
