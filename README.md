<div align="center">

# 💊 Dawai Bol

### Your medicines. Your language. Your voice.
**आपकी दवा। आपकी भाषा। आपकी आवाज़।**

A voice-first medicine companion for older patients who can't read a prescription or use an app.<br>
It **calls** them at dose time, **listens** to the answer, and tells the **family** what happened.

<a href="docs/media/dawaibol-launch-voiceover.mp4">
  <img src="docs/media/dawaibol-preview.gif" alt="Dawai Bol launch video preview: a phone call reminds Kamla Devi about her tablets, she answers by voice, and her son sees the result on a dashboard" width="880">
</a>

<sub>▶️ Silent 3× preview, looping. <a href="docs/media/dawaibol-launch-voiceover.mp4"><b>Watch the full 2-minute launch video with voiceover</b></a></sub>

<br><br>

![Languages](https://img.shields.io/badge/languages-Hindi%20%C2%B7%20Tamil%20%C2%B7%20English-1f6f4a?style=for-the-badge)
![No API keys](https://img.shields.io/badge/API%20keys-none-1f6f4a?style=for-the-badge)
![No LLM](https://img.shields.io/badge/LLM-none%2C%20fixed%20rules-1f6f4a?style=for-the-badge)

![React](https://img.shields.io/badge/React-Vite%20%2B%20TS-20232a?logo=react&logoColor=61dafb)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.13-009688?logo=fastapi&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-storage-003b57?logo=sqlite&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-one%20command-2496ed?logo=docker&logoColor=white)
[![GitHub stars](https://img.shields.io/github/stars/Gokul-bit165/DawaiBol?style=social)](https://github.com/Gokul-bit165/DawaiBol/stargazers)

[**Quick start**](#-quick-start) · [**How it works**](#%EF%B8%8F-how-it-works) · [**Safety rules**](#%EF%B8%8F-three-rules-it-never-breaks) · [**Screens**](#-screens) · [**Voice**](#%EF%B8%8F-how-voice-works-internet-required) · [**Develop**](#%EF%B8%8F-develop-without-docker)

</div>

---

## 🧓 The problem

> **Kamla Devi, 68.** A village near Sikar, Rajasthan. Four medicines, two doses a day, for diabetes and blood pressure.
> Her son Mahesh lives in Jaipur.

**Reminders are easy. Knowing is hard.** Many tablets at different times (before food, after food, morning, night) are easy to mix up and easy to forget. An alarm can't tell Mahesh whether she actually took them. A text-heavy app is no use to someone who can't read it.

## 💡 The idea

**A phone call at dose time. A clear answer for the family.**

| | |
| --- | --- |
| 📞 **It calls her** | At the times her caregiver sets. Nothing to install, nothing to learn. |
| 🗣️ **It names every tablet** | Colour, purpose, food: *"Yellow pill, Metformin, is for sugar."* The way she knows her medicines. |
| 🎙️ **She answers with her voice** | In Hindi, Tamil or English. Typing works too, if the microphone fails. |
| 🔁 **Not sure? It asks again** | Slower, simpler: *"Please say yes or no."* |
| 👨‍👩‍👦 **The family stays informed** | A live dashboard, urgent alerts, and a printable weekly report for the doctor. |

> The demo patient (Kamla Devi) and all data are fictional. **This is not a medical device and gives no medical advice.**

## 🚀 Quick start

```bash
docker compose up --build
```

Open **<http://localhost:3000>**. That's it.

- ✅ No API keys and no `.env` file.
- 🌐 The first build downloads images and packages, so it needs internet. Voice recognition also needs internet (see [How voice works](#%EF%B8%8F-how-voice-works-internet-required)).
- 💾 Data is kept in a Docker volume across restarts. `docker compose down -v` erases it.
- 🎤 Use **desktop Chrome** and allow the microphone. Open it as `localhost`: browsers block the microphone on plain-HTTP network addresses.

### Try it in 60 seconds

1. Open **Call**, choose the patient's language, press **Start call**, then **Answer**.
2. Reply by voice, or untick **Use the microphone** and type.
3. Watch **Home** update (a second window works well).

| Language | ✅ Taken | ❌ Missed | 🚨 Urgent |
| --- | --- | --- | --- |
| Hindi | haan le li / हाँ ले ली | nahi, bhool gayi | chakkar aa raha hai |
| Tamil | ஆமா சாப்பிட்டேன் | சாப்பிடலை | தலை சுத்துது |
| English | yes I took it | no, I forgot | I feel dizzy |

A dose recorded as taken stays taken. Use **Reset demo data** at the bottom of Home to start again.
To run it on another computer and test with a microphone, follow [docs/TESTING.md](docs/TESTING.md).

## ⚙️ How it works

```mermaid
flowchart LR
    A["📞 Call at dose time<br/>names each tablet"] --> B["🎙️ Patient answers<br/>by voice or typing"]
    B --> C["🧠 Fixed safety rules<br/>(no AI, no LLM)"]
    C -->|taken| D["✅ Dose logged"]
    C -->|missed| E["❌ Logged, caregiver told<br/>no late-dose advice"]
    C -->|unclear| F["🔁 Asks again, slower<br/>still unsure: alert"]
    C -->|urgent words| G["🚨 Caregiver alerted now"]
    D & E & F & G --> H["👨‍👩‍👦 Caregiver dashboard<br/>+ weekly report"]
```

## 🛡️ Three rules it never breaks

| | Rule | What it means |
| :-: | --- | --- |
| **01** | **Silence is never "taken".** | No answer, a doubtful answer or a broken microphone never records a dose. |
| **02** | **Urgent words alert the family.** | Dizziness, chest pain or a fall: the caregiver is told at once, in every language. |
| **03** | **No medical advice.** | It never tells her to take a late, extra or double dose, and never changes a medicine. |

<details>
<summary><b>The full safety rule set</b></summary>

- Urgent words are checked first, in every language. Negation does not cancel them.
- Silence, low or missing confidence, contradictions and uncertainty never log a dose as taken.
- "Taken" must be about the dose being asked. Another medicine, another time of day, an earlier or later day, only some of the tablets, or an unknown word does not count.
- A clearly stated extra dose ("do baar le li") is urgent. A doubtful one, or a tablet count that does not match the schedule, is logged as unclear and the caregiver is alerted at once.
- A dropped tablet ("goli gir gayi") is not treated as the patient falling.
- A missed dose is never followed by advice to take it late.
- The app never suggests or changes a medicine, dose or timing.

Because the matching is strict, ordinary replies with unfamiliar words are asked again.

**Test Lab** runs the nine safety cases, and *Try a reply* (typed or **Speak**) shows how a reply is classified without saving anything.

</details>

## 📱 Screens

![Caregiver home screen with an urgent alert](docs/screenshots/dashboard.png)

| Call | Prescription check | Weekly report |
| --- | --- | --- |
| ![Call screen](docs/screenshots/call.png) | ![Prescription check](docs/screenshots/prescription-check.png) | ![Weekly report](docs/screenshots/report.png) |

| Screen | What it does |
| --- | --- |
| 🏠 **Home** | Urgent banner, today's doses drawn as tablets, next dose, alerts, 7-day trend, conversations, prescription status |
| 📞 **Call** | Simulated phone call with one visual state per call state, typed or microphone replies, transcript |
| 📋 **Prescription** | Check every medicine, then confirm. Sample (simulated extraction) or your own photo (manual entry) |
| 📄 **Report** | One printable page: week summary, day and medicine breakdowns, the patient's urgent words |
| 🧪 **Test Lab** | Try a reply and see which rules matched; run the nine safety cases |

The screen language (English, Hindi, Tamil) is separate from the patient's call language. Design notes: [docs/DESIGN.md](docs/DESIGN.md).

## 🔍 What is real and what is simulated

| ✅ Real | 🎭 Simulated |
| --- | --- |
| Speech recognition and synthesis provided by your browser | Phone calls (a web page stands in; no telephony) |
| Rule-based classification, call state machine, retries | Messages and calls to the caregiver (shown on the dashboard only) |
| Stored doses, alerts, transcripts and report | Prescription extraction (fixed rows for the bundled sample only) |

Nothing is read from your own photo: it stays in the browser, and you enter each medicine by hand. **No AI model or LLM is used anywhere in the app.**

> [!WARNING]
> **Limits.** The keyword lists are small and **have not been tested with real patients or Marwari speakers**. Hindi and Tamil wording, both spoken lines and screen text, needs review by native speakers. A symptom or extra dose phrased in words not on the lists will not be flagged. Real voice input has not been fully verified yet (see [docs/CHECKLIST.md](docs/CHECKLIST.md)). Calls ring only while the Call screen is open. There is no sign-in, so do not enter real patient information.

## 🎙️ How voice works (internet required)

**Voice recognition is not local or offline.** There is no on-device speech-to-text in this project.

| Step | Where it runs |
| --- | --- |
| Speech recognition (speech to text) | The browser's Web Speech API. The browser may send audio to Google's speech recognition service, and it **requires internet**. |
| Classifying the reply (taken, missed, urgent, unclear) | Fixed rules in this app's FastAPI server, on your machine under Docker. It receives text, not audio. |
| Spoken replies (text to speech) | The browser's SpeechSynthesis API. Which voices exist depends on the browser and device; some browser voices also need internet. |

**Hands-free calls.** After **Answer**, the app speaks, listens, sends what it heard and speaks again. No button is needed between turns. **Answer now** skips the spoken lines, and the speaking speed can be changed.

**Known limit: confidence scores.** A dose is recorded from speech only when the browser reports a confidence of at least 0.5. In testing with synthetic audio, Chrome returned no score at all, so "yes" and "no" were not recorded (urgent words still alerted). Whether a real microphone returns a score has not been tested. Typed replies are not affected.

<details>
<summary><b>If the microphone does not work</b></summary>

1. The call setup screen says whether a microphone is connected. Connect one or a headset, and select it as the input in your system settings.
2. Allow the microphone for `localhost` in the browser's address bar.
3. Open **Voice details** on the Call or Test Lab screen to see exactly what the browser reported.

Fallbacks:

- **Typed input** is available when the microphone is off, missing, denied or unsupported (for example Firefox), or recognition fails. A failure sends nothing and records nothing.
- If the device has no voice for a language, the romanized text is read by an English voice and a warning is shown. The prompt text is always on screen.

</details>

## 🌏 Add a language (no code)

Each language is one file in [backend/app/config/languages](backend/app/config/languages): keywords, spoken lines and vocabulary. Edit it, or add a new file, then rebuild. No code changes are needed. Quote any keyword YAML would read as a boolean (`"yes"`, `"no"`).

**Speak a language we don't cover yet? A new YAML file is the easiest way to contribute.** Native-speaker review of the Hindi and Tamil wording is just as welcome.

## 🛠️ Develop without Docker

```bash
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

Settings are listed in [.env.example](.env.example).

| 📚 Docs | |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | How the frontend, API, classifier and call engine fit together |
| [Design](docs/DESIGN.md) | Visual direction and screen notes |
| [Testing](docs/TESTING.md) | Step-by-step microphone test on a new computer |
| [Verification status](docs/CHECKLIST.md) | What has and has not been verified |

---

<div align="center">

**If Dawai Bol made you think of someone who needs it, give it a ⭐. It helps others find it.**

<sub>Built for the people who look after their parents from far away.</sub>

</div>
