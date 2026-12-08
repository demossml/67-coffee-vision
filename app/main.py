"""Обратная совместимость: python -m app.main → engine.main."""
from engine.main import main

if __name__ == "__main__":
    main()
