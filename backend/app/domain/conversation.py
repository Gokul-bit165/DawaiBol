"""The call state machine.

IDLE -> RING -> GREET -> LIST_MEDICINES -> ASK_TAKEN -> LISTEN -> CLASSIFY
     -> TAKEN | MISSED | URGENT | UNCLEAR -> CLOSE
GREET, LIST, ASK and CLASSIFY are passed through inside one step (see `trace`).
This module is pure: it returns what to say and what must be recorded.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace

from .answers import SLOW_RATE, Prompt, answer_question, describe, say
from .classifier import Classification, DoseContext, classify
from .language import Language
from .models import Medication

RINGING, LISTENING, RETRY_WAIT, CLOSED = "ringing", "listening", "retry_wait", "closed"
NO_ANSWER, CANCELLED = "no_answer", "cancelled"
ACTIVE_STATES = (RINGING, LISTENING, RETRY_WAIT)

CONFIDENCE_THRESHOLD = 0.5
MAX_FAILURES = 2  # second unheard/unclear reply ends the call as UNCLEAR
MAX_ATTEMPTS = 3  # first ring plus two retries
MAX_QUESTIONS = 5


@dataclass(frozen=True)
class Session:
    language: str
    slot: str
    state: str = RINGING
    turn_id: int = 0
    attempt: int = 1
    failures: int = 0
    questions: int = 0
    adherence: str | None = None
    urgent: bool = False


@dataclass(frozen=True)
class Event:
    type: str  # answer | utterance | silence | no_answer | hangup | ring
    text: str = ""
    confidence: float | None = None
    source: str = "mic"


@dataclass(frozen=True)
class Effect:
    kind: str  # record_dose | mark_urgent | alert | schedule_retry
    value: str = ""
    text: str = ""


@dataclass(frozen=True)
class Step:
    session: Session
    prompts: tuple[Prompt, ...] = ()
    effects: tuple[Effect, ...] = ()
    trace: tuple[str, ...] = ()
    classification: Classification | None = None
    low_confidence: bool = False
    action: str = ""


class InvalidEvent(Exception):
    pass


_ALLOWED = {
    "answer": (RINGING,),
    "no_answer": (RINGING,),
    "ring": (RETRY_WAIT,),
    "utterance": (LISTENING,),
    "silence": (LISTENING,),
    "hangup": (RINGING, LISTENING, RETRY_WAIT),
}


def advance(session: Session, event: Event, languages: Mapping[str, Language],
            medicines: Sequence[Medication]) -> Step:
    """Apply one event. `medicines` is the whole confirmed table."""
    if session.state not in _ALLOWED.get(event.type, ()):
        raise InvalidEvent(f"'{event.type}' is not allowed while the call is '{session.state}'")

    language = languages[session.language]
    slot_meds = [m for m in medicines if getattr(m, session.slot)]
    nxt = replace(session, turn_id=session.turn_id + 1)

    if event.type == "answer":
        prompts = [say(language, "greet")]
        for med in slot_meds:
            prompts += describe(language, med)
        prompts.append(say(language, "ask_taken"))
        return Step(replace(nxt, state=LISTENING), tuple(prompts),
                    trace=("GREET", "LIST_MEDICINES", "ASK_TAKEN", "LISTEN"))

    if event.type == "ring":
        return Step(replace(nxt, state=RINGING, attempt=session.attempt + 1), trace=("RING",))

    if event.type == "no_answer" or (event.type == "hangup" and session.state == RINGING):
        return _unanswered(nxt)

    if event.type == "hangup":
        if session.state == RETRY_WAIT:
            return Step(replace(nxt, state=CANCELLED), trace=("CLOSE",))
        return Step(replace(nxt, state=CLOSED, adherence="unclear"),
                    effects=(Effect("record_dose", "unclear"),
                             Effect("alert", "unclear", "Call ended before an answer")),
                    trace=("UNCLEAR", "CLOSE"))

    text = event.text if event.type == "utterance" else ""
    result = classify(text, session.language, languages, DoseContext(session.slot, medicines))
    # Typed text is exact. For the microphone, a missing or zero confidence is
    # unknown and is treated like low confidence: it can never log a dose.
    low = bool(text.strip()) and event.source == "mic" and (
        event.confidence is None or event.confidence < CONFIDENCE_THRESHOLD)

    if result.urgent:
        return _urgent(nxt, language, text, result, low)
    if result.dose_concern:
        return _dose_doubt(nxt, language, text, result, low)
    if result.intent == "silence" or low:
        return _unheard(nxt, language, result, low)
    if result.intent in ("question", "off_topic"):
        return _question(nxt, language, text, result, medicines, slot_meds)
    if result.adherence == "taken":
        return Step(replace(nxt, state=CLOSED, adherence="taken"),
                    (say(language, "taken_ack"), say(language, "goodbye")),
                    (Effect("record_dose", "taken"),),
                    ("CLASSIFY", "TAKEN", "CLOSE"), result, action="log_taken")
    if result.adherence == "missed":
        return Step(replace(nxt, state=CLOSED, adherence="missed"),
                    (say(language, "missed_reply"),),
                    (Effect("record_dose", "missed"), Effect("alert", "missed", text)),
                    ("CLASSIFY", "MISSED", "CLOSE"), result, action="log_missed")
    return _unheard(nxt, language, result, low)


def _urgent(nxt: Session, language: Language, text: str, result: Classification,
            low: bool) -> Step:
    effects = [Effect("mark_urgent"), Effect("alert", "urgent", text)]
    adherence = None
    if not low and result.adherence in ("taken", "missed"):
        adherence = result.adherence
        effects.insert(0, Effect("record_dose", adherence))
        if adherence == "missed":
            effects.append(Effect("alert", "missed", text))
    prompts = tuple(say(language, k) for k in ("urgent_sit", "urgent_call", "urgent_doctor"))
    return Step(replace(nxt, state=CLOSED, urgent=True, adherence=adherence), prompts,
                tuple(effects), ("CLASSIFY", "URGENT", "CLOSE"), result, low, "urgent")


def _dose_doubt(nxt: Session, language: Language, text: str, result: Classification,
                low: bool) -> Step:
    """Possible extra dose or wrong count: do not re-ask, tell the caregiver now."""
    label = ("Tablet count unclear" if result.dose_concern == "count_mismatch"
             else "Possible extra dose")
    return Step(replace(nxt, state=CLOSED, adherence="unclear"),
                (say(language, "unclear_close"), say(language, "ask_doctor")),
                (Effect("record_dose", "unclear"),
                 Effect("alert", "unclear", f"{label}: {text}")),
                ("CLASSIFY", "UNCLEAR", "CLOSE"), result, low, "dose_doubt")


def _unheard(nxt: Session, language: Language, result: Classification, low: bool) -> Step:
    failures = nxt.failures + 1
    if failures < MAX_FAILURES:
        prompts = tuple(say(language, k, SLOW_RATE)
                        for k in ("not_heard", "ask_taken", "yes_or_no"))
        return Step(replace(nxt, failures=failures), prompts,
                    trace=("CLASSIFY", "UNCLEAR", "ASK_TAKEN", "LISTEN"),
                    classification=result, low_confidence=low, action="ask_again")
    return Step(replace(nxt, state=CLOSED, failures=failures, adherence="unclear"),
                (say(language, "unclear_close"),),
                (Effect("record_dose", "unclear"),
                 Effect("alert", "unclear", "No clear answer after two tries")),
                ("CLASSIFY", "UNCLEAR", "CLOSE"), result, low, "give_up")


def _question(nxt: Session, language: Language, text: str, result: Classification,
              medicines: Sequence[Medication], slot_meds: Sequence[Medication]) -> Step:
    count = nxt.questions + 1
    if count > MAX_QUESTIONS:
        return _unheard(replace(nxt, failures=MAX_FAILURES - 1), language, result, False)
    if result.intent == "question" and result.answerable:
        prompts = answer_question(language, text, medicines, slot_meds)
        effects: tuple[Effect, ...] = ()
        action = "answer"
    else:
        prompts = [say(language, "unknown")]
        effects = (Effect("alert", "question", text),)
        action = "off_topic" if result.intent == "off_topic" else "save_question"
    prompts.append(say(language, "ask_taken"))
    return Step(replace(nxt, questions=count), tuple(prompts), effects,
                ("CLASSIFY", "ANSWER", "ASK_TAKEN", "LISTEN"), result, action=action)


def _unanswered(nxt: Session) -> Step:
    if nxt.attempt < MAX_ATTEMPTS:
        return Step(replace(nxt, state=RETRY_WAIT), effects=(Effect("schedule_retry"),),
                    trace=("RETRY_WAIT",), action="retry")
    return Step(replace(nxt, state=NO_ANSWER, adherence="no_answer"),
                effects=(Effect("record_dose", "no_answer"),
                         Effect("alert", "no_answer", f"No answer after {MAX_ATTEMPTS} calls")),
                trace=("CLOSE",), action="give_up")
