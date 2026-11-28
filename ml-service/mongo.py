"""Where the MongoDB data lives, for the offline scripts (train.py, ab_report.py)."""

from __future__ import annotations

import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DEFAULT_URI = "mongodb://127.0.0.1:27017/adaptive-tutor"


def mongo_uri(cli_value: str | None) -> str:
    """--mongo-uri, else $MONGODB_URI, else backend/.env, else the local default."""
    if cli_value:
        return cli_value
    if os.environ.get("MONGODB_URI"):
        return os.environ["MONGODB_URI"]
    env_file = ROOT.parent / "backend" / ".env"
    if env_file.exists():
        match = re.search(r"^MONGODB_URI=(.+)$", env_file.read_text(), re.MULTILINE)
        if match:
            return match.group(1).strip()
    return DEFAULT_URI
