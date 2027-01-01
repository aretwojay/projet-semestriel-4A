"""Réglages communs des tests.

- rend le paquet `data` importable même quand pytest est lancé depuis data/
  (make -C data test) ;
- fournit un jeton de test : l'API refuse de démarrer sans INTERNAL_SERVICE_TOKEN.
"""
import os
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

os.environ.setdefault("INTERNAL_SERVICE_TOKEN", "test-only-token")
