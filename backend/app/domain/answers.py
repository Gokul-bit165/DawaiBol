"""Spoken lines, filled only from reviewed templates and the confirmed medicine table."""

from collections.abc import Sequence
from dataclasses import asdict, dataclass

from .language import Language, Term
from .models import Medication
from .normalize import tokenize

SLOW_RATE = 0.75
NORMAL_RATE = 0.9


@dataclass(frozen=True)
class Prompt:
    key: str
    text: str
    romanized: str
    lang: str
    rate: float = NORMAL_RATE

    def to_dict(self) -> dict:
        return asdict(self)


def say(language: Language, key: str, rate: float = NORMAL_RATE, **terms: Term) -> Prompt:
    template = language.prompts[key]
    values = {
        "caregiver": language.vocabulary["caregiver"],
        "patient": language.vocabulary["patient"],
        **terms,
    }
    native = _tidy(template.native.format(**{k: v.native for k, v in values.items()}))
    roman = _tidy(template.roman.format(**{k: v.roman for k, v in values.items()}))
    return Prompt(key, native, roman, language.code, rate)


def _tidy(text: str) -> str:
    text = " ".join(text.split()).replace(" .", ".").replace(" ।", "।").replace(" ,", ",")
    return text[:1].upper() + text[1:]


def _term(language: Language, group: str, key: str) -> Term:
    return language.vocabulary[group].get(key, Term("", ""))


def _plain(value: str) -> Term:
    return Term(value, value)


def describe(language: Language, med: Medication) -> list[Prompt]:
    """Name, purpose and timing of one medicine, exactly as confirmed."""
    colour = _term(language, "colour", med.colour)
    purpose = _term(language, "purpose", med.purpose)
    name = _plain(med.name)
    if colour.roman and purpose.roman:
        lines = [say(language, "medicine", colour=colour, name=name, purpose=purpose)]
    else:
        lines = [say(language, "medicine_plain", name=name)]
    slot = "both" if med.morning and med.night else "morning" if med.morning else "night"
    lines.append(say(language, "timing", slot=_term(language, "slot", slot),
                     food=_term(language, "food", med.food_relation)))
    if med.quantity.strip() not in ("", "1"):
        lines.append(say(language, "quantity", quantity=_plain(med.quantity)))
    return lines


def answer_question(language: Language, question: str, all_meds: Sequence[Medication],
                    slot_meds: Sequence[Medication]) -> list[Prompt]:
    """Match the question to medicines by name, colour or purpose; else this slot's list."""
    tokens = tokenize(question, language.variants)

    def mentions(med: Medication) -> bool:
        phrases = [tuple(tokenize(med.name))]
        phrases += _term(language, "colour", med.colour).match
        phrases += _term(language, "purpose", med.purpose).match
        return any(
            p and any(tuple(tokens[i:i + len(p)]) == p for i in range(len(tokens)))
            for p in phrases
        )

    chosen = [m for m in all_meds if mentions(m)] or list(slot_meds)
    return [line for med in chosen for line in describe(language, med)]
