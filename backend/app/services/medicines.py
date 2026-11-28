"""The confirmed medicine table and the dose rows derived from it."""

import sqlite3
from datetime import datetime

from ..domain.models import Medication
from ..infra.clock import stamp

SLOTS = ("morning", "night")


def current_prescription(db: sqlite3.Connection) -> sqlite3.Row:
    return db.execute("SELECT * FROM prescription WHERE status = 'confirmed'").fetchone()


def confirmed_medicines(db: sqlite3.Connection) -> list[Medication]:
    rows = db.execute(
        "SELECT m.* FROM medication m JOIN prescription p ON p.id = m.prescription_id "
        "WHERE p.status = 'confirmed' ORDER BY m.id")
    return [
        Medication(r["id"], r["name"], r["strength"], r["quantity"], r["purpose"], r["colour"],
                   r["food_relation"], bool(r["morning"]), bool(r["night"]))
        for r in rows
    ]


def ensure_doses(db: sqlite3.Connection, date: str, now: datetime) -> None:
    """Create the pending rows for one day, once."""
    for med in confirmed_medicines(db):
        for slot in SLOTS:
            if getattr(med, slot):
                db.execute(
                    "INSERT OR IGNORE INTO dose (medication_id, date, slot, updated_at) "
                    "VALUES (?, ?, ?, ?)", (med.id, date, slot, stamp(now)))


def record_dose(db: sqlite3.Connection, date: str, slot: str, status: str, now: datetime) -> None:
    """A dose confirmed as taken is never overwritten by a later answer."""
    ensure_doses(db, date, now)
    for med in confirmed_medicines(db):
        db.execute(
            "UPDATE dose SET status = ?, source = 'live', updated_at = ? "
            "WHERE medication_id = ? AND date = ? AND slot = ? AND status != 'taken'",
            (status, stamp(now), med.id, date, slot))


def mark_urgent(db: sqlite3.Connection, date: str, slot: str, now: datetime) -> None:
    ensure_doses(db, date, now)
    for med in confirmed_medicines(db):
        db.execute(
            "UPDATE dose SET urgent = 1, updated_at = ? "
            "WHERE medication_id = ? AND date = ? AND slot = ?",
            (stamp(now), med.id, date, slot))
