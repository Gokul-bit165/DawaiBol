"""Prescription confirmation. Nothing is saved until every row is confirmed."""

import sqlite3
from datetime import datetime

from ..infra.clock import local_date, stamp
from . import calls, medicines
from .errors import ServiceError

# Fixed result for the bundled sample image only. It is NOT read from the image.
SAMPLE_ROWS = [
    {"name": "Metformin", "strength": "500 mg", "quantity": "1", "purpose": "sugar",
     "colour": "yellow", "food_relation": "after", "morning": True, "night": True,
     "confidence": 0.96},
    {"name": "Amlodipine", "strength": "5 mg", "quantity": "1", "purpose": "bp",
     "colour": "white", "food_relation": "any", "morning": True, "night": False,
     "confidence": 0.93},
    {"name": "Glimepiride", "strength": "1 mg", "quantity": "1", "purpose": "sugar",
     "colour": "pink", "food_relation": "before", "morning": True, "night": False,
     "confidence": 0.58},
    {"name": "Atorvastatin", "strength": "10 mg", "quantity": "1", "purpose": "cholesterol",
     "colour": "blue", "food_relation": "any", "morning": False, "night": True,
     "confidence": 0.91},
]
FIELDS = ("name", "strength", "quantity", "purpose", "colour", "food_relation", "morning", "night")


def insert_prescription(db: sqlite3.Connection, rows: list[dict], source: str,
                        now: datetime) -> int:
    db.execute("UPDATE prescription SET status = 'superseded' WHERE status = 'confirmed'")
    prescription_id = db.execute(
        "INSERT INTO prescription (status, source, confirmed_at) VALUES ('confirmed', ?, ?)",
        (source, stamp(now))).lastrowid
    for row in rows:
        db.execute(
            f"INSERT INTO medication (prescription_id, {', '.join(FIELDS)}) "
            f"VALUES (?{', ?' * len(FIELDS)})",
            (prescription_id, *(row[f] for f in FIELDS)))
    return prescription_id


def confirm(db: sqlite3.Connection, rows: list[dict], source: str, now: datetime) -> None:
    if not all(row["row_confirmed"] for row in rows):
        raise ServiceError("unconfirmed_rows", "Every medicine row must be confirmed")
    calls.end_active_calls(db, now)
    date = local_date(now)
    # Remember what was already recorded today, so a re-confirmed medicine is not asked as new.
    recorded = db.execute(
        "SELECT m.name, m.strength, d.slot, d.status, d.urgent FROM dose d "
        "JOIN medication m ON m.id = d.medication_id "
        "WHERE d.date = ? AND d.status != 'pending'", (date,)).fetchall()
    db.execute("DELETE FROM dose WHERE date = ? AND status = 'pending' AND urgent = 0", (date,))
    insert_prescription(db, rows, source, now)
    medicines.ensure_doses(db, date, now)
    new_ids = {(m.name.lower(), m.strength.lower()): m.id
               for m in medicines.confirmed_medicines(db)}
    for old in recorded:
        key = (old["name"].lower(), old["strength"].lower())
        if key in new_ids:
            moved = db.execute(
                "UPDATE dose SET status = ?, urgent = ? "
                "WHERE medication_id = ? AND date = ? AND slot = ?",
                (old["status"], old["urgent"], new_ids[key], date, old["slot"])).rowcount
            if moved:  # drop the superseded row so the day is not counted twice
                db.execute(
                    "DELETE FROM dose WHERE date = ? AND slot = ? AND medication_id != ? AND "
                    "medication_id IN (SELECT id FROM medication WHERE lower(name) = ? "
                    "AND lower(strength) = ?)", (date, old["slot"], new_ids[key], *key))


def current(db: sqlite3.Connection) -> dict:
    prescription = medicines.current_prescription(db)
    return {
        "source": prescription["source"],
        "confirmed_at": prescription["confirmed_at"],
        "medications": [m.__dict__ for m in medicines.confirmed_medicines(db)],
    }
