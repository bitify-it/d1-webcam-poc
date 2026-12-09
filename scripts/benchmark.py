"""Misura la latenza di d1 su questa macchina, senza HTTP né browser.

Uso:
    uv run python scripts/benchmark.py [immagine.jpg] [ripetizioni]

Con DECIDE_MODEL=LiquidAI/d1-2B-MLX-4bit si confronta il 4 bit con l'8 bit.
Senza immagine usa un frame grigio 640x360 (misura solo la velocità).
"""

import json
import statistics
import sys
import time

from PIL import Image

from app import engine


def main() -> None:
    path = sys.argv[1] if len(sys.argv) > 1 else None
    runs = int(sys.argv[2]) if len(sys.argv) > 2 else 30
    image = Image.open(path).convert("RGB") if path else Image.new("RGB", (640, 360), "gray")
    # Stessa risoluzione che usa il browser: 640 px di larghezza.
    image.thumbnail((640, 640))

    start = time.perf_counter()
    engine.load_model()  # include il warm-up
    print(f"modello: {engine.MODEL_ID}  caricamento+warm-up: {time.perf_counter() - start:.1f} s")

    times = [engine.decide(image)["ms"] for _ in range(runs)]
    out = engine.decide(image)
    print(f"ms per decisione su {runs} run: mediana {statistics.median(times):.1f}, "
          f"min {min(times):.1f}, max {max(times):.1f}  ->  ~{1000 / statistics.median(times):.1f} decisioni/s")
    print(f"token di input: {out['usage']['input_tokens']}, token generati: {out['usage']['output_tokens']}")
    print(json.dumps(out["answers"], indent=1, ensure_ascii=False))


if __name__ == "__main__":
    main()
