# Verification status

What has been tested, and what has not. Last run: 29 November 2026.

## Implemented

- Caregiver app: Home, Call settings (times, auto-call, language, speaking speed, schedule preview), Prescription, Report and Test Lab
- Patient phone at `/phone`: no settings, rings at the saved times, *Ring now* demo button beside it
- Rule-based classification, call state machine, retries and dose-time calls
- Hindi, Tamil and English for patient calls and screen text
- Safety rules tying "taken" to the dose asked, extra-dose detection, dropped tablet versus fall
- Voice and internet disclosures; labelled simulations
- Docker Compose with nginx, FastAPI and SQLite
- Hands-free call turns, microphone check, speaking speed, voice details log

## Automated tests

| Check | Result |
| --- | --- |
| `pytest` (classifier, safety regressions, call engine, API, call settings) | 319 passed |
| `vitest` (speech lifecycle with fake engines, translations, summaries, demo slot) | 42 passed |
| `tsc --noEmit` and `vite build` | passed |

## Docker (Windows 11, Docker Desktop)

Latest build without cache from the project folder; the walkthrough and hands-free scenarios were run against it. Timed runs, restart persistence and the address-change check date from the previous release, whose backend and proxy are unchanged. That release was also built from a fresh clone of the public repository.

| Check | Result |
| --- | --- |
| Start with no `.env` and no API keys | passed |
| Browser walkthrough in headless Chrome | 56 of 56 checks passed, no console errors |
| Hands-free scenarios with **stand-in** speech and microphone | 24 of 24 passed |
| Horizontal overflow, 3 languages x 360, 768 and 1360 px x 5 screens | none |
| Automated accessibility check (axe, WCAG A and AA), initial screen states | no violations |
| Weekly report as PDF | one page |
| Home alert after an urgent reply is saved, 20 timed runs | 10 to 476 ms |
| Data after container restart, and after `down` then `up` | kept |
| API container recreated with a new address | proxy keeps working |

The browser walkthrough and timing scripts are not part of the repository. The walkthrough uses typed replies and **stand-in speech objects**, not a real microphone. The accessibility check does not cover dialogs, drafts, results or notifications.

## Speech: what was actually tried

On a plain `http` network address the browser blocks the microphone; the app now says so and points to `localhost`.

Chrome 158 on a PC with **no microphone**. These are not microphone tests.

**Real recognition service, synthetic English audio** (a computer voice fed into the recogniser):

| Said | Heard | Confidence | Result |
| --- | --- | --- | --- |
| Yes, I took it. | nothing | none | unclear, caregiver alerted |
| No, I forgot. | no I forgot | none | unclear, caregiver alerted |
| I feel dizzy. | I feel dizzy | none | **urgent alert** |
| I took it twice. | I took a twice | none | unclear, no immediate extra-dose alert (before the 29 Nov fix; now a possible extra dose with an immediate alert) |

- No result carried a confidence score, so no dose was recorded as taken or missed. This may differ with a real microphone.
- "I took a twice" showed that a misheard verb could lose the extra-dose detection. Fixed on 29 November: an extra or twice word next to a past-tense verb (`took_hint` in each language file) is now a possible extra dose. The caregiver is told at once and the dose is never recorded as taken. Covered by regression tests in English, Hindi and Tamil. The Tamil `took_hint` stems still need review by a Tamil speaker.

**No microphone, nothing faked:** the setup screen warns, answering shows that the microphone is not working, and the call continues by typing.

**Voices listed by an automated Chrome and Edge profile:** only English (India) Ravi and Heera. No Hindi or Tamil voice. An everyday browser profile may offer more.

## Not verified

- [ ] Real microphone recognition in Tamil and Hindi. English: the maintainer reported on 29 November that recognition works once Chrome uses the real microphone (it had been set to *DroidCam Virtual Audio*, which sent silence); the Voice details result line was not yet captured
- [ ] Whether a real microphone gives confidence scores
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

- Measure real recognition in all three languages and record misheard phrases and confidence
- Decide how to treat replies that come with no confidence score
- Check available voices and decide whether recorded audio is needed
