"""Runs the pure call engine and persists everything it decides, in one transaction."""

import json
import sqlite3
import uuid
from dataclasses import asdict
from datetime import datetime, timedelta

from ..domain import conversation as convo
from ..infra.clock import local_date, stamp
from ..infra.config import Settings, load_languages
from . import medicines
from .errors import Conflict, NotFound


def create_call(db: sqlite3.Connection, now: datetime, slot: str, language: str,
                fast_retry: bool, trigger: str = "manual") -> dict:
    if language not in load_languages():
        raise NotFound(f"Language '{language}' is not configured")
    if not any(getattr(m, slot) for m in medicines.confirmed_medicines(db)):
        raise Conflict("no_medicines", f"No confirmed medicines for the {slot} slot")
    end_active_calls(db, now)
    call_id = uuid.uuid4().hex
    date = local_date(now)
    medicines.ensure_doses(db, date, now)
    db.execute(
        "INSERT INTO call (id, date, slot, language, state, turn_id, attempt, failures, "
        "questions, adherence, urgent, fast_retry, retry_at, trigger, prompts, trace, "
        "low_confidence, started_at, updated_at) "
        "VALUES (?, ?, ?, ?, 'ringing', 0, 1, 0, 0, NULL, 0, ?, NULL, ?, '[]', ?, 0, ?, ?)",
        (call_id, date, slot, language, int(fast_retry), trigger, json.dumps(["RING"]),
         stamp(now), stamp(now)))
    return view(db, call_id)


def end_active_calls(db: sqlite3.Connection, now: datetime) -> None:
    """Only one call at a time. A call abandoned mid-conversation counts as unclear."""
    rows = db.execute(
        "SELECT * FROM call WHERE state IN ('ringing', 'listening', 'retry_wait')").fetchall()
    for row in rows:
        if row["state"] == convo.LISTENING:
            _apply(db, row, convo.Event("hangup"), now, None)
        else:
            db.execute("UPDATE call SET state = 'cancelled', retry_at = NULL, updated_at = ? "
                       "WHERE id = ?", (stamp(now), row["id"]))


def handle_event(db: sqlite3.Connection, settings: Settings, now: datetime, call_id: str,
                 turn_id: int, event: convo.Event) -> dict:
    row = _row(db, call_id)
    if row["turn_id"] != turn_id:
        raise Conflict("stale_turn", "This call has already moved on")
    try:
        _apply(db, row, event, now, settings)
    except convo.InvalidEvent as error:
        raise Conflict("invalid_event", str(error)) from error
    return view(db, call_id)


def _apply(db: sqlite3.Connection, row: sqlite3.Row, event: convo.Event, now: datetime,
           settings: Settings | None) -> None:
    session = convo.Session(
        language=row["language"], slot=row["slot"], state=row["state"], turn_id=row["turn_id"],
        attempt=row["attempt"], failures=row["failures"], questions=row["questions"],
        adherence=row["adherence"], urgent=bool(row["urgent"]))
    step = convo.advance(session, event, load_languages(), medicines.confirmed_medicines(db))
    call_id, date, slot, when = row["id"], row["date"], row["slot"], stamp(now)

    if event.type in ("utterance", "silence"):
        classification = asdict(step.classification) if step.classification else None
        db.execute(
            "INSERT INTO utterance (call_id, speaker, text, confidence, input_source, "
            "classification, created_at) VALUES (?, 'patient', ?, ?, ?, ?, ?)",
            (call_id, event.text if event.type == "utterance" else "", event.confidence,
             event.source, json.dumps(classification), when))

    retry_at = None
    for effect in step.effects:
        if effect.kind == "record_dose":
            medicines.record_dose(db, date, slot, effect.value, now)
        elif effect.kind == "mark_urgent":
            medicines.mark_urgent(db, date, slot, now)
        elif effect.kind == "alert":
            db.execute("INSERT INTO alert (type, call_id, text, created_at) VALUES (?, ?, ?, ?)",
                       (effect.value, call_id, effect.text, when))
        elif effect.kind == "schedule_retry":
            delay = (settings.fast_retry_seconds if row["fast_retry"]
                     else settings.retry_delay_seconds)
            retry_at = stamp(now + timedelta(seconds=delay))

    for prompt in step.prompts:
        db.execute("INSERT INTO utterance (call_id, speaker, text, romanized, created_at) "
                   "VALUES (?, 'system', ?, ?, ?)",
                   (call_id, prompt.text, prompt.romanized, when))

    new = step.session
    db.execute(
        "UPDATE call SET state = ?, turn_id = ?, attempt = ?, failures = ?, questions = ?, "
        "adherence = ?, urgent = ?, retry_at = ?, prompts = ?, trace = ?, low_confidence = ?, "
        "updated_at = ? WHERE id = ?",
        (new.state, new.turn_id, new.attempt, new.failures, new.questions, new.adherence,
         int(new.urgent), retry_at,
         json.dumps([p.to_dict() for p in step.prompts], ensure_ascii=False),
         json.dumps(step.trace), int(step.low_confidence), when, call_id))


def advance_system(db: sqlite3.Connection, settings: Settings, now: datetime,
                   row: sqlite3.Row, event_type: str) -> None:
    """Events raised by the scheduler rather than the browser."""
    _apply(db, row, convo.Event(event_type), now, settings)


def _row(db: sqlite3.Connection, call_id: str) -> sqlite3.Row:
    row = db.execute("SELECT * FROM call WHERE id = ?", (call_id,)).fetchone()
    if row is None:
        raise NotFound("No such call")
    return row


def active_call(db: sqlite3.Connection) -> dict | None:
    row = db.execute(
        "SELECT id FROM call WHERE state IN ('ringing', 'listening', 'retry_wait') "
        "ORDER BY started_at DESC LIMIT 1").fetchone()
    return view(db, row["id"]) if row else None


def view(db: sqlite3.Connection, call_id: str) -> dict:
    row = _row(db, call_id)
    heard = db.execute(
        "SELECT text, confidence, input_source, classification FROM utterance "
        "WHERE call_id = ? AND speaker = 'patient' ORDER BY id DESC LIMIT 1", (call_id,)).fetchone()
    already_taken = db.execute(
        "SELECT 1 FROM dose WHERE date = ? AND slot = ? AND status = 'taken' LIMIT 1",
        (row["date"], row["slot"])).fetchone()
    return {
        "id": row["id"],
        "date": row["date"],
        "slot": row["slot"],
        "language": row["language"],
        "state": row["state"],
        "turn_id": row["turn_id"],
        "attempt": row["attempt"],
        "prompts": json.loads(row["prompts"]),
        "trace": json.loads(row["trace"]),
        "expects": "speech" if row["state"] == convo.LISTENING else "nothing",
        "outcome": {"adherence": row["adherence"], "urgent": bool(row["urgent"])},
        "low_confidence": bool(row["low_confidence"]),
        "retry_at": row["retry_at"],
        "fast_retry": bool(row["fast_retry"]),
        "slot_already_taken": already_taken is not None,
        "last_heard": None if heard is None else {
            "text": heard["text"],
            "confidence": heard["confidence"],
            "source": heard["input_source"],
            "classification": json.loads(heard["classification"] or "null"),
        },
    }
