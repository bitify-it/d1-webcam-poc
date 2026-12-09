"""Legge config.toml (nella cartella principale del progetto).

Tutti i moduli prendono da qui modelli e impostazioni: c'è un solo posto da
modificare. Alcuni valori si possono sovrascrivere con variabili d'ambiente,
comode per una prova veloce senza toccare il file.
"""

import os
import tomllib
from pathlib import Path

CONFIG_FILE = Path(__file__).resolve().parent.parent / "config.toml"

with CONFIG_FILE.open("rb") as f:
    _cfg = tomllib.load(f)

# Modelli: ID Hugging Face o percorso locale.
DECIDE_MODEL: str = os.environ.get("DECIDE_MODEL", _cfg["models"]["decide"])
DESCRIBE_MODEL: str = os.environ.get("DESCRIBE_MODEL", _cfg["models"]["describe"])

# «Descrivi la scena»
DESCRIBE_PROMPT: str = os.environ.get("DESCRIBE_PROMPT", _cfg["describe"]["prompt"])
DESCRIBE_MAX_TOKENS: int = _cfg["describe"]["max_tokens"]
DESCRIBE_TEMPERATURE: float = _cfg["describe"]["temperature"]

# Server
HOST: str = _cfg["server"]["host"]
PORT: int = int(os.environ.get("PORT", _cfg["server"]["port"]))
