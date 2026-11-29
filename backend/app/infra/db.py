"""SQLite connection handling and schema."""

import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS patient (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  name TEXT NOT NULL, age INTEGER NOT NULL, village TEXT NOT NULL,
  language TEXT NOT NULL, conditions TEXT NOT NULL,
  caregiver_name TEXT NOT NULL, caregiver_city TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS prescription (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('confirmed', 'superseded')),
  source TEXT NOT NULL CHECK (source IN ('seed', 'sample_extraction', 'manual')),
  confirmed_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS one_confirmed ON prescription(status) WHERE status = 'confirmed';
CREATE TABLE IF NOT EXISTS medication (
  id INTEGER PRIMARY KEY,
  prescription_id INTEGER NOT NULL REFERENCES prescription(id),
  name TEXT NOT NULL, strength TEXT NOT NULL, quantity TEXT NOT NULL,
  purpose TEXT NOT NULL, colour TEXT NOT NULL,
  food_relation TEXT NOT NULL CHECK (food_relation IN ('before', 'after', 'any')),
  morning INTEGER NOT NULL, night INTEGER NOT NULL,
  CHECK (morning = 1 OR night = 1)
);
CREATE TABLE IF NOT EXISTS dose (
  id INTEGER PRIMARY KEY,
  medication_id INTEGER NOT NULL REFERENCES medication(id),
  date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'night')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'taken', 'missed', 'unclear', 'no_answer')),
  urgent INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'live' CHECK (source IN ('live', 'sample')),
  updated_at TEXT NOT NULL,
  UNIQUE (medication_id, date, slot)
);
CREATE TABLE IF NOT EXISTS call (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  slot TEXT NOT NULL CHECK (slot IN ('morning', 'night')),
  language TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN
    ('ringing', 'listening', 'retry_wait', 'closed', 'no_answer', 'cancelled')),
  turn_id INTEGER NOT NULL, attempt INTEGER NOT NULL,
  failures INTEGER NOT NULL, questions INTEGER NOT NULL,
  adherence TEXT, urgent INTEGER NOT NULL,
  fast_retry INTEGER NOT NULL, retry_at TEXT,
  trigger TEXT NOT NULL CHECK (trigger IN ('manual', 'scheduled')),
  prompts TEXT NOT NULL, trace TEXT NOT NULL, low_confidence INTEGER NOT NULL,
  started_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS utterance (
  id INTEGER PRIMARY KEY,
  call_id TEXT NOT NULL REFERENCES call(id),
  speaker TEXT NOT NULL CHECK (speaker IN ('system', 'patient')),
  text TEXT NOT NULL, romanized TEXT NOT NULL DEFAULT '',
  confidence REAL, input_source TEXT, classification TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS alert (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('urgent', 'missed', 'unclear', 'no_answer', 'question')),
  call_id TEXT REFERENCES call(id),
  text TEXT NOT NULL,
  created_at TEXT NOT NULL,
  acknowledged_at TEXT
);
CREATE TABLE IF NOT EXISTS care_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  morning_time TEXT NOT NULL, night_time TEXT NOT NULL,
  auto_call INTEGER NOT NULL CHECK (auto_call IN (0, 1)),
  speech_rate TEXT NOT NULL CHECK (speech_rate IN ('slow', 'normal', 'fast'))
);
"""

TABLES = ("care_settings", "alert", "utterance", "call", "dose", "medication", "prescription", "patient")


class Database:
    def __init__(self, path: str):
        Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        with self._connect() as connection:
            connection.execute("PRAGMA journal_mode = WAL")
            connection.executescript(SCHEMA)
        connection.close()

    def _connect(self) -> sqlite3.Connection:
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    @contextmanager
    def transaction(self) -> Iterator[sqlite3.Connection]:
        """All-or-nothing. Writers are serialised, so two events cannot interleave."""
        connection = self._connect()
        try:
            connection.execute("BEGIN IMMEDIATE")
            yield connection
            connection.execute("COMMIT")
        except BaseException:
            connection.execute("ROLLBACK")
            raise
        finally:
            connection.close()
