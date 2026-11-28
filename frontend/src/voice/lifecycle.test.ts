// Speech lifecycle with fake browser engines. These do not prove real microphone input works.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Prompt } from "../api/types";
import { requestMicrophone } from "./devices";
import { listen, listenForAnswer, type ListenResult, type RecognitionCtor } from "./recognizer";
import { planSpeech, speakAll, stopSpeaking } from "./synthesizer";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const words = (transcript: string, confidence: number, isFinal = true) =>
  ({ results: [{ 0: { transcript, confidence }, isFinal }] });

function fake(script: (self: any) => void, log: string[] = []): RecognitionCtor {
  return class {
    lang = "";
    start() {
      log.push(`start ${this.lang}`);
      queueMicrotask(() => script(this));
    }
    stop() {}
    abort() {
      (this as any).onerror?.({ error: "aborted" });
    }
  } as unknown as RecognitionCtor;
}

describe("recognition lifecycle", () => {
  it("answers once even if the browser repeats events", async () => {
    const result = await listen("ta-IN", () => {}, fake((r) => {
      r.onresult(words("ஆமா", 0.9));
      r.onend();
      r.onresult(words("இல்லை", 0.9));
      r.onend();
    })).result;
    expect(result).toEqual({ kind: "result", text: "ஆமா", confidence: 0.9 });
  });

  it("uses the requested language", async () => {
    const log: string[] = [];
    for (const lang of ["ta-IN", "hi-IN", "en-IN"]) {
      await listen(lang, () => {}, fake((r) => r.onend(), log)).result;
    }
    expect(log).toEqual(["start ta-IN", "start hi-IN", "start en-IN"]);
  });

  it("marks speech without words, and reports speech ending", async () => {
    const ended = vi.fn();
    const result = await listen("en-IN", () => {}, fake((r) => {
      r.onspeechstart();
      r.onspeechend();
      r.onnomatch();
      r.onend();
    }), 5000, ended).result;
    expect(result).toEqual({ kind: "silence", heardSound: true });
    expect(ended).toHaveBeenCalledOnce();
  });

  it.each(["not-allowed", "audio-capture", "network", "language-not-supported"])(
    "reports %s as an error, never as an answer", async (error) => {
      const result = await listen("hi-IN", () => {}, fake((r) => r.onerror({ error }))).result;
      expect(result).toEqual({ kind: "error", code: error });
    });

  it("tells our own stop apart from an outside interruption", async () => {
    const mine = listen("hi-IN", () => {}, fake(() => {}));
    mine.abort();
    expect(await mine.result).toEqual({ kind: "aborted" });
    const outside = listen("hi-IN", () => {}, fake((r) => r.onerror({ error: "aborted" })));
    expect(await outside.result).toEqual({ kind: "error", code: "interrupted" });
  });
});

describe("waiting for an answer", () => {
  function sessions(outcomes: ListenResult[]) {
    let used = 0;
    const once: typeof listen = () => ({
      result: Promise.resolve(outcomes[Math.min(used++, outcomes.length - 1)]),
      abort() {},
    });
    const options = { once, pause: async () => {}, now: () => 0 };
    return { options, count: () => used };
  }
  const quiet: ListenResult = { kind: "silence", heardSound: false };
  const said: ListenResult = { kind: "result", text: "haan", confidence: 0.8 };

  it("keeps listening through an early silence", async () => {
    const s = sessions([quiet, said]);
    expect(await listenForAnswer("hi-IN", () => {}, s.options).result).toEqual(said);
    expect(s.count()).toBe(2);
  });

  it("gives up as silence, not as an answer", async () => {
    const s = sessions([quiet]);
    expect(await listenForAnswer("hi-IN", () => {}, s.options).result).toEqual(quiet);
    expect(s.count()).toBe(3);
  });

  it("stops restarting once the time window has passed", async () => {
    const s = sessions([quiet]);
    let clock = 0;
    await listenForAnswer("hi-IN", () => {}, { ...s.options, now: () => (clock += 20_000) }).result;
    expect(s.count()).toBe(1);
  });

  it("retries a network failure only once", async () => {
    const network: ListenResult = { kind: "error", code: "network" };
    const s = sessions([network]);
    expect(await listenForAnswer("hi-IN", () => {}, s.options).result).toEqual(network);
    expect(s.count()).toBe(2);
  });

  it("does not retry a refused or missing microphone", async () => {
    for (const code of ["not-allowed", "audio-capture"]) {
      const s = sessions([{ kind: "error", code }]);
      await listenForAnswer("hi-IN", () => {}, s.options).result;
      expect(s.count()).toBe(1);
    }
  });

  it("can be cancelled", async () => {
    const s = sessions([quiet]);
    const waiting = listenForAnswer("hi-IN", () => {}, s.options);
    waiting.abort();
    expect(await waiting.result).toEqual({ kind: "aborted" });
  });
});

describe("microphone check", () => {
  const media = (failure?: string) => vi.stubGlobal("navigator", {
    mediaDevices: {
      getUserMedia: async () => {
        if (failure) throw Object.assign(new Error(failure), { name: failure });
        return { getAudioTracks: () => [{ label: "mic" }], getTracks: () => [{ stop() {} }] };
      },
    },
  });

  it.each([[undefined, null], ["NotAllowedError", "not-allowed"], ["NotFoundError", "audio-capture"]])(
    "maps %s", async (failure, expected) => {
      media(failure);
      expect(await requestMicrophone()).toBe(expected);
    });
});

describe("plain http address", () => {
  it("names the cause instead of blaming the device, and never starts listening", async () => {
    vi.stubGlobal("isSecureContext", false);
    const log: string[] = [];
    expect(await requestMicrophone()).toBe("insecure");
    expect(await listen("ta-IN", () => {}, fake((r) => r.onend(), log)).result)
      .toEqual({ kind: "error", code: "insecure" });
    expect(log).toEqual([]);
  });
});

describe("speaking", () => {
  const prompt = (text: string): Prompt =>
    ({ key: text, text, romanized: text, lang: "en-IN", rate: 1 });

  function synth(onSpeak: (u: any) => void) {
    const spoken: { text: string; rate: number }[] = [];
    vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(public text: string) {} });
    vi.stubGlobal("speechSynthesis", {
      speaking: false,
      getVoices: () => [{ lang: "en-IN", name: "stub" }],
      speak: (u: any) => {
        spoken.push({ text: u.text, rate: u.rate });
        onSpeak(u);
      },
      cancel: vi.fn(),
      addEventListener() {},
      removeEventListener() {},
    });
    return spoken;
  }

  it("speaks line by line, applies the speed, and finishes only afterwards", async () => {
    const order: string[] = [];
    const spoken = synth((u) => setTimeout(() => {
      order.push(`end ${u.text}`);
      u.onend();
    }, 10));
    await speakAll([prompt("one"), prompt("two")], () => {}, 0.85).then(() => order.push("listen"));
    expect(order).toEqual(["end one", "end two", "listen"]);
    expect(spoken.map((s) => s.rate)).toEqual([0.85, 0.85]);
  });

  it("stops when asked and speaks nothing more", async () => {
    const spoken = synth((u) => setTimeout(() => u.onend(), 10));
    await speakAll([prompt("one"), prompt("two")], (i) => {
      if (i === 0) setTimeout(stopSpeaking, 0);
    });
    expect(spoken.length).toBe(1);
  });

  it("cancels audio that never reports an end before listening can start", async () => {
    vi.useFakeTimers();
    synth(() => {});
    const run = speakAll([prompt("one")]);
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await run).failed).toBe(true);
    expect(speechSynthesis.cancel).toHaveBeenCalledTimes(2); // before speaking, and on timeout
  });

  it("prefers the better voice for the language", () => {
    const voice = (name: string) => ({ lang: "ta-IN", name }) as SpeechSynthesisVoice;
    const plan = planSpeech({ ...prompt("x"), lang: "ta-IN" }, [voice("Basic"), voice("Pallavi Online (Natural)")]);
    expect(plan.voice?.name).toContain("Natural");
  });
});
