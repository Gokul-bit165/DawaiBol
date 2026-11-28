// The only speech entry point used by screens. To change speech engine, change this file:
// provide `listen` (returns what was heard), `speakAll` and `stopSpeaking`.
export { listen, type Listening, type ListenResult } from "./recognizer";
export { speakAll, stopSpeaking, type VoiceStatus } from "./synthesizer";
import { recognitionCtor } from "./recognizer";

export const canRecognize = () => recognitionCtor() !== null;
