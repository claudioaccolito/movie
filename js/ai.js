// Fornitori di "regia AI". Ognuno dichiara il proprio livello di privacy:
//   off      -> nessuna AI, niente esce dal dispositivo
//   local    -> un server sul tuo computer o nella tua rete (Ollama, LM Studio, llama.cpp…)
//   external -> un servizio su Internet (Anthropic, OpenAI, OpenRouter): i dati escono dal dispositivo
// Le chiamate partono solo dopo il consenso mostrato da app.js.

export const PROVIDERS = {
  off: {
    level: 'off', name: 'Nessuna AI', badge: 'sul dispositivo',
    desc: 'Titoli dalle date, scelta degli scatti con l\'analisi locale. Nessun dato esce.',
    fields: []
  },
  ollama: {
    level: 'local', name: 'Ollama', badge: 'locale',
    desc: 'Un modello che gira sul tuo computer. Le miniature vanno solo a quel programma.',
    fields: [
      { id: 'url', label: 'Indirizzo', type: 'url', def: 'http://localhost:11434' },
      { id: 'model', label: 'Modello con visione', type: 'text', def: 'qwen2.5vl:7b', hint: 'es. qwen2.5vl:7b, gemma3:4b, llava:7b' }
    ],
    help: `<ol><li>Installa Ollama da ollama.com.</li><li>Scarica un modello che vede le immagini:<pre>ollama pull qwen2.5vl:7b</pre></li><li>Permetti a questa pagina di parlargli (una volta sola), poi riavvia Ollama:<pre># macOS
launchctl setenv OLLAMA_ORIGINS "${location.origin}"
# Linux (systemd)
sudo systemctl edit ollama   # aggiungi: Environment="OLLAMA_ORIGINS=${location.origin}"
# Windows (PowerShell)
setx OLLAMA_ORIGINS "${location.origin}"</pre></li><li>Premi «Prova connessione».</li></ol><p>Il browser potrebbe chiederti il permesso di accedere ai dispositivi della rete locale: serve per raggiungere Ollama.</p>`
  },
  openaiLocal: {
    level: 'local', name: 'LM Studio, llama.cpp, Jan', badge: 'locale',
    desc: 'Qualsiasi server locale compatibile OpenAI. Le miniature restano sul tuo computer.',
    fields: [
      { id: 'url', label: 'Indirizzo base', type: 'url', def: 'http://localhost:1234/v1', hint: 'LM Studio :1234 · llama.cpp :8080 · Jan :1337' },
      { id: 'model', label: 'Modello', type: 'text', def: '', hint: 'lascia vuoto per il primo disponibile' },
      { id: 'key', label: 'Chiave (se il server la chiede)', type: 'password', def: '', secret: true }
    ],
    help: `<ol><li><b>LM Studio</b>: carica un modello con visione (es. Qwen2.5-VL, Gemma 3), apri «Developer», attiva il server e l'opzione CORS.</li><li><b>llama.cpp</b>:<pre>llama-server -hf ggml-org/gemma-3-4b-it-GGUF --port 8080</pre>e usa <code>http://localhost:8080/v1</code>.</li><li>Premi «Prova connessione».</li></ol>`
  },
  anthropic: {
    level: 'external', name: 'Claude (Anthropic)', badge: 'esterna',
    desc: 'Molto bravo a scrivere e a capire le foto. Le miniature vengono inviate ad Anthropic.',
    host: 'api.anthropic.com', policy: 'https://www.anthropic.com/legal/privacy',
    fields: [
      { id: 'key', label: 'Chiave API Anthropic', type: 'password', def: '', secret: true, hint: 'inizia con sk-ant-' },
      { id: 'model', label: 'Modello', type: 'select', def: 'claude-opus-5-5', options: [['claude-opus-5-5', 'Claude Opus 5.5 · migliore'], ['claude-sonnet-5-5', 'Claude Sonnet 5.5 · equilibrato'], ['claude-haiku-5-5', 'Claude Haiku 5.5 · economico']] }
    ],
    help: `<ol><li>Crea un account su platform.claude.com e una chiave in «API Keys».</li><li>Imposta un limite di spesa mensile nella console: è la tua rete di sicurezza.</li><li>Incolla qui la chiave. Resta in memoria finché la pagina è aperta, a meno che tu scelga di ricordarla.</li></ol><p>I costi sono a consumo, separati dagli abbonamenti Claude. Una regia con 12 miniature costa pochi centesimi o meno.</p>`
  },
  openai: {
    level: 'external', name: 'OpenAI o OpenRouter', badge: 'esterna',
    desc: 'GPT o centinaia di modelli tramite OpenRouter. Le miniature vengono inviate al servizio scelto.',
    hostFrom: 'url', policy: null,
    fields: [
      { id: 'url', label: 'Servizio', type: 'select', def: 'https://api.openai.com/v1', options: [['https://api.openai.com/v1', 'OpenAI'], ['https://openrouter.ai/api/v1', 'OpenRouter']] },
      { id: 'key', label: 'Chiave API', type: 'password', def: '', secret: true },
      { id: 'model', label: 'Modello con visione', type: 'text', def: '', hint: 'es. il nome di un modello che accetta immagini' }
    ],
    help: `<ol><li>Crea una chiave nella console del servizio e imposta un limite di spesa.</li><li>Scegli un modello che accetta immagini.</li></ol><p>Per usare altri servizi compatibili, aggiungili alla riga <code>connect-src</code> della Content-Security-Policy in <code>index.html</code> (vedi docs/AI.md).</p>`
  }
};

export const hostOf = (id, cfg) => {
  const p = PROVIDERS[id];
  if (p.host) return p.host;
  try { return new URL(cfg.url).host; } catch { return '?'; }
};

const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['title', 'subtitle', 'mood', 'days', 'images'],
  properties: {
    title: { type: 'string' },
    subtitle: { type: 'string' },
    mood: { type: 'string', enum: ['allegro', 'calmo', 'nostalgico', 'epico'] },
    days: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['day', 'caption'], properties: { day: { type: 'string' }, caption: { type: 'string' } } } },
    images: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'score', 'x', 'y'], properties: { n: { type: 'integer' }, score: { type: 'integer' }, x: { type: 'number' }, y: { type: 'number' } } } }
  }
};

export function buildPrompt(picks, days) {
  return `Sei il regista di un video ricordo montato automaticamente. Ti mostro ${picks.length} immagini in ordine cronologico, ognuna preceduta dalla sua etichetta (img N, giorno).
Giorni del video: ${days.join(', ')}.
Scrivi in italiano, tono caldo e sobrio, senza emoji. Non inventare nomi di persone o luoghi che non si riconoscono con certezza.
Rispondi SOLO con un oggetto JSON con questi campi:
- "title": titolo del video, massimo 5 parole
- "subtitle": massimo 6 parole (può contenere il periodo)
- "mood": una tra "allegro", "calmo", "nostalgico", "epico"
- "days": per ogni giorno elencato {"day": "AAAA-MM-GG", "caption": didascalia di massimo 7 parole}
- "images": per ogni immagine {"n": numero, "score": da 1 a 5 quanto è riuscita e significativa, "x": 0-1, "y": 0-1 centro del soggetto principale}`;
}

const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob); });

function parseJSON(text) {
  const s = String(text || '').replace(/```(?:json)?/g, '');
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b < a) throw new Error('La risposta non contiene JSON');
  return JSON.parse(s.slice(a, b + 1));
}

async function http(url, init, signal) {
  let r;
  try { r = await fetch(url, { ...init, signal, referrerPolicy: 'no-referrer', credentials: 'omit' }); }
  catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error('Connessione non riuscita. ' + (url.startsWith('http://') ? 'Il server locale è acceso e accetta richieste da questa pagina (CORS)?' : 'Controlla la rete.'));
  }
  const txt = await r.text();
  if (!r.ok) {
    let msg = txt.slice(0, 300);
    try { const j = JSON.parse(txt); msg = j.error?.message || j.error || msg; } catch {}
    throw new Error(`Errore ${r.status}: ${msg}`);
  }
  try { return JSON.parse(txt); } catch { throw new Error('Risposta non valida dal server'); }
}

// Prova di connessione: elenca i modelli disponibili (non invia immagini).
export async function testProvider(id, cfg, signal) {
  if (id === 'ollama') { const j = await http(cfg.url.replace(/\/$/, '') + '/api/tags', {}, signal); return (j.models || []).map(m => m.name); }
  if (id === 'openaiLocal' || id === 'openai') {
    const j = await http(cfg.url.replace(/\/$/, '') + '/models', { headers: cfg.key ? { Authorization: 'Bearer ' + cfg.key } : {} }, signal);
    return (j.data || []).map(m => m.id);
  }
  if (id === 'anthropic') {
    const j = await http('https://api.anthropic.com/v1/models?limit=20', { headers: anthropicHeaders(cfg) }, signal);
    return (j.data || []).map(m => m.id);
  }
  return [];
}

function anthropicHeaders(cfg) {
  return { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' };
}

// Esegue la regia. images: [{ blob, label }]. Restituisce l'oggetto JSON della regia.
export async function direct(id, cfg, prompt, images, signal) {
  const data = await Promise.all(images.map(i => b64(i.blob)));
  if (id === 'anthropic') {
    if (!cfg.key) throw new Error('Inserisci la chiave API');
    const content = [];
    images.forEach((im, i) => { content.push({ type: 'text', text: im.label }); content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: data[i] } }); });
    content.push({ type: 'text', text: prompt });
    const body = { model: cfg.model, max_tokens: 4000, output_config: { effort: 'low', format: { type: 'json_schema', schema: SCHEMA } }, messages: [{ role: 'user', content }] };
    const headers = anthropicHeaders(cfg);
    if (cfg.model !== 'claude-haiku-5-5') { body.fallbacks = 'default'; headers['anthropic-beta'] = 'server-side-fallback-2026-07-01'; }
    const j = await http('https://api.anthropic.com/v1/messages', { method: 'POST', headers, body: JSON.stringify(body) }, signal);
    if (j.stop_reason === 'refusal') throw new Error('Claude ha rifiutato la richiesta per queste immagini.');
    const text = (j.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    return { result: parseJSON(text), usage: j.usage, model: j.model };
  }
  if (id === 'ollama') {
    const msg = { role: 'user', content: images.map(i => i.label).join('\n') + '\n\n' + prompt, images: data };
    const j = await http(cfg.url.replace(/\/$/, '') + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ model: cfg.model, stream: false, format: SCHEMA, messages: [msg], options: { temperature: .4 } }) }, signal);
    return { result: parseJSON(j.message?.content), model: cfg.model };
  }
  if (id === 'openaiLocal' || id === 'openai') {
    let model = cfg.model;
    if (!model) { const list = await testProvider(id, cfg, signal); model = list[0]; if (!model) throw new Error('Nessun modello caricato sul server'); }
    const content = [];
    images.forEach((im, i) => { content.push({ type: 'text', text: im.label }); content.push({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + data[i] } }); });
    content.push({ type: 'text', text: prompt });
    const headers = { 'content-type': 'application/json' };
    if (cfg.key) headers.Authorization = 'Bearer ' + cfg.key;
    const j = await http(cfg.url.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers, body: JSON.stringify({ model, messages: [{ role: 'user', content }], max_tokens: 3000 }) }, signal);
    return { result: parseJSON(j.choices?.[0]?.message?.content), usage: j.usage, model };
  }
  throw new Error('Nessuna AI selezionata');
}
