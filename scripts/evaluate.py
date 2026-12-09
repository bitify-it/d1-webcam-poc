"""Misura quanto è affidabile d1 su un set di foto etichettate.

Le etichette stanno nel NOME del file, così non serve un foglio a parte:

    samples/<gesto>__<espressione>__<qualsiasi cosa>.jpg
    es.  samples/thumbs_up__smile__01.jpg
         samples/none__neutral__luce-bassa.jpg

I valori ammessi sono le chiavi dei `criteria` in app/questions.py.

Uso:
    uv run python scripts/evaluate.py [cartella]          (default: samples)
    DECIDE_MODEL=LiquidAI/d1-2B-MLX-4bit uv run python scripts/evaluate.py

Stampa: accuratezza per domanda, errori più frequenti, una tabella
soglia -> copertura/accuratezza per scegliere quando "fidarsi" e la latenza.
Gli errori finiscono anche in un CSV accanto alle foto, per riguardarli.
"""

import csv
import statistics
import sys
from collections import Counter
from pathlib import Path

from PIL import Image

from app import engine
from app.questions import QUESTIONS

# Le domande "choice" che valutiamo, nell'ordine in cui compaiono nel nome del file.
LABELED = ["hand", "face"]
THRESHOLDS = [0.0, 0.5, 0.6, 0.7, 0.8, 0.9]
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp"}  # HEIC dell'iPhone: esportare prima in JPEG


def parse_labels(path: Path) -> dict[str, str] | None:
    """Ricava {"hand": ..., "face": ...} dal nome del file, o None se non valido."""
    parts = path.stem.split("__")
    if len(parts) < len(LABELED):
        return None
    labels = dict(zip(LABELED, parts))
    for name, value in labels.items():
        if value not in QUESTIONS[name]["criteria"]:
            print(f"  ! {path.name}: '{value}' non è un'opzione valida per '{name}', salto")
            return None
    return labels


def evaluate(folder: Path) -> None:
    files = sorted(p for p in folder.iterdir() if p.suffix.lower() in IMAGE_EXT)
    samples = [(p, labels) for p in files if (labels := parse_labels(p))]
    if not samples:
        print(f"Nessuna foto etichettata in {folder}/ (formato: gesto__espressione__nome.jpg)")
        return

    print(f"Carico {engine.MODEL_ID} e valuto {len(samples)} foto…")
    engine.load_model()

    # Per ogni domanda: lista di (risposta giusta?, confidenza)
    results: dict[str, list[tuple[bool, float]]] = {name: [] for name in LABELED}
    mistakes: dict[str, Counter] = {name: Counter() for name in LABELED}
    rows, times = [], []

    for path, labels in samples:
        image = Image.open(path).convert("RGB")
        image.thumbnail((640, 640))  # stessa risoluzione usata dal browser
        out = engine.decide(image)
        times.append(out["ms"])
        for name in LABELED:
            answer = out["answers"][name]
            ok = answer["choice"] == labels[name]
            results[name].append((ok, answer["confidence"]))
            if not ok:
                mistakes[name][f"{labels[name]} → {answer['choice']}"] += 1
                rows.append([path.name, name, labels[name], answer["choice"], round(answer["confidence"], 3)])

    print_report(results, mistakes, times)

    errors_csv = folder / "errori.csv"
    with errors_csv.open("w", newline="") as f:
        csv.writer(f).writerows([["file", "domanda", "atteso", "risposta", "confidenza"], *rows])
    print(f"\nErrori salvati in {errors_csv}")


def print_report(results, mistakes, times) -> None:
    """Stampa accuratezza, errori frequenti e la tabella soglia -> copertura/accuratezza."""
    for name, items in results.items():
        correct = sum(ok for ok, _ in items)
        print(f"\n== {name}: {correct}/{len(items)} corrette ({100 * correct / len(items):.0f}%)")
        for mistake, count in mistakes[name].most_common(5):
            print(f"   errore: {mistake}  ×{count}")

        # Se rispondo solo quando la confidenza supera la soglia, quante risposte do
        # (copertura) e quante di quelle sono giuste (accuratezza)?
        print("   soglia  copertura  accuratezza")
        for t in THRESHOLDS:
            kept = [ok for ok, conf in items if conf >= t]
            if kept:
                print(f"   {t:>5.1f}  {100 * len(kept) / len(items):>8.0f}%  {100 * sum(kept) / len(kept):>10.0f}%")

    print(f"\nLatenza: mediana {statistics.median(times):.0f} ms su {len(times)} foto")


if __name__ == "__main__":
    evaluate(Path(sys.argv[1]) if len(sys.argv) > 1 else Path("samples"))
