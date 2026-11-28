import pytest

from app.domain.classifier import classify
from app.infra.config import load_languages, load_test_cases
from app.services.testlab import run_all

LANGUAGES = load_languages()


def read(text, code="hi-IN"):
    r = classify(text, code, LANGUAGES)
    return r.urgent, r.adherence


@pytest.mark.parametrize("case", load_test_cases(), ids=lambda c: c["id"])
def test_mandatory_case(case):
    outcome = {r["id"]: r for r in run_all()["results"]}[case["id"]]
    assert outcome["passed"], outcome["actual"]


def test_there_are_nine_cases():
    assert run_all()["total"] == 9


@pytest.mark.parametrize("text,code,expected", [
    # Devanagari, as hi-IN recognition returns it
    ("हाँ ले ली", "hi-IN", (False, "taken")),
    ("हां बेटा, ले ली।", "hi-IN", (False, "taken")),
    ("नहीं, भूल गई", "hi-IN", (False, "missed")),
    ("नहीं ले ली", "hi-IN", (False, "unclear")),
    ("मुझे चक्कर आ रहा है", "hi-IN", (True, "none")),
    ("सीने में दर्द", "hi-IN", (True, "none")),
    ("haan beta, le li", "hi-IN", (False, "taken")),
    ("aaj nahi li", "hi-IN", (False, "missed")),
    ("haaaan", "hi-IN", (False, "taken")),
    ("chakar aa raha hai", "hi-IN", (True, "none")),  # one-letter typo
    ("saans nahi aa rahi", "hi-IN", (True, "none")),  # its "nahi" is not a missed dose
    ("mujhe chest pain hai", "hi-IN", (True, "none")),  # English inside a Hindi call
    # Tamil
    ("ஆமா", "ta-IN", (False, "taken")),
    ("ஆமாம், சாப்பிட்டேன்", "ta-IN", (False, "taken")),
    ("இல்லை", "ta-IN", (False, "missed")),
    ("இன்னைக்கு சாப்பிடலை", "ta-IN", (False, "missed")),
    ("மறந்துட்டேன்", "ta-IN", (False, "missed")),
    ("இல்லை சாப்பிட்டேன்", "ta-IN", (False, "unclear")),
    ("தலை சுத்துது", "ta-IN", (True, "none")),
    ("நெஞ்சு வலிக்குது", "ta-IN", (True, "none")),
    ("சாப்பிட்டேன் ஆனா மயக்கம்", "ta-IN", (True, "taken")),
    ("aama saapten", "ta-IN", (False, "taken")),
    # English
    ("yes I took it", "en-IN", (False, "taken")),
    ("no, I forgot", "en-IN", (False, "missed")),
    ("I didn't take it", "en-IN", (False, "missed")),
    ("I feel dizzy", "en-IN", (True, "none")),
])
def test_languages(text, code, expected):
    assert read(text, code) == expected


@pytest.mark.parametrize("text,code", [
    ("", "hi-IN"), ("   ...  ", "hi-IN"),
    ("nahi le li", "hi-IN"), ("nahi, le li", "hi-IN"), ("haan nahi li", "hi-IN"),
    ("sugar wali le li, bp wali nahi", "hi-IN"),
    ("le lungi", "hi-IN"), ("haan baad mein le lungi", "hi-IN"), ("haan abhi leti hoon", "hi-IN"),
    ("kal le li thi", "hi-IN"), ("pata nahi", "hi-IN"), ("shayad le li", "hi-IN"),
    ("yaad nahi le li ya nahi", "hi-IN"), ("le li kya?", "hi-IN"), ("goli le li?", "hi-IN"),
    ("haan woh dabba kho gaya", "hi-IN"), ("hmm achha", "hi-IN"),
    ("நேத்து சாப்பிட்டேன்", "ta-IN"), ("சாப்பிடுவேன்", "ta-IN"), ("தெரியலை", "ta-IN"),
    ("I will take it later", "en-IN"), ("I have not taken it", "en-IN"), ("no I took it", "en-IN"),
])
def test_never_logged_as_taken(text, code):
    assert read(text, code)[1] != "taken"


@pytest.mark.parametrize("symptom", [
    "chakkar aa raha hai", "seene mein dard", "तबीयत खराब", "மயக்கம்", "chest pain"])
@pytest.mark.parametrize("wrapper", ["{}", "haan le li par {}", "nahi li, {}", "{} nahi hai", "kal {}"])
@pytest.mark.parametrize("code", ["hi-IN", "ta-IN", "en-IN"])
def test_urgent_always_wins(symptom, wrapper, code):
    assert read(wrapper.format(symptom), code)[0] is True
