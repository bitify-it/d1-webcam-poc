"""Metriche della macchina (blocco B): uso di GPU e Neural Engine e watt di tutto il Mac.

I dati vengono da `mactop` (brew install mactop), lanciato in modalità headless:
stampa un campione JSON ogni 500 ms. Un thread li legge e tiene gli ultimi 60 s.

mactop parte alla prima richiesta di /metrics e si ferma da solo quando nessuno
chiede più dati per IDLE_STOP_S secondi (pagina chiusa): così non consuma CPU per niente.
"""

import json
import shutil
import subprocess
import threading
import time
from collections import deque

INTERVAL_MS = 500
HISTORY_S = 60
IDLE_STOP_S = 10

_samples: deque = deque(maxlen=HISTORY_S * 1000 // INTERVAL_MS)
_lock = threading.Lock()        # protegge _samples
_start_lock = threading.Lock()  # evita di avviare due mactop
_process: subprocess.Popen | None = None
_last_request = 0.0


def available() -> bool:
    """True se mactop è installato."""
    return shutil.which("mactop") is not None


def latest() -> list[dict]:
    """Ultimi 60 s di campioni {t, gpu, ane, watts}. Avvia mactop se serve."""
    global _last_request
    _last_request = time.monotonic()
    _ensure_running()
    with _lock:
        return list(_samples)


def _ensure_running() -> None:
    """Avvia mactop e il thread che ne legge l'output, se non sono già attivi."""
    global _process
    # Lock: FastAPI può servire due richieste insieme, e non vogliamo due mactop.
    with _start_lock:
        if not available() or (_process and _process.poll() is None):
            return
        _process = subprocess.Popen(
            ["mactop", "--headless", "--count", "0", "-i", str(INTERVAL_MS)],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
        )
        threading.Thread(target=_read, args=(_process,), daemon=True).start()


def _read(process: subprocess.Popen) -> None:
    """Legge i campioni finché la pagina li chiede, poi ferma mactop."""
    # mactop stampa un array JSON una riga alla volta: "[{...}", ",{...}", …, "]"
    for line in process.stdout:
        line = line.strip().lstrip("[,").rstrip("]")
        try:
            soc = json.loads(line)["soc_metrics"]
        except (ValueError, KeyError):
            continue  # riga vuota o campione incompleto: lo saltiamo
        sample = {
            "t": time.time(),
            "gpu": round(soc["gpu_active"], 1),
            "ane": round(soc["ane_active"], 1),
            "watts": round(soc["total_power"], 1),
        }
        with _lock:
            _samples.append(sample)
        if time.monotonic() - _last_request > IDLE_STOP_S:
            break
    process.terminate()
