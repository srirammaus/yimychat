from pathlib import Path
import sys

# The API and worker share the database schema, settings and provider clients.
backend = Path(__file__).resolve().parent.parent / "backend"
if backend.is_dir():
    sys.path.insert(0, str(backend))
