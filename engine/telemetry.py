"""Лёгкая телеметрия без внешних зависимостей. Кроссплатформенный RSS."""
import os
import platform
import resource


def memory_mb() -> float:
    """Текущее/пиковое RSS процесса в мегабайтах.

    На Linux ru_maxrss — в килобайтах, на macOS — в байтах.
    """
    rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    if platform.system() == "Linux":
        return rss / 1024.0  # KiB → MiB
    return rss / (1024 * 1024)  # bytes → MiB


def cpu_load() -> float:
    """Средняя загрузка системы за 1 минуту (приблизительный индикатор)."""
    try:
        return os.getloadavg()[0]
    except (AttributeError, OSError):
        return 0.0
