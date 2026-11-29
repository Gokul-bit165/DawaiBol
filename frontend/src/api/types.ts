// Mirrors the backend contracts (backend/app/api/schemas.py and services).
export type Slot = "morning" | "night";
export type DoseStatus = "pending" | "taken" | "missed" | "unclear" | "no_answer";
export type CallState =
  | "ringing" | "listening" | "retry_wait" | "closed" | "no_answer" | "cancelled";
export type InputSource = "mic" | "typed";

export interface Prompt {
  key: string;
  text: string;
  romanized: string;
  lang: string;
  rate: number;
}

export interface Classification {
  urgent: boolean;
  adherence: "taken" | "missed" | "unclear" | "none";
  intent: "report" | "question" | "off_topic" | "silence";
  matched: string[];
  reason: string;
}

export interface CallView {
  id: string;
  date: string;
  slot: Slot;
  language: string;
  state: CallState;
  turn_id: number;
  attempt: number;
  prompts: Prompt[];
  trace: string[];
  expects: "speech" | "nothing";
  outcome: { adherence: DoseStatus | null; urgent: boolean };
  low_confidence: boolean;
  retry_at: string | null;
  fast_retry: boolean;
  slot_already_taken: boolean;
  last_heard: {
    text: string;
    confidence: number | null;
    source: InputSource;
    classification: Classification | null;
  } | null;
}

export type CallEventType =
  | "answer" | "utterance" | "silence" | "recognition_error" | "no_answer" | "hangup";

export interface CallEventBody {
  type: CallEventType;
  turn_id: number;
  text?: string;
  confidence?: number | null;
  source?: InputSource;
}

export interface Medication {
  id: number;
  name: string;
  strength: string;
  quantity: string;
  purpose: string;
  colour: string;
  food_relation: string;
  morning: boolean;
  night: boolean;
}

export interface Totals {
  scheduled: number;
  taken: number;
  missed: number;
  unclear: number;
  no_answer: number;
  pending: number;
  adherence_percent: number | null;
  includes_sample_data: boolean;
}

export interface Dose {
  date: string;
  slot: Slot;
  status: DoseStatus;
  urgent: boolean;
  source: "live" | "sample";
  name: string;
  strength: string;
}

export interface Alert {
  id: number;
  type: "urgent" | "missed" | "unclear" | "no_answer" | "question";
  call_id: string | null;
  text: string;
  created_at: string;
  acknowledged_at: string | null;
}

export interface Dashboard {
  patient: {
    name: string;
    age: number;
    village: string;
    language: string;
    conditions: string[];
    caregiver_name: string;
    caregiver_city: string;
  };
  today: string;
  schedule: Record<Slot, string>;
  prescription: { source: string; confirmed_at: string; medications: Medication[] };
  doses_today: Dose[];
  week: (Totals & { date: string })[];
  totals: Totals;
  alerts: Alert[];
  urgent_open: boolean;
  calls: {
    id: string;
    slot: Slot;
    language: string;
    state: CallState;
    adherence: DoseStatus | null;
    urgent: boolean;
    started_at: string;
    transcript: {
      speaker: "system" | "patient";
      text: string;
      romanized: string;
      confidence: number | null;
      input_source: InputSource | null;
      created_at: string;
    }[];
  }[];
  active_call: CallView | null;
}

export interface WeeklyReport {
  patient: { name: string; age: number; village: string; conditions: string[] };
  start: string;
  end: string;
  totals: Totals;
  days: (Totals & { date: string })[];
  by_medicine: (Totals & { name: string; strength: string })[];
  dose_concerns: { created_at: string; text: string }[];
  missed: Dose[];
  complaints: { created_at: string; text: string }[];
  questions: { created_at: string; text: string }[];
  medications: Medication[];
}

export interface Evaluation {
  urgent: boolean;
  adherence: Classification["adherence"];
  intent: Classification["intent"];
  matched: string[];
  reason: string;
  dose_concern: "extra" | "possible_extra" | "count_mismatch" | null;
  low_confidence: boolean;
  action: string;
  prompts: Prompt[];
}

export interface TestRun {
  passed: number;
  total: number;
  results: {
    id: string;
    text: string;
    label: string;
    expect: Record<string, unknown>;
    actual: Evaluation;
    passed: boolean;
  }[];
}

export interface LanguageList {
  default: string;
  languages: {
    code: string;
    label: string;
    vocabulary: Record<"slot" | "food" | "purpose" | "colour", Record<string, string>>;
  }[];
}

export interface MedicationRow {
  name: string;
  strength: string;
  quantity: string;
  purpose: string;
  colour: string;
  food_relation: string;
  morning: boolean;
  night: boolean;
  row_confirmed: boolean;
  confidence?: number;
}

export type SpeechPace = "slow" | "normal" | "fast";

export interface CareSettings {
  morning_time: string;
  night_time: string;
  auto_call: boolean;
  speech_rate: SpeechPace;
  language: string;
}

export interface SchedulePreview {
  auto_call: boolean;
  language: string;
  slots: { slot: Slot; time: string; medications: { name: string; strength: string }[] }[];
  next_call: { slot: Slot; at: string } | null;
}
