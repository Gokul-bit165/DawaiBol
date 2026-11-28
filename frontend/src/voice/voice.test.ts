import { afterEach, describe, expect, it, vi } from "vitest";
import { listen, type RecognitionCtor } from "./recognizer";
import { planSpeech } from "./synthesizer";

function fake(script: (self: any) => void): RecognitionCtor {
  return class {
    onresult: any;
    onerror: any;
    onend: any;
    start() {
      queueMicrotask(() => script(this));
    }
    stop() {}
    abort() {}
  } as unknown as RecognitionCtor;
}

const results = (...items: [string, number, boolean][]) => ({
  results: items.map(([transcript, confidence, isFinal]) => ({
    0: { transcript, confidence },
    isFinal,
  })),
});

const run = (script: (self: any) => void) => listen("hi-IN", () => {}, fake(script)).result;

afterEach(() => vi.useRealTimers());

describe("recognizer", () => {
  it("reports unsupported browsers", async () => {
    expect(await listen("hi-IN", () => {}, null).result).toEqual({
      kind: "error",
      code: "unsupported",
    });
  });

  it("returns the final text and confidence", async () => {
    const result = await run((r) => {
      r.onresult(results(["haan le li", 0.82, true]));
      r.onend();
    });
    expect(result).toEqual({ kind: "result", text: "haan le li", confidence: 0.82 });
  });

  it("reports a zero confidence as unknown", async () => {
    const result = await run((r) => {
      r.onresult(results(["haan", 0, true]));
      r.onend();
    });
    expect(result).toMatchObject({ confidence: null });
  });

  it("gives unfinished speech zero confidence", async () => {
    const result = await run((r) => {
      r.onresult(results(["chakkar", 0.9, false]));
      r.onend();
    });
    expect(result).toEqual({ kind: "result", text: "chakkar", confidence: 0 });
  });

  it("treats no-speech and an empty session as silence", async () => {
    const silence = { kind: "silence", heardSound: false };
    expect(await run((r) => r.onerror({ error: "no-speech" }))).toEqual(silence);
    expect(await run((r) => r.onend())).toEqual(silence);
  });

  it("surfaces real errors instead of treating them as an answer", async () => {
    expect(await run((r) => r.onerror({ error: "network" }))).toEqual({
      kind: "error",
      code: "network",
    });
  });

  it("does not hang when the browser never ends", async () => {
    vi.useFakeTimers();
    const pending = listen("hi-IN", () => {}, fake(() => {}), 1000).result;
    await vi.advanceTimersByTimeAsync(3100);
    expect(await pending).toEqual({ kind: "silence", heardSound: false });
  });
});

describe("planSpeech", () => {
  const prompt = { key: "ask", text: "आपने गोली ले ली?", romanized: "Aapne goli le li?", lang: "hi-IN", rate: 1 };
  const voice = (lang: string) => ({ lang, name: lang }) as SpeechSynthesisVoice;

  it("uses the native voice when there is one", () => {
    expect(planSpeech(prompt, [voice("en-IN"), voice("hi_IN")])).toMatchObject({
      status: "native",
      text: prompt.text,
    });
  });

  it("falls back to romanized text in an English voice", () => {
    expect(planSpeech(prompt, [voice("en-US"), voice("en-IN")])).toMatchObject({
      status: "fallback",
      text: prompt.romanized,
      lang: "en-IN",
    });
  });

  it("reports when no usable voice exists", () => {
    expect(planSpeech(prompt, [])).toMatchObject({ status: "none", voice: null });
  });
});
