"""Regressions for: loose "le li", extra doses, dropped tablets, independent flags."""

import pytest

from app.domain import conversation as convo
from app.domain.classifier import DoseContext, classify
from app.domain.models import Medication
from app.infra.config import load_languages

LANGUAGES = load_languages()

# The seeded schedule: three tablets in the morning, two at night.
TABLE = [
    Medication(1, "Metformin", "500 mg", "1", "sugar", "yellow", "after", True, True),
    Medication(2, "Amlodipine", "5 mg", "1", "bp", "white", "any", True, False),
    Medication(3, "Glimepiride", "1 mg", "1", "sugar", "pink", "before", True, False),
    Medication(4, "Atorvastatin", "10 mg", "1", "cholesterol", "blue", "any", False, True),
]
ONE = [TABLE[0]]


def read(text, slot="morning", code="hi-IN", table=TABLE):
    return classify(text, code, LANGUAGES, DoseContext(slot, table))


def call(text, slot="morning", code="hi-IN", confidence=0.9, table=TABLE):
    session = convo.Session(language=code, slot=slot, state=convo.LISTENING)
    return convo.advance(session, convo.Event("utterance", text, confidence), LANGUAGES, table)


def recorded(step):
    return [e.value for e in step.effects if e.kind == "record_dose"]


def alerts(step):
    return [e.value for e in step.effects if e.kind == "alert"]


# --- "taken" must be about the dose being asked -------------------------------

@pytest.mark.parametrize("text,slot,code", [
    ("neend ki goli le li", "morning", "hi-IN"),
    ("नींद की गोली ले ली", "morning", "hi-IN"),
    ("haan neend ki goli le li", "night", "hi-IN"),
    ("dard wali goli le li", "morning", "hi-IN"),
    ("chai le li", "morning", "hi-IN"),
    ("aspirin le li", "morning", "hi-IN"),
    ("raat wali goli le li", "morning", "hi-IN"),
    ("subah wali le li", "night", "hi-IN"),
    ("neeli goli le li", "morning", "hi-IN"),  # blue is the night tablet
    ("cholesterol wali le li", "morning", "hi-IN"),
    ("laal goli le li", "morning", "hi-IN"),  # no red tablet at all
    ("sugar wali le li", "morning", "hi-IN"),  # leaves out the BP tablet
    ("peeli goli le li", "morning", "hi-IN"),
    ("kal le li", "morning", "hi-IN"),
    ("कल रात ले ली थी", "morning", "hi-IN"),
    ("pichli raat le li", "night", "hi-IN"),
    ("raat ko le lungi", "morning", "hi-IN"),
    ("agli baar le li", "morning", "hi-IN"),
    ("goli le li thi", "morning", "hi-IN"),  # had taken: when?
    ("maine khana kha liya", "morning", "hi-IN"),  # food, not medicine
    ("maine roti kha li", "morning", "hi-IN"),
    ("मैंने खाना खा लिया", "morning", "hi-IN"),
    ("bete ne le li", "morning", "hi-IN"),
    ("தூக்க மாத்திரை சாப்பிட்டேன்", "morning", "ta-IN"),
    ("நேத்து ராத்திரி சாப்பிட்டேன்", "morning", "ta-IN"),
    ("ராத்திரி மாத்திரை சாப்பிட்டேன்", "morning", "ta-IN"),
    ("I took it, the sleeping pill", "morning", "en-IN"),
    ("I took it last night", "morning", "en-IN"),
])
def test_unrelated_reply_is_not_taken(text, slot, code):
    assert read(text, slot, code).adherence != "taken"
    assert "taken" not in recorded(call(text, slot, code))


@pytest.mark.parametrize("text,slot,code", [
    ("haan le li", "morning", "hi-IN"),
    ("हाँ मैंने ले ली है", "morning", "hi-IN"),
    ("subah wali goli le li", "morning", "hi-IN"),
    ("raat ki dawai le li", "night", "hi-IN"),
    ("khaane ke baad le li", "morning", "hi-IN"),
    ("saari goli le li", "morning", "hi-IN"),
    ("sugar bp wali goli le li", "morning", "hi-IN"),
    ("neeli peeli goli le li", "night", "hi-IN"),
    ("teen goli le li", "morning", "hi-IN"),
    ("teeno goli le li", "morning", "hi-IN"),
    ("ஆமா போட்டாச்சு", "morning", "ta-IN"),
    ("சாப்பிட்டாச்சு", "morning", "ta-IN"),
    ("yes, I took all of them", "morning", "en-IN"),
    ("do goli le li", "night", "hi-IN"),
    ("dono goli le li", "night", "hi-IN"),
    ("காலை மாத்திரை சாப்பிட்டேன்", "morning", "ta-IN"),
    ("ரெண்டு மாத்திரை சாப்பிட்டேன்", "night", "ta-IN"),
    ("yes I took it this morning", "morning", "en-IN"),
])
def test_reply_about_this_dose_is_taken(text, slot, code):
    result = read(text, slot, code)
    assert (result.adherence, result.urgent) == ("taken", False), result


def test_without_a_dose_context_naming_a_medicine_is_not_taken():
    assert classify("sugar wali le li", "hi-IN", LANGUAGES).adherence == "unclear"


# --- extra doses ---------------------------------------------------------------

@pytest.mark.parametrize("text,code,table", [
    ("maine do baar le li", "hi-IN", TABLE),
    ("मैंने दो बार ले ली", "hi-IN", TABLE),
    ("dobara le li", "hi-IN", TABLE),
    ("phir se kha li", "hi-IN", TABLE),
    ("zyada goli kha li", "hi-IN", TABLE),
    ("zyada le li", "hi-IN", TABLE),
    ("bahut zyada kha li", "hi-IN", TABLE),
    ("ज्यादा खा ली", "hi-IN", TABLE),
    ("ज्यादा गोली खा ली", "hi-IN", TABLE),
    ("ek aur goli le li", "hi-IN", TABLE),
    ("chaar goli le li", "hi-IN", TABLE),  # three are due
    ("do goli le li", "hi-IN", ONE),  # one is due
    ("sugar ki teen goli le li", "hi-IN", TABLE),  # two sugar tablets are due
    ("ரெண்டு தடவை சாப்பிட்டேன்", "ta-IN", TABLE),
    ("மறுபடியும் சாப்பிட்டேன்", "ta-IN", TABLE),
    ("அஞ்சு மாத்திரை சாப்பிட்டேன்", "ta-IN", TABLE),
    ("I took it twice", "en-IN", TABLE),
])
def test_clear_extra_dose_is_urgent_and_alerts(text, code, table):
    result = read(text, code=code, table=table)
    assert result.urgent and result.dose_concern == "extra", result
    step = call(text, code=code, table=table)
    assert "urgent" in alerts(step) and step.session.urgent


def test_extra_dose_still_records_taken():
    step = call("maine do baar le li")
    assert recorded(step) == ["taken"] and step.session.urgent


@pytest.mark.parametrize("text,slot", [
    ("shayad do baar le li", "morning"),
    ("do baar le li kya?", "morning"),
    ("kal do baar le li thi", "morning"),
    ("aaj do baar le li", "night"),  # may mean morning and night
    ("dobara goli nahi li", "morning"),
    ("do goli le li", "morning"),  # three are due: which two?
    ("ek goli le li", "morning"),
    ("neend ki chaar goli le li", "morning"),
])
def test_doubtful_dose_is_unclear_and_alerts_at_once(text, slot):
    result = read(text, slot)
    assert result.adherence == "unclear", result
    assert result.dose_concern in ("possible_extra", "count_mismatch"), result
    step = call(text, slot)
    assert step.session.state == convo.CLOSED
    assert recorded(step) == ["unclear"] and alerts(step) == ["unclear"]
    assert text in step.effects[-1].text


@pytest.mark.parametrize("text,code", [
    # Real recognition once heard "I took it twice" as "I took a twice".
    ("I took a twice", "en-IN"),
    ("I took twice", "en-IN"),
    ("I took a two times", "en-IN"),
    ("I had it again", "en-IN"),
    ("taken twice", "en-IN"),
    ("did I take it twice? I took twice", "en-IN"),
    ("maine do baar li", "hi-IN"),
    ("do baar khayi", "hi-IN"),
    ("मैंने दो बार ली", "hi-IN"),
    ("dobara liya", "hi-IN"),
    ("ரெண்டு தடவை சாப்பிட்ட", "ta-IN"),
    ("மறுபடியும் போட்ட", "ta-IN"),
])
def test_extra_dose_with_misheard_verb_alerts_at_once_and_never_records_taken(text, code):
    result = read(text, code=code)
    assert result.adherence == "unclear" and result.dose_concern == "possible_extra", result
    for confidence in (0.9, None):
        step = call(text, code=code, confidence=confidence)
        assert step.session.state == convo.CLOSED
        assert recorded(step) == ["unclear"] and alerts(step) == ["unclear"]
        assert "Possible extra dose" in step.effects[-1].text


@pytest.mark.parametrize("text,code", [
    ("twice", "en-IN"),
    ("I did not take it twice", "en-IN"),
    ("no, not twice", "en-IN"),
    ("say it again", "en-IN"),
    ("do baar", "hi-IN"),
    ("do baar nahi li", "hi-IN"),
    ("yeh goli din mein do baar leni hai kya", "hi-IN"),
])
def test_twice_without_a_past_tense_verb_is_not_a_possible_extra_dose(text, code):
    result = read(text, code=code)
    assert result.dose_concern is None and result.adherence != "taken", result


def test_doubtful_dose_alerts_even_at_low_confidence():
    assert alerts(call("do goli le li", confidence=0.1)) == ["unclear"]


@pytest.mark.parametrize("text", [
    "kya main do goli le sakti hoon", "yeh goli din mein do baar leni hai kya",
    "phir se boliye", "ek goli gir gayi", "do goli nahi li",
])
def test_mentioning_several_tablets_is_not_by_itself_an_overdose(text):
    result = read(text)
    assert not result.urgent and result.dose_concern is None, result


# --- dropped tablet versus a fall ---------------------------------------------

@pytest.mark.parametrize("text,code", [
    ("goli gir gayi", "hi-IN"),
    ("गोली गिर गई", "hi-IN"),
    ("meri goli haath se gir gayi", "hi-IN"),
    ("goli neeche gir gayi", "hi-IN"),
    ("dawai ki sheeshi gir gayi", "hi-IN"),
    ("my pill fell down", "en-IN"),
    ("goli gir gayi", "ta-IN"),
    ("மாத்திரை கீழே விழுந்துடுச்சு", "ta-IN"),
])
def test_dropped_tablet_is_not_urgent_and_not_taken(text, code):
    result = read(text, code=code)
    assert not result.urgent and result.adherence != "taken", result


@pytest.mark.parametrize("text,code", [
    ("main gir gayi", "hi-IN"),
    ("मैं गिर गई", "hi-IN"),
    ("gir gayi", "hi-IN"),
    ("bathroom mein gir gaya", "hi-IN"),
    ("goli lekar main gir gayi", "hi-IN"),
    ("goli khakar gir gayi", "hi-IN"),
    ("dawai se gir gayi", "hi-IN"),
    ("goli gir gayi aur chakkar aa raha hai", "hi-IN"),
    ("goli gir gayi, main bhi gir gayi", "hi-IN"),
    ("I fell down", "en-IN"),
    ("நான் கீழே விழுந்துட்டேன்", "ta-IN"),
])
def test_a_person_falling_is_still_urgent(text, code):
    assert read(text, code=code).urgent


# --- adherence and urgency stay independent -----------------------------------

@pytest.mark.parametrize("text,code,adherence", [
    ("haan le li par chakkar aa raha hai", "hi-IN", "taken"),
    ("ले ली, पर मुझे बहुत चक्कर आ रहा है", "hi-IN", "taken"),
    ("nahi li, chakkar aa raha hai", "hi-IN", "missed"),
    ("சாப்பிட்டேன் ஆனா ரொம்ப மயக்கம் இருக்கு", "ta-IN", "taken"),
    ("I took it but I feel dizzy", "en-IN", "taken"),
    ("neend ki goli le li, chakkar aa raha hai", "hi-IN", "unclear"),
])
def test_independent_flags(text, code, adherence):
    result = read(text, code=code)
    assert (result.urgent, result.adherence) == (True, adherence), result
