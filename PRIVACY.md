# Privacy e sicurezza

**In breve:** Rullino è una pagina statica. Tutto il lavoro avviene nel tuo browser:

- legge foto e video;
- analizza nitidezza e doppioni;
- fa il montaggio;
- crea la musica;
- codifica l'MP4.

Nessun server riceve i tuoi file.

## Cosa resta sul dispositivo, sempre
- Foto, video e brani musicali. Il browser li legge con l'accesso ai file che concedi tu, e le copie in memoria spariscono alla chiusura della pagina.
- Il video finale, creato in memoria. Lo scarichi tu, oppure lo passi a un'app con «Condividi».
- Le impostazioni (stile, formato, AI scelta), salvate in `localStorage`. Si cancellano con «Dimentica impostazioni e chiavi».

## Cosa può uscire, e solo se lo scegli
Solo se accendi una **regia AI** e confermi la finestra che mostra destinazione e contenuto:

- da 4 a 24 miniature JPEG ricodificate, lato lungo 512 px, senza EXIF né GPS;
- le date dei giorni;
- il testo delle istruzioni.

| Fornitore | Dove vanno i dati |
|---|---|
| Nessuna AI (predefinito) | Da nessuna parte |
| Ollama, LM Studio, llama.cpp, Jan | A `localhost`, cioè un programma sul tuo computer |
| Claude (Anthropic) | `api.anthropic.com`, secondo l'informativa Anthropic |
| OpenAI / OpenRouter | `api.openai.com` / `openrouter.ai`, secondo le loro informative |

Ogni invio viene registrato nel *Registro degli invii* della sessione.

## Garanzie tecniche
- **Content-Security-Policy restrittiva:** script, stili e font arrivano solo dal sito stesso. Le connessioni sono permesse solo verso `localhost`, `127.0.0.1`, `api.anthropic.com`, `api.openai.com` e `openrouter.ai`. Ogni altro host è bloccato dal browser.
- **Niente risorse di terzi:** nessun CDN, nessun Google Fonts, nessuna statistica, nessun cookie. Le librerie (Mediabunny, libheif) e i font sono inclusi nel repository.
- **`referrer` disattivato:** le richieste non rivelano da quale pagina partono.
- **Chiavi API:** stanno in memoria. Solo se spunti «Ricorda le chiavi» vengono salvate in `localStorage` su quel dispositivo.
- **Miniature senza metadati:** sono ridisegnate su canvas e riesportate in JPEG, quindi l'EXIF originale (GPS, modello, data esatta) non viene copiato.
- **Il video finale** non contiene la posizione né i nomi dei file originali.

## Segnalare un problema di sicurezza
Apri una *security advisory* privata nel repository GitHub, invece di una issue pubblica.
