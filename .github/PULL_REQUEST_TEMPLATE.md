<!-- Keep it small: this is a PoC, simplicity over abstraction (see README). -->

**What does this PR do?**

**How was it tested?** (`uv run poc-d1`, `scripts/benchmark.py "" 30`, ...)

**Notes for the reader** (if you touched `app/engine.py` or the GPU lock, say so:
MLX is not thread-safe and every model call must hold `GPU_LOCK`).
