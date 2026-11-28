// Browser speech recognition. It only reports what it heard; it never judges it.
export type ListenResult =
  | { kind: "result"; text: string; confidence: number | null }
  | { kind: "silence" }
  | { kind: "error"; code: string }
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
  onresult: ((event: any) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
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

export function listen(
  lang: string,
  onInterim: (text: string) => void = () => {},
  Ctor: RecognitionCtor | null = recognitionCtor(),
  timeoutMs = 10_000,
): Listening {
  if (!Ctor) {
    return { result: Promise.resolve({ kind: "error", code: "unsupported" }), abort() {} };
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
    let done = false;
    let forced: ReturnType<typeof setTimeout> | undefined;

    const finish = (value: ListenResult) => {
      if (done) return;
      done = true;
      clearTimeout(watchdog);
      clearTimeout(forced);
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
        finish({ kind: "silence" });
      }
    };

    recognition.onresult = (event) => {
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
      if (event.error === "no-speech") finish({ kind: "silence" });
      else if (event.error === "aborted") finish({ kind: "aborted" });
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
