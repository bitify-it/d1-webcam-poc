"""Il modello d1-2B: caricamento, warm-up e una decisione per immagine.

È l'unico modulo che conosce mlx-vlm. Se in futuro (fase 2) cambiamo runtime,
per esempio Transformers su GPU Linux, cambia solo questo file.
"""

import time

from huggingface_hub import try_to_load_from_cache
from mlx_vlm import load
from PIL import Image

from . import config
from .gpu import GPU_LOCK
from .questions import QUESTIONS

# Modello da usare: si cambia in config.toml (o con DECIDE_MODEL=...).
MODEL_ID = config.DECIDE_MODEL

_model = None

# Domande attive: all'avvio quelle di default, poi modificabili dalla pagina
# (set_questions). Restano in memoria fino al riavvio del server.
MAX_QUESTIONS = 12  # più domande = più token di input = più latenza
_questions: dict = dict(QUESTIONS)


def load_model() -> None:
    """Carica d1 in memoria (la prima volta lo scarica) e fa un warm-up.

    Il warm-up su un'immagine grigia evita che il primo frame vero sia lento
    (compilazione dei kernel Metal, allocazioni).
    """
    global _model
    # Avviso esplicito del download (~2,2 GB): load() mostrerebbe solo la sua barra,
    # l'utente capisce che il primo avvio è lungo e non è un blocco. Sonda su
    # config.json: se è in cache, il repo è già stato scaricato.
    if try_to_load_from_cache(MODEL_ID, "config.json") is None:
        print("Model not in cache: downloading ~2.2 GB to ~/.cache/huggingface (first run only) ...")
    _model, _ = load(MODEL_ID)
    # Controllo subito che le domande siano valide: meglio fallire all'avvio
    # che al primo frame.
    _model.engine.named(QUESTIONS)
    decide(Image.new("RGB", (640, 360), "gray"))


def is_ready() -> bool:
    """True quando il modello è caricato e pronto a rispondere."""
    return _model is not None


def get_questions() -> dict:
    """Le domande attive."""
    return _questions


def set_questions(questions: dict) -> dict:
    """Sostituisce le domande attive dopo averle validate con d1.

    Solleva ValueError con un messaggio leggibile se non sono valide.
    """
    global _questions
    if not isinstance(questions, dict) or not 1 <= len(questions) <= MAX_QUESTIONS:
        raise ValueError(f"expected 1 to {MAX_QUESTIONS} questions, as an object name -> question")
    _model.engine.named(questions)  # la validazione di mlx-vlm spiega cosa non va
    _questions = questions
    return _questions


def reset_questions() -> dict:
    """Torna alle domande di default di questions.py."""
    global _questions
    _questions = dict(QUESTIONS)
    return _questions


def decide(image: Image.Image) -> dict:
    """Risponde a tutte le domande attive su un'immagine, in un solo forward pass.

    Restituisce il dizionario di d1 (`answers`, `usage`) più `ms`, il tempo
    di inferenza misurato lato server.
    """
    if _model is None:
        raise RuntimeError("model not loaded yet")
    # MLX non va usato da più thread insieme: il lock è condiviso con describe.py.
    with GPU_LOCK:
        start = time.perf_counter()
        # Primo argomento = state testuale: None perché l'unico input è l'immagine.
        out = _model.system_one(None, _questions, media=[image])
        out["ms"] = round((time.perf_counter() - start) * 1000, 1)
    return out
