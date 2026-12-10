# d1 webcam decisions — PoC locale

[![CI](https://github.com/bitify-it/d1-webcam-poc/actions/workflows/ci.yml/badge.svg)](https://github.com/bitify-it/d1-webcam-poc/actions/workflows/ci.yml)
![Piattaforma: Apple Silicon](https://img.shields.io/badge/platform-Apple%20Silicon-black?logo=apple)
![Python 3.12](https://img.shields.io/badge/python-3.12-blue?logo=python&logoColor=white)
![Licenza MIT](https://img.shields.io/badge/license-MIT-yellow)
![122 ms per decisione](https://img.shields.io/badge/decisione-122%20ms-orange)
![0 token generati](https://img.shields.io/badge/token%20generati-0-green)

🇬🇧 **English version: [README.md](README.md)**

Piccola prova di concetto: **webcam → LiquidAI d1-2B → gesto della mano + espressione
del viso + riquadri**, in tempo reale, su Apple Silicon. Niente cloud, niente API
key: i frame non escono mai dalla macchina.

d1 è un *decision model*: risponde a domande tipizzate (`choice`, `box`, …) in **un
solo forward pass**, **senza generare token**. Gira in-process con [mlx-vlm] dentro
un backend FastAPI essenziale.

![La pagina della demo: webcam con riquadri mano/viso, barre di probabilità, grafici e KPI](assets/readme-demo.gif)

## Cosa trovi

- Una pagina web (JS semplice, senza framework né build step; interfaccia inglese o
  italiana auto-dal browser, con selettore EN/IT in alto a destra): video live,
  riquadri sovrapposti, barre di probabilità, KPI (ms per decisione, round trip
  HTTP, token in ingresso/uscita, decisioni/s).
- **Pannello metriche**: GPU %, Neural Engine %, watt (ultimi 60 s), campionati con
  [mactop] ed esposti da `/metrics`.
- **Domande modificabili al volo**: le riscrivi dalla pagina; d1 le valida e le usa
  dal frame successivo. Nessun riaddestramento, nessun riavvio.
- **«Descrivi la scena»**: una frase libera sul frame dal modello generativo
  LFM3-VL, caricato anche lui in-process, solo su richiesta. È il contrasto
  voluto: decidere (d1, ~120 ms, 0 token) contro scrivere (LFM3-VL, ~250 ms a
  frase).
- **Test set**: raccogli frame etichettati direttamente dalla pagina (restano sul
  tuo disco) e misuri l'accuratezza offline con `scripts/evaluate.py`.

## Avvio

Requisiti: Mac Apple Silicon e [uv].

```bash
uv sync
uv run poc-d1
```

Apri <http://127.0.0.1:8049> e premi **«Avvia camera»**.

**Primo avvio:** il modello (`LiquidAI/d1-2B-MLX-8bit`, ~2,2 GB) viene scaricato
automaticamente da Hugging Face nella cache standard (`~/.cache/huggingface`):
qualche minuto in base alla connessione e ~2,5 GB liberi su disco. Nel terminale
vedrai la barra di avanzamento. Se preferisci scaricarlo prima:

```bash
uv run hf download LiquidAI/d1-2B-MLX-8bit
```

Per il pannello metriche serve `brew install mactop` (facoltativo: senza, il
pannello resta spento). Usa Safari o Chrome: i browser integrati nelle app spesso
bloccano `getUserMedia`.

## Misure (M5 Pro, 24 GB, 8 bit)

- caricamento modello + warm-up: **~4 s**;
- **122 ms per decisione** (mediana di 30), **~8,2 decisioni/s**;
- **570 token di input, 0 generati**;
- round trip HTTP ≈ tempo del modello: l'overhead di FastAPI è trascurabile.

Condizioni: Mac in carica e GPU libera. A batteria, con altro carico sulla GPU, i
tempi raddoppiano più o meno. Per ripetere la misura:

```bash
uv run python scripts/benchmark.py "" 30    # frame grigio, 30 run
```

## Configurazione

Un solo file, `config.toml`: modelli (`decide`, `describe`), prompt, host e porta.
Ogni valore si può sovrascrivere al volo con una variabile d'ambiente:

```bash
DECIDE_MODEL=LiquidAI/d1-2B-MLX-4bit uv run poc-d1
```

## API

| Metodo | Path | Input | Output |
|---|---|---|---|
| POST | `/run` | JPEG grezzo (`image/jpeg`, ≤ 4 MB) | `{answers, usage, ms}` |
| GET/POST | `/questions` | mappa completa delle domande (≤ 12) | domande attive (400 se non valide) |
| GET | `/status` | | modello, pronto, mactop |
| GET | `/metrics` | | ultimi 60 s di `{t, gpu, ane, watts}` |
| POST | `/describe` | JPEG grezzo | una frase + tempi |
| POST | `/samples` | JPEG grezzo + `?hand=..&face=..` | salva un frame etichettato in locale |
| GET | `/` | | la pagina web |

Bind solo su `127.0.0.1`.

## Il modello: provenienza e licenze

- **Pesi**: repo ufficiale [`LiquidAI/d1-2B-MLX-8bit`](https://huggingface.co/LiquidAI/d1-2B-MLX-8bit)
  su Hugging Face (quantizzazione 8 bit di `LiquidAI/d1-2B`, backbone LFM3-VL-2B).
  Vengono scaricati nella cache HF; **non** fanno parte di questo repository.
- **Licenza dei pesi**: [LFM Open License v1.0](https://docs.liquid.ai/lfm/help/model-license).
  Da leggere prima di qualsiasi uso non sperimentale.
- **Codice di questo repository**: MIT (vedi [LICENSE](LICENSE)), scritto da zero.
  La demo pubblica [ivanfioravanti/mlx-d1-gestures] è stata solo un riferimento
  architetturale: non ha licenza e **non è stato copiato alcun codice**.
- L'analisi tecnica completa (in italiano) è in [ANALISI_TECNICA.md](ANALISI_TECNICA.md).

## Raccolta del test set

Il modo più semplice è il riquadro **«Test set»** nella pagina: avvia la camera,
scegli gesto ed espressione *giusti* nei menu, premi «Salva frame» (o «Salva tra
3 s» per i gesti a due mani). Il frame finisce in `samples/` già nominato per lo
script, a 640 px come lo vede il modello. Le foto restano locali: `samples/` è in
`.gitignore` perché contiene volti.

```bash
uv run python scripts/evaluate.py
```

## E fuori da Apple Silicon?

Questa PoC è scritta e misurata su **Apple Silicon**, che resta l'unico target
testato. Cosa aspettarsi altrove:

- `uv sync` si installa (MLX pubblica wheel anche per Linux/Windows) e l'app parte,
  download del modello compreso.
- Senza una GPU Apple, MLX gira su CPU: attenditi secondi per frame, non 122 ms:
  non è real-time.
- Il pannello metriche degrada bene (`mactop` esiste solo su macOS): mostra la nota
  "mactop non installato" e tutto il resto continua a funzionare.

Per avere velocità reale su altro hardware va cambiato il runtime: `app/engine.py` è
l'**unico** modulo che importa mlx-vlm. La strada è riscrivere
`load_model()`/`decide()` con `transformers` (pesi PyTorch di `LiquidAI/d1-2B`,
`trust_remote_code`) o llama.cpp — la decodifica delle risposte (riquadri,
calibrazione) vive in `mlx_vlm/models/d1_lfm3_vl/` e andrebbe adattata.
Contribuzioni benvenute.

## Non è per la produzione

È una PoC: niente autenticazione, niente TLS, niente rate limit, un solo worker
uvicorn. MLX non è thread-safe: ogni chiamata ai modelli (`/run`, `/describe`)
passa da un unico lock (`app/gpu.py`) e ogni worker in più caricherebbe un'altra
copia del modello.

## Struttura

| Percorso | Responsabilità |
|---|---|
| `config.toml` + `app/config.py` | configurazione: modelli, prompt, porta |
| `app/questions.py` | le domande tipizzate per d1 (`X_box` = riquadro di `X`) |
| `app/engine.py` | **unico modulo che importa mlx-vlm**: caricamento, warm-up, `decide()` |
| `app/gpu.py` | `GPU_LOCK`, condiviso da d1 e LFM3-VL |
| `app/main.py` | rotte FastAPI e file statici |
| `app/metrics.py` | campionatore `mactop --headless`, buffer di 60 s |
| `app/describe.py` | descrizione on-demand con LFM3-VL (in-process) |
| `app/samples.py` | raccolta frame etichettati per il test set |
| `static/` | la pagina: `index.html`, `style.css`, `app.js` + script di funzione |
| `scripts/benchmark.py` | latenza senza HTTP |
| `scripts/evaluate.py` | accuratezza su `samples/` (etichette nel nome: `gesto__espressione__nome.jpg`) |

## Trappole che abbiamo già incontrato

- **Continuity Camera**: senza `deviceId` fissato, macOS può passare al browser la
  fotocamera dell'iPhone vicino (si accende da solo e aggiunge latenza). La pagina
  fissa la camera scelta nel selettore; per i benchmark usa quella integrata.
- Le barre sono `<span>`: senza `display: block` la larghezza viene ignorata e non
  si muovono. Sì, ci è costata una serata.
- Più domande e opzioni = più token di input = più latenza. Criteri brevi.

[uv]: https://docs.astral.sh/uv/
[mlx-vlm]: https://github.com/BlaizeML/mlx-vlm
[mactop]: https://github.com/macleans/mactop
[ivanfioravanti/mlx-d1-gestures]: https://github.com/ivanfioravanti/mlx-d1-gestures
