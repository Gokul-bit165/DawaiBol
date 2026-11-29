// The patient's phone, simulated. No settings here: it rings by itself at the call times the
// caregiver saved, or when the demo button outside the phone is pressed.
import { ArrowLeft, PhoneCall } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api } from "../../api/client";
import type { CareSettings, Slot } from "../../api/types";
import { VoiceLog } from "../../components/voice";
import { Button, errorText, inputClass, Notice } from "../../components/ui";
import { useI18n, type Key } from "../../i18n";
import { strings } from "../../i18n/strings";
import { CallStage } from "../call/CallStage";
import { useCall } from "../call/useCall";
import { indiaTime } from "../dashboard/summary";
import { EXAMPLES } from "../examples";

const SETTINGS_POLL_MS = 15_000;

/** The dose a demo call is for: the one nearer in the day, unless the link names one. */
export function demoSlot(time: string, settings: Pick<CareSettings, "morning_time" | "night_time">, asked?: string | null): Slot {
  if (asked === "morning" || asked === "night") return asked;
  const minutes = (clock: string) => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
  const middle = (minutes(settings.morning_time) + minutes(settings.night_time)) / 2;
  return minutes(time) >= middle ? "night" : "morning";
}

function StatusBar() {
  const [time, setTime] = useState(indiaTime);
  useEffect(() => {
    const timer = setInterval(() => setTime(indiaTime()), 10_000);
    return () => clearInterval(timer);
  }, []);
  return (
    <div className="flex items-center justify-between px-6 pt-3 pb-2 text-xs font-semibold text-white/80" aria-hidden>
      <span className="tabular-nums">{time}</span>
      <span className="h-5 w-24 rounded-full bg-black" />
      <span>4G</span>
    </div>
  );
}

function TypedReply({ language, onReply }: { language: string; onReply(text: string): void }) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!text.trim()) return;
    onReply(text.trim());
    setText("");
  };
  return (
    <form onSubmit={submit} className="animate-enter space-y-2 rounded-lg border border-line bg-surface p-4">
      <label htmlFor="typed-reply" className="block text-sm font-semibold text-ink-2">{t("typeInstead")}</label>
      <div className="flex gap-2">
        <input id="typed-reply" className={inputClass} lang={language} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" disabled={!text.trim()}>{t("send")}</Button>
      </div>
      <div className="flex flex-wrap gap-2">
        {(EXAMPLES[language] ?? []).map((example) => (
          <button key={example} type="button" lang={language} className="min-h-9 rounded-full border border-line-strong px-3 text-sm hover:bg-sunken" onClick={() => onReply(example)}>
            {example}
          </button>
        ))}
      </div>
    </form>
  );
}

export default function PhonePage() {
  const { t } = useI18n();
  const controller = useCall();
  const { call, phase, engaged, error, micProblem, setRate, start, reply } = controller;
  const [params] = useSearchParams();
  const [settings, setSettings] = useState<CareSettings | null>(null);
  const [name, setName] = useState("");
  const [triggerError, setTriggerError] = useState<unknown>(null);

  // Follow the caregiver's settings: patient name, language, pace and call times.
  useEffect(() => {
    let alive = true;
    const load = () => {
      api.settings().then((value) => alive && setSettings(value), () => {});
      api.dashboard().then((value) => alive && setName(value.patient.name), () => {});
    };
    load();
    const timer = setInterval(load, SETTINGS_POLL_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (settings) setRate(settings.speech_rate);
  }, [settings?.speech_rate]);
  useEffect(() => {
    document.title = `${t("patientPhone")} · Dawai Bol`;
  }, [t]);

  const active = Boolean(call && ["ringing", "listening", "retry_wait"].includes(call.state));
  const slot = settings ? demoSlot(indiaTime(), settings, params.get("slot")) : "morning";
  const now = indiaTime();
  const nextSlot = settings && (settings.morning_time > now ? "morning" : settings.night_time > now ? "night" : "morning");
  const idleText = !settings ? t("phoneIdle")
    : settings.auto_call ? t("phoneNext", { time: settings[`${nextSlot!}_time`], slot: t(nextSlot!) })
    : t("phoneManual");
  const micKey = `mic_${micProblem}`;
  const canType = Boolean(micProblem) && call?.state === "listening" && engaged && phase !== "sending";

  const trigger = async () => {
    if (!settings) return;
    try {
      await start(slot, settings.language, true);
      setTriggerError(null);
    } catch (reason) {
      setTriggerError(reason);
    }
  };

  return (
    <div className="min-h-screen bg-canvas px-4 py-6 sm:py-10">
      <div className="mx-auto grid max-w-4xl items-start gap-8 lg:grid-cols-[24rem_minmax(0,1fr)] lg:gap-12">
        <main id="content" aria-label={t("patientPhone")} className="mx-auto w-full max-w-sm">
          <div className="rounded-[2.75rem] bg-[#06140f] p-2.5 shadow-overlay ring-1 ring-black/40">
            <StatusBar />
            <div className="overflow-hidden rounded-[2.25rem]">
              <CallStage controller={controller} patientName={name || "…"} idleText={idleText} />
            </div>
          </div>
          <div className="mt-4 space-y-3">
            {micProblem && <Notice tone="warn">{t(micKey in strings ? (micKey as Key) : "mic_other")}</Notice>}
            {canType && <TypedReply language={call!.language} onReply={reply} />}
          </div>
        </main>

        <aside className="space-y-5 lg:pt-10" aria-label={t("demoControls")}>
          <Link to="/" className="inline-flex min-h-11 items-center gap-2 font-semibold text-brand underline-offset-4 hover:underline">
            <ArrowLeft size={18} aria-hidden />
            {t("backToDashboard")}
          </Link>
          <section className="rounded-lg border border-dashed border-line-strong bg-surface p-5">
            <h2 className="text-lg font-bold">{t("demoControls")}</h2>
            <p className="mt-1 text-sm text-ink-2">{t("demoHint")}</p>
            <Button className="mt-4" icon={<PhoneCall size={18} aria-hidden />} disabled={!settings || active} onClick={trigger}>
              {t("triggerCall", { slot: t(slot) })}
            </Button>
            {(error || triggerError != null) && (
              <div className="mt-3"><Notice tone="error">{errorText(t, triggerError ?? error)}</Notice></div>
            )}
          </section>
          <VoiceLog />
        </aside>
      </div>
    </div>
  );
}
