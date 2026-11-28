// Microphone status and the speech event log.
import { useEffect, useState, useSyncExternalStore } from "react";
import { useI18n } from "../i18n";
import {
  canRecognize, insecureAddress, microphoneCount, onDeviceChange, subscribeVoiceLog, voiceEvents,
} from "../voice/engine";
import { Button, Notice } from "./ui";

/** Says before a call whether this computer has a microphone at all. Records nothing. */
export function MicrophoneStatus() {
  const { t } = useI18n();
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => microphoneCount().then((value) => alive && setCount(value));
    check();
    const stop = onDeviceChange(check);
    return () => {
      alive = false;
      stop();
    };
  }, []);
  if (insecureAddress()) return <Notice tone="warn">{t("mic_insecure")}</Notice>;
  if (!canRecognize()) return <Notice tone="warn">{t("mic_unsupported")}</Notice>;
  if (count === null) return null;
  return count === 0
    ? <Notice tone="warn">{t("micNone")}</Notice>
    : <p className="text-sm text-ink-3">{t("micFound")}</p>;
}

/** What the browser's speech engines reported. Stays in this tab. */
export function VoiceLog() {
  const { t } = useI18n();
  const entries = useSyncExternalStore(subscribeVoiceLog, voiceEvents);
  const [copied, setCopied] = useState(false);
  return (
    <details className="rounded-md border border-line bg-surface px-4 py-3 text-sm">
      <summary className="min-h-6 cursor-pointer font-semibold">{t("voiceLog")}</summary>
      <p className="mt-2 text-ink-3">{t("voiceLogHint")}</p>
      {entries.length > 0 && (
        <>
          <pre className="mt-2 max-h-56 overflow-auto rounded-sm bg-sunken p-2 text-xs whitespace-pre-wrap" lang="en" tabIndex={0}>
            {entries.join("\n")}
          </pre>
          <Button variant="quiet" size="sm" className="-ml-3 mt-1" onClick={() => {
            navigator.clipboard?.writeText(entries.join("\n")).then(() => setCopied(true), () => setCopied(false));
          }}>
            {t(copied ? "copied" : "copy")}
          </Button>
        </>
      )}
    </details>
  );
}
