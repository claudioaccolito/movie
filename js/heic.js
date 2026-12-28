// Decodifica HEIC/HEIF (foto iPhone) su ogni browser.
// Prima prova il decoder nativo (Safari); se manca, carica libheif in WebAssembly,
// incluso nel sito: viene scaricato solo la prima volta che serve e gira sul dispositivo.
let lib = null;

export const isHeic = f => /\.(heic|heif)$/i.test(f.name) || /image\/hei[cf]/.test(f.type);

async function load() {
  if (!lib) lib = import('../vendor/libheif-bundle.mjs').then(m => m.default());
  return lib;
}

// Restituisce un Blob JPEG (lato lungo al massimo maxDim) e le dimensioni originali.
export async function heicToJpeg(file, maxDim = 2560) {
  let src;
  try { src = await createImageBitmap(file); } catch { src = null; }
  if (!src) {
    const libheif = await load();
    const decoder = new libheif.HeifDecoder();
    const images = decoder.decode(new Uint8Array(await file.arrayBuffer()));
    if (!images?.length) throw new Error('HEIC illeggibile');
    const img = images[0], w = img.get_width(), h = img.get_height();
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'), data = g.createImageData(w, h);
    await new Promise((res, rej) => img.display(data, d => d ? res() : rej(new Error('HEIC illeggibile'))));
    g.putImageData(data, 0, 0);
    for (const i of images) i.free?.();
    decoder.free?.();
    src = c;
  }
  const W = src.width, H = src.height, k = Math.min(1, maxDim / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  src.close?.(); if (src.getContext) src.width = src.height = 0;
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .92));
  if (!blob) throw new Error('memoria insufficiente');
  return { blob, w: W, h: H, canvas: c };
}
