# Dawai Bol brand guidelines

"Dawai Bol" means "medicine, spoken". The product is a voice that checks on an older person at
dose time, and a calm screen that tells their caregiver what happened. Visual tokens live in
`frontend/src/index.css` and are documented in [`DESIGN.md`](DESIGN.md); this file covers who we
are, how we sound, and how the two surfaces differ.

## Two surfaces, one brand

| Surface | Who | Feel | Where |
| --- | --- | --- | --- |
| Caregiver app | Adult child or relative, often far away | Calm, factual, scannable | `/`, `/settings`, `/prescription`, `/report` (light theme) |
| Patient phone | Older patient, Hindi, Tamil or English | One thing at a time, large, unhurried | `/phone` (dark `stage` handset) |

The patient never sees settings, numbers or charts. The caregiver never has to guess what the
patient said: the patient's own words are shown, never paraphrased.

## Personality

| Trait | Means | Do | Don't |
| --- | --- | --- | --- |
| Steady | Same safe answer every time | "Fixed, checked replies" | Promise "smart" or "AI" behaviour |
| Plain | Short words, one idea per line | "Did you take your morning medicine?" | Medical jargon, abbreviations |
| Respectful | The patient is an adult | Use their name; let them finish speaking | Scold for a missed dose |
| Honest | Say what is simulated or unknown | "Demo with fictional data" | Hide low confidence or failures |

## Tone by moment

The actual spoken lines are in the language files; this is the tone they follow.

| Moment | Tone | Rule |
| --- | --- | --- |
| Dose taken | Warm, brief | Thank them and close |
| Dose missed | Neutral, no advice | Never suggest a late or double dose |
| Unclear answer | Patient, slower | Ask once more, then tell the caregiver |
| Urgent symptom | Direct, calm | Sit down, family is being told, see a doctor (`urgent_*` lines) |
| Caregiver alert | Factual, first | What happened, when, the patient's own words |

## Colour meaning (fixed)

Brand green `#12684a` for actions and identity; the handset is `stage` `#0c231b`.
Green = done or safe, amber = needs attention, red = urgent only, violet = not confirmed.
Status is always an icon plus a word, never colour alone.

## Logo

The mark is a white tablet with two sound waves on a green rounded square (see
`components/shell.tsx`). Keep it on green or on white with clear space of half its width.
Do not recolour, stretch or add effects. The word "Dawai Bol" is set in the system sans, bold.

## Words we use

- "Call", not "IVR" or "session". "Medicine", not "drug". "Caregiver", not "admin".
- "Ring now" for the demo trigger; it is labelled as a demo control, outside the phone.
- Spoken lines come from `backend/app/config/languages/*.yaml` and are reviewed by speakers.
