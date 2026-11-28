// Try replies and run the safety cases. All classification happens on the server.
import { Mic, Play, Siren, ShieldCheck } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { api } from "../../api/client";
import type { Evaluation, TestRun } from "../../api/types";
import { useLanguages } from "../../components/medicine";
import { MicrophoneStatus, VoiceLog } from "../../components/voice";
import {
  Button, EmptyState, errorText, Field, inputClass, Notice, PageHeader, Section, Segmented, Spinner,
  StatusPill, VoiceDisclosure,
} from "../../components/ui";
import { useI18n, type Key } from "../../i18n";
import { reasonText } from "../../i18n/server";
import { strings } from "../../i18n/strings";
import { canRecognize, listenForAnswer, speakAll, type Listening, type VoiceStatus } from "../../voice/engine";
import { EXAMPLES } from "../examples";

type Heard = { text: string; confidence: number | null; source: "mic" | "typed" };

function useKnown() {
  const { t } = useI18n();
  return (key: string, fallback: string) => (key in strings ? t(key as Key) : fallback);
}

function Verdict({ value, size }: { value: Evaluation; size?: "lg" }) {
  const known = useKnown();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {value.urgent && <StatusPill status="urgent" size={size} />}
      {value.adherence !== "none" && <StatusPill status={value.adherence} size={size} />}
      {value.intent !== "report" && (
        <StatusPill status="question" size={size} label={known(`intent_${value.intent}`, value.intent)} />
      )}
    </span>
  );
}

function TryReply() {
  const { t } = useI18n();
  const known = useKnown();
  const languages = useLanguages()?.languages ?? [{ code: "hi-IN", label: "हिन्दी (Hindi)" }];
  const [language, setLanguage] = useState("hi-IN");
  const [text, setText] = useState("");
  const [heard, setHeard] = useState<Heard | null>(null);
  const [result, setResult] = useState<Evaluation | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [micProblem, setMicProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState<"checking" | "listening" | null>(null);
  const [played, setPlayed] = useState<{ status: VoiceStatus; failed: boolean } | null>(null);
  const listening = useRef<Listening | null>(null);

  const check = async (value: string, source: "mic" | "typed", confidence: number | null) => {
    setHeard({ text: value, source, confidence });
    setResult(null);
    setPlayed(null);
    setError(null);
    setBusy("checking");
    try {
      setResult(await api.classify(value, language, source, confidence));
    } catch (reason) {
      setError(reason);
    }
    setBusy(null);
  };

  const speak = async () => {
    if (busy === "listening") {
      listening.current?.abort();
      return;
    }
    setMicProblem(null);
    setBusy("listening");
    listening.current = listenForAnswer(language, setText);
    const outcome = await listening.current.result;
    setBusy(null);
    if (outcome.kind === "result") await check(outcome.text.slice(0, 500), "mic", outcome.confidence);
    else if (outcome.kind === "silence") await check("", "mic", null);
    else if (outcome.kind === "error") setMicProblem(outcome.code);
  };

  const changeLanguage = (code: string) => {
    listening.current?.abort();
    setLanguage(code);
    setText("");
    setHeard(null);
    setResult(null);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    check(text.trim(), "typed", null);
  };

  return (
    <div className="grid items-start gap-8 lg:grid-cols-2">
      <Section raised title={t("tryReply")}>
        <p className="mb-4 text-ink-2">{t("tryHint")}</p>
        <Segmented label={t("patientLanguage")} value={language} onChange={changeLanguage}
          options={languages.map((x) => ({ value: x.code, label: <span lang={x.code}>{x.label.split(" ")[0]}</span> }))} />
        <p className="mt-4 mb-2 text-sm text-ink-3">{t("examples")}</p>
        <div className="flex flex-wrap gap-2">
          {(EXAMPLES[language] ?? []).map((example) => (
            <button key={example} type="button" lang={language} className="min-h-9 rounded-full border border-line-strong px-3 text-sm hover:bg-sunken"
              onClick={() => {
                setText(example);
                check(example, "typed", null);
              }}>
              {example}
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="mt-4 space-y-3">
          <Field label={t("replyLabel")}>
            <input className={inputClass} lang={language} value={text} maxLength={500} onChange={(e) => setText(e.target.value)} />
          </Field>
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={busy !== null}>{t("checkReply")}</Button>
            <Button variant="secondary" disabled={!canRecognize() || busy === "checking"} aria-pressed={busy === "listening"}
              icon={<Mic size={18} aria-hidden className={busy === "listening" ? "animate-pulse text-danger" : ""} />} onClick={speak}>
              {t(busy === "listening" ? "listening" : "speak")}
            </Button>
          </div>
        </form>
        <p className="mt-3 text-sm text-ink-3">{t("demoTable")}</p>
        <div className="mt-3"><MicrophoneStatus /></div>
        {micProblem && <div className="mt-3"><Notice tone="warn">{known(`mic_${micProblem}`, t("mic_other"))}</Notice></div>}
      </Section>

      <Section title={t("result")}>
        {error != null && <Notice tone="error">{errorText(t, error)}</Notice>}
        {busy === "checking" && <p role="status" className="flex items-center gap-2"><Spinner />{t("loading")}</p>}
        {!result && busy !== "checking" && error == null && <EmptyState>{t("resultEmpty")}</EmptyState>}
        {result && heard && (
          <div className="animate-enter space-y-5">
            <div>
              <p className="text-xl break-words" lang={language}>{heard.text ? `“${heard.text}”` : <em>({t("silence")})</em>}</p>
              <p className="text-sm text-ink-3">
                {t(heard.source === "typed" ? "typed" : "spoken")}
                {heard.source === "mic" && ` · ${t("confidence")} ${heard.confidence?.toFixed(2) ?? t("unknown")}`}
              </p>
            </div>
            <div role="status" className="flex flex-wrap items-center gap-3">
              <Verdict value={result} size="lg" />
              <span className="text-ink-2">→ {known(`action_${result.action}`, result.action)}</span>
            </div>
            <dl className="space-y-3">
              <div className={`rounded-md px-4 py-3 ${result.urgent ? "bg-danger-soft text-danger" : "bg-sunken"}`}>
                <dt className="flex items-center gap-2 text-sm font-bold">
                  {result.urgent ? <Siren size={16} aria-hidden /> : <ShieldCheck size={16} aria-hidden />}
                  {t("urgency")}
                </dt>
                <dd>{t(result.urgent ? "isUrgent" : "notUrgent")}</dd>
              </div>
              <div>
                <dt className="text-sm font-bold text-ink-3">{t("why")}</dt>
                <dd>{reasonText(t, result.reason)}{result.low_confidence && ` · ${t("tooLowConfidence")}`}</dd>
              </div>
              <div>
                <dt className="text-sm font-bold text-ink-3">{t("matchedRules")}</dt>
                <dd>
                  {result.matched.length ? (
                    <ul className="mt-1 flex flex-wrap gap-2">
                      {result.matched.map((rule) => (
                        <li key={rule} className="rounded-sm bg-sunken px-2 py-0.5 font-mono text-sm break-all" lang="en">{rule}</li>
                      ))}
                    </ul>
                  ) : t("noRules")}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-bold text-ink-3">{t("wouldSay")}</dt>
                <dd>
                  <ul lang={language}>{result.prompts.map((p, i) => <li key={i}>{p.text}</li>)}</ul>
                </dd>
              </div>
            </dl>
            <Button variant="secondary" icon={<Play size={18} aria-hidden />} onClick={async () => setPlayed(await speakAll(result.prompts))}>
              {t("playReply")}
            </Button>
            {played && (
              <p role="status" className="text-sm text-ink-3">
                {t(played.failed || played.status === "none" ? "voiceFailed" : played.status === "fallback" ? "voiceFallback" : "playedNative")}
              </p>
            )}
          </div>
        )}
      </Section>
    </div>
  );
}

function SafetyCases() {
  const { t } = useI18n();
  const known = useKnown();
  const [run, setRun] = useState<TestRun | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const runAll = async () => {
    setBusy(true);
    setRun(null);
    try {
      setRun(await api.runTests());
      setError(null);
    } catch (reason) {
      setError(reason);
    }
    setBusy(false);
  };

  const allPassed = run !== null && run.passed === run.total;
  return (
    <Section title={t("safetyCases")}
      action={<Button onClick={runAll} disabled={busy} icon={busy ? <Spinner /> : <ShieldCheck size={18} aria-hidden />}>{t(busy ? "running" : "runAll")}</Button>}>
      <p className="mb-4 max-w-2xl text-ink-2">{t("safetyHint")}</p>
      {error != null && <Notice tone="error">{errorText(t, error)}</Notice>}
      {run && (
        <div className="animate-enter">
          <p role="status" className={`mb-3 text-2xl font-bold ${allPassed ? "text-ok" : "text-danger"}`}>
            {t("passedCount", { passed: run.passed, total: run.total })} ({Math.round((100 * run.passed) / run.total)}%)
          </p>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
            {run.results.map((row) => (
              <li key={row.id} className="grid items-center gap-x-4 gap-y-1 px-4 py-3 md:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]">
                <p className="font-semibold break-words" lang="hi-Latn">{row.text || <em>({t("silence")})</em>}</p>
                <p className="text-ink-2"><span className="text-sm text-ink-3">{t("expected")}: </span>{known(`case_${row.id}`, row.label)}</p>
                <p><span className="sr-only">{t("actual")}: </span><Verdict value={row.actual} /></p>
                <StatusPill status={row.passed ? "taken" : "urgent"} label={t(row.passed ? "pass" : "fail")} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

export default function TestLabPage() {
  const { t } = useI18n();
  return (
    <>
      <PageHeader title={t("testlab")} />
      <div className="space-y-12">
        <TryReply />
        <SafetyCases />
        <VoiceLog />
        <VoiceDisclosure />
      </div>
    </>
  );
}
