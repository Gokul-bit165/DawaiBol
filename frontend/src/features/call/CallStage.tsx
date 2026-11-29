// The "phone": who is calling, what is happening, what is being said, and the big controls.
import {
  AlertTriangle, Check, Loader2, MessageCircle, Mic, MicOff, Phone, PhoneOff, RotateCcw, Siren,
  Volume2, X,
} from "lucide-react";
import { useEffect, useState } from "react";
import type { CallView } from "../../api/types";
import { Button } from "../../components/ui";
import { useI18n, type Key } from "../../i18n";
import type { Phase, useCall } from "./useCall";

export type Visual =
  | "idle" | "ringing" | "retry" | "speaking" | "listening" | "saving" | "waiting" | "micerror"
  | "taken" | "missed" | "unclear" | "urgent" | "stopped";

export function visualFor(call: CallView | null, phase: Phase, micFailed = false): Visual {
  if (!call) return "idle";
  if (call.outcome.urgent) return "urgent";
  if (call.state === "ringing") return "ringing";
  if (call.state === "retry_wait") return "retry";
  if (phase === "speaking") return "speaking";
  if (call.state === "closed") return (call.outcome.adherence as Visual) ?? "stopped";
  if (call.state === "no_answer" || call.state === "cancelled") return "stopped";
  if (phase === "listening") return "listening";
  if (phase === "sending" || phase === "recognizing") return "saving";
  return micFailed ? "micerror" : "waiting";
}

const ORB: Record<Visual, { Icon: typeof Phone; colour: string; motion?: "ripple" | "breathe" | "spin" }> = {
  idle: { Icon: Phone, colour: "bg-white/10" },
  ringing: { Icon: Phone, colour: "bg-brand", motion: "ripple" },
  retry: { Icon: Phone, colour: "bg-white/10" },
  speaking: { Icon: Volume2, colour: "bg-brand", motion: "breathe" },
  listening: { Icon: Mic, colour: "bg-white text-brand!", motion: "ripple" },
  saving: { Icon: Loader2, colour: "bg-white/10", motion: "spin" },
  waiting: { Icon: MessageCircle, colour: "bg-white/10" },
  micerror: { Icon: MicOff, colour: "bg-[#9a5b00]" },
  taken: { Icon: Check, colour: "bg-[#1f8a5c]" },
  missed: { Icon: X, colour: "bg-[#9a5b00]" },
  unclear: { Icon: AlertTriangle, colour: "bg-[#586a63]" },
  urgent: { Icon: Siren, colour: "bg-danger", motion: "breathe" },
  stopped: { Icon: PhoneOff, colour: "bg-white/10" },
};

function Countdown({ until, label }: { until: string; label: (seconds: number) => string }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, []);
  return <>{label(Math.max(0, Math.round((Date.parse(until) - now) / 1000)))}</>;
}

export function CallStage({ controller, patientName, onStart, idleText }: {
  controller: ReturnType<typeof useCall>;
  patientName: string;
  /** Without it there is no start button: the phone only waits to be rung. */
  onStart?(): void;
  /** Shown instead of "ready to ring" while there is no call. */
  idleText?: React.ReactNode;
}) {
  const { t } = useI18n();
  const { call, phase, line, interim, engaged, useMic, micProblem, answer, decline, hangUp, listenNow, replay, silence } = controller;
  const micFailed = Boolean(useMic && micProblem);
  const visual = visualFor(call, phase, micFailed);
  const { Icon, colour, motion } = ORB[visual];
  const active = call && ["ringing", "listening", "retry_wait"].includes(call.state);
  const inConversation = call?.state === "listening" && engaged && phase !== "sending";
  const current = call?.prompts[line >= 0 ? line : call.prompts.length - 1];

  const status = (): React.ReactNode => {
    if (!call) return idleText ?? t("readyToRing", { name: patientName });
    if (call.state === "ringing") return call.attempt > 1 ? t("ringingAgain", { attempt: call.attempt }) : t("incoming");
    if (call.state === "retry_wait" && call.retry_at) {
      return <Countdown until={call.retry_at} label={(seconds) => t("willRetry", { seconds })} />;
    }
    if (call.state === "no_answer") return t("gaveUp");
    if (call.state === "cancelled") return t("cancelled");
    const live: Partial<Record<Phase, Key>> = { speaking: "speaking", listening: "listening", recognizing: "recognizing", sending: "saving" };
    if (live[phase]) return t(live[phase]!);
    if (call.state === "closed") return t("ended");
    if (visual === "micerror") return t("micStopped");
    return t(engaged ? "waiting" : "inProgress");
  };

  const result: Key | null = call?.outcome.urgent ? "resultUrgent"
    : call?.state === "closed" && call.outcome.adherence === "taken" ? "resultTaken"
    : call?.state === "closed" && call.outcome.adherence === "missed" ? "resultMissed"
    : call?.state === "closed" && call.outcome.adherence === "unclear" ? "resultUnclear" : null;

  return (
    <div data-visual={visual} className={`on-stage flex min-h-[32rem] flex-col items-center rounded-lg px-5 py-8 text-center text-white shadow-raised transition-colors duration-500 ${
      visual === "urgent" ? "bg-[#4a0d12]" : "bg-stage"}`}>
      <p className="text-sm font-semibold tracking-wide text-white/70" lang="en">Dawai Bol</p>
      <h2 className="mt-1 text-2xl font-bold" lang="en">{patientName}</h2>
      {call && <p className="text-sm text-white/75">{t("dose")}: {t(call.slot)}</p>}

      <div className="relative my-8 flex size-32 items-center justify-center">
        {motion === "ripple" && [0, 0.7].map((delay) => (
          <span key={delay} aria-hidden className="absolute inset-0 animate-ripple rounded-full border-2 border-white/60" style={{ animationDelay: `${delay}s` }} />
        ))}
        <span className={`flex size-32 items-center justify-center rounded-full text-white transition-colors duration-300 ${colour} ${motion === "breathe" ? "animate-breathe" : ""}`}>
          <Icon size={52} strokeWidth={1.75} aria-hidden className={motion === "spin" ? "animate-spin" : ""} />
        </span>
      </div>

      <p aria-live="polite" className="text-xl font-bold">{status()}</p>
      {result && <p key={result} role="status" className="mt-1 animate-enter text-lg text-white/90">{t(result)}</p>}

      {(phase === "listening" || phase === "recognizing") && (
        <p className="mt-3 max-w-md rounded-md bg-white/10 px-4 py-2 text-lg" aria-live="polite" lang={call?.language}>
          {interim || <span lang="en">{t("speakNow")}</span>}
        </p>
      )}

      {current && (
        <div key={current.key + line} className="mt-5 w-full max-w-md animate-enter">
          <p lang={current.lang} className="text-2xl leading-snug font-semibold break-words">{current.text}</p>
          {current.romanized !== current.text && <p lang="en" className="mt-1 text-white/70">{current.romanized}</p>}
        </div>
      )}

      <div className="mt-auto flex w-full flex-wrap justify-center gap-3 pt-8">
        {onStart && (!call || !active) && (
          <Button size="lg" icon={<Phone size={20} aria-hidden />} onClick={onStart}>
            {t(call ? "newCall" : "startCall")}
          </Button>
        )}
        {call?.state === "ringing" && (
          <>
            <Button size="lg" icon={<Phone size={20} aria-hidden />} onClick={() => answer()}>{t("answer")}</Button>
            <Button size="lg" variant="danger" icon={<PhoneOff size={20} aria-hidden />} onClick={() => decline()}>{t("decline")}</Button>
          </>
        )}
        {call?.state === "listening" && !engaged && (
          <Button size="lg" onClick={() => replay()}>{t("resume")}</Button>
        )}
        {inConversation && (
          <>
            <Button variant="stage" icon={<RotateCcw size={18} aria-hidden />} onClick={() => replay()}>{t("repeat")}</Button>
            {useMic && phase === "speaking" && (
              <Button variant="stage" icon={<Mic size={18} aria-hidden />} onClick={() => listenNow()}>{t("answerNow")}</Button>
            )}
            {useMic && phase === "waiting" && (
              <Button variant="stage" icon={<Mic size={18} aria-hidden />} onClick={() => listenNow()}>{t(micFailed ? "tryMic" : "listenAgain")}</Button>
            )}
            <Button variant="stage" icon={<MicOff size={18} aria-hidden />} onClick={() => silence()}>{t("staySilent")}</Button>
          </>
        )}
        {active && call.state !== "ringing" && (
          <Button variant="danger" icon={<PhoneOff size={18} aria-hidden />} onClick={() => hangUp()}>
            {t(call.state === "retry_wait" ? "stopRetries" : "hangUp")}
          </Button>
        )}
      </div>
    </div>
  );
}
