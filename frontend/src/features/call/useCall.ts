// Drives one simulated call: speak what the server says, listen, post what was heard.
// All decisions are made by the server; this hook never classifies anything.
//
//   speaking -> listening -> recognizing -> sending -> speaking (again, or closing line)
//   `waiting` holds the call when listening is off or failed; `micProblem` says why.
import { useEffect, useRef, useState } from "react";
import { ApiError, api } from "../../api/client";
import type { CallEventBody, CallView, Slot } from "../../api/types";
import {
  canRecognize, listenForAnswer, onDeviceChange, requestMicrophone, speakAll, stopSpeaking,
  voiceEvent, type Listening, type SpeechOutcome,
} from "../../voice/engine";

export type Phase = "idle" | "speaking" | "listening" | "recognizing" | "waiting" | "sending";
export type SpeechRate = "slow" | "normal" | "fast";
const RATES: Record<SpeechRate, number> = { slow: 0.85, normal: 1, fast: 1.15 };
type Reply = Omit<CallEventBody, "turn_id">;

function storedRate(): SpeechRate {
  try {
    const value = localStorage.getItem("dawai-speech-rate");
    return value === "slow" || value === "fast" ? value : "normal";
  } catch {
    return "normal";
  }
}

export function useCall() {
  const [call, setCall] = useState<CallView | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [line, setLine] = useState(-1);
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<Error | null>(null);
  // an error code; the page translates it
  const [micProblem, setMicProblem] = useState<string | null>(canRecognize() ? null : "unsupported");
  const [useMic, setUseMic] = useState(canRecognize);
  const [voice, setVoice] = useState<SpeechOutcome | null>(null);
  const [engaged, setEngaged] = useState(false); // true once this tab is carrying the call
  const [unsent, setUnsent] = useState<Reply | null>(null); // heard or typed, not yet accepted
  const [rate, setRate] = useState<SpeechRate>(storedRate);
  const generation = useRef(0);
  const listening = useRef<Listening | null>(null);
  const inFlight = useRef<string | null>(null); // "call:turn" being submitted
  const blocked = useRef<string | null>(null); // microphone check found it unusable
  const useMicRef = useRef(useMic);
  useMicRef.current = useMic;
  const rateRef = useRef(rate);
  rateRef.current = rate;

  const interrupt = () => {
    generation.current++;
    listening.current?.abort();
    listening.current = null;
    stopSpeaking();
    setLine(-1);
    setInterim("");
  };

  const clearMicProblem = () => {
    blocked.current = null;
    setMicProblem(canRecognize() ? null : "unsupported");
  };

  useEffect(() => () => interrupt(), []);
  // A microphone was plugged in or a headset connected: allow another try.
  useEffect(() => onDeviceChange(() => {
    voiceEvent("audio devices changed");
    clearMicProblem();
  }), []);

  // Pick up incoming, retried or scheduled calls while this tab is not mid-conversation.
  const idleForPolling = !engaged || !call || call.state !== "listening";
  useEffect(() => {
    if (!idleForPolling || phase !== "idle") return;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const active = (await api.activeCall()).call;
        if (stopped) return;
        if (active) setCall(active);
        else if (call && ["ringing", "listening", "retry_wait"].includes(call.state)) {
          setCall(await api.call(call.id)); // it ended on the server
        }
        setError(null);
      } catch (reason) {
        if (!stopped) setError(reason as Error);
      }
      if (!stopped) timer = setTimeout(poll, 1000);
    };
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [idleForPolling, phase, call?.id, call?.state]);

  const startListening = async (view: CallView, mine: number) => {
    if (!useMicRef.current || !canRecognize()) {
      setPhase("waiting");
      return;
    }
    if (blocked.current) {
      setMicProblem(blocked.current);
      setPhase("waiting");
      return;
    }
    setMicProblem(null);
    setPhase("listening");
    setInterim("");
    listening.current = listenForAnswer(view.language, setInterim, {
      onSpeechEnd: () => mine === generation.current && setPhase("recognizing"),
    });
    const heard = await listening.current.result;
    if (mine !== generation.current) return;
    if (heard.kind === "result") {
      await send(view, { type: "utterance", text: heard.text.slice(0, 500), confidence: heard.confidence, source: "mic" });
    } else if (heard.kind === "silence") {
      await send(view, { type: "silence", source: "mic" }); // the server asks again, then alerts
    } else if (heard.kind === "error") {
      // Not an answer: nothing is sent, the call stays where it is.
      setMicProblem(heard.code);
      setPhase("waiting");
    }
  };

  const play = async (view: CallView) => {
    const mine = ++generation.current;
    setCall(view);
    setPhase("speaking");
    const outcome = await speakAll(view.prompts, setLine, RATES[rateRef.current]);
    if (mine !== generation.current) return;
    setVoice(outcome);
    if (view.expects === "speech") await startListening(view, mine);
    else setPhase("idle");
  };

  const send = async (view: CallView, event: Reply) => {
    const key = `${view.id}:${view.turn_id}`;
    if (inFlight.current === key) return; // one submission per turn
    inFlight.current = key;
    setPhase("sending");
    setError(null);
    setUnsent(null);
    let next: CallView;
    try {
      next = await api.callEvent(view.id, { ...event, turn_id: view.turn_id });
    } catch (reason) {
      inFlight.current = null;
      setError(reason as Error);
      if (reason instanceof ApiError && reason.status === 409) {
        setCall(await api.call(view.id).catch(() => view));
        setEngaged(false);
        setPhase("idle");
      } else {
        // Keep what was said so it can be sent again; nothing was recorded.
        if (event.type === "utterance") setUnsent(event);
        setPhase("waiting");
      }
      return;
    }
    await play(next);
  };

  const act = (event: Reply) => {
    if (!call) return;
    interrupt();
    return send(call, event);
  };

  return {
    call, phase, line, interim, error, micProblem, useMic, voice, engaged, unsent, rate,

    setUseMic(value: boolean) {
      interrupt();
      setUseMic(value);
      if (value) clearMicProblem();
      if (engaged && call?.state === "listening") setPhase("waiting");
    },

    setRate(value: SpeechRate) {
      setRate(value);
      try {
        localStorage.setItem("dawai-speech-rate", value);
      } catch {
        /* the preference is optional */
      }
    },

    async start(slot: Slot, language: string, fastRetry: boolean) {
      interrupt();
      setError(null);
      setVoice(null);
      setUnsent(null);
      setEngaged(false);
      setPhase("idle");
      clearMicProblem();
      inFlight.current = null;
      try {
        setCall(await api.createCall(slot, language, fastRetry));
      } catch (reason) {
        setError(reason as Error);
      }
    },

    answer() {
      setEngaged(true);
      // Called from the tap itself, so the permission prompt appears straight away.
      if (useMicRef.current && canRecognize()) {
        requestMicrophone().then((problem) => {
          blocked.current = problem;
          if (problem) setMicProblem(problem);
        });
      }
      return act({ type: "answer" });
    },
    decline: () => act({ type: "no_answer" }),
    hangUp: () => act({ type: "hangup" }),
    reply: (text: string) => act({ type: "utterance", text, source: "typed" }),
    silence: () => act({ type: "silence", source: "typed" }),
    sendAgain: () => unsent && act(unsent),
    /** Stop the spoken lines and answer now, or try the microphone again. */
    listenNow() {
      if (!call) return;
      interrupt();
      setEngaged(true);
      clearMicProblem();
      return startListening(call, generation.current);
    },
    replay() {
      if (!call) return;
      interrupt();
      setEngaged(true);
      return play(call);
    },
  };
}
