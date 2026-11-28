// Browser speech synthesis with a romanized fallback when no voice exists for a language.
import type { Prompt } from "../api/types";
import { voiceEvent } from "./log";

export type VoiceStatus = "native" | "fallback" | "none";

export interface SpeechPlan {
  text: string;
  lang: string;
  voice: SpeechSynthesisVoice | null;
  status: VoiceStatus;
}

export interface SpeechOutcome {
  status: VoiceStatus;
  failed: boolean;
  voiceName: string | null;
}

const normal = (lang: string) => lang.toLowerCase().replace("_", "-");
const quality = (voice: SpeechSynthesisVoice) =>
  /natural|neural/i.test(voice.name) ? 2 : /google|online/i.test(voice.name) ? 1 : 0;

/** Exact locale first, then the language; among those, the better-sounding voice. */
function pick(voices: SpeechSynthesisVoice[], lang: string): SpeechSynthesisVoice | null {
  const wanted = normal(lang);
  const prefix = wanted.split("-")[0];
  const best = (list: SpeechSynthesisVoice[]) =>
    [...list].sort((a, b) => quality(b) - quality(a))[0] ?? null;
  return (
    best(voices.filter((v) => normal(v.lang) === wanted)) ??
    best(voices.filter((v) => normal(v.lang).split("-")[0] === prefix))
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

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
// Chrome can drop the end event if the utterance is garbage collected while speaking.
let speaking: SpeechSynthesisUtterance | null = null;

/** Speaks one line. Resolves false if the browser could not play it. */
function speakOne(prompt: Prompt, plan: SpeechPlan, rate: number): Promise<boolean> {
  return new Promise((resolve) => {
    const utterance = new SpeechSynthesisUtterance(plan.text);
    speaking = utterance;
    utterance.lang = plan.lang;
    if (plan.voice) utterance.voice = plan.voice;
    utterance.rate = Math.min(1.3, Math.max(0.5, prompt.rate * rate));
    const words = plan.text.split(/\s+/).length;
    let started = false;
    const finish = (ok: boolean) => {
      clearTimeout(timer);
      if (speaking === utterance) speaking = null;
      resolve(ok);
    };
    // Some engines never fire onend. Cancel first, so we never listen while audio plays.
    const timer = setTimeout(() => {
      voiceEvent("speech did not report an end; cancelled");
      speechSynthesis.cancel();
      finish(started);
    }, (5000 + words * 900) / utterance.rate);
    utterance.onstart = () => (started = true);
    utterance.onend = () => finish(true);
    utterance.onerror = (event) => {
      voiceEvent(`speech error: ${event?.error ?? "unknown"}`);
      finish(false);
    };
    speechSynthesis.speak(utterance);
  });
}

let generation = 0;

export function stopSpeaking(): void {
  generation++;
  globalThis.speechSynthesis?.cancel();
}

/** Resolves only when speaking has finished (or was stopped), so listening can start. */
export async function speakAll(
  prompts: Prompt[],
  onLine: (index: number) => void = () => {},
  rate = 1,
): Promise<SpeechOutcome> {
  stopSpeaking(); // never two voices at once
  const mine = generation;
  const voices = await loadVoices();
  const synth = globalThis.speechSynthesis;
  let status: VoiceStatus = synth ? "native" : "none";
  let failed = !synth;
  let voiceName: string | null = null;
  if (synth && prompts.length) await wait(80); // Chrome may swallow speech right after cancel
  for (let i = 0; i < prompts.length && mine === generation; i++) {
    onLine(i);
    if (!synth) {
      await wait(1200); // leave time to read it
      continue;
    }
    const plan = planSpeech(prompts[i], voices);
    if (plan.status !== "native") status = plan.status;
    if (plan.voice && plan.voice.name !== voiceName) {
      voiceName = plan.voice.name;
      voiceEvent(`speaking with "${voiceName}" (${plan.voice.lang}) for ${prompts[i].lang}`);
    }
    if (!(await speakOne(prompts[i], plan, rate)) && mine === generation) failed = true;
  }
  // Let the engine fall quiet and the room echo die before the microphone opens.
  for (let i = 0; i < 20 && mine === generation && synth?.speaking; i++) await wait(100);
  if (mine === generation && synth && prompts.length) await wait(250);
  onLine(-1);
  return { status, failed, voiceName };
}
