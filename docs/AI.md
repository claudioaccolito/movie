# Configurare la regia AI

Rullino funziona **senza alcuna AI**. Senza AI:

- i titoli vengono dalle date;
- la scelta degli scatti usa un'analisi locale (nitidezza, doppioni, luminosità);
- lo zoom va verso il punto più ricco di dettagli.

Se accendi un'AI, questa guarda alcune miniature e poi:

- scrive titolo, sottotitolo e didascalie;
- sceglie l'atmosfera della musica;
- dà un voto agli scatti;
- indica dove si trova il soggetto, per gli zoom.

L'AI attiva è sempre indicata dall'etichetta in alto a destra:

| Etichetta | Significato |
|---|---|
| 🟢 **AI spenta · tutto sul dispositivo** | Nessun dato esce dal browser. |
| 🔵 **AI locale · …** | I dati vanno solo a un programma sul tuo computer o nella tua rete. |
| 🔴 **AI esterna · … → host** | I dati vanno a un servizio su Internet, solo dopo la tua conferma. |

Prima di **ogni** invio compare una finestra che mostra:

- la destinazione esatta;
- le miniature che verranno inviate;
- cosa contengono e cosa no.

Ogni invio finisce nel *Registro degli invii* (pulsante «Privacy» o tocco sull'etichetta).

## Cosa viene inviato

- Da 4 a 24 miniature JPEG (12 se non cambi il numero), lato lungo 512 px. Sono **ricodificate da canvas**, quindi senza EXIF, senza GPS, senza modello del telefono e senza nome del file.
- Le date (AAAA-MM-GG) dei giorni presenti nel video.
- Il testo delle istruzioni di regia, visibile in `js/ai.js`.

Non vengono mai inviati i file originali, i video, l'audio, i nomi dei file o la posizione.

---

## AI locali (i dati restano sul tuo computer)

### Ollama

1. Installa Ollama da <https://ollama.com>.
2. Scarica un modello che vede le immagini, per esempio:
   ```sh
   ollama pull qwen2.5vl:7b      # ottimo equilibrio
   ollama pull gemma3:4b         # più leggero
   ```
3. Permetti alla pagina di parlare con Ollama (CORS). Sostituisci l'indirizzo con quello dove usi Rullino:
   ```sh
   # macOS
   launchctl setenv OLLAMA_ORIGINS "https://TUO-UTENTE.github.io"
   # Linux (systemd): sudo systemctl edit ollama  e aggiungi
   #   [Service]
   #   Environment="OLLAMA_ORIGINS=https://TUO-UTENTE.github.io"
   # Windows (PowerShell)
   setx OLLAMA_ORIGINS "https://TUO-UTENTE.github.io"
   ```
   Riavvia Ollama.
4. In Rullino apri **Regia AI → Ollama** e premi **Prova connessione**.

> Chrome può chiedere il permesso di «accedere ad altri dispositivi della rete locale»: serve per raggiungere `localhost`. Safari può bloccare le richieste da una pagina `https` verso `http://localhost`. In quel caso apri Rullino in locale (vedi README) o usa Chrome o Firefox.

### LM Studio

1. Scarica un modello con visione, per esempio Qwen2.5-VL o Gemma 3.
2. Apri *Developer*, avvia il server e attiva **Enable CORS**.
3. In Rullino scegli **LM Studio, llama.cpp, Jan**, con indirizzo `http://localhost:1234/v1`.

### llama.cpp

```sh
llama-server -hf ggml-org/gemma-3-4b-it-GGUF --port 8080
```
Usa l'indirizzo `http://localhost:8080/v1`.

### Un server nella tua rete (es. un PC con GPU)

La Content-Security-Policy accetta solo `localhost` e `127.0.0.1`. Per un altro indirizzo hai due strade:
- un tunnel SSH (`ssh -L 11434:localhost:11434 pc-con-gpu`);
- aggiungere l'indirizzo a `connect-src` in `index.html` nella tua copia del progetto.

---

## AI esterne (i dati escono dal dispositivo)

### Claude (Anthropic)

1. Crea un account su <https://platform.claude.com>. È separato dagli abbonamenti claude.ai e si paga a consumo.
2. **Imposta un limite di spesa** nella console.
3. Crea una chiave in *API Keys* e incollala in Rullino.
4. Scegli il modello:
   - **Opus 5.5**, la qualità migliore;
   - **Sonnet 5.5**;
   - **Haiku 5.5**, il più economico.

Come avviene la chiamata:
- Parte direttamente dal browser verso `api.anthropic.com`, con l'intestazione `anthropic-dangerous-direct-browser-access`.
- Nessun server intermedio vede la chiave o le immagini.
- La chiave resta in memoria e sparisce alla chiusura della pagina, a meno che tu spunti «Ricorda le chiavi su questo dispositivo».

> ⚠️ Una chiave salvata nel browser può essere usata da chiunque usi quel browser. Usa una chiave dedicata, con limite di spesa basso, e revocala quando non serve più.

### OpenAI o OpenRouter

1. Crea una chiave nella console del servizio e imposta un limite di spesa.
2. In Rullino scegli il servizio, incolla la chiave e scrivi il nome di un modello che accetta immagini.

### Aggiungere un altro servizio compatibile OpenAI

Nella tua copia del progetto:
1. Aggiungi l'host a `connect-src` nella `<meta http-equiv="Content-Security-Policy">` di `index.html`.
2. Aggiungi l'opzione al campo `url` del fornitore `openai` in `js/ai.js`.

La CSP è voluta: anche se qualcuno riuscisse a iniettare codice nella pagina, il browser rifiuterebbe di inviare dati a host non elencati.
