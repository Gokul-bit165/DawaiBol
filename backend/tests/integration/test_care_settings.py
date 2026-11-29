"""Caregiver call settings and the schedule preview."""

from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.infra.config import load_settings
from app.main import create_app
from app.services import scheduler


class FakeClock:
    def __init__(self):
        self.value = datetime(2026, 11, 28, 6, 30, tzinfo=timezone.utc)  # 12:00 IST

    def now(self):
        return self.value

    def set_ist(self, hour, minute):
        self.value = datetime(2026, 11, 28, hour, minute, tzinfo=timezone(timedelta(hours=5, minutes=30)))


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def app_and_client(tmp_path, clock):
    settings = replace(load_settings(), database_path=str(tmp_path / "test.db"),
                       scheduler_enabled=False)
    app = create_app(settings, clock)
    with TestClient(app) as client:
        yield app, client


@pytest.fixture
def client(app_and_client):
    return app_and_client[1]


VALID = {"morning_time": "07:30", "night_time": "21:00", "auto_call": True,
         "speech_rate": "slow", "language": "ta-IN"}


def tick(app, clock):
    with app.state.database.transaction() as db:
        scheduler.tick(db, app.state.settings, clock.now())


def test_defaults_come_from_environment_settings(client):
    body = client.get("/api/settings").json()
    assert body["morning_time"] == "08:00"
    assert body["night_time"] == "20:00"
    assert body["auto_call"] is True
    assert body["speech_rate"] == "normal"
    assert body["language"] == "hi-IN"


def test_saved_settings_are_returned(client):
    saved = client.put("/api/settings", json=VALID)
    assert saved.status_code == 200
    assert saved.json() == VALID
    assert client.get("/api/settings").json() == VALID


def test_saved_language_becomes_patient_language(client):
    client.put("/api/settings", json=VALID)
    assert client.get("/api/dashboard").json()["patient"]["language"] == "ta-IN"


def test_dashboard_schedule_uses_saved_times(client):
    client.put("/api/settings", json=VALID)
    assert client.get("/api/dashboard").json()["schedule"] == {"morning": "07:30", "night": "21:00"}


@pytest.mark.parametrize("field,value", [
    ("morning_time", "7:30"), ("morning_time", "25:00"), ("night_time", "20:60"),
    ("speech_rate", "very fast"), ("auto_call", "maybe"), ("language", "xx-YY"),
])
def test_invalid_values_are_rejected(client, field, value):
    response = client.put("/api/settings", json={**VALID, field: value})
    assert response.status_code in (404, 422)
    assert client.get("/api/settings").json()["morning_time"] == "08:00"  # nothing saved


def test_unknown_fields_are_rejected(client):
    assert client.put("/api/settings", json={**VALID, "llm": True}).status_code == 422


def test_morning_must_be_before_night_with_a_gap(client):
    response = client.put("/api/settings", json={**VALID, "morning_time": "20:50", "night_time": "21:00"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "times_too_close"


def test_morning_after_night_is_rejected(client):
    response = client.put("/api/settings", json={**VALID, "morning_time": "22:00", "night_time": "21:00"})
    assert response.status_code == 422


def test_schedule_preview_lists_medicines_per_slot(client):
    body = client.get("/api/schedule").json()
    morning = next(s for s in body["slots"] if s["slot"] == "morning")
    night = next(s for s in body["slots"] if s["slot"] == "night")
    medicines = {m["name"] for m in client.get("/api/prescriptions/current").json()["medications"]
                 if m["morning"]}
    assert {m["name"] for m in morning["medications"]} == medicines
    assert morning["time"] == "08:00"
    assert night["time"] == "20:00"


def test_schedule_preview_next_call_is_tonight_at_noon(client):
    body = client.get("/api/schedule").json()
    assert body["next_call"] == {"slot": "night", "at": "2026-11-28T20:00:00+05:30"}


def test_schedule_preview_next_call_is_tomorrow_after_night(client, clock):
    clock.set_ist(22, 0)
    body = client.get("/api/schedule").json()
    assert body["next_call"] == {"slot": "morning", "at": "2026-11-29T08:00:00+05:30"}


def test_schedule_preview_has_no_next_call_when_auto_call_is_off(client):
    client.put("/api/settings", json={**VALID, "auto_call": False})
    assert client.get("/api/schedule").json()["next_call"] is None


def test_scheduler_rings_at_saved_time(app_and_client, clock):
    app, client = app_and_client
    client.put("/api/settings", json={**VALID, "night_time": "12:30"})
    clock.set_ist(12, 30)
    tick(app, clock)
    call = client.get("/api/calls/active").json()["call"]
    assert call is not None and call["slot"] == "night"
    assert call["language"] == "ta-IN"


def test_scheduler_ignores_old_environment_time_after_change(app_and_client, clock):
    app, client = app_and_client
    client.put("/api/settings", json=VALID)  # night moved from 20:00 to 21:00
    clock.set_ist(20, 0)
    tick(app, clock)
    assert client.get("/api/calls/active").json()["call"] is None


def test_scheduler_does_not_ring_when_auto_call_is_off(app_and_client, clock):
    app, client = app_and_client
    client.put("/api/settings", json={**VALID, "auto_call": False, "night_time": "12:30"})
    clock.set_ist(12, 30)
    tick(app, clock)
    assert client.get("/api/calls/active").json()["call"] is None


def test_demo_reset_restores_default_settings(client):
    client.put("/api/settings", json=VALID)
    client.post("/api/demo/reset")
    assert client.get("/api/settings").json()["morning_time"] == "08:00"
