"""Time-driven work: retries, unanswered rings, abandoned calls and dose-time calls."""

import sqlite3
from datetime import datetime, timedelta

from ..infra.clock import IST, local_date, stamp
from ..infra.config import DEFAULT_LANGUAGE, Settings
from . import calls, care_settings, medicines
from .errors import ServiceError

DOSE_TIME_WINDOW = timedelta(minutes=2)


def tick(db: sqlite3.Connection, settings: Settings, now: datetime) -> None:
    def rows(where: str, *args: str) -> list[sqlite3.Row]:
        return db.execute(f"SELECT * FROM call WHERE {where}", args).fetchall()

    def before(seconds: int) -> str:
        return stamp(now - timedelta(seconds=seconds))

    for row in rows("state = 'retry_wait' AND retry_at <= ?", stamp(now)):
        calls.advance_system(db, settings, now, row, "ring")
    for row in rows("state = 'ringing' AND updated_at <= ?", before(settings.ring_timeout_seconds)):
        calls.advance_system(db, settings, now, row, "no_answer")
    for row in rows("state = 'listening' AND updated_at <= ?",
                    before(settings.idle_timeout_seconds)):
        calls.advance_system(db, settings, now, row, "hangup")
    _start_due_calls(db, settings, now)


def _start_due_calls(db: sqlite3.Connection, settings: Settings, now: datetime) -> None:
    if not care_settings.auto_call(db):
        return
    settings = care_settings.effective(db, settings)
    local = now.astimezone(IST)
    date = local_date(now)
    for slot, clock_time in (("morning", settings.morning_time), ("night", settings.night_time)):
        hour, minute = map(int, clock_time.split(":"))
        due = local.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if not due <= local < due + DOSE_TIME_WINDOW:
            continue
        if db.execute("SELECT 1 FROM call WHERE date = ? AND slot = ? AND trigger = 'scheduled'",
                      (date, slot)).fetchone():
            continue
        if calls.active_call(db):
            continue
        medicines.ensure_doses(db, date, now)
        if not db.execute("SELECT 1 FROM dose WHERE date = ? AND slot = ? AND status = 'pending'",
                          (date, slot)).fetchone():
            continue
        language = db.execute("SELECT language FROM patient").fetchone()["language"]
        try:
            calls.create_call(db, now, slot, language or DEFAULT_LANGUAGE, False, "scheduled")
        except ServiceError:
            pass  # no confirmed medicines in this slot
