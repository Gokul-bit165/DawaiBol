// Browser speech synthesis with a romanized fallback when no voice exists for a language.
import type { Prompt } from "../api/types";

export type VoiceStatus = "native" | "fallback" | "none";

export interface SpeechPlan {
  text: string;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  status: VoiceStatus;
}

const normal = (lang: string) => lang.toLowerCase().replace("_", "-");

function pick(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const wanted = normal(lang);
  const prefix = wanted.split("-")[0];
  return (
    voices.find((v) => normal(v.lang) === wanted) ??
    voices.find((v) => normal(v.lang).split("-")[0] === prefix) ??
    null
  );
}

export function planSpeech(prompt: Prompt, voices: SpeechSynthesisVoice[]): SpeechPlan {
  const native = pick(voices, prompt.lang);
  if (native) return { text: prompt.text, lang: native.lang, voice: native, status: "native" };
  const english = pick(voices, "en-IN");
  if (english) {
    return { text: prompt.romanized, lang: english.lang, voice: english, status: "fallback" };
  }
  return { text: prompt.romanized, lang: "en-IN", voice: null, status: "none" };
}

export function loadVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const synth = globalThis.speechSynthesis;
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", done);
      resolve(synth.getVoices());
    };
    const timer = setTimeout(done, timeoutMs);
    synth.addEventListener("voiceschanged", done);
  });
}

/** Speaks one line. Resolves false if the browser could not play it. */
function speakOne(prompt: Prompt, plan: SpeechPlan): Promise<boolean> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(plan.text);
    utterance.lang = plan.lang;
    if (plan.voice) utterance.voice = plan.voice;
    utterance.rate = prompt.rate;
    const words = plan.text.split(/\s+/).length;
    let started = false;
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      resolve(ok);
    };
    // Some engines never fire onend; never let a call hang on that.
    const timer = setTimeout(() => finish(started), 4000 + words * 700);
    utterance.onstart = () => (started = true);
    utterance.onend = () => finish(true);
    utterance.onerror = () => finish(false);
    speechSynthesis.speak(utterance);
  });
}

let generation = 0;

export function stopSpeaking(): void {
  generation++;
  globalThis.speechSynthesis?.cancel();
}

export async function speakAll(
  prompts: Prompt[],
  onLine: (index: number) => void = () => {},
): Promise<{ status: VoiceStatus; failed: boolean }> {
  stopSpeaking();
  const mine = generation;
  const voices = await loadVoices();
  let status: VoiceStatus = globalThis.speechSynthesis ? "native" : "none";
  let failed = !globalThis.speechSynthesis;
  for (let i = 0; i < prompts.length && mine === generation; i++) {
    onLine(i);
    if (!globalThis.speechSynthesis) {
      await new Promise((r) => setTimeout(r, 1200)); // leave time to read it
      continue;
    }
    const plan = planSpeech(prompts[i], voices);
    if (plan.status !== "native") status = plan.status;
    if (!(await speakOne(prompts[i], plan)) && mine === generation) failed = true;
  }
  onLine(-1);
  return { status, failed };
}
