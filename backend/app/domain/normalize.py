"""Text normalization shared by keyword lists and patient speech."""

import re
import unicodedata

_DROP = {
    "'", "’", "‘",  # apostrophes: didn't -> didnt
    "़",  # Devanagari nukta
    "​", "‌", "‍", "﻿",
}
_REPEATS = re.compile(r"([a-z])\1{2,}")


def tokenize(text: str, variants: dict[str, str] | None = None) -> list[str]:
    """Lowercase, fold spelling noise and split into words.

    Keeps letters, combining marks and numbers, so Devanagari and Tamil survive.
    """
    text = unicodedata.normalize("NFD", text).lower()
    chars = []
    for char in text:
        if char in _DROP:
            continue
        if char == "ँ":  # chandrabindu -> anusvara
            char = "ं"
        chars.append(char if unicodedata.category(char)[0] in "LMN" else " ")
    cleaned = unicodedata.normalize("NFC", "".join(chars))
    cleaned = _REPEATS.sub(r"\1\1", cleaned)  # haaaan -> haan
    words = cleaned.split()
    if variants:
        words = [variants.get(word, word) for word in words]
    return words
