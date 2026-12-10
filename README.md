# d1 webcam decisions — a local PoC

[![CI](https://github.com/bitify-it/d1-webcam-poc/actions/workflows/ci.yml/badge.svg)](https://github.com/bitify-it/d1-webcam-poc/actions/workflows/ci.yml)
![Platform: Apple Silicon](https://img.shields.io/badge/platform-Apple%20Silicon-black?logo=apple)
![Python 3.12](https://img.shields.io/badge/python-3.12-blue?logo=python&logoColor=white)
![License MIT](https://img.shields.io/badge/license-MIT-yellow)
![122 ms per decision](https://img.shields.io/badge/decision-122%20ms-orange)
![0 tokens generated](https://img.shields.io/badge/tokens%20generated-0-green)

🇮🇹 **Leggi in italiano: [README.it.md](README.it.md)**

A small proof of concept: **webcam → LiquidAI d1-2B → hand gesture + facial
expression + bounding boxes**, in real time, on Apple Silicon. No cloud, no API
keys: frames never leave the machine.

d1 is a *decision model*: it answers typed questions (`choice`, `box`, …) in a
**single forward pass**, **generating zero tokens**. It runs in-process with
[mlx-vlm] inside a thin FastAPI backend.

![The demo page: webcam with hand/face boxes, probability bars, metrics charts and KPIs](assets/readme-demo.jpg)

## What you get

- A web page (vanilla JS, no framework, no build step; UI auto-detects English/Italian
  with an EN/IT switch): live video, bounding boxes over it, probability bars, KPIs
  (ms per decision, HTTP round trip, input/output tokens, decisions per second).
- **Metrics panel**: GPU %, Neural Engine %, watts (last 60 s), sampled with
  [mactop] and served by `/metrics`.
- **Live questions editor**: rewrite the questions from the page; d1 validates them
  and uses them from the next frame. No retraining, no restart.
- **"Describe the scene"**: one free sentence about the frame from the generative
  LFM3-VL model — also loaded in-process, on demand. This is the deliberate contrast:
  deciding (d1, ~120 ms, 0 tokens) vs writing (LFM3-VL, ~250 ms per sentence).
- **Test-set helpers**: capture labeled frames straight from the page (they stay on
  your disk) and score accuracy offline with `scripts/evaluate.py`.

## Quick start

Requirements: an Apple Silicon Mac and [uv].

```bash
uv sync
uv run poc-d1
```

Open <http://127.0.0.1:8049> and press **«Start camera»**.

**First run:** the model (`LiquidAI/d1-2B-MLX-8bit`, ~2.2 GB) is downloaded
automatically from Hugging Face into your standard HF cache (`~/.cache/huggingface`)
— a few minutes depending on your connection, and ~2.5 GB of free disk. The terminal
shows a progress bar while it downloads. To prefetch it ahead of time instead:

```bash
uv run hf download LiquidAI/d1-2B-MLX-8bit
```

The metrics panel needs `brew install mactop` (optional: without it, the panel stays
off). Use Safari or Chrome: in-app/embedded browsers often block `getUserMedia`.

## Benchmarks (M5 Pro, 24 GB, 8-bit)

- model load + warm-up: **~4 s**
- **122 ms per decision** (median of 30 runs), **~8.2 decisions/s**
- **570 input tokens, 0 generated**
- HTTP round trip ≈ model time: FastAPI overhead is negligible

Conditions: Mac plugged in, GPU idle. On battery with other GPU load, times roughly
double. Reproduce with:

```bash
uv run python scripts/benchmark.py "" 30    # gray frame, 30 runs
```

## Configuration

One file, `config.toml`: decide/describe models, prompt, host and port. Any value can
be overridden with an environment variable for quick tests:

```bash
DECIDE_MODEL=LiquidAI/d1-2B-MLX-4bit uv run poc-d1
```

## API

| Method | Path | Input | Output |
|---|---|---|---|
| POST | `/run` | raw JPEG (`image/jpeg`, ≤ 4 MB) | `{answers, usage, ms}` |
| GET/POST | `/questions` | full question map (≤ 12 questions) | active questions (400 if invalid) |
| GET | `/status` | | model, ready, mactop |
| GET | `/metrics` | | last 60 s of `{t, gpu, ane, watts}` |
| POST | `/describe` | raw JPEG | one sentence + timing |
| POST | `/samples` | raw JPEG + `?hand=..&face=..` | saves a labeled frame locally |
| GET | `/` | | the web page |

Binds to `127.0.0.1` only.

## Model provenance & licensing

- **Weights**: official [`LiquidAI/d1-2B-MLX-8bit`](https://huggingface.co/LiquidAI/d1-2B-MLX-8bit)
  repo on Hugging Face (the 8-bit quantization of `LiquidAI/d1-2B`, backbone
  LFM3-VL-2B). Downloaded to your HF cache; **not** part of this repository.
- **Weights license**: [LFM Open License v1.0](https://docs.liquid.ai/lfm/help/model-license).
  Read it before any non-experimental use.
- **This repository's code**: MIT (see [LICENSE](LICENSE)). Written from scratch. The
  public demo [ivanfioravanti/mlx-d1-gestures] was an architectural reference only:
  it has no license and **no code was copied from it**.
- A deeper (Italian) write-up of the design analysis is in [ANALISI_TECNICA.md](ANALISI_TECNICA.md).

## Non-Apple Silicon?

This PoC is written and benchmarked on **Apple Silicon**, the only tested target.
What to expect elsewhere:

- `uv sync` installs (MLX ships Linux/Windows wheels too) and the app starts, model
  download included.
- Without an Apple GPU, MLX runs on CPU: expect seconds per frame, not 122 ms — not
  real-time.
- The metrics panel degrades gracefully (`mactop` is macOS-only): it shows
  "mactop not installed" and everything else keeps working.

For real speed on other hardware the runtime must change: `app/engine.py` is the
**only** module importing mlx-vlm. Reimplementing `load_model()`/`decide()` with
`transformers` (PyTorch weights of `LiquidAI/d1-2B`, `trust_remote_code`) or
llama.cpp is the path — answer decoding (boxes, calibration) lives in
`mlx_vlm/models/d1_lfm3_vl/` and would need porting. Contributions welcome.

## Not for production

This is a PoC: no auth, no TLS, no rate limiting, single uvicorn worker. MLX is not
thread-safe — every model call (`/run`, `/describe`) goes through one lock
(`app/gpu.py`), and each extra worker would load another copy of the model.

## Layout

| Path | Responsibility |
|---|---|
| `config.toml` + `app/config.py` | configuration: models, prompt, port |
| `app/questions.py` | the typed questions for d1 (`X_box` = box of question `X`) |
| `app/engine.py` | the **only** module importing mlx-vlm: load, warm-up, `decide()` |
| `app/gpu.py` | `GPU_LOCK`, shared by d1 and LFM3-VL |
| `app/main.py` | FastAPI routes and static files |
| `app/metrics.py` | `mactop --headless` sampler, 60 s ring buffer |
| `app/describe.py` | on-demand captioning with LFM3-VL (in-process) |
| `app/samples.py` | labeled frame capture for the test set |
| `static/` | the page: `index.html`, `style.css`, `app.js` + small feature scripts |
| `scripts/benchmark.py` | latency without HTTP |
| `scripts/evaluate.py` | accuracy on `samples/` (labels in filenames: `gesture__expression__name.jpg`) |

## Gotchas we hit

- **Continuity Camera**: without a pinned `deviceId` macOS may hand your nearby
  iPhone to the browser (it wakes up and adds latency). The page pins the camera you
  pick in the selector; use the built-in one for benchmarks.
- Bars are `<span>`s: without `display: block` the width is ignored and they never
  move. Yes, this cost us an evening.
- More questions/options = more input tokens = more latency. Keep criteria short.

[uv]: https://docs.astral.sh/uv/
[mlx-vlm]: https://github.com/BlaizeML/mlx-vlm
[mactop]: https://github.com/macleans/mactop
[ivanfioravanti/mlx-d1-gestures]: https://github.com/ivanfioravanti/mlx-d1-gestures
