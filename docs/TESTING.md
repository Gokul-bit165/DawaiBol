# Running and voice testing

## 1. What you need

- A computer with a **microphone**, sitting in front of you (a remote desktop session does not pass your microphone through reliably)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/), running
- Git
- Google Chrome
- Internet (to build, and for speech recognition)

## 2. Get and start the app

First time:

```
git clone https://github.com/Gokul-bit165/DawaiBol.git
cd DawaiBol
docker compose up --build
```

Already cloned:

```
cd DawaiBol
git pull
docker compose up --build
```

Wait until the containers report healthy, then open **http://localhost:3000** in Chrome.

Use `localhost` exactly. Browsers block the microphone on network addresses that use plain `http`. A "connection is not secure" note in the address bar is normal for `localhost` over `http`.

To stop: `Ctrl+C`, or `docker compose down`. `docker compose down -v` also erases the demo data.

## 3. Check the microphone

1. In your system sound settings, select the microphone and check that its level moves when you speak.
2. Open **Test Lab**. Under the buttons it should say **A microphone is connected**.
3. Press **Speak** and choose **Allow** when the browser asks.

## 4. Phrases

In **Test Lab**, choose the language, press **Speak** and say one phrase. Write down what it shows.

| Language | Say | Expected (when confidence is given) | Heard | Confidence | Result |
| --- | --- | --- | --- | --- | --- |
| Tamil | ஆமா சாப்பிட்டேன் | Taken | | | |
| Tamil | இல்லை, மறந்துட்டேன் | Missed | | | |
| Tamil | தூக்க மாத்திரை சாப்பிட்டேன் | Unclear | | | |
| Tamil | ரெண்டு வாட்டி சாப்பிட்டேன் | Urgent | | | |
| Tamil | ஆமா சாப்பிட்டேன் ஆனா தலை சுத்துது | Taken and urgent | | | |
| Hindi | हाँ, दवा ले ली | Taken | | | |
| Hindi | नहीं, भूल गई | Missed | | | |
| Hindi | चक्कर आ रहा है | Urgent | | | |
| Hindi | मैंने दो बार ले ली | Urgent | | | |
| English | Yes, I took it. | Taken | | | |
| English | No, I forgot. | Missed | | | |
| English | I feel dizzy. | Urgent | | | |
| English | I took it twice. | Urgent | | | |

**Confidence matters most.** A dose is recorded from speech only when the browser reports at least 0.5. If it shows "unknown", nothing is recorded as taken or missed.

## 5. One full call

1. Open **Call**, choose the patient's language, and press **Start call**, then **Answer**.
2. Listen. When it says **Listening**, answer without pressing anything.
3. Check **Home** for the dose status and alerts.
4. Use **Reset demo data** on Home before the next run.

Note whether the spoken voice sounds like the chosen language. The screen names the voice in use; an English voice reading Tamil means no Tamil voice is installed. Adding one in your system's speech settings may help.

## 6. If something fails

Open **Voice details** (on the Call or Test Lab screen), press **Copy**, and keep the text. It records what the browser reported: errors, words heard and confidence. It stays on your computer until you share it, and it contains what you said.
