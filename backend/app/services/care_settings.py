"""Caregiver call settings: dose call times, automatic calls, speech pace, patient language.

Saved values override the environment defaults. Without a saved row the defaults apply.
"""

import sqlite3
from dataclasses import replace
from datetime import datetime, timedelta

from ..infra.clock import IST
from ..infra.config import DEFAULT_LANGUAGE, Settings, load_languages
from . import medicines
from .errors import Invalid, NotFound

MIN_GAP_MINUTES = 60  # keep the morning and night calls clearly apart
SLOTS = ("morning", "night")


def _minutes(clock_time: str) -> int:
    hour, minute = map(int, clock_time.split(":"))
    return hour * 60 + minute


def get(db: sqlite3.Connection, settings: Settings) -> dict:
    row = db.execute("SELECT * FROM care_settings WHERE id = 1").fetchone()
    patient = db.execute("SELECT language FROM patient").fetchone()
    return {
        "morning_time": row["morning_time"] if row else settings.morning_time,
        "night_time": row["night_time"] if row else settings.night_time,
        "auto_call": bool(row["auto_call"]) if row else True,
        "speech_rate": row["speech_rate"] if row else "normal",
        "language": (patient["language"] if patient else None) or DEFAULT_LANGUAGE,
    }


def save(db: sqlite3.Connection, values: dict) -> None:
    if values["language"] not in load_languages():
        raise NotFound(f"Language '{values['language']}' is not configured")
    if _minutes(values["night_time"]) - _minutes(values["morning_time"]) < MIN_GAP_MINUTES:
        raise Invalid("times_too_close",
                      f"The morning call must be at least {MIN_GAP_MINUTES} minutes "
                      "before the night call")
    db.execute(
        "INSERT INTO care_settings (id, morning_time, night_time, auto_call, speech_rate) "
        "VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET morning_time = excluded.morning_time, "
        "night_time = excluded.night_time, auto_call = excluded.auto_call, "
        "speech_rate = excluded.speech_rate",
        (values["morning_time"], values["night_time"], int(values["auto_call"]),
         values["speech_rate"]))
    db.execute("UPDATE patient SET language = ?", (values["language"],))


def effective(db: sqlite3.Connection, settings: Settings) -> Settings:
    """The environment settings with the caregiver's saved call times applied."""
    saved = get(db, settings)
    return replace(settings, morning_time=saved["morning_time"], night_time=saved["night_time"])


def auto_call(db: sqlite3.Connection) -> bool:
    row = db.execute("SELECT auto_call FROM care_settings WHERE id = 1").fetchone()
    return bool(row["auto_call"]) if row else True


def _next_call(saved: dict, now: datetime) -> dict | None:
    if not saved["auto_call"]:
        return None
    local = now.astimezone(IST)
    for days in (0, 1):
        for slot in SLOTS:
            hour, minute = map(int, saved[f"{slot}_time"].split(":"))
            due = (local + timedelta(days=days)).replace(hour=hour, minute=minute, second=0,
                                                         microsecond=0)
            if due > local:
                return {"slot": slot, "at": due.isoformat()}
    return None


def schedule(db: sqlite3.Connection, settings: Settings, now: datetime) -> dict:
    saved = get(db, settings)
    confirmed = medicines.confirmed_medicines(db)
    slots = [
        {
            "slot": slot,
            "time": saved[f"{slot}_time"],
            "medications": [
                {"name": m.name, "strength": m.strength, "quantity": m.quantity,
                 "colour": m.colour, "food_relation": m.food_relation, "purpose": m.purpose}
                for m in confirmed if getattr(m, slot)
            ],
        }
        for slot in SLOTS
    ]
    return {"auto_call": saved["auto_call"], "language": saved["language"],
            "slots": slots, "next_call": _next_call(saved, now)}
