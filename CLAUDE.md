# Dawai Bol: notes for AI coding assistants

Voice-first medicine reminder prototype. A simulated phone call asks a patient whether they took their medicine; fixed rules classify the reply; a caregiver sees the result. All data is fictional. React + Vite + TypeScript, FastAPI, SQLite, Docker Compose.

Read first: `README.md`, `docs/ARCHITECTURE.md`, `docs/CHECKLIST.md` (what is and is not verified), `docs/TESTING.md`, `docs/DESIGN.md`.

## Commands

```
docker compose up --build                      # app on http://localhost:3000
cd backend && pip install -r requirements-dev.txt && pytest
cd frontend && npm ci && npm test && npm run build
# Windows: if every vitest suite fails with "failed to find the current suite",
# the shell's drive letter is lower case (c:\). Run from C:\ instead.
```

## Where things are

- Safety classifier: `backend/app/domain/classifier.py`; call state machine: `conversation.py`
- Keywords, spoken lines, vocabulary: `backend/app/config/languages/{hi,ta,en}.yaml`
- Speech: `frontend/src/voice/` (screens import only `engine.ts`)
- Call screen: `frontend/src/features/call/` (`useCall.ts` drives the turns)
- Screen text: `frontend/src/i18n/strings.ts` (English, Hindi, Tamil)

## Rules

- Do not change the classifier or the call engine without the maintainer reviewing the change. Add a regression test with any change.
- Silence, low or missing confidence and recognition errors must never record a dose as taken. Urgent symptoms always alert. Never give advice to change, repeat or take a late dose.
- Do not duplicate safety logic in the frontend.
- No paid APIs, API keys or LLM calls in the app.
- Speech recognition is the browser's Web Speech API and needs internet. Do not describe it as local or offline.
- Do not claim real voice works unless someone has tested it with a microphone. Report mocked tests separately.
- Ask the maintainer before staging, committing or pushing.

## Current state

Hands-free calls pass with stand-in speech objects. **Real microphone input has not been verified.** Next task: run `docs/TESTING.md` on a computer with a microphone and look at the **Voice details** output.

Open questions that test should answer:

1. Does Chrome report a confidence score for real speech? With synthetic audio it reported none, so no dose could be recorded by voice. If real speech also has none, propose a safe change (for example, requiring two separate replies to agree) and get approval before making it.
2. How well are Tamil and Hindi recognised? Add commonly misheard forms to the language files, with tests.
3. "I took it twice" was once heard as "I took a twice". Fixed with maintainer approval on 29 Nov 2026 (`took_hint` lists, possible extra dose with an immediate alert). Check that real misheard forms are covered.
4. Is a Tamil or Hindi voice available for speech output?
