"""Test Lab: runs the same classifier and call engine as a live call. Saves nothing."""

from ..domain import conversation as convo
from ..domain.classifier import DoseContext, classify
from ..domain.models import Medication
from ..infra.config import DEFAULT_LANGUAGE, load_languages, load_test_cases

# Fixed demo table, so results do not depend on what the caregiver has edited.
DEMO_MEDICINES = [
    Medication(1, "Metformin", "500 mg", "1", "sugar", "yellow", "after", True, True),
]


def evaluate(text: str, language: str = DEFAULT_LANGUAGE, source: str = "typed",
             confidence: float | None = None) -> dict:
    """What a live call would do if this were the reply to 'did you take it?'."""
    languages = load_languages()
    result = classify(text, language, languages, DoseContext("morning", DEMO_MEDICINES))
    session = convo.Session(language=language, slot="morning", state=convo.LISTENING)
    event = (convo.Event("utterance", text, confidence, source)
             if text.strip() else convo.Event("silence"))
    step = convo.advance(session, event, languages, DEMO_MEDICINES)
    return {
        "urgent": result.urgent,
        "adherence": result.adherence,
        "intent": result.intent,
        "matched": list(result.matched),
        "reason": result.reason,
        "dose_concern": result.dose_concern,
        "low_confidence": step.low_confidence,
        "action": step.action,
        "prompts": [p.to_dict() for p in step.prompts],
    }


def run_all() -> dict:
    results = []
    for case in load_test_cases():
        actual = evaluate(case["text"])
        passed = all(actual[key] == value for key, value in case["expect"].items())
        results.append({**case, "actual": actual, "passed": passed})
    passed = sum(r["passed"] for r in results)
    return {"results": results, "passed": passed, "total": len(results)}
