"""Salvataggio dei frame etichettati per il test set (blocco A).

Il nome del file contiene le etichette, nello stesso formato che legge
scripts/evaluate.py:  samples/<gesto>__<espressione>__<data-ora>.jpg
"""

from datetime import datetime
from pathlib import Path

from .questions import QUESTIONS

SAMPLES_DIR = Path(__file__).resolve().parent.parent / "samples"


def save_sample(jpeg: bytes, hand: str, face: str) -> dict:
    """Salva il frame JPEG con le etichette nel nome e restituisce file e totale.

    Solleva ValueError se un'etichetta non è un'opzione valida delle domande.
    """
    for name, value in (("hand", hand), ("face", face)):
        if value not in QUESTIONS[name]["criteria"]:
            raise ValueError(f"'{value}' non è un'opzione valida per '{name}'")

    SAMPLES_DIR.mkdir(exist_ok=True)
    # Data e ora fino ai millisecondi: nomi unici e in ordine di scatto.
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S-%f")[:-3]
    path = SAMPLES_DIR / f"{hand}__{face}__{stamp}.jpg"
    path.write_bytes(jpeg)
    return {"file": path.name, "count": count_samples()}


def count_samples() -> int:
    """Quante foto etichettate ci sono nel test set."""
    return len(list(SAMPLES_DIR.glob("*__*__*.jpg"))) if SAMPLES_DIR.exists() else 0
