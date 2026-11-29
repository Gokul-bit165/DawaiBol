# Architecture

How Dawai Bol is built. To run it, see the [README](../README.md). For test results and what is not yet verified, see the [verification status](CHECKLIST.md).

## 1. Overview

```
Browser (React)                               Backend (FastAPI)
 pages -> hooks -> API client  -- /api -->     api/        routes, Pydantic schemas
          voice adapters                       services/   use cases, transactions
          (recognition, synthesis,             domain/     classifier, call state machine,
           typed fallback)                                 spoken lines (pure, no I/O)
                                               infra/      SQLite, clock, configuration
```

**The backend owns the conversation and the classification.** The browser speaks the prompts it is given, listens, and posts what it heard. This gives one implementation of the safety rules, used by calls, the Test Lab and the tests, and a call survives a page refresh. The cost is that a call cannot proceed if the backend is down; the screen then says so and records nothing.

- `domain/` imports no FastAPI or SQLite.
- One Uvicorn worker. A small asyncio loop handles retries and dose-time calls.
- The Home screen polls every 500 ms, so an alert shows within a second while the page is visible.
- The scheduler reads the caregiver's saved call times and the auto-call switch from the database (`care_settings`); the environment values are only defaults.
- Two front ends in one app: the caregiver app (everything under the sidebar) and the patient phone at `/phone`, which has no settings and only rings, talks and listens.
- No LLM, no OCR service, no telephony.

## 2. Repository structure

```
docker-compose.yml  .env.example  README.md
docs/         ARCHITECTURE.md  CHECKLIST.md  DESIGN.md  brand-guidelines.md  screenshots/
backend/
  app/
    main.py
    api/        routes.py schemas.py
    services/   calls, care_settings, medicines, prescriptions, reports, scheduler, seed, testlab
    domain/     classifier, conversation, answers, language, normalize, models
    infra/      db, clock, config
    config/     languages/{hi,ta,en}.yaml  testcases.yaml
  tests/        unit/  integration/
frontend/
  nginx.conf
  src/
    api/          typed client and contracts
    voice/        engine, recognizer, synthesizer
    features/     dashboard, call, prescription, report, testlab
    components/   design-system components
    i18n/         screen text in English, Hindi, Tamil
```

Dependencies: FastAPI, Uvicorn, Pydantic, PyYAML and the standard-library `sqlite3`; React, Vite, TypeScript, Tailwind CSS, React Router and Lucide icons. Development: pytest, httpx, Vitest.

## 3. Data model

| Table | Main fields | Rules |
| --- | --- | --- |
| `patient` | name, age, village, language, conditions, caregiver name and city | One seeded fictional record |
| `prescription` | status (confirmed, superseded), source (seed, sample_extraction, manual), confirmed_at | One confirmed at a time. Drafts are never stored |
| `medication` | prescription_id, name, strength, quantity, purpose, colour, food_relation, morning, night | Never edited after confirmation; a change creates a new prescription |
| `dose` | medication_id, date, slot, status (pending, taken, missed, unclear, no_answer), urgent, source (live, sample) | Unique per medication, date and slot |
| `call` | date, slot, language, state, turn_id, attempt, retry_at | Persisted state machine |
| `utterance` | call_id, speaker, text, confidence, input_source (mic, typed), classification | Append-only transcript |
| `alert` | type (urgent, missed, unclear, no_answer, question), call_id, text, acknowledged_at | Cleared only by the caregiver marking it seen |

- Enumerations and uniqueness are enforced by SQL constraints. Foreign keys are on.
- Times are stored in UTC and shown in India Standard Time. Dose times default to 08:00 and 20:00.
- `urgent` is independent of whether the dose was taken.
- A dose recorded as taken is never overwritten by a later answer.
- Seed data: Metformin 500 mg (morning and night, after food), Amlodipine 5 mg (morning), Glimepiride 1 mg (morning, before food), Atorvastatin 10 mg (night). Tablet colours and the six days of history are invented demo values, labelled as sample data.

## 4. API

All under `/api`, JSON, validated by Pydantic with unknown fields rejected. Errors have the form `{"error": {"code", "message", "details"}}`.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Liveness and database check |
| `GET /languages` | Configured patient languages and their medicine attribute words |
| `GET /dashboard` | Patient, today's doses, alerts, transcripts, 7-day totals, active call |
| `GET /settings` | Call times, auto-call switch, speaking speed, patient language (defaults from the environment) |
| `PUT /settings` | Saves all of the above. Times `HH:MM`, morning at least 60 minutes before night (else 422 `times_too_close`), unknown language 404 |
| `GET /schedule` | Schedule preview: each slot's time and medicines, and the next automatic call (null when auto-call is off) |
| `GET /prescriptions/current` | Confirmed medicine table |
| `GET /prescriptions/sample-extraction` | Fixed rows for the bundled sample, marked simulated |
| `POST /prescriptions/confirm` | Saves only if every row is confirmed, else 400. Photos never leave the browser |
| `POST /calls` | `{slot, language, fast_retry}`; creates a ringing call |
| `GET /calls/active` | Ringing, listening or retrying call, if any |
| `GET /calls/{id}` | Current call view |
| `POST /calls/{id}/events` | `answer`, `utterance`, `silence`, `recognition_error`, `no_answer`, `hangup` |
| `POST /alerts/{id}/acknowledge` | Caregiver marks an alert seen |
| `GET /reports/weekly?end=YYYY-MM-DD` | Totals, per-day and per-medicine breakdowns, complaints, concerns, questions |
| `POST /classify` | Classify text without saving anything |
| `POST /testlab/run` | Run the nine safety cases; saves nothing |
| `POST /demo/reset` | Restore the seed data |

```ts
type CallEvent = {
  type: "answer" | "utterance" | "silence" | "recognition_error" | "no_answer" | "hangup";
  turn_id: number;              // a stale or repeated turn gets 409
  text?: string;                // max 500 characters
  confidence?: number | null;   // 0..1
  source?: "mic" | "typed";
};
// The full response type is CallView in frontend/src/api/types.ts.
```

## 5. Calls and voice

```
RING -> GREET -> LIST_MEDICINES -> ASK_TAKEN -> LISTEN -> CLASSIFY -> TAKEN | MISSED | URGENT | UNCLEAR -> CLOSE
  |                                    ^           |
  |                                    |           +-- question -> ANSWER --+
  |                                    +------------------------------------+
  +-- no answer -> RETRY_WAIT (5 minutes, twice) -> alert the caregiver
```

- First unclear, silent or low-confidence turn: ask once more, slower. Second: `unclear`, alert, never `taken`.
- An urgent match in any turn ends the normal flow and saves the alert before the reply is spoken.
- The retry gap is configurable; the demo option uses seconds and says so on screen.
- A call rings only while the Call Simulator is open in a browser. An unattended ring counts as no answer.

**Browser speech.** Screens use speech only through `frontend/src/voice/engine.ts`, so the engine can be replaced in one place.

```
speaking -> listening -> recognizing -> sending -> speaking (next question or closing line)
                  |                        |
                  +-- error -> waiting ----+-- send failed -> waiting, reply kept to send again
```

- The Answer tap unlocks audio and checks the microphone at once.
- Listening starts only after speech has finished or been cancelled. **Answer now** cancels it.
- Short silences restart recognition (up to three sessions) before one `silence` is sent; network and start failures are retried once.
- Each recognition session resolves once and each turn is submitted once; the server also rejects stale turns.
- A recognition error sends nothing. Typed input and a retry button are offered; an abandoned call becomes `unclear` and alerts the caregiver.
- Speech events are kept in the browser tab for troubleshooting.

**Speech recognition is not local.** It uses the browser's Web Speech API, which may send audio to Google's speech service and requires internet.

| Browser problem | Fallback |
| --- | --- |
| No speech recognition (for example Firefox) | Typed input, labelled as typed |
| Recognition cannot connect | Message on screen, typed input |
| Microphone permission denied | How to allow it, typed input |
| Microphone needs a secure context | Works on `localhost`; plain-HTTP network addresses do not |
| No Hindi or Tamil voice | Romanized text read by an English voice, with a warning. Prompt text is always on screen |
| Confidence missing or zero | Treated as unknown: never records `taken`; asks again |

**Languages.** Hindi (default), Tamil and English. Each is one file in `config/languages/` holding keywords, vocabulary and spoken lines; the engine has no language-specific code. Lines are fixed templates, one question at a time, under 15 words (enforced by a test). Hindi recognition returns Devanagari, so keyword lists carry both scripts. Marwari accents have not been tested.

**Questions.** "Yeh goli kyun leni hai?" is answered only from the confirmed table, matched by colour, name or purpose; otherwise the medicines due now are described. Anything else gets "Yeh mujhe nahi pata. Main Mahesh ko bata deti hoon" and the question is saved.

## 6. Classification rules

Output: urgent (yes or no), adherence (taken, missed, unclear, none), intent (report, question, off_topic, silence), matched rules, a reason, and any extra-dose concern.

1. **Normalize:** lowercase, strip punctuation, collapse repeated letters, fold spelling variants.
2. **Urgent first**, independent of everything else and applied even at low confidence.
3. **Extra dose:** "again", "twice", "more" or a tablet count above the schedule. Clear cases are urgent; doubtful or lower counts close as unclear with an immediate alert. So does an extra or twice word next to a past-tense verb when the rest of the "taken" phrase was misheard ("I took a twice").
4. **Contradiction** ("nahi le li", or both yes and no) or uncertainty: unclear.
5. **Missed:** "nahi li", "bhool gayi", a plain "nahi".
6. **Taken:** an explicit phrase or plain "haan" about the dose being asked. Every word must be accounted for, any medicine named must cover all tablets due, and there must be no future, other-day or question marker. Microphone confidence must be at least 0.5.
7. Otherwise a question, off-topic or unclear.

- Matching is on whole words and phrases, never raw substrings.
- Fuzzy spelling is allowed for urgent terms only.
- A negated symptom ("chakkar nahi aa raha") is still urgent: a false alarm is preferred to a missed emergency.
- A fall phrase is urgent unless it plainly describes a dropped tablet ("goli gir gayi").
- Keyword lists are validated at startup; an empty urgent list stops the app.

The nine safety cases in `testcases.yaml` are used by both the Test Lab and pytest.

## 7. Testing

| Level | Scope |
| --- | --- |
| Unit (pytest) | Classifier in all three languages, safety regressions, state transitions |
| Safety invariants | Silence, low confidence and negation never give `taken`; urgent survives added words; the Test Lab writes no records |
| Integration (pytest) | API with a temporary SQLite file and a fake clock: calls, retries, confirmation gate, persistence |
| Frontend (Vitest) | Speech adapters with fake browser APIs, translations, summaries |
| Docker | Clean build, start without `.env`, proxy, data across restarts |

Automated tests cannot show that real speech recognition or audio works. See the [verification status](CHECKLIST.md).

## 8. Deployment

- `web`: Node 24 build stage, then nginx serving the app and proxying `/api`. Published on port 3000. nginx re-resolves the `api` name, so a recreated API container is found.
- `api`: `python:3.13-slim`, runs as a non-root user, not published to the host, with a health check that `web` waits for.
- A named volume holds the SQLite file, seeded on first start.
- Every setting has a default, so no `.env` is needed. [`.env.example`](../.env.example) lists them.
- Package versions are locked; base images are pinned to a minor version.

No API keys are used. Classification and answers are local rules, data is local SQLite, prescription extraction is simulated, and calls and messages to the caregiver are on-screen simulations. Internet is needed to build the images, and for the browser's speech recognition and online voices.

## 9. Safety and reliability risks

| Risk | How it is handled |
| --- | --- |
| Misheard speech records a dose as taken | Strict rules, confidence threshold, transcript visible to the caregiver |
| A symptom or extra dose is said in words not on the lists | Editable keyword files; a second unclear turn alerts the caregiver. This remains a real limit |
| Advice to take a missed dose late could be unsafe | The app never gives it: she is told the caregiver will be informed and to ask the doctor |
| The app claims an action that did not happen | The alert is saved before the line is spoken; calls and messages are labelled simulated |
| Invented medicine data for a real prescription | Extraction is simulated only for the bundled sample; your own photo opens an empty table for manual entry |
| No voice for the patient's language on a device | Fallback voice, warning and on-screen text |
| No sign-in | Prototype with fictional data only. Do not enter real patient information or expose it publicly |
