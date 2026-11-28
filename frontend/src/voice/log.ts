// What the speech engines reported, kept in this tab only, so a failure can be diagnosed.
// Nothing here is sent anywhere.
const LIMIT = 80;
let entries: string[] = [];
const listeners = new Set<() => void>();

export function voiceEvent(text: string): void {
  const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
  entries = [...entries.slice(-(LIMIT - 1)), `${time}  ${text}`];
  listeners.forEach((listener) => listener());
}

export const voiceEvents = () => entries;

export function subscribeVoiceLog(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
