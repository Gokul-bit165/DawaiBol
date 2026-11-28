from dataclasses import replace
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app.infra.config import load_settings
from app.main import create_app
from app.services import scheduler


class FakeClock:
    def __init__(self):
        # 12:00 IST: not a dose time
        self.value = datetime(2026, 11, 28, 6, 30, tzinfo=timezone.utc)

    def now(self):
        return self.value

    def advance(self, seconds):
        self.value += timedelta(seconds=seconds)


@pytest.fixture
def clock():
    return FakeClock()


@pytest.fixture
def settings(tmp_path):
    return replace(load_settings(), database_path=str(tmp_path / "test.db"),
                   scheduler_enabled=False)


@pytest.fixture
def client(settings, clock):
    with TestClient(create_app(settings, clock)) as test_client:
        yield test_client


def start(client, slot="morning", language="hi-IN", **extra):
    response = client.post("/api/calls", json={"slot": slot, "language": language, **extra})
    assert response.status_code == 201, response.text
    return response.json()


def send(client, call, kind, **extra):
    return client.post(f"/api/calls/{call['id']}/events",
                       json={"type": kind, "turn_id": call["turn_id"], **extra})


def answer_with(client, text, **extra):
    call = send(client, start(client), "answer").json()
    return send(client, call, "utterance", text=text, confidence=0.9, **extra).json()


def morning_statuses(client):
    doses = client.get("/api/dashboard").json()["doses_today"]
    return {d["status"] for d in doses if d["slot"] == "morning"}


def tick(client, settings, clock):
    with client.app.state.database.transaction() as db:
        scheduler.tick(db, settings, clock.now())


def test_health(client):
    assert client.get("/api/health").json() == {"status": "ok", "database": "ok"}


def test_seed_has_the_four_medicines(client):
    meds = client.get("/api/prescriptions/current").json()["medications"]
    assert [m["name"] for m in meds] == ["Metformin", "Amlodipine", "Glimepiride", "Atorvastatin"]


def test_taken_call_updates_dashboard_and_transcript(client):
    result = answer_with(client, "haan le li")
    assert result["state"] == "closed" and result["outcome"]["adherence"] == "taken"
    assert morning_statuses(client) == {"taken"}
    transcript = client.get("/api/dashboard").json()["calls"][0]["transcript"]
    assert any(l["speaker"] == "patient" and l["text"] == "haan le li" for l in transcript)


def test_urgent_raises_alert_until_acknowledged(client):
    answer_with(client, "haan le li par chakkar aa raha hai")
    board = client.get("/api/dashboard").json()
    assert board["urgent_open"] and morning_statuses(client) == {"taken"}
    alert = next(a for a in board["alerts"] if a["type"] == "urgent")
    assert client.post(f"/api/alerts/{alert['id']}/acknowledge").status_code == 200
    assert client.get("/api/dashboard").json()["urgent_open"] is False


def test_taken_is_never_overwritten(client):
    answer_with(client, "haan")
    second = answer_with(client, "nahi li")
    assert second["slot_already_taken"] and morning_statuses(client) == {"taken"}


def test_silence_twice_is_unclear(client):
    call = send(client, start(client), "answer").json()
    call = send(client, call, "silence").json()
    assert call["state"] == "listening"
    call = send(client, call, "silence").json()
    assert call["outcome"]["adherence"] == "unclear" and morning_statuses(client) == {"unclear"}


def test_stale_turn_is_rejected(client):
    call = start(client)
    assert send(client, call, "answer").status_code == 200
    response = send(client, call, "answer")
    assert response.status_code == 409 and response.json()["error"]["code"] == "stale_turn"


def test_recognition_error_changes_nothing(client):
    call = send(client, start(client), "answer").json()
    after = send(client, call, "recognition_error").json()
    assert after["turn_id"] == call["turn_id"] and after["state"] == "listening"


@pytest.mark.parametrize("payload", [
    {"slot": "noon"},
    {"slot": "morning", "extra": 1},
])
def test_invalid_input_is_rejected(client, payload):
    response = client.post("/api/calls", json=payload)
    assert response.status_code == 422 and response.json()["error"]["code"] == "invalid_request"


def test_unknown_language_and_call(client):
    assert client.post("/api/calls", json={"slot": "night", "language": "xx-IN"}).status_code == 404
    assert client.get("/api/calls/nope").status_code == 404


def test_tamil_call(client):
    call = send(client, start(client, language="ta-IN"), "answer").json()
    assert call["prompts"][-1]["key"] == "ask_taken" and call["prompts"][0]["lang"] == "ta-IN"
    done = send(client, call, "utterance", text="ஆமா சாப்பிட்டேன்", confidence=0.8).json()
    assert done["outcome"]["adherence"] == "taken"


def test_unanswered_call_retries_twice_then_alerts(client, settings, clock):
    call = start(client)
    for attempt in (1, 2):
        clock.advance(settings.ring_timeout_seconds)
        tick(client, settings, clock)
        waiting = client.get(f"/api/calls/{call['id']}").json()
        assert waiting["state"] == "retry_wait" and waiting["attempt"] == attempt
        clock.advance(settings.retry_delay_seconds - 1)
        tick(client, settings, clock)
        assert client.get(f"/api/calls/{call['id']}").json()["state"] == "retry_wait"
        clock.advance(1)
        tick(client, settings, clock)
        assert client.get(f"/api/calls/{call['id']}").json()["state"] == "ringing"
    clock.advance(settings.ring_timeout_seconds)
    tick(client, settings, clock)
    assert client.get(f"/api/calls/{call['id']}").json()["state"] == "no_answer"
    assert [a["type"] for a in client.get("/api/dashboard").json()["alerts"]] == ["no_answer"]


def test_abandoned_call_becomes_unclear(client, settings, clock):
    send(client, start(client), "answer")
    clock.advance(settings.idle_timeout_seconds)
    tick(client, settings, clock)
    assert morning_statuses(client) == {"unclear"}


def test_scheduled_call_at_dose_time_only_once(client, settings, clock):
    clock.value = datetime(2026, 11, 28, 14, 30, tzinfo=timezone.utc)  # 20:00 IST
    tick(client, settings, clock)
    first = client.get("/api/calls/active").json()["call"]
    assert first["slot"] == "night" and first["state"] == "ringing"
    tick(client, settings, clock)
    assert client.get("/api/calls/active").json()["call"]["id"] == first["id"]


ROW = {"name": "Metformin", "strength": "500 mg", "quantity": "1", "purpose": "sugar",
       "colour": "yellow", "food_relation": "after", "morning": True, "night": True,
       "row_confirmed": True}


def test_prescription_requires_every_row_confirmed(client):
    body = {"source": "manual", "medications": [ROW, {**ROW, "row_confirmed": False}]}
    assert client.post("/api/prescriptions/confirm", json=body).status_code == 400
    assert len(client.get("/api/prescriptions/current").json()["medications"]) == 4


def test_confirming_saves_exactly_what_was_entered(client):
    answer_with(client, "haan")
    row = {**ROW, "strength": "500 mg"}
    response = client.post("/api/prescriptions/confirm",
                           json={"source": "manual", "medications": [row]})
    assert response.status_code == 200
    assert [m["strength"] for m in response.json()["medications"]] == ["500 mg"]
    # today's recorded dose carries over and is not duplicated
    doses = client.get("/api/dashboard").json()["doses_today"]
    mornings = [d for d in doses if d["slot"] == "morning" and d["name"] == "Metformin"]
    assert [d["status"] for d in mornings] == ["taken"]


def test_sample_extraction_is_labelled_simulated(client):
    body = client.get("/api/prescriptions/sample-extraction").json()
    assert body["simulated"] is True and len(body["medications"]) == 4


def test_weekly_report_contains_her_words(client):
    answer_with(client, "seene mein dard")
    report = client.get("/api/reports/weekly").json()
    assert report["complaints"][0]["text"] == "seene mein dard"
    assert report["totals"]["includes_sample_data"] and report["totals"]["missed"] > 0


def test_testlab_passes_and_writes_nothing(client):
    before = client.get("/api/dashboard").json()
    result = client.post("/api/testlab/run").json()
    assert (result["passed"], result["total"]) == (9, 9)
    client.post("/api/classify", json={"text": "chakkar"})
    assert client.get("/api/dashboard").json() == before


def test_records_survive_restart(settings, clock):
    with TestClient(create_app(settings, clock)) as first:
        answer_with(first, "haan")
    with TestClient(create_app(settings, clock)) as second:
        assert morning_statuses(second) == {"taken"}


def test_demo_reset(client):
    answer_with(client, "chakkar")
    assert client.post("/api/demo/reset").status_code == 200
    board = client.get("/api/dashboard").json()
    assert board["alerts"] == [] and board["calls"] == []


def test_weekly_report_breakdowns_add_up(client):
    answer_with(client, "haan")
    report = client.get("/api/reports/weekly").json()
    for key in ("scheduled", "taken", "missed", "unclear", "no_answer", "pending"):
        assert sum(d[key] for d in report["days"]) == report["totals"][key]
        assert sum(m[key] for m in report["by_medicine"]) == report["totals"][key]
    assert [m["name"] for m in report["by_medicine"]] == [
        "Metformin", "Amlodipine", "Glimepiride", "Atorvastatin"]
    assert report["dose_concerns"] == []


def test_weekly_report_lists_dose_concerns(client):
    answer_with(client, "do goli le li")
    report = client.get("/api/reports/weekly").json()
    assert report["dose_concerns"][0]["text"] == "Tablet count unclear: do goli le li"


def test_languages_expose_attribute_words_from_config(client):
    languages = {x["code"]: x for x in client.get("/api/languages").json()["languages"]}
    assert set(languages) == {"hi-IN", "ta-IN", "en-IN"}
    assert languages["hi-IN"]["vocabulary"]["colour"]["yellow"] == "पीली"
    assert languages["ta-IN"]["vocabulary"]["slot"]["morning"] == "காலை"
