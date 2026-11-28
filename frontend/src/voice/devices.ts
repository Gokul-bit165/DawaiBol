// Is there a microphone, and may we use it?  Neither function records or stores audio.
import { voiceEvent } from "./log";

/** Browsers refuse the microphone on plain http, except on localhost. */
export const insecureAddress = () => globalThis.isSecureContext === false;

/** Number of microphones, or null if the browser will not say. Asks no permission. */
export async function microphoneCount(): Promise<number | null> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.filter((device) => device.kind === "audioinput").length;
  } catch {
    return null;
  }
}

/**
 * Ask for the microphone while the user is still looking (right after a tap), so a missing
 * device or a refusal shows at once. Returns a recognition error code, or null if fine.
 */
export async function requestMicrophone(): Promise<string | null> {
  if (insecureAddress()) {
    voiceEvent(`microphone blocked: ${globalThis.location?.origin} is not a secure address`);
    return "insecure";
  }
  if (!navigator.mediaDevices?.getUserMedia) return null; // let recognition report it
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    voiceEvent(`microphone ok: ${stream.getAudioTracks()[0]?.label || "unnamed device"}`);
    stream.getTracks().forEach((track) => track.stop());
    return null;
  } catch (error) {
    const name = (error as DOMException).name;
    voiceEvent(`microphone check failed: ${name}`);
    if (name === "NotAllowedError" || name === "SecurityError") return "not-allowed";
    if (name === "NotFoundError" || name === "NotReadableError") return "audio-capture";
    return null;
  }
}

export function onDeviceChange(listener: () => void): () => void {
  const media = globalThis.navigator?.mediaDevices;
  media?.addEventListener?.("devicechange", listener);
  return () => media?.removeEventListener?.("devicechange", listener);
}
