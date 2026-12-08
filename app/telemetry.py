"""Лёгкая телеметрия без внешних зависимостей."""
import os
import resource


def memory_mb() -> float:
    """Пиковое RSS процесса в мегабайтах (macOS/Linux)."""
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024 * 1024)


def cpu_load() -> float:
    """Средняя загрузка системы за 1 минуту (приблизительный индикатор)."""
    try:
        return os.getloadavg()[0]
    except (AttributeError, OSError):
        return 0.0
