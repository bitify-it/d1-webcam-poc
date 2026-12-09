"""Un solo lock per tutto ciò che usa MLX (la GPU).

MLX non va usato da più thread nello stesso momento, e ora nel processo ci sono
due modelli (d1 per decidere, LFM3-VL per descrivere). Entrambi prendono questo
lock prima di eseguire: una richiesta alla volta sulla GPU.
"""

import threading

GPU_LOCK = threading.Lock()
