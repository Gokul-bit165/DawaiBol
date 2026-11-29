"""Deterministic, rule-based reading of a patient's reply. No AI model.

Safety rules, in order:
1. Urgent words are checked first, across every configured language, and are
   never cancelled by anything else (negation included). The only exception is
   a fall phrase that plainly describes a dropped tablet.
2. A clearly stated extra dose is urgent. A doubtful one, or a tablet count
   that does not match the schedule, is "unclear" and the caregiver is told.
3. "taken" must be about the dose being asked: every word has to be accounted
   for. Another medicine, another time, doubt or an unknown word blocks it.
4. Anything else doubtful is "unclear", which the call engine asks again.
"""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from typing import Literal

from .language import Language, Phrase
from .models import Medication
from .normalize import tokenize

Adherence = Literal["taken", "missed", "unclear", "none"]
Intent = Literal["report", "question", "off_topic", "silence"]
# extra: clearly more than prescribed. The other two are doubts for the caregiver.
DoseConcern = Literal["extra", "possible_extra", "count_mismatch"]

FUZZY_MIN_LENGTH = 5


@dataclass(frozen=True)
class DoseContext:
    """The dose being asked about. `medicines` is the whole confirmed table."""

    slot: str  # morning | night
    medicines: Sequence[Medication]

    @property
    def due(self) -> list[Medication]:
        return [m for m in self.medicines if getattr(m, self.slot)]


@dataclass(frozen=True)
class Classification:
    urgent: bool
    adherence: Adherence
    intent: Intent
    answerable: bool = False  # a question the medicine table can answer
    matched: tuple[str, ...] = field(default_factory=tuple)
    reason: str = ""
    dose_concern: DoseConcern | None = None


def classify(text: str, code: str, languages: Mapping[str, Language],
             context: DoseContext | None = None) -> Classification:
    """Without a context, no medicine or dose time can be verified, so naming one blocks 'taken'."""
    language = languages[code]
    understood = [language, *(languages[c] for c in language.also_understands if c in languages)]
    variants: dict[str, str] = {}
    numbers: dict[str, float] = {}
    for item in reversed(understood):
        variants.update(item.variants)
        numbers.update(item.numbers)

    tokens = tokenize(text, variants)
    if not tokens:
        return Classification(False, "unclear", "silence", reason="Nothing was heard")

    def words(key: str) -> list[Phrase]:
        merged = dict.fromkeys(p for item in understood for p in item.lexicon[key])
        return sorted(merged, key=len, reverse=True)

    def singles(*keys: str) -> set[str]:
        return {p[0] for key in keys for p in words(key) if len(p) == 1}

    def present(key: str, used: list[bool] | None = None) -> bool:
        free = used or [False] * len(tokens)
        return any(_find(tokens, p, free) for p in words(key))

    matched: list[str] = []
    used = [False] * len(tokens)

    def mark(label: str, start: int, size: int) -> None:
        used[start:start + size] = [True] * size
        if label not in matched:
            matched.append(label)

    def consume(key: str) -> bool:
        found = False
        for phrase in words(key):
            for start in _find(tokens, phrase, used):
                mark(f"{key}: {' '.join(phrase)}", start, len(phrase))
                found = True
        return found

    # 1. Urgent. Every language, so a switch of language cannot hide a symptom.
    urgent = False
    for item in languages.values():
        raw_tokens = tokenize(text, item.variants)
        for key in ("urgent", "fall"):
            for phrase in sorted(item.lexicon[key], key=len, reverse=True):
                free = [False] * len(raw_tokens)
                for start in _find(raw_tokens, phrase, free, fuzzy=key == "urgent"):
                    if key == "fall" and _dropped_tablet(raw_tokens, start, languages):
                        continue
                    urgent = True
                    # "saans nahi aa" must not count its "nahi" as a missed dose
                    mark(f"urgent: {' '.join(phrase)}", start, len(phrase))

    # 2. What was said about the dose.
    contradiction = consume("contradiction")
    unsure = consume("unsure")
    missed = consume("missed")
    # Found before "taken" is consumed ("zyada le li" shares a word with "le li"),
    # but marked afterwards so the verb is still read.
    extras = {
        key: [(p, i) for p in words(key) for i in _find(tokens, p, [False] * len(tokens))]
        for key in ("twice", "extra")
    }
    taken = consume("taken")
    for key, found in extras.items():
        for phrase, start in found:
            mark(f"{key}: {' '.join(phrase)}", start, len(phrase))
    twice, extra = bool(extras["twice"]), bool(extras["extra"])
    negation = any(not used[i] and (t,) in words("negate") for i, t in enumerate(tokens))
    affirm = any(not used[i] and (t,) in words("affirm") for i, t in enumerate(tokens))
    not_now = present("not_now")
    asking = "?" in text or present("question", used)
    yes_signal = taken or affirm
    no_signal = missed or negation
    doubt = no_signal or unsure or not_now or asking or contradiction

    # 3. Which medicines were named, and are they all of the ones due now?
    due = context.due if context else []
    referred, foreign = _references(tokens, used, understood, context, mark)
    partial = bool(referred) and referred < {m.id for m in due}

    # 4. Tablet counts ("do goli") against the schedule.
    count = _tablet_count(tokens, used, numbers, singles("units", "fillers"), singles("units"), mark)

    # A bare yes/no or "taken" only counts when nothing unexplained surrounds it.
    known = singles("affirm", "negate", "fillers", "units")
    if context:
        known |= singles(f"slot_{context.slot}")
    if urgent:
        known |= singles("symptom_words")
    explained = all(used[i] or t in known for i, t in enumerate(tokens))

    def result(adherence: Adherence, reason: str, intent: Intent = "report",
               answerable: bool = False, concern: DoseConcern | None = None) -> Classification:
        return Classification(urgent or concern == "extra", adherence, intent, answerable,
                              tuple(matched), reason, concern)

    concern: DoseConcern | None = None
    if (extra or twice) and taken:
        # At night, "twice" may mean this morning's dose and this one.
        morning_and_night = (context is not None and context.slot == "night"
                             and any(m.morning for m in due))
        concern = "possible_extra" if doubt or (not extra and morning_and_night) else "extra"
    elif (extra or twice) and present("units") and (no_signal or not_now or unsure):
        concern = "possible_extra"
    elif (extra or twice) and not no_signal and present("took_hint", used):
        # The "taken" phrase was misheard ("I took a twice"); never logged as taken.
        concern = "possible_extra"
    elif count is not None and taken:
        expected = _expected(due, referred)
        if expected is None:
            concern = "possible_extra" if count > 1 else None
        elif count > expected:
            concern = "possible_extra" if doubt or foreign or not explained else "extra"
        elif count < expected:
            concern = "count_mismatch"

    if concern == "extra":
        complete = explained and not foreign and not partial
        return result("taken" if complete else "unclear",
                      "More medicine than prescribed", concern=concern)
    if concern:
        reason = ("Tablet count does not match the schedule" if concern == "count_mismatch"
                  else "Possible extra dose")
        return result("unclear", reason, concern=concern)

    if contradiction or (yes_signal and no_signal):
        return result("unclear", "Contradictory answer")
    if unsure:
        return result("unclear", "Patient is not sure")
    if missed:
        return result("missed", "Said the dose was not taken")
    if negation:
        if explained:
            return result("missed", "Answered no")
        return result("unclear", "'No' inside an unrecognised sentence")
    if asking:
        topic = present("medicine_words")
        if urgent:
            return result("none", "Urgent words with a question")
        if yes_signal:
            return result("unclear", "Question mixed with an answer")
        if topic:
            return result("none", "Question about medicine", "question", present("answerable"))
        return result("none", "Question unrelated to medicine", "off_topic")
    if not_now and (yes_signal or not urgent):
        return result("unclear", "Refers to another time")
    if yes_signal:
        if foreign:
            return result("unclear", "Mentions a medicine that is not part of this dose")
        if partial:
            return result("unclear", "Mentions only some of the medicines due now")
        if not explained:
            return result("unclear", "Says something this app cannot tie to this dose")
        return result("taken", "Said the dose was taken" if taken else "Answered yes")
    if urgent:
        return result("none", "Reported a symptom")
    return result("unclear", "No known answer")


def _references(tokens, used, understood, context, mark) -> tuple[set[int], bool]:
    """Ids of due medicines named by name, colour or purpose; and whether any other was named."""
    if context is None:
        return set(), False
    due = context.due
    mentions: dict[Phrase, set[int]] = {}
    for med in context.medicines:
        name = tuple(tokenize(med.name))
        if name:
            mentions.setdefault(name, set())
            if med in due:
                mentions[name].add(med.id)
    for item in understood:
        for group in ("colour", "purpose"):
            for key, term in item.vocabulary[group].items():
                for phrase in term.match:
                    mentions.setdefault(phrase, set()).update(
                        m.id for m in due if getattr(m, group) == key)
    referred, foreign = set(), False
    for phrase in sorted(mentions, key=len, reverse=True):
        for start in _find(tokens, phrase, used):
            mark(f"medicine: {' '.join(phrase)}", start, len(phrase))
            referred |= mentions[phrase]
            foreign = foreign or not mentions[phrase]
    return referred, foreign


def _tablet_count(tokens, used, numbers, skippable, units, mark) -> float | None:
    """A number followed (past filler or medicine words) by a word for tablet."""
    total = None
    for i, token in enumerate(tokens):
        value = numbers.get(token, float(token) if token.isdecimal() else None)
        if value is None or used[i]:
            continue
        for j in range(i + 1, min(i + 4, len(tokens))):
            if tokens[j] in units:
                total = (total or 0) + value
                mark(f"count: {token} {tokens[j]}", i, 1)
                break
            if not (used[j] or tokens[j] in skippable):
                break
    return total


def _expected(due: Sequence[Medication], referred: set[int]) -> float | None:
    chosen = [m for m in due if m.id in referred] if referred else due
    values = {"1/2": 0.5}
    try:
        return sum(values.get(m.quantity, None) or float(m.quantity) for m in chosen) or None
    except ValueError:
        return None


def _dropped_tablet(tokens: list[str], start: int, languages: Mapping[str, Language]) -> bool:
    """'goli gir gayi' or 'goli haath se gir gayi': the tablet fell, not the person."""
    units = {p[0] for x in languages.values() for p in x.lexicon["units"] if len(p) == 1}
    between = {p[0] for x in languages.values() for p in x.lexicon["drop_words"] if len(p) == 1}
    index = start - 1
    while index >= 0 and tokens[index] in between:
        index -= 1
    if index < 0 or tokens[index] not in units:
        return False
    # "dawai se gir gayi" means she fell because of the medicine
    return not (index + 1 < start and tokens[index + 1] in ("se", "से"))


def _find(tokens: list[str], phrase: Phrase, used: list[bool], fuzzy: bool = False) -> list[int]:
    """Start positions where the whole phrase appears in unused tokens."""
    size, starts, index = len(phrase), [], 0
    while index <= len(tokens) - size:
        window = tokens[index:index + size]
        if not any(used[index:index + size]) and all(
            a == b or (fuzzy and _close(a, b)) for a, b in zip(window, phrase)
        ):
            starts.append(index)
            index += size
        else:
            index += 1
    return starts


def _close(a: str, b: str) -> bool:
    """One typo apart (insert, delete, substitute, swap), long words only."""
    if min(len(a), len(b)) < FUZZY_MIN_LENGTH or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        diff = [i for i in range(len(a)) if a[i] != b[i]]
        if len(diff) == 1:
            return True
        return (len(diff) == 2 and diff[1] == diff[0] + 1
                and a[diff[0]] == b[diff[1]] and a[diff[1]] == b[diff[0]])
    short, long = sorted((a, b), key=len)
    return any(long[:i] + long[i + 1:] == short for i in range(len(long)))
