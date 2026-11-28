"""Read models: the caregiver dashboard and the weekly doctor report."""

import json
import sqlite3
from datetime import date as Date
from datetime import datetime, timedelta

from ..infra.clock import IST, local_date
from ..infra.config import Settings
from . import calls, medicines, prescriptions

DOSE_SQL = (
    "SELECT d.date, d.slot, d.status, d.urgent, d.source, m.name, m.strength "
    "FROM dose d JOIN medication m ON m.id = d.medication_id "
    "WHERE d.date BETWEEN ? AND ? ORDER BY d.date, d.slot, m.id")


def _due(dose: sqlite3.Row, settings: Settings, now: datetime) -> bool:
    """A dose counts once its time has passed or an answer was recorded."""
    if dose["status"] != "pending":
        return True
    today = local_date(now)
    if dose["date"] != today:
        return dose["date"] < today
    slot_time = settings.morning_time if dose["slot"] == "morning" else settings.night_time
    return now.astimezone(IST).strftime("%H:%M") >= slot_time


def _totals(doses: list[sqlite3.Row], settings: Settings, now: datetime) -> dict:
    due = [d for d in doses if _due(d, settings, now)]
    count = {s: sum(d["status"] == s for d in due)
             for s in ("taken", "missed", "unclear", "no_answer", "pending")}
    return {
        "scheduled": len(due),
        **count,
        "adherence_percent": round(100 * count["taken"] / len(due)) if due else None,
        "includes_sample_data": any(d["source"] == "sample" for d in due),
    }


def _week_start(end: str) -> str:
    return (Date.fromisoformat(end) - timedelta(days=6)).isoformat()


def dashboard(db: sqlite3.Connection, settings: Settings, now: datetime) -> dict:
    today = local_date(now)
    medicines.ensure_doses(db, today, now)
    start = _week_start(today)
    week = db.execute(DOSE_SQL, (start, today)).fetchall()
    patient = dict(db.execute("SELECT * FROM patient").fetchone())
    patient["conditions"] = json.loads(patient["conditions"])

    recent_calls = []
    for call in db.execute("SELECT * FROM call ORDER BY started_at DESC, rowid DESC LIMIT 8"):
        lines = db.execute(
            "SELECT speaker, text, romanized, confidence, input_source, created_at "
            "FROM utterance WHERE call_id = ? ORDER BY id", (call["id"],))
        recent_calls.append({
            "id": call["id"], "slot": call["slot"], "language": call["language"],
            "state": call["state"], "adherence": call["adherence"],
            "urgent": bool(call["urgent"]), "started_at": call["started_at"],
            "transcript": [dict(line) for line in lines],
        })

    alerts = [dict(a) for a in db.execute("SELECT * FROM alert ORDER BY id DESC LIMIT 30")]
    urgent_open = db.execute(
        "SELECT 1 FROM alert WHERE type = 'urgent' AND acknowledged_at IS NULL LIMIT 1").fetchone()
    return {
        "patient": patient,
        "today": today,
        "schedule": {"morning": settings.morning_time, "night": settings.night_time},
        "prescription": prescriptions.current(db),
        "doses_today": [{**dict(d), "urgent": bool(d["urgent"])}
                        for d in week if d["date"] == today],
        "week": [
            {"date": day, **_totals([d for d in week if d["date"] == day], settings, now)}
            for day in sorted({d["date"] for d in week})
        ],
        "totals": _totals(week, settings, now),
        "alerts": alerts,
        "urgent_open": urgent_open is not None,
        "calls": recent_calls,
        "active_call": calls.active_call(db),
    }


def weekly(db: sqlite3.Connection, settings: Settings, now: datetime, end: str) -> dict:
    start = _week_start(end)
    medicines.ensure_doses(db, local_date(now), now)
    doses = db.execute(DOSE_SQL, (start, end)).fetchall()

    def spoken(kind: str) -> list[dict]:
        rows = db.execute(
            "SELECT a.created_at, a.text FROM alert a JOIN call c ON c.id = a.call_id "
            "WHERE a.type = ? AND c.date BETWEEN ? AND ? ORDER BY a.id", (kind, start, end))
        return [dict(r) for r in rows]

    patient = db.execute("SELECT name, age, village, conditions FROM patient").fetchone()
    return {
        "patient": {**dict(patient), "conditions": json.loads(patient["conditions"])},
        "start": start,
        "end": end,
        "totals": _totals(doses, settings, now),
        "days": [
            {"date": day, **_totals([d for d in doses if d["date"] == day], settings, now)}
            for day in sorted({d["date"] for d in doses})
        ],
        "by_medicine": [
            {"name": name, "strength": strength, **_totals(
                [d for d in doses if (d["name"], d["strength"]) == (name, strength)],
                settings, now)}
            for name, strength in dict.fromkeys((d["name"], d["strength"]) for d in doses)
        ],
        # extra-dose and tablet-count doubts raised by the call rules
        "dose_concerns": [
            a for a in spoken("unclear")
            if a["text"].startswith(("Possible extra dose:", "Tablet count unclear:"))
        ],
        "missed": [dict(d) for d in doses
                   if d["status"] in ("missed", "unclear", "no_answer") and _due(d, settings, now)],
        "complaints": spoken("urgent"),
        "questions": spoken("question"),
        "medications": prescriptions.current(db)["medications"],
    }
