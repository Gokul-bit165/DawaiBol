import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import type { Dashboard, Slot } from "../../api/types";
import { BlisterStrip, useLanguages } from "../../components/medicine";
import { Transcript } from "../../components/transcript";
import { MicrophoneStatus, VoiceLog } from "../../components/voice";
import {
  Button, CheckRow, errorText, Field, inputClass, Notice, PageHeader, Section, Segmented,
  StatusPill, VoiceDisclosure,
} from "../../components/ui";
import { useI18n, type Key } from "../../i18n";
import { reasonText } from "../../i18n/server";
import { strings } from "../../i18n/strings";
import { canRecognize } from "../../voice/engine";
import { indiaTime } from "../dashboard/summary";
import { EXAMPLES } from "../examples";
import { CallStage } from "./CallStage";
import { useCall, type SpeechRate } from "./useCall";

export default function CallPage() {
  const { t } = useI18n();
  const controller = useCall();
  const { call, phase, engaged, error, micProblem, useMic, voice, unsent, rate, setUseMic, setRate, sendAgain, start, reply } = controller;
  const [params] = useSearchParams();
  const languages = useLanguages();
  const [language, setLanguage] = useState("hi-IN");
  const [slot, setSlot] = useState<Slot>(() => {
    const asked = params.get("slot");
    return asked === "morning" || asked === "night" ? asked : indiaTime() >= "15:00" ? "night" : "morning";
  });
  const [fastRetry, setFastRetry] = useState(true);
  const [text, setText] = useState("");
  const [board, setBoard] = useState<Dashboard | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);

  // Refresh medicines and transcript from the server whenever the call moves on.
  useEffect(() => {
    let alive = true;
    api.dashboard().then((data) => alive && setBoard(data), () => {});
    return () => {
      alive = false;
    };
  }, [call?.id, call?.turn_id, call?.state]);

  const active = Boolean(call && ["ringing", "listening", "retry_wait"].includes(call.state));
  const canType = call?.state === "listening" && engaged && phase !== "sending";
  const heard = call?.last_heard;
  const shownSlot = call && active ? call.slot : slot;
  const medications = board?.prescription.medications.filter((m) => m[shownSlot]) ?? [];
  const transcript = board?.calls.find((c) => c.id === call?.id)?.transcript ?? [];
  const micKey = `mic_${micProblem}`;
  const speed = (
    <div>
      <p className="mb-1 text-sm font-semibold text-ink-2">{t("speechSpeed")}</p>
      <Segmented<SpeechRate> label={t("speechSpeed")} value={rate} onChange={setRate}
        options={(["slow", "normal", "fast"] as const).map((value) => ({ value, label: t(`speed_${value}`) }))} />
    </div>
  );

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [transcript.length]);

  const begin = () => {
    start(slot, language, fastRetry);
    stage.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim() || !canType) return;
    reply(text.trim());
    setText("");
  };

  return (
    <>
      <PageHeader title={t("callTitle")} subtitle={t("simulation")} />
      {error && <div className="mb-4"><Notice tone="error">{errorText(t, error)}</Notice></div>}

      <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <div ref={stage} className="space-y-4 lg:sticky lg:top-6">
          <CallStage controller={controller} patientName={board?.patient.name ?? "Kamla Devi"} onStart={begin} />

          {canType && (
            <form onSubmit={submit} className="animate-enter space-y-2 rounded-lg border border-line bg-surface p-4 shadow-raised">
              <label htmlFor="typed-reply" className="block text-sm font-semibold text-ink-2">{t("typedReply")}</label>
              <div className="flex gap-2">
                <input id="typed-reply" className={inputClass} lang={call.language} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
                <Button type="submit" disabled={!text.trim()}>{t("send")}</Button>
              </div>
              <p className="text-xs text-ink-3">{t("examples")}</p>
              <div className="flex flex-wrap gap-2">
                {(EXAMPLES[call.language] ?? []).map((example) => (
                  <button key={example} type="button" lang={call.language} className="min-h-9 rounded-full border border-line-strong px-3 text-sm hover:bg-sunken" onClick={() => reply(example)}>
                    {example}
                  </button>
                ))}
              </div>
            </form>
          )}

          {micProblem && <Notice tone="warn">{t(micKey in strings ? (micKey as Key) : "mic_other")}</Notice>}
          {unsent && (
            <Notice tone="warn">
              <p>{t("notSent", { text: `“${unsent.text}”` })}</p>
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => sendAgain()}>{t("sendAgain")}</Button>
            </Notice>
          )}
          {voice?.status === "fallback" && <Notice tone="warn">{t("voiceFallback")}</Notice>}
          {voice?.voiceName && <p className="text-xs text-ink-3">{t("voiceUsed", { name: voice.voiceName })}</p>}
          {(voice?.status === "none" || voice?.failed) && <Notice tone="warn">{t("voiceFailed")}</Notice>}
          {call?.slot_already_taken && active && <Notice tone="warn">{t("alreadyTaken")}</Notice>}
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          {!active && (
            <Section raised title={t("setupTitle")} className={heard ? "order-1" : ""}>
              <div className="space-y-4">
                <Field label={t("patientLanguage")}>
                  <select className={inputClass} value={language} onChange={(e) => setLanguage(e.target.value)}>
                    {(languages?.languages ?? [{ code: "hi-IN", label: "हिन्दी (Hindi)" }]).map((item) => (
                      <option key={item.code} value={item.code}>{item.label}</option>
                    ))}
                  </select>
                </Field>
                <div>
                  <p className="mb-1 text-sm font-semibold text-ink-2">{t("dose")}</p>
                  <Segmented<Slot> label={t("dose")} value={slot} onChange={setSlot}
                    options={(["morning", "night"] as const).map((value) => ({ value, label: t(value) }))} />
                </div>
                <div>
                  <CheckRow label={t("useMic")} checked={useMic} disabled={!canRecognize()} onChange={setUseMic} />
                  <CheckRow label={t("fastRetry")} checked={fastRetry} onChange={setFastRetry} />
                </div>
                {useMic && <MicrophoneStatus />}
                {speed}
              </div>
            </Section>
          )}
          {active && (
            <div className="space-y-3">
              <CheckRow label={t("useMic")} checked={useMic} disabled={!canRecognize()} onChange={setUseMic} />
              {speed}
            </div>
          )}

          {heard && (
            <Section raised title={t("lastHeard")}>
              <p className="text-xl break-words" lang={call?.language}>
                {heard.text ? `“${heard.text}”` : <em>({t("silence")})</em>}
              </p>
              <p className="mt-1 text-sm text-ink-3">
                {t(heard.source === "typed" ? "typed" : "spoken")}
                {heard.source === "mic" && ` · ${t("confidence")} ${heard.confidence === null ? t("unknown") : heard.confidence.toFixed(2)}`}
              </p>
              {heard.classification && (
                <>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {heard.classification.urgent && <StatusPill status="urgent" size="lg" />}
                    {heard.classification.adherence !== "none" && <StatusPill status={heard.classification.adherence} size="lg" />}
                    {heard.classification.intent === "question" && <StatusPill status="question" size="lg" />}
                  </div>
                  <p className="mt-2 text-ink-2">
                    {reasonText(t, heard.classification.reason)}
                    {call?.low_confidence && ` · ${t(heard.confidence === null ? "noConfidence" : "tooLowConfidence")}`}
                  </p>
                </>
              )}
            </Section>
          )}

          <Section title={`${t("thisDose")} · ${t(shownSlot)}`}>
            <BlisterStrip medications={medications} large />
          </Section>

          <Section title={t("conversation")}>
            {transcript.length ? (
              <div ref={log} tabIndex={0} role="log" aria-label={t("conversation")} className="max-h-[28rem] overflow-y-auto">
                <Transcript lines={transcript} language={call!.language} />
              </div>
            ) : (
              <p className="text-ink-2">{t("conversationEmpty")}</p>
            )}
          </Section>

          <div className="order-2 space-y-3">
            <VoiceDisclosure />
            <VoiceLog />
          </div>
        </div>
      </div>
    </>
  );
}
