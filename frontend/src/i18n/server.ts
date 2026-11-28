// Fixed messages the server sends in English, mapped to interface strings.
// A patient's own words are never translated. Unknown text is shown as it is.
import type { Key } from "./strings";

export const REASONS: Record<string, Key> = {
  "Nothing was heard": "reason_nothing",
  "More medicine than prescribed": "reason_extra",
  "Tablet count does not match the schedule": "reason_count",
  "Possible extra dose": "reason_possible_extra",
  "Contradictory answer": "reason_contradiction",
  "Patient is not sure": "reason_unsure",
  "Said the dose was not taken": "reason_missed",
  "Answered no": "reason_no",
  "'No' inside an unrecognised sentence": "reason_no_unknown",
  "Urgent words with a question": "reason_urgent_question",
  "Question mixed with an answer": "reason_mixed_question",
  "Question about medicine": "reason_medicine_question",
  "Question unrelated to medicine": "reason_unrelated",
  "Refers to another time": "reason_other_time",
  "Mentions a medicine that is not part of this dose": "reason_other_medicine",
  "Mentions only some of the medicines due now": "reason_partial",
  "Says something this app cannot tie to this dose": "reason_untied",
  "Said the dose was taken": "reason_said_taken",
  "Answered yes": "reason_yes",
  "Reported a symptom": "reason_symptom",
  "No known answer": "reason_none",
};

const ALERTS: Record<string, Key> = {
  "Call ended before an answer": "alert_ended_early",
  "No clear answer after two tries": "alert_two_tries",
  "No answer after 3 calls": "alert_three_calls",
};
const PREFIXES: [string, Key][] = [
  ["Possible extra dose: ", "alert_possible_extra"],
  ["Tablet count unclear: ", "alert_count"],
];

type Translate = (key: Key) => string;

export const reasonText = (t: Translate, reason: string) =>
  REASONS[reason] ? t(REASONS[reason]) : reason;

/** System sentences are translated; anything the patient said is returned in quotes. */
export function alertText(t: Translate, text: string): string {
  if (ALERTS[text]) return t(ALERTS[text]);
  const prefix = PREFIXES.find(([start]) => text.startsWith(start));
  if (prefix) return `${t(prefix[1])}: “${text.slice(prefix[0].length)}”`;
  return `“${text}”`;
}
