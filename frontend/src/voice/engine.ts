// The only speech entry point used by screens. To change speech engine, change this folder:
// provide `listenForAnswer` (returns what was heard), `speakAll` and `stopSpeaking`.
export { listenForAnswer, type Listening, type ListenResult } from "./recognizer";
export { speakAll, stopSpeaking, type SpeechOutcome, type VoiceStatus } from "./synthesizer";
export { insecureAddress, microphoneCount, onDeviceChange, requestMicrophone } from "./devices";
export { voiceEvent, voiceEvents, subscribeVoiceLog } from "./log";
import { recognitionCtor } from "./recognizer";

export const canRecognize = () => recognitionCtor() !== null;
