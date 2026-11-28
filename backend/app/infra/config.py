"""Environment settings and language files."""

import os
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

import yaml

from ..domain.language import Language, build_language

CONFIG_DIR = Path(__file__).resolve().parent.parent / "config"
DEFAULT_LANGUAGE = "hi-IN"


@dataclass(frozen=True)
class Settings:
    database_path: str
    retry_delay_seconds: int
    fast_retry_seconds: int
    ring_timeout_seconds: int
    idle_timeout_seconds: int
    morning_time: str
    night_time: str
    scheduler_enabled: bool


def load_settings() -> Settings:
    def number(name: str, default: int) -> int:
        return int(os.getenv(name) or default)

    return Settings(
        database_path=os.getenv("DATABASE_PATH") or "data/dawaibol.db",
        retry_delay_seconds=number("RETRY_DELAY_SECONDS", 300),
        fast_retry_seconds=number("FAST_RETRY_SECONDS", 10),
        ring_timeout_seconds=number("RING_TIMEOUT_SECONDS", 30),
        idle_timeout_seconds=number("IDLE_TIMEOUT_SECONDS", 180),
        morning_time=os.getenv("MORNING_TIME") or "08:00",
        night_time=os.getenv("NIGHT_TIME") or "20:00",
        scheduler_enabled=(os.getenv("SCHEDULER_ENABLED") or "true").lower() == "true",
    )


@lru_cache
def load_languages() -> dict[str, Language]:
    """Every *.yaml file in config/languages is a language."""
    found = [
        build_language(yaml.safe_load(path.read_text(encoding="utf-8")))
        for path in (CONFIG_DIR / "languages").glob("*.yaml")
    ]
    languages = {item.code: item for item in sorted(found, key=lambda x: x.order)}
    if DEFAULT_LANGUAGE not in languages:
        raise ValueError(f"The default language {DEFAULT_LANGUAGE} is missing")
    return languages


def load_test_cases() -> list[dict]:
    return yaml.safe_load((CONFIG_DIR / "testcases.yaml").read_text(encoding="utf-8"))
