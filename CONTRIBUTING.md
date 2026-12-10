# Contributing

Keep it small: the value of this repo is a readable, commented PoC.

- `app/engine.py` is the only module importing mlx-vlm; keep MLX imports there.
- **MLX is not thread-safe**: any new model call must use `GPU_LOCK` (`app/gpu.py`).
- Comments/docstrings in Italian, code identifiers and log/error messages in English;
  UI strings go through `static/i18n.js` (EN/IT).
- If your change affects performance numbers, run `scripts/benchmark.py "" 30` with
  the Mac plugged in and the GPU idle, and report the numbers in the PR.

```bash
uv sync
uv run poc-d1                      # http://127.0.0.1:8049
uv run python -m compileall -q app scripts   # the CI check
```
