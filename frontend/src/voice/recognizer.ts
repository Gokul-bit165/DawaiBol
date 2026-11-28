// Browser speech recognition. It only reports what it heard; it never judges it.
import { voiceEvent } from "./log";

export type ListenResult =
  | { kind: "result"; text: string; confidence: number | null }
  /** `heardSound`: the browser noticed speech but produced no words. */
  | { kind: "silence"; heardSound: boolean }
  | { kind: "error"; code: string }
  /** We stopped it ourselves. */
  | { kind: "aborted" };

export interface Listening {
  result: Promise<ListenResult>;
  abort(): void;
}

interface RecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  onnomatch: (() => void) | null;
  onresult: ((event: any) => void) | null;
  onerror: ((event: { error: string; message?: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

export type RecognitionCtor = new () => RecognitionLike;

export function recognitionCtor(): RecognitionCtor | null {
  const w = globalThis as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** One recognition session. Resolves exactly once. */
export function listen(
  lang: string,
  onInterim: (text: string) => void = () => {},
  Ctor: RecognitionCtor | null = recognitionCtor(),
  timeoutMs = 10_000,
  onSpeechEnd: () => void = () => {},
): Listening {
  if (!Ctor) {
    return { result: Promise.resolve({ kind: "error", code: "unsupported" }), abort() {} };
  }
  if (globalThis.isSecureContext === false) {
    voiceEvent("error: insecure address, microphone not allowed");
    return { result: Promise.resolve({ kind: "error", code: "insecure" }), abort() {} };
  }
  const recognition = new Ctor();
  recognition.lang = lang;
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let abort = () => {};
  const result = new Promise<ListenResult>((resolve) => {
    let finals: { text: string; confidence: number }[] = [];
    let interim = "";
    let heardSound = false;
    let done = false;
    let forced: ReturnType<typeof setTimeout> | undefined;

    const finish = (value: ListenResult) => {
      if (done) return; // late or repeated events can never produce a second answer
      done = true;
      clearTimeout(watchdog);
      clearTimeout(forced);
      voiceEvent(value.kind === "result"
        ? `result: "${value.text}" confidence=${value.confidence ?? "none"}`
        : value.kind === "error" ? `error: ${value.code}`
          : value.kind === "silence" ? `no words (sound heard: ${heardSound})` : "stopped by app");
      resolve(value);
    };
    const settle = () => {
      if (finals.length) {
        const confidence = Math.min(...finals.map((f) => f.confidence));
        finish({
          kind: "result",
          text: finals.map((f) => f.text).join(" ").trim(),
          confidence: confidence > 0 ? Math.min(confidence, 1) : null,
        });
      } else if (interim.trim()) {
        // Unfinished speech may still contain an urgent word. Zero trust for dose logging.
        finish({ kind: "result", text: interim.trim(), confidence: 0 });
      } else {
        finish({ kind: "silence", heardSound });
      }
    };

    recognition.onstart = () => voiceEvent(`listening started (${lang})`);
    recognition.onaudiostart = () => voiceEvent("audio capture started");
    recognition.onspeechstart = () => {
      heardSound = true;
      voiceEvent("speech detected");
    };
    recognition.onspeechend = () => {
      if (!done) onSpeechEnd();
    };
    recognition.onnomatch = () => voiceEvent("speech not recognised");
    recognition.onresult = (event) => {
      if (done) return;
      finals = [];
      interim = "";
      for (let i = 0; i < event.results.length; i++) {
        const item = event.results[i];
        if (item.isFinal) {
          finals.push({ text: item[0].transcript, confidence: item[0].confidence ?? 0 });
        } else {
          interim += item[0].transcript;
        }
      }
      onInterim([...finals.map((f) => f.text), interim].join(" ").trim());
    };
    recognition.onerror = (event) => {
      if (event.error === "no-speech") finish({ kind: "silence", heardSound });
      // Our own abort resolves first, so this one came from the browser or another page.
      else if (event.error === "aborted") finish({ kind: "error", code: "interrupted" });
      else finish({ kind: "error", code: event.error });
    };
    recognition.onend = settle;

    const watchdog = setTimeout(() => {
      recognition.stop();
      forced = setTimeout(settle, 2000); // some browsers never fire onend
    }, timeoutMs);

    abort = () => {
      finish({ kind: "aborted" });
      recognition.abort();
    };
    try {
      recognition.start();
    } catch {
      finish({ kind: "error", code: "start-failed" });
    }
  });
  return { result, abort: () => abort() };
}

export interface AnswerOptions {
  onSpeechEnd?(): void;
  /** Keep listening through short silences for about this long. */
  windowMs?: number;
  once?: typeof listen;
  now?(): number;
  pause?(ms: number): Promise<void>;
}

/**
 * Wait for an answer from a slow speaker: restart through early silences, and retry a
 * network or start failure once. It never invents or changes what was heard.
 */
export function listenForAnswer(
  lang: string,
  onInterim: (text: string) => void = () => {},
  {
    onSpeechEnd, windowMs = 15_000, once = listen, now = Date.now,
    pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  }: AnswerOptions = {},
): Listening {
  let current: Listening | null = null;
  let stopped = false;

  const run = async (): Promise<ListenResult> => {
    const started = now();
    let retriedError = false;
    let sessions = 0;
    while (!stopped) {
      current = once(lang, onInterim, recognitionCtor(), 10_000, onSpeechEnd);
      const outcome = await current.result;
      sessions++;
      if (stopped) break;
      if (outcome.kind === "error" && ["network", "start-failed"].includes(outcome.code) && !retriedError) {
        retriedError = true;
        voiceEvent(`retrying after ${outcome.code}`);
        await pause(600);
        continue;
      }
      if (outcome.kind === "silence" && sessions < 3 && now() - started < windowMs) {
        onInterim("");
        await pause(250);
        continue;
      }
      return outcome;
    }
    return { kind: "aborted" };
  };

  return {
    result: run(),
    abort() {
      stopped = true;
      current?.abort();
    },
  };
}
