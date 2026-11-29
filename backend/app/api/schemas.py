"""Request contracts. Unknown fields are rejected."""

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

Slot = Literal["morning", "night"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CallCreate(Strict):
    slot: Slot
    language: str = Field("hi-IN", max_length=10)
    fast_retry: bool = False


class CallEvent(Strict):
    type: Literal["answer", "utterance", "silence", "recognition_error", "no_answer", "hangup"]
    turn_id: int = Field(ge=0)
    text: str = Field("", max_length=500)
    confidence: float | None = Field(None, ge=0, le=1)
    source: Literal["mic", "typed"] = "mic"


class MedicationRow(Strict):
    name: str = Field(min_length=1, max_length=60)
    strength: str = Field(min_length=1, max_length=30)
    quantity: str = Field("1", pattern=r"^(1/2|[1-9]|1\.5)$")
    purpose: Literal["sugar", "bp", "cholesterol", "other"]
    colour: Literal["yellow", "white", "pink", "blue", "red", "green", "orange", "none"]
    food_relation: Literal["before", "after", "any"]
    morning: bool
    night: bool
    row_confirmed: bool


class PrescriptionConfirm(Strict):
    source: Literal["sample_extraction", "manual"]
    medications: list[MedicationRow] = Field(min_length=1, max_length=20)


class ClassifyRequest(Strict):
    text: str = Field(max_length=500)
    language: str = Field("hi-IN", max_length=10)
    source: Literal["mic", "typed"] = "typed"
    confidence: float | None = Field(None, ge=0, le=1)


ClockTime = Field(pattern=r"^([01][0-9]|2[0-3]):[0-5][0-9]$")


class CareSettings(Strict):
    morning_time: str = ClockTime
    night_time: str = ClockTime
    auto_call: bool
    speech_rate: Literal["slow", "normal", "fast"]
    language: str = Field(max_length=10)
