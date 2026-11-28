"""Fictional demo data."""

import json
import sqlite3
from datetime import datetime, timedelta

from ..infra.clock import local_date, stamp
from ..infra.config import DEFAULT_LANGUAGE
from ..infra.db import TABLES
from . import medicines, prescriptions

# (days ago, slot, status). Everything else in the sample week is 'taken'.
SAMPLE_GAPS = {(5, "night"): "missed", (3, "morning"): "missed", (1, "night"): "no_answer"}


def seed_if_empty(db: sqlite3.Connection, now: datetime) -> None:
    if db.execute("SELECT 1 FROM patient").fetchone():
        return
    db.execute(
        "INSERT INTO patient VALUES (1, ?, ?, ?, ?, ?, ?, ?)",
        ("Kamla Devi", 68, "Village near Sikar, Rajasthan", DEFAULT_LANGUAGE,
         json.dumps(["Diabetes", "Hypertension"]), "Mahesh", "Jaipur"))
    prescriptions.insert_prescription(db, prescriptions.SAMPLE_ROWS, "seed", now)
    # Six days of clearly-labelled sample history so the dashboard and report are not empty.
    for days_ago in range(6, 0, -1):
        date = local_date(now - timedelta(days=days_ago))
        medicines.ensure_doses(db, date, now)
        for slot in medicines.SLOTS:
            status = SAMPLE_GAPS.get((days_ago, slot), "taken")
            db.execute(
                "UPDATE dose SET status = ?, source = 'sample', updated_at = ? "
                "WHERE date = ? AND slot = ?", (status, stamp(now), date, slot))
    medicines.ensure_doses(db, local_date(now), now)


def reset(db: sqlite3.Connection, now: datetime) -> None:
    for table in TABLES:
        db.execute(f"DELETE FROM {table}")
    seed_if_empty(db, now)
