"""Runtime configuration, read from environment variables (see .env.example)."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

VERSION = "0.1.0"


def read_dotenv(path: Path) -> dict[str, str]:
    """Parse a simple KEY=value file. Comments and blank lines are skipped; quotes are trimmed."""
    values: dict[str, str] = {}
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        value = value.strip()
        if value[:1] in {'"', "'"}:
            value = value.strip(value[0])
        elif " #" in value:
            value = value.split(" #", 1)[0].rstrip()
        values[key.strip()] = value
    return values


def load_dotenv() -> Path | None:
    """Load a .env from the working directory or the repo root. Real environment variables win."""
    for candidate in (Path.cwd() / ".env", Path(__file__).resolve().parents[2] / ".env"):
        if candidate.is_file():
            for key, value in read_dotenv(candidate).items():
                os.environ.setdefault(key, value)
            return candidate
    return None


def _flag(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


@dataclass(frozen=True)
class Config:
    database_url: str
    cookie_secure: bool = False
    allow_signups: bool = True
    session_days: int = 30
    static_dir: Path | None = None
    api_docs: bool = False


def load_config() -> Config:
    database_url = os.getenv("RECURLY_DATABASE_URL", "").strip()
    if not database_url:
        data_dir = Path(os.getenv("RECURLY_DATA_DIR", "./data")).expanduser().resolve()
        data_dir.mkdir(parents=True, exist_ok=True)
        database_url = f"sqlite:///{data_dir / 'recurly.db'}"

    static_env = os.getenv("RECURLY_STATIC_DIR", "").strip()
    static_dir = Path(static_env) if static_env else Path(__file__).resolve().parents[2] / "web" / "dist"

    return Config(
        database_url=database_url,
        cookie_secure=_flag("RECURLY_COOKIE_SECURE", False),
        allow_signups=_flag("RECURLY_ALLOW_SIGNUPS", True),
        session_days=int(os.getenv("RECURLY_SESSION_DAYS", "30")),
        api_docs=_flag("RECURLY_API_DOCS", False),
        static_dir=static_dir if static_dir.is_dir() else None,
    )
