import pytest

from app.domain import conversation as convo
from app.domain.answers import describe, say
from app.infra.config import load_languages
from app.services.testlab import DEMO_MEDICINES

LANGUAGES = load_languages()


def listening(code="hi-IN"):
    return convo.Session(language=code, slot="morning", state=convo.LISTENING)


def step(session, kind="utterance", text="", confidence=0.9, source="mic"):
    return convo.advance(session, convo.Event(kind, text, confidence, source),
                         LANGUAGES, DEMO_MEDICINES)


def recorded(result):
    return [e.value for e in result.effects if e.kind == "record_dose"]


def alerts(result):
    return [e.value for e in result.effects if e.kind == "alert"]


def test_answer_greets_lists_and_asks():
    result = step(convo.Session(language="hi-IN", slot="morning"), "answer")
    assert result.session.state == convo.LISTENING
    assert [p.key for p in result.prompts] == ["greet", "medicine", "timing", "ask_taken"]
    assert "Metformin" in result.prompts[1].romanized


@pytest.mark.parametrize("confidence", [0.0, 0.49, None])
def test_low_or_missing_confidence_never_logs(confidence):
    result = step(listening(), text="haan le li", confidence=confidence)
    assert result.low_confidence and result.action == "ask_again"
    assert recorded(result) == []


def test_low_confidence_urgent_still_alerts_without_logging_dose():
    result = step(listening(), text="haan le li, chakkar", confidence=0.2)
    assert result.session.urgent and recorded(result) == []
    assert alerts(result) == ["urgent"]


def test_taken_and_urgent_are_both_recorded():
    result = step(listening(), text="haan le li par chakkar aa raha hai")
    assert recorded(result) == ["taken"] and result.session.urgent


def test_second_unclear_closes_as_unclear_and_alerts():
    first = step(listening(), "silence")
    assert first.action == "ask_again" and all(p.rate < 0.9 for p in first.prompts)
    second = step(first.session, text="nahi le li")
    assert second.session.state == convo.CLOSED
    assert recorded(second) == ["unclear"] and alerts(second) == ["unclear"]


def test_missed_reply_does_not_suggest_taking_late():
    result = step(listening(), text="nahi li")
    assert [p.key for p in result.prompts] == ["missed_reply"]
    assert "Doctor se poochh lijiye" in result.prompts[0].romanized


def test_question_is_answered_then_asked_again():
    result = step(listening(), text="yeh goli kyun leni hai")
    assert result.action == "answer" and result.prompts[-1].key == "ask_taken"
    assert recorded(result) == []


def test_unanswerable_question_is_saved():
    result = step(listening(), text="kya main do goli le sakti hoon")
    assert result.action == "save_question" and alerts(result) == ["question"]


def test_endless_questions_end_the_call():
    session = listening()
    for _ in range(10):
        if session.state == convo.CLOSED:
            break
        session = step(session, text="goli kyun leni hai").session
    assert session.state == convo.CLOSED and session.adherence == "unclear"


def test_two_retries_then_no_answer():
    session = convo.Session(language="hi-IN", slot="morning")
    for _ in range(2):
        result = step(session, "no_answer")
        assert result.session.state == convo.RETRY_WAIT
        session = step(result.session, "ring").session
    final = step(session, "no_answer")
    assert final.session.state == convo.NO_ANSWER and recorded(final) == ["no_answer"]


def test_closed_call_rejects_events():
    closed = step(listening(), text="haan").session
    with pytest.raises(convo.InvalidEvent):
        step(closed, text="nahi")


@pytest.mark.parametrize("code", sorted(LANGUAGES))
def test_every_spoken_line_is_short_and_complete(code):
    language = LANGUAGES[code]
    templated = ("medicine", "medicine_plain", "timing", "quantity")
    lines = [say(language, key) for key in language.prompts if key not in templated]
    lines += describe(language, DEMO_MEDICINES[0])
    for line in lines:
        assert len(line.text.split()) < 15, line.text
        assert len(line.romanized.split()) < 15, line.romanized
        assert "{" not in line.text + line.romanized
