"""Typed description of one patient language, built from its config file."""

from dataclasses import dataclass

from .normalize import tokenize

Phrase = tuple[str, ...]

LEXICON_KEYS = (
    "urgent", "affirm", "taken", "missed", "negate", "contradiction",
    "unsure", "not_now", "question", "answerable", "medicine_words", "fillers",
    "slot_morning", "slot_night", "units", "symptom_words", "fall", "drop_words",
    "extra", "twice", "took_hint",
)


@dataclass(frozen=True)
class Term:
    native: str
    roman: str
    match: tuple[Phrase, ...] = ()


@dataclass(frozen=True)
class Language:
    code: str
    label: str
    order: int
    also_understands: tuple[str, ...]
    variants: dict[str, str]
    lexicon: dict[str, tuple[Phrase, ...]]
    vocabulary: dict[str, dict]
    prompts: dict[str, Term]
    numbers: dict[str, float]


def build_language(raw: dict) -> Language:
    """Validate a parsed config file. Raises ValueError so a bad file stops startup."""
    code = raw.get("code", "?")
    variants = {}
    for key, value in (raw.get("variants") or {}).items():
        source, target = tokenize(str(key)), tokenize(str(value))
        if len(source) == 1 and len(target) == 1:
            variants[source[0]] = target[0]

    def phrases(items: list) -> tuple[Phrase, ...]:
        result = []
        for item in items:
            if not isinstance(item, str):
                raise ValueError(f"{code}: keyword {item!r} is not text; put quotes around it")
            words = tuple(tokenize(item, variants))
            if words:
                result.append(words)
        return tuple(dict.fromkeys(result))

    lexicon = {key: phrases(raw["lexicon"].get(key) or []) for key in LEXICON_KEYS}
    for key in ("urgent", "taken", "missed", "negate", "affirm"):
        if not lexicon[key]:
            raise ValueError(f"{code}: keyword list '{key}' must not be empty")

    vocabulary: dict[str, dict] = {}
    for name, value in raw["vocabulary"].items():
        if name in ("caregiver", "patient"):
            vocabulary[name] = Term(value["native"], value["roman"])
        else:
            vocabulary[name] = {
                key: Term(item["native"], item["roman"], phrases(item.get("match") or []))
                for key, item in value.items()
            }

    return Language(
        code=code,
        label=raw["label"],
        order=int(raw.get("order", 99)),
        also_understands=tuple(raw.get("also_understands") or ()),
        variants=variants,
        lexicon=lexicon,
        vocabulary=vocabulary,
        prompts={k: Term(v["native"], v["roman"]) for k, v in raw["prompts"].items()},
        numbers={
            tokenize(str(word), variants)[0]: float(value)
            for word, value in (raw.get("numbers") or {}).items()
        },
    )
