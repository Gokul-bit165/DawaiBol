"""HTTP layer only: validate, call a service inside one transaction, return."""

from datetime import date

from fastapi import APIRouter, Request

from ..domain import conversation as convo
from ..infra.clock import local_date, stamp
from ..infra.config import DEFAULT_LANGUAGE, load_languages
from ..services import calls, care_settings, prescriptions, reports, seed, testlab
from ..services.errors import NotFound, ServiceError
from .schemas import CallCreate, CallEvent, CareSettings, ClassifyRequest, PrescriptionConfirm

router = APIRouter(prefix="/api")


def context(request: Request):
    state = request.app.state
    return state.database, state.settings, state.clock.now()


@router.get("/health")
def health(request: Request) -> dict:
    database, _, _ = context(request)
    with database.transaction() as db:
        db.execute("SELECT 1 FROM patient").fetchone()
    return {"status": "ok", "database": "ok"}


@router.get("/languages")
def languages() -> dict:
    return {
        "default": DEFAULT_LANGUAGE,
        "languages": [
            {
                "code": x.code,
                "label": x.label,
                # medicine attribute words, so screens use the language files too
                "vocabulary": {
                    group: {key: term.native for key, term in x.vocabulary[group].items()}
                    for group in ("slot", "food", "purpose", "colour")
                },
            }
            for x in load_languages().values()
        ],
    }


@router.get("/dashboard")
def dashboard(request: Request) -> dict:
    database, settings, now = context(request)
    with database.transaction() as db:
        return reports.dashboard(db, care_settings.effective(db, settings), now)


@router.get("/settings")
def get_settings(request: Request) -> dict:
    database, settings, _ = context(request)
    with database.transaction() as db:
        return care_settings.get(db, settings)


@router.put("/settings")
def save_settings(body: CareSettings, request: Request) -> dict:
    database, settings, _ = context(request)
    with database.transaction() as db:
        care_settings.save(db, body.model_dump())
        return care_settings.get(db, settings)


@router.get("/schedule")
def schedule(request: Request) -> dict:
    database, settings, now = context(request)
    with database.transaction() as db:
        return care_settings.schedule(db, settings, now)


@router.get("/prescriptions/current")
def current_prescription(request: Request) -> dict:
    database, _, _ = context(request)
    with database.transaction() as db:
        return prescriptions.current(db)


@router.get("/prescriptions/sample-extraction")
def sample_extraction() -> dict:
    return {"simulated": True, "medications": prescriptions.SAMPLE_ROWS}


@router.post("/prescriptions/confirm")
def confirm_prescription(body: PrescriptionConfirm, request: Request) -> dict:
    database, _, now = context(request)
    if any(not (m.morning or m.night) for m in body.medications):
        raise ServiceError("no_timing", "Every medicine needs morning, night or both")
    with database.transaction() as db:
        prescriptions.confirm(db, [m.model_dump() for m in body.medications], body.source, now)
        return prescriptions.current(db)


@router.post("/calls", status_code=201)
def create_call(body: CallCreate, request: Request) -> dict:
    database, _, now = context(request)
    with database.transaction() as db:
        return calls.create_call(db, now, body.slot, body.language, body.fast_retry)


@router.get("/calls/active")
def active_call(request: Request) -> dict:
    database, _, _ = context(request)
    with database.transaction() as db:
        return {"call": calls.active_call(db)}


@router.get("/calls/{call_id}")
def get_call(call_id: str, request: Request) -> dict:
    database, _, _ = context(request)
    with database.transaction() as db:
        return calls.view(db, call_id)


@router.post("/calls/{call_id}/events")
def call_event(call_id: str, body: CallEvent, request: Request) -> dict:
    database, settings, now = context(request)
    with database.transaction() as db:
        if body.type == "recognition_error":
            # A broken microphone is not an answer: nothing changes.
            return calls.view(db, call_id)
        event = convo.Event(body.type, body.text, body.confidence, body.source)
        return calls.handle_event(db, settings, now, call_id, body.turn_id, event)


@router.post("/alerts/{alert_id}/acknowledge")
def acknowledge(alert_id: int, request: Request) -> dict:
    database, _, now = context(request)
    with database.transaction() as db:
        if not db.execute(
            "UPDATE alert SET acknowledged_at = COALESCE(acknowledged_at, ?) WHERE id = ?",
            (stamp(now), alert_id)).rowcount:
            raise NotFound("No such alert")
    return {"id": alert_id, "acknowledged": True}


@router.get("/reports/weekly")
def weekly_report(request: Request, end: date | None = None) -> dict:
    database, settings, now = context(request)
    with database.transaction() as db:
        return reports.weekly(db, care_settings.effective(db, settings), now,
                              end.isoformat() if end else local_date(now))


@router.post("/classify")
def classify(body: ClassifyRequest) -> dict:
    if body.language not in load_languages():
        raise NotFound(f"Language '{body.language}' is not configured")
    return testlab.evaluate(body.text, body.language, body.source, body.confidence)


@router.post("/testlab/run")
def run_testlab() -> dict:
    return testlab.run_all()


@router.post("/demo/reset")
def reset_demo(request: Request) -> dict:
    database, _, now = context(request)
    with database.transaction() as db:
        seed.reset(db, now)
    return {"reset": True}
