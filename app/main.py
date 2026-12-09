"""Server HTTP della PoC: la pagina web e i suoi endpoint.

- GET  /        la pagina (static/index.html)
- GET  /status  il modello è pronto?
- POST /run     body = JPEG grezzo  ->  risposte di d1 in JSON
- POST /samples?hand=..&face=..  body = JPEG  ->  salva il frame nel test set
- GET/POST /questions, POST /questions/reset  domande attive (modificabili dalla pagina)
- POST /describe  body = JPEG  ->  frase libera da LFM3-VL (generativo, su richiesta)
- GET  /metrics  ultimi 60 s di GPU %, Neural Engine % e watt (via mactop)

Host, porta e modelli sono in config.toml. Di default ascolta solo su 127.0.0.1:
tutto resta sulla macchina locale.
"""

import io
from contextlib import asynccontextmanager
from pathlib import Path

import uvicorn
from fastapi import FastAPI, HTTPException, Request
from fastapi.staticfiles import StaticFiles
from PIL import Image, UnidentifiedImageError
from starlette.concurrency import run_in_threadpool

from . import config, describe, engine, metrics, samples

HOST, PORT = config.HOST, config.PORT
MAX_IMAGE_BYTES = 4 * 1024 * 1024  # un frame 640px in JPEG pesa ~50 KB
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """All'avvio carica il modello, così la prima richiesta è già veloce."""
    # I messaggi del terminale sono in inglese: il repo è pubblico.
    print(f"Loading {engine.MODEL_ID} ...")
    engine.load_model()
    print(f"Ready: http://{HOST}:{PORT}")
    yield


app = FastAPI(title="PoC d1", lifespan=lifespan)


@app.get("/status")
def status() -> dict:
    """Stato del server, usato dalla pagina per sapere quale modello gira."""
    return {"model": engine.MODEL_ID, "describe_model": config.DESCRIBE_MODEL, "ready": engine.is_ready()}


async def read_image(request: Request) -> tuple[bytes, Image.Image]:
    """Legge il body come JPEG: restituisce i byte e l'immagine decodificata (400 se non valido)."""
    body = await request.body()
    if not body or len(body) > MAX_IMAGE_BYTES:
        raise HTTPException(400, "a JPEG image up to 4 MB is required")
    try:
        return body, Image.open(io.BytesIO(body)).convert("RGB")
    except UnidentifiedImageError:
        raise HTTPException(400, "unreadable image")


@app.post("/run")
async def run_frame(request: Request) -> dict:
    """Riceve un frame JPEG e restituisce le risposte di d1."""
    _, image = await read_image(request)
    # decide() è sincrona e occupa la GPU: la eseguiamo fuori dall'event loop.
    return await run_in_threadpool(engine.decide, image)


@app.post("/describe")
async def describe_frame(request: Request) -> dict:
    """Descrizione libera del frame con LFM3-VL. Più lenta di d1: solo su richiesta."""
    _, image = await read_image(request)
    return await run_in_threadpool(describe.describe, image)


@app.get("/questions")
def get_questions() -> dict:
    """Le domande che d1 riceve a ogni frame."""
    return engine.get_questions()


@app.post("/questions")
async def set_questions(request: Request) -> dict:
    """Cambia le domande. Body: {"questions": {nome: domanda, ...}}."""
    body = await request.json()
    try:
        return engine.set_questions(body.get("questions"))
    except (ValueError, TypeError) as e:
        raise HTTPException(400, str(e))


@app.post("/questions/reset")
def reset_questions() -> dict:
    """Torna alle domande di default."""
    return engine.reset_questions()


@app.get("/metrics")
def machine_metrics() -> dict:
    """Ultimi 60 s di uso GPU/ANE e watt (vuoto se mactop non è installato)."""
    return {"available": metrics.available(), "samples": metrics.latest()}


@app.get("/samples")
def samples_count() -> dict:
    """Quante foto ci sono nel test set."""
    return {"count": samples.count_samples()}


@app.post("/samples")
async def save_sample(request: Request, hand: str, face: str) -> dict:
    """Salva il frame ricevuto in samples/ con le etichette scelte nella pagina."""
    body, _ = await read_image(request)  # decodifica solo per rifiutare file non validi
    try:
        return samples.save_sample(body, hand, face)
    except ValueError as e:
        raise HTTPException(400, str(e))


# Montato per ultimo, così non copre /status e /run.
app.mount("/", StaticFiles(directory=STATIC_DIR, html=True), name="static")


def run() -> None:
    """Entry point di `uv run poc-d1`."""
    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")


if __name__ == "__main__":
    run()
