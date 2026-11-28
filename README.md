# Dawai Bol

**Your medicines. Your language. Your voice.**

A voice-first medicine companion prototype for older patients who cannot read a prescription or use an app. The patient listens and speaks; their caregiver sees what happened.

The demo patient (Kamla Devi) and all data are fictional. This is not a medical device and gives no medical advice.

## Start

```
docker compose up --build
```

Open <http://localhost:3000>. No API keys and no `.env` file are needed. The first build downloads images and packages, so it needs internet. Voice recognition also needs internet (see [How voice works](#how-voice-works-internet-required)).

Data is kept in a Docker volume across restarts. `docker compose down -v` erases it.

Use **desktop Chrome** and allow the microphone. Open it as `localhost`: browsers block the microphone on plain-HTTP network addresses.

![Caregiver home screen with an urgent alert](docs/screenshots/dashboard.png)

| Call | Prescription check | Weekly report |
| --- | --- | --- |
| ![Call screen](docs/screenshots/call.png) | ![Prescription check](docs/screenshots/prescription-check.png) | ![Weekly report](docs/screenshots/report.png) |

To run it on another computer and test with a microphone, follow [docs/TESTING.md](docs/TESTING.md).

## Screens

| Screen | What it does |
| --- | --- |
| Home | Urgent banner, today's doses drawn as tablets, next dose, alerts, 7-day trend, conversations, prescription status |
| Call | Simulated phone call with one visual state per call state, typed or microphone replies, transcript |
| Prescription | Check every medicine, then confirm. Sample (simulated extraction) or your own photo (manual entry) |
| Report | One printable page: week summary, day and medicine breakdowns, the patient's urgent words |
| Test Lab | Try a reply and see which rules matched; run the nine safety cases |

The screen language (English, Hindi, Tamil) is separate from the patient's call language. Design notes: [docs/DESIGN.md](docs/DESIGN.md).

## Try it

1. Open **Call**, choose the patient's language and press **Start call**, then **Answer**.
2. Reply by voice, or untick **Use the microphone** and type.
3. Watch **Home** (a second window works well).

A dose recorded as taken stays taken. Use **Reset demo data** at the bottom of Home to start again.

| Language | Taken | Missed | Urgent |
| --- | --- | --- | --- |
| Hindi | haan le li / हाँ ले ली | nahi, bhool gayi | chakkar aa raha hai |
| Tamil | ஆமா சாப்பிட்டேன் | சாப்பிடலை | தலை சுத்துது |
| English | yes I took it | no, I forgot | I feel dizzy |

**Test Lab** runs the nine safety cases, and *Try a reply* (typed or **Speak**) shows how a reply is classified without saving anything.

## What is real and what is simulated

| Real | Simulated |
| --- | --- |
| Speech recognition and synthesis provided by your browser | Phone calls (a web page stands in; no telephony) |
| Rule-based classification, call state machine, retries | Messages and calls to the caregiver (shown on the dashboard only) |
| Stored doses, alerts, transcripts and report | Prescription extraction (fixed rows for the bundled sample only) |

Nothing is read from your own photo: it stays in the browser, and you enter each medicine by hand.

No AI model or LLM is used anywhere in the app.

## Safety rules

- Urgent words are checked first, in every language. Negation does not cancel them.
- Silence, low or missing confidence, contradictions and uncertainty never log a dose as taken.
- "Taken" must be about the dose being asked. Another medicine, another time of day, an earlier or later day, only some of the tablets, or an unknown word does not count.
- A clearly stated extra dose ("do baar le li") is urgent. A doubtful one, or a tablet count that does not match the schedule, is logged as unclear and the caregiver is alerted at once.
- A dropped tablet ("goli gir gayi") is not treated as the patient falling.
- A missed dose is never followed by advice to take it late.
- The app never suggests or changes a medicine, dose or timing.

Because the matching is strict, ordinary replies with unfamiliar words are asked again.

Limits: the keyword lists are small and **have not been tested with real patients or Marwari speakers**. Hindi and Tamil wording, both spoken lines and screen text, needs review by native speakers. A symptom or extra dose phrased in words not on the lists will not be flagged. Real voice input has not been verified yet. Calls ring only while the Call screen is open. There is no sign-in, so do not enter real patient information.

## How voice works (internet required)

**Voice recognition is not local or offline.** There is no on-device speech-to-text in this project.

| Step | Where it runs |
| --- | --- |
| Speech recognition (speech to text) | The browser's Web Speech API. The browser may send audio to Google's speech recognition service, and it **requires internet**. |
| Classifying the reply (taken, missed, urgent, unclear) | Fixed rules in this app's FastAPI server, on your machine under Docker. It receives text, not audio. |
| Spoken replies (text to speech) | The browser's SpeechSynthesis API. Which voices exist depends on the browser and device; some browser voices also need internet. |

**Hands-free calls.** After **Answer**, the app speaks, listens, sends what it heard and speaks again. No button is needed between turns. **Answer now** skips the spoken lines, and the speaking speed can be changed.

**Known limit: confidence scores.** A dose is recorded from speech only when the browser reports a confidence of at least 0.5. In testing with synthetic audio, Chrome returned no score at all, so "yes" and "no" were not recorded (urgent words still alerted). Whether a real microphone returns a score has not been tested. Typed replies are not affected.

**If the microphone does not work**

1. The call setup screen says whether a microphone is connected. Connect one or a headset, and select it as the input in your system settings.
2. Allow the microphone for `localhost` in the browser's address bar.
3. Open **Voice details** on the Call or Test Lab screen to see exactly what the browser reported.

Fallbacks:

- **Typed input** is available when the microphone is off, missing, denied or unsupported (for example Firefox), or recognition fails. A failure sends nothing and records nothing.
- If the device has no voice for a language, the romanized text is read by an English voice and a warning is shown. The prompt text is always on screen.

No API keys are needed. Internet is also needed the first time, to download the Docker images and packages.

## Languages and keywords

Each language is one file in [backend/app/config/languages](backend/app/config/languages): keywords, spoken lines and vocabulary. Edit it, or add a new file, then rebuild. No code changes are needed. Quote any keyword YAML would read as a boolean (`"yes"`, `"no"`).

## Develop without Docker

```
# terminal 1 (Python 3.13)
cd backend
python -m venv .venv
.venv\Scripts\activate          # Linux/macOS: source .venv/bin/activate
pip install -r requirements-dev.txt
uvicorn app.main:app --port 8000

# terminal 2 (Node 24)
cd frontend
npm ci
npm run dev                      # http://localhost:5173
```

Tests: `pytest` in `backend`, `npm test` and `npm run build` in `frontend`.

Settings are listed in [.env.example](.env.example). More: [architecture](docs/ARCHITECTURE.md), [design](docs/DESIGN.md), [verification status](docs/CHECKLIST.md).
