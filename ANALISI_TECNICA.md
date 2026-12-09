# PoC "d1 webcam decisions": analisi tecnica

*18/11/2026. Analisi soltanto: non ho ancora scritto codice.*

## 1. Cosa mostra lo screenshot

Lo screenshot viene dalla demo open source **ivanfioravanti/mlx-d1-gestures**. Per ogni frame della webcam il modello **LiquidAI d1-2B** risponde, in **un solo forward pass** (solo prefill, *zero token generati*), a 4 domande tipizzate:

| Domanda | Tipo d1 | Output |
|---|---|---|
| Che gesto fa la mano? | `choice` (9 opzioni) | `choice`, `confidence`, `probabilities{}`: le barre a destra |
| Che espressione ha il viso? | `choice` (6 opzioni) | come sopra |
| Dov'è la mano? | `box` | `{left, top, right, bottom}` normalizzati 0–1 + `found` |
| Dov'è il viso? | `box` | come sopra |

Numeri della demo, misurati dall'autore su un **M5 Max**: ~60–75 ms per decisione, ~600 token di input per frame, 12–14 decisioni/s. Lo screenshot riporta anche i grafici di GPU/ANE e della potenza (W), letti con `mactop`.

## 2. Correzioni alle premesse

| Premessa | Come stanno le cose |
|---|---|
| "Serve LFM-VL **e** d1" | **Per il loop real-time basta d1.** d1-2B *è già* un VLM: è il post-training decisionale di **LFM3-VL-2B** (backbone LFM3, 1.92B parametri, 24 layer). LFM-VL è un modello *generativo*: produce testo token per token, quindi è più lento e va parsato. Nella PoC può servire solo come extra on-demand, per esempio un pulsante "descrivi la scena" (vedi §5). |
| "Usiamo oMLX" | È possibile, **con un limite importante**: l'oMLX installato espone `POST /v1/systemone` e carica d1 nativamente, **ma nello schema della richiesta accetta solo `noul`, `choice` e `score`. I tipi `box` e `boxes` non ci sono.** Quindi oMLX fornisce gesto ed espressione ma **non i riquadri** dello screenshot (vedi §3). |
| Backend "Core AI GPU / Neural Engine" | Nella demo richiedono **macOS 27 + Xcode 27**. Questo Mac ha **macOS 26.6.2**, quindi qui sono **fuori portata**. Resta il backend MLX, che è comunque quello di riferimento. |
| Riusare la demo | Il repo **non ha una LICENSE**: va trattato come "tutti i diritti riservati". Lo usiamo come riferimento architetturale e scriviamo codice nostro. I pesi d1 sono sotto **LFM Open License v1.0**: da leggere prima di qualunque uso non sperimentale. |

## 3. Cosa c'è già su questa macchina (verificato)

- **Hardware:** Apple **M5 Pro**, **24 GB** di memoria unificata, macOS 26.6.2.
- **oMLX 0.7.4.dev1**, in ascolto su `127.0.0.1:8000`. Richiede una API key (risponde `API key required`). Cartella dei modelli: `~/.omlx/models`.
  - Python incluso nell'app: `mlx 0.32.4`, **`mlx-vlm 0.7.11`** (il minimo richiesto da d1), `mlx-lm 0.32.3`.
  - `mlx_vlm/models/d1_lfm3_vl/` è presente, quindi il codice del modello d1 c'è già.
  - `omlx/engine/decision.py` → `DecisionEngine`, con `D1Model` tra i modelli supportati.
  - `POST /v1/systemone` accetta `images: [base64 data URI]`, che è un'estensione di oMLX. `state` non può essere `null`, quindi serve almeno una stringa.
  - `POST /v1/decisions` è la variante "OpenAI Decisions" (predicate/choice/score).
  - `grep box` nel codice oMLX di d1/API non trova nulla: **i box non sono esposti**.
- **Modelli già scaricati:** `LiquidAI/LFM3-VL-2B-MLX-4bit` (generativo), `LFM3-1.7B-MLX-8bit`, `mlx-community/clef-flash-4bit` (decisionale, solo testo), `parakeet-tdt-0.6b-v3` (speech-to-text).
- **Manca:** **`LiquidAI/d1-2B-MLX-8bit`** (~2.2 GB). Esistono anche le varianti `-4bit` e `-fp16`.
- Il Python di sistema è 3.9, troppo vecchio. `uv` però è disponibile, e conviene un venv dedicato con Python ≥ 3.11.

## 4. Architetture possibili

### Opzione A: solo oMLX (la più rapida, ma senza box)

```
Browser (getUserMedia → canvas 640px → JPEG q≈0.85 → base64)
   └─ POST http://127.0.0.1:8000/v1/systemone  { model: "d1-2B-MLX-8bit",
         state: "A webcam frame.", images: ["data:image/jpeg;base64,…"],
         questions: { hand: {type:"choice",…}, face: {type:"choice",…} } }
   ← { answers: { hand:{choice,confidence,probabilities}, face:{…} },
       usage:{ input_tokens, output_tokens:0 } }
```

- **Pro:** nessun backend da scrivere (basta una pagina HTML statica). Ci pensa oMLX a caricare, scaricare e tenere caldo il modello. Abbiamo già la cache KV e le metriche.
- **Contro:** **niente bounding box**. C'è un po' di overhead HTTP, JSON e base64 (stimato in pochi ms, da misurare). La API key resterebbe nel browser: va bene in locale, ma meglio un piccolo proxy. Anche CORS va configurato: oggi `cors_origins` vale `*`.

### Opzione B: backend Python con mlx-vlm in-process (consigliata, parità con lo screenshot)

```
Browser ──JPEG raw (POST /run)──► Backend FastAPI/uvicorn (venv uv, mlx-vlm ≥ 0.7.11)
                                    ├─ model = mlx_vlm.load("LiquidAI/d1-2B-MLX-8bit")
                                    ├─ model.system_one(None, QUESTIONS, media=[PIL])
                                    │    → choice + box (tutti i tipi d1)
                                    ├─ /metrics  ← mactop --headless (GPU/ANE/W)
                                    └─ /describe → proxy a oMLX /v1/chat/completions (LFM3-VL)
```

- **Pro:** supporta **tutti i tipi di domanda** (`box`, `boxes`, `number`, `score`…), con latenza minima. Le domande sono configurabili a runtime e i box si disegnano sopra il video. È lo stesso schema della demo.
- **Contro:** è un processo in più da gestire. **Attenzione alla memoria:** se anche oMLX carica d1 ci sono due copie da 2.2 GB. Con 24 GB va comunque bene, ma conviene non caricarlo in oMLX.

### Opzione C: ibrida (A ora, B dopo)

Si parte con A per validare l'accuratezza di gesto ed espressione sui nostri casi, poi si aggiunge il micro-backend B quando servono i box. Il frontend resta lo stesso e cambia solo l'endpoint.

**Raccomandazione: B**, perché lo screenshot ha i box come elemento centrale. oMLX resta il server per LFM3-VL (feature "descrivi") e per eventuali altri modelli.

## 5. Ruolo di LFM3-VL (facoltativo)

d1 non genera testo: decide su opzioni predefinite. Se serve qualcosa di **aperto**, come "cosa c'è sullo sfondo?" o una didascalia, si chiama **LFM3-VL-2B-MLX-4bit** (già in oMLX) via `/v1/chat/completions` con `image_url` base64, **su richiesta e non a ogni frame**. Costa centinaia di ms o qualche secondo e non deve bloccare il loop d1. Va bene anche un 2° pannello asincrono.

## 6. Dettagli tecnici del loop

**Acquisizione (browser)**
- `getUserMedia({video:{width:{ideal:1280},height:{ideal:720}}})`.
- Si ridimensiona su canvas a **640 px di larghezza** (640×360 in 16:9) e si codifica in JPEG q 0.85.
- **Un solo request in volo alla volta:** il frame successivo parte solo dopo la risposta. Così non si accumula backlog e si ha sempre il frame più recente.
- Il FPS reale coincide con le decisioni/s. Il video resta fluido perché è il `<video>` nativo, e i box sono overlay in CSS (percentuali).

**Inferenza**
- Allo startup un **warm-up** con un'immagine grigia evita il primo frame lento (~1.5 s). Da provare anche `model.compile()`, che la doc cita per la velocità.
- Token in input: l'immagine 640×360 vale ~220 token, più domande e criteri, per ~600 totali. **Più opzioni e domande significano più token e più latenza**, quindi i criteri vanno tenuti brevi.
- Si mostra un box solo se `found ≥ soglia` (la demo usa 0.70; d1 restituisce box da 0.5 in su).
- Per stabilizzare l'UI, una media mobile esponenziale (EMA) sulle probabilità smorza lo sfarfallio tra frame consecutivi. È un'aggiunta nostra, non c'è nella demo.

**Domande di partenza** (schema d1)
```python
QUESTIONS = {
  "hand": {"type": "choice", "instructions": "What gesture is the person making with their hand?",
           "criteria": {"thumbs_up": "...", "thumbs_down": "...", "ok": "...", "peace": "...",
                        "open_palm": "...", "pointing": "...", "heart": "...", "fist": "...",
                        "none": "No hand gesture, or no hand visible"}},
  "face": {"type": "choice", "instructions": "What is the person's facial expression?",
           "criteria": {"smile": "...", "sad": "...", "surprised": "...", "thinking": "...",
                        "neutral": "...", "none": "No face visible"}},
  "hand_box": {"type": "box", "instructions": "Where is the hand making the gesture?"},
  "face_box": {"type": "box", "instructions": "Where is the person's face?"},
}
```
Le domande e le lingue si possono cambiare senza riaddestrare nulla: d1 supporta anche l'italiano.

**Metriche** (pannello in basso nello screenshot)
- `brew install mactop`, poi `mactop --headless --count 0 -i 500`, che produce JSON per campione (`gpu_active`, `ane_active`, `total_power`). Il backend lo espone su `/metrics` e il frontend disegna gli ultimi 60 s.
- KPI in pagina: ms per decisione (lato server), round trip (lato client), input tokens, output tokens (sempre 0), decisioni/s.

## 7. Prestazioni attese su M5 Pro (stima, da misurare)

Il prefill è compute-bound e scala con i core GPU. L'M5 Pro ha circa la metà dei core GPU dell'M5 Max su cui è stata misurata la demo (~60–75 ms). **Stima: ~100–150 ms per decisione, cioè ~7–10 decisioni/s** con 8 bit. La variante **4 bit** potrebbe guadagnare qualcosa, a scapito di un'accuratezza da verificare. Il primo test della PoC sarà proprio questa misura.

## 8. Rischi e punti aperti

1. **Accuratezza sui gesti ambigui.** Nello screenshot un pollice in su, ruotato, viene letto come "Thumbs down 70%". Servono un piccolo set di frame di test e soglie tarate (la doc stessa dice di calibrare le soglie sui propri dati).
2. **`state` vuoto in oMLX:** non accetta `null`. Va verificato che una stringa neutra non sposti le probabilità.
3. **Versioni:** mlx-vlm ≥ 0.7.11 (la demo con Core AI fissa 0.7.12). Nel venv B conviene bloccare la versione.
4. **Licenze:** LFM Open License v1.0 per i pesi; nessuna licenza sul repo demo.
5. **Privacy:** tutto resta locale (bind su 127.0.0.1). Non si salvano frame su disco salvo che lo decidiamo esplicitamente.

## 9. Piano PoC proposto (quando si passa al codice)

1. `hf download LiquidAI/d1-2B-MLX-8bit`, poi una prova CLI: `python -m mlx_vlm decide --model … --questions '…'` su una foto.
2. Backend B (FastAPI): `/run`, `/questions`, `/status`, `/metrics`, più warm-up.
3. Frontend `index.html`: video, overlay box, barre di probabilità, KPI, grafici.
4. Misura della latenza 8 bit vs 4 bit su M5 Pro e taratura delle soglie su 20–30 frame.
5. (Facoltativo) `/describe` con LFM3-VL via oMLX.

## 10. Piano di dettaglio del backend Python (opzione B)

> **Scope deciso (20/11/2026).** La **PoC 1** gira **solo in locale** e contiene solo il necessario: d1 via mlx-vlm, `/run` + `/status`, un frontend con webcam, riquadri, barre e KPI, e domande fisse nel codice.
> **Rimandati alla fase 2:**
> - grafici mactop e `/metrics`;
> - `/describe` con LFM3-VL;
> - `/questions` modificabile a runtime;
> - EMA anti-sfarfallio;
> - tutta la parte di produzione: dove gira l'inferenza (Mac, GPU Linux, dispositivo dell'utente), TLS, autenticazione, rate limit, scalabilità, GDPR e AI Act.

### Quanto è complesso

**Poco.** La parte di ML è una sola chiamata, già verificata nel mlx-vlm 0.7.11 installato (`mlx_vlm/models/d1_lfm3_vl/api.py:284`):

```python
model.system_one(state, questions, media=None, score_readout=..., abstain_below=None, set_size=None) -> dict
```

Il tipo `box` è implementato in `d1_lfm3_vl/box.py`. Il backend è quindi un **wrapper HTTP sottile**:

| Parte | Righe stimate | Difficoltà |
|---|---|---|
| Caricamento modello, warm-up, `decide()` | ~40 | bassa |
| API FastAPI (`/run`, `/questions`, `/status`, `/metrics`, statico) | ~100 | bassa |
| Validazione domande (`model.engine.named(q)`, già fornita da mlx-vlm) | ~20 | bassa |
| Sampler mactop (subprocess + ring buffer di 60 s) | ~50 | media (parsing dell'output) |
| Proxy `/describe` verso oMLX (LFM3-VL) | ~30 | bassa |
| **Totale backend** | **~250** | |
| Frontend `index.html` (video, overlay, barre, grafici) | ~400–500 | **qui sta il grosso del lavoro** |

L'unico punto delicato è la **concorrenza**: MLX non va chiamato da più thread contemporaneamente. Per questo l'inferenza gira in un **executor a thread singolo**, e il client ha comunque un solo request in volo alla volta.

### Strumenti: sì, uv

- Progetto `uv` con `pyproject.toml` e `uv.lock`, quindi versioni ripetibili. Python **3.12** gestito da uv: quello di sistema (3.9) non va bene.
- Dipendenze bloccate: `mlx-vlm==0.7.11` (la stessa che usa oMLX, già testata con d1), `fastapi`, `uvicorn`, `pillow`, `httpx` (per il proxy a oMLX).
- Avvio con `uv run poc-d1`, oppure `uv run uvicorn app.main:app --port 8049`.
- Modello in cache HF: `uv run hf download LiquidAI/d1-2B-MLX-8bit`. Non va messo nella cartella di oMLX, così oMLX non lo carica in doppio.
- Metriche: `brew install mactop` (oggi non è installato). È facoltativo: senza, il pannello metriche resta disattivato.

### Struttura

```
RiconoscimentoVideo/
├─ pyproject.toml          # uv, entry point "poc-d1"
├─ uv.lock
├─ app/
│  ├─ main.py              # FastAPI: route + lifespan (load + warm-up)
│  ├─ engine.py            # load(), decide(img, questions), lock/executor, timing
│  ├─ questions.py         # QUESTIONS di default + validazione
│  ├─ metrics.py           # mactop --headless → ring buffer 60 s
│  └─ describe.py          # proxy facoltativo → oMLX /v1/chat/completions
├─ static/index.html       # frontend vanilla JS
└─ samples/                # 20–30 frame di test + atteso (per tarare le soglie)
```

### API

| Metodo | Path | Input | Output |
|---|---|---|---|
| POST | `/run` | JPEG raw (`image/jpeg`, ≤ 4 MB) | `{answers, usage{input_tokens, output_tokens:0}, ms}` |
| GET/POST | `/questions` | `{questions:{…}}` (≤ 12 domande) | domande attive (400 se non valide) |
| GET | `/status` | | modello, pronto sì/no, mactop sì/no |
| GET | `/metrics` | | ultimi 60 s `{t, gpu, ane, watts}` |
| POST | `/describe` | JPEG + prompt | testo LFM3-VL (non streaming) |
| GET | `/` | | `index.html` |

Bind solo su `127.0.0.1`.

### Milestone (ognuna verificabile da sola)

1. **Setup:** `uv init` + dipendenze + download del modello, poi il test CLI `uv run python -m mlx_vlm decide --model LiquidAI/d1-2B-MLX-8bit …` su una foto. *Fatto quando* l'output JSON contiene choice + box.
2. **Engine:** `engine.py` con warm-up e uno script di benchmark (mediana di 30 run, 8 bit vs 4 bit). *Fatto quando* abbiamo i ms reali su M5 Pro.
3. **API:** `/run`, `/questions`, `/status`. *Fatto quando* `curl --data-binary @foto.jpg` restituisce le risposte.
4. **Frontend:** webcam, overlay dei box, barre, KPI. *Fatto quando* il loop live gira nel browser.
5. **Metriche:** mactop e grafici.
6. **Taratura:** frame in `samples/`, soglie `found` e `confidence`, EMA anti-sfarfallio.
7. *(facoltativo)* `/describe` con LFM3-VL via oMLX.

## Fonti

- [ivanfioravanti/mlx-d1-gestures](https://github.com/ivanfioravanti/mlx-d1-gestures)
- [LiquidAI/d1-2B (Hugging Face)](https://huggingface.co/LiquidAI/d1-2B)
- [Liquid AI Docs: d1](https://docs.liquid.ai/lfm/models/d1), [Decision Models](https://docs.liquid.ai/lfm/models/decision-models), [Decision Model Guide](https://docs.liquid.ai/guides/decision-model-guide), [MLX inference](https://docs.liquid.ai/lfm/inference/mlx)
- [oMLX](https://omlx.ai), [jundot/omlx](https://github.com/jundot/omlx)
- Verifiche locali: `/Applications/oMLX.app/Contents/Resources/omlx/server.py` (`/v1/systemone`), `omlx/engine/decision.py`, `omlx/models/d1.py`, schema `SystemOneQuestion.type = Literal["noul","choice","score"]`.
