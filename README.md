# Rullino

**Foto e video diventano un film, nel tuo browser.**

Scegli foto e video dal telefono o dal computer. Rullino:

- li mette in ordine di scatto, leggendo l'EXIF delle foto e i metadati dei video;
- scarta le foto mosse e i doppioni;
- fa muovere le immagini, con zoom lenti e transizioni;
- aggiunge un cartello con data e didascalia a ogni nuovo giorno;
- li monta a tempo di musica;
- ti restituisce un **MP4**.

Tutto lato client. I file non vengono mai caricati su un server.

## Funzioni
- **Ordine cronologico automatico.** La data viene da EXIF `DateTimeOriginal` per le foto e da `creationTime` per MP4 e MOV. Se manca, si usa la data del file.
- **Analisi sul dispositivo** (non è AI generativa): nitidezza, doppioni, luminosità, punto d'interesse per gli zoom. Con «Durata totale» tiene gli scatti migliori.
- **Quattro stili:** Cinema (bande nere, dissolvenze), Ritmo (tagli veloci), Album (foto con cornice su sfondo sfocato), Super 8 (grana, toni caldi, luci, data in sovrimpressione).
- **Foto HEIC dell'iPhone su ogni browser:** Safari le legge da sé; negli altri browser le decodifica [libheif](https://github.com/strukturag/libheif) in WebAssembly, inclusa nel sito e scaricata solo la prima volta che serve. Data di scatto letta dall'EXIF del file HEIC. Le foto verticali in un video orizzontale, e viceversa, appaiono su uno sfondo sfocato.
- **Musica:**
  - composta nel browser in 4 atmosfere, senza diritti d'autore;
  - oppure il tuo brano, di cui stima il ritmo per tagliare a tempo;
  - oppure solo l'audio dei video.
  
  Quando parlano i video, la musica si abbassa.
- **Esportazione:**
  - formati 16:9, 9:16 (Reels e Storie) e 1:1;
  - 720p o 1080p;
  - codec **H.264** (si apre ovunque) o **AV1** (file più leggero), se il browser lo sa codificare. **AV2** verrà aggiunto quando i browser lo supporteranno.
  - Su telefono c'è anche «Condividi».
- **Regia AI facoltativa.** Scrive titolo, didascalie e musica, dà un voto agli scatti e indica il soggetto. Può essere:
  - **locale:** Ollama, LM Studio, llama.cpp, Jan;
  - **esterna:** Claude, OpenAI, OpenRouter.
  
  L'AI attiva è sempre visibile in alto. Ogni invio chiede conferma e mostra le miniature. → [docs/AI.md](docs/AI.md)

## Privacy
Vedi [PRIVACY.md](PRIVACY.md). In sintesi:
- nessun CDN, font o statistica di terzi;
- una Content-Security-Policy che permette connessioni solo verso l'AI scelta;
- miniature per l'AI ricodificate senza EXIF né GPS;
- chiavi API solo in memoria, a meno che tu scelga di ricordarle.

## Usarlo
- **Online:** dopo il deploy su GitHub Pages, all'indirizzo `https://claudioaccolito.github.io/movie/`.
- **In locale** (utile anche per le AI locali su Safari):
  ```sh
  python3 -m http.server 8000
  # apri http://localhost:8000
  ```
  Serve un server, perché i moduli ES non si caricano da `file://`.

### Browser
Servono WebCodecs e WebAudio, cioè una versione recente di Chrome, Edge, Safari (17+) o Firefox (130+).

| Situazione | Cosa succede |
|---|---|
| Foto HEIC dell'iPhone | Safari le legge da sé; negli altri browser si usa libheif in WebAssembly (circa 2 MB, scaricati una volta sola). |
| Browser senza AAC (es. Chromium per Linux) | L'audio viene codificato in Opus. |

### Pubblicare su GitHub Pages
In *Settings → Pages → Source* scegli **GitHub Actions**. Il workflow `.github/workflows/pages.yml` pubblica ogni push su `main`.

## Struttura
```
index.html          pagina e Content-Security-Policy
css/app.css         stile (chiaro/scuro, telefono/desktop)
js/app.js           interfaccia, anteprima, consenso e registro privacy
js/media.js         lettura file, date, miniature, analisi locale
js/heic.js          decodifica HEIC/HEIF (nativa o libheif WebAssembly)
js/demo.js          dimostrazione animata della pagina iniziale
js/render.js        piano di montaggio e disegno dei fotogrammi
js/music.js         musica generata, BPM, mix audio
js/export.js        codifica MP4 (WebCodecs + Mediabunny)
js/ai.js            fornitori AI e prompt di regia
vendor/             Mediabunny, libheif e font inclusi (vedi vendor/README.md)
```
Non c'è un passaggio di build: sono file statici in JavaScript moderno.

## Idee per il futuro
- Modello di visione eseguito nel browser (WebGPU), come quarta opzione «locale senza installare nulla».
- Codifica in un Web Worker con OffscreenCanvas.
- AV2, quando arriverà nei browser.

## Licenza
MIT per il codice del progetto. I file in `vendor/` mantengono le proprie licenze (MPL-2.0, LGPL-3.0, SIL OFL 1.1).
