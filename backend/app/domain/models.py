"""Plain domain records."""

from dataclasses import dataclass


@dataclass(frozen=True)
class Medication:
    id: int
    name: str
    strength: str
    quantity: str
    purpose: str
    colour: str
    food_relation: str
    morning: bool
    night: bool
