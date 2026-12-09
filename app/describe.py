"""«Descrivi la scena» (blocco B): una descrizione libera del frame con LFM3-VL.

d1 decide tra opzioni note; per una frase libera serve un modello GENERATIVO.
Lo carichiamo con mlx-vlm dentro questo stesso processo, come d1: nessun server
esterno da tenere acceso. Il modello si carica al PRIMO uso (~1,5 GB in memoria),
non all'avvio, perché la funzione è occasionale.

Modello, prompt e lunghezza massima si cambiano in config.toml.
"""

import threading
import time

from mlx_vlm import apply_chat_template, generate, load
from PIL import Image

from . import config
from .gpu import GPU_LOCK

_model = None
_processor = None
_load_lock = threading.Lock()  # evita due caricamenti se arrivano due click insieme


def _ensure_loaded() -> None:
    """Carica LFM3-VL la prima volta che serve."""
    global _model, _processor
    with _load_lock:
        if _model is None:
            _model, _processor = load(config.DESCRIBE_MODEL)


def describe(image: Image.Image) -> dict:
    """Chiede a LFM3-VL una frase sul frame. Restituisce testo, ms e token generati."""
    start = time.perf_counter()
    _ensure_loaded()
    prompt = apply_chat_template(_processor, _model.config, config.DESCRIBE_PROMPT, num_images=1)
    with GPU_LOCK:  # la GPU è condivisa con d1
        result = generate(
            _model, _processor, prompt, image=[image],
            max_tokens=config.DESCRIBE_MAX_TOKENS, temperature=config.DESCRIBE_TEMPERATURE,
        )
    return {
        "text": result.text.strip(),
        "ms": round((time.perf_counter() - start) * 1000),  # include il caricamento al primo uso
        "output_tokens": result.generation_tokens,
        "model": config.DESCRIBE_MODEL,
    }
