# Verification status

What has been tested, and what has not. Last run: 28 November 2026.

## Implemented

- Home, Call, Prescription, Report and Test Lab screens
- Rule-based classification, call state machine, retries and dose-time calls
- Hindi, Tamil and English for patient calls and screen text
- Safety rules tying "taken" to the dose asked, extra-dose detection, dropped tablet versus fall
- Voice and internet disclosures; labelled simulations
- Docker Compose with nginx, FastAPI and SQLite

## Automated tests

| Check | Result |
| --- | --- |
| `pytest` (classifier, safety regressions, call engine, API) | 279 passed |
| `vitest` (speech adapters, translations, summaries) | 17 passed |
| `tsc --noEmit` and `vite build` | passed |

## Docker (Windows 11, Docker Desktop)

Built without cache from a copy holding only the repository files.

| Check | Result |
| --- | --- |
| Start with no `.env` and no API keys | passed |
| Browser walkthrough in headless Chrome | 56 of 56 checks passed, no console errors |
| Horizontal overflow, 3 languages x 360, 768 and 1360 px x 5 screens | none |
| Automated accessibility check (axe, WCAG A and AA), initial screen states | no violations |
| Weekly report as PDF | one page |
| Home alert after an urgent reply is saved, 20 timed runs | 10 to 476 ms |
| Data after container restart, and after `down` then `up` | kept |
| API container recreated with a new address | proxy keeps working |

The browser walkthrough and timing scripts are not part of the repository. The walkthrough uses typed replies and **stand-in speech objects**, not a real microphone. The accessibility check does not cover dialogs, drafts, results or notifications.

## Not verified

- [ ] Real microphone recognition in Tamil, Hindi or English
- [ ] Real audio output, and which voices each browser offers
- [ ] A full call by voice, end to end
- [ ] Hindi and Tamil wording and keyword lists reviewed by native speakers (spoken lines and screen text)
- [ ] Testing with older patients or Marwari speakers
- [ ] Microsoft Edge
- [ ] A real phone or tablet
- [ ] Screen reader and full keyboard use
- [ ] Printing from a real print dialog
- [ ] Docker on Linux or macOS

## Known limits

- A "taken" reply containing a word the lists do not know is asked again; a second one alerts the caregiver. Expect more "unclear" results than with looser matching.
- Extra doses and symptoms are recognised only in the listed words.
- The Test Lab's *Try a reply* uses a one-medicine schedule, so tablet counts behave differently from a real call.
- No sign-in. Fictional data only.

## Next for speech

- Measure real recognition in all three languages and record misheard phrases
- Check available voices and decide whether recorded audio is needed
- Check recognition confidence values on real devices
- Tune timeouts and silence handling
