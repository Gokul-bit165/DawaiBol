// Caregiver home: what needs attention first, then today, then the week.
import { Phone, Siren } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { Alert, Dashboard, Slot } from "../../api/types";
import { TrendChart } from "../../components/charts";
import { ConfirmDialog, useToast } from "../../components/feedback";
import { BlisterStrip } from "../../components/medicine";
import { Transcript } from "../../components/transcript";
import {
  Button, buttonClass, dateTime, dayLabel, EmptyState, ErrorState, errorText, Notice, PageHeader,
  Section, Skeleton, StatusPill, useLoad,
} from "../../components/ui";
import { useI18n, type Key } from "../../i18n";
import { alertText } from "../../i18n/server";
import { indiaTime, nextDose, SLOTS, todayCounts } from "./summary";

const POLL_MS = 500; // updates must show within one second

function Today({ data }: { data: Dashboard }) {
  const { t } = useI18n();
  const counts = todayCounts(data.doses_today);
  const { waiting, next } = nextDose(data.doses_today, data.schedule, indiaTime());

  return (
    <div>
      <p className="text-xl font-bold sm:text-2xl">{t("todayConfirmed", counts)}</p>
      <p className="mt-1 text-ink-2">
        {waiting && <><strong className="text-warn">{t("dueNow")}: {t(waiting)}</strong> · </>}
        {t("nextDose")}: {t(next.slot)} {data.schedule[next.slot]}
        {next.tomorrow && ` (${t("tomorrow")})`}
      </p>

      <div className="mt-5 space-y-6">
        {SLOTS.map((slot: Slot) => {
          const doses = data.doses_today.filter((d) => d.slot === slot);
          if (!doses.length) return null;
          const find = (name: string, strength: string) =>
            doses.find((d) => d.name === name && d.strength === strength);
          const medications = data.prescription.medications.filter((m) => m[slot] && find(m.name, m.strength));
          const answered = doses.some((d) => d.status !== "pending");
          return (
            <div key={slot}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold">
                  {t(slot)} <span className="font-normal text-ink-3 tabular-nums">{data.schedule[slot]}</span>
                </h3>
                <Link to={`/phone?slot=${slot}`} target="_blank" className={buttonClass(answered ? "quiet" : "secondary", "sm")}>
                  <Phone size={16} aria-hidden />
                  {t(answered ? "callAgain" : "startCall")}
                </Link>
              </div>
              <BlisterStrip medications={medications} trailing={(med) => {
                const dose = find(med.name, med.strength)!;
                return (
                  <span className="flex flex-wrap gap-1.5">
                    {dose.urgent && <StatusPill status="urgent" />}
                    {/* re-keyed so a change of status animates in */}
                    <span key={dose.status} className="animate-enter"><StatusPill status={dose.status} /></span>
                  </span>
                );
              }} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Alerts({ alerts, name, onSeen }: { alerts: Alert[]; name: string; onSeen(ids: number[]): void }) {
  const { t, locale } = useI18n();
  const [showSeen, setShowSeen] = useState(false);
  const open = alerts.filter((a) => !a.acknowledged_at);
  const seen = alerts.filter((a) => a.acknowledged_at);

  return (
    <Section raised title={t("alerts")}
      action={open.length > 0 && <span className="text-sm font-bold text-warn">{t("needsAttention", { count: open.length })}</span>}>
      {!open.length && <p className="text-ink-2">{t("noAlerts")}</p>}
      <ul className="max-h-96 divide-y divide-line overflow-y-auto">
        {[...open, ...(showSeen ? seen : [])].map((alert) => (
          <li key={alert.id} className="animate-enter py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <StatusPill status={alert.type} />
              <span className="text-xs text-ink-3">{dateTime(alert.created_at, locale)}</span>
            </div>
            <p className="mt-1.5 break-words">{alert.text ? alertText(t, alert.text) : <em>({t("silence")})</em>}</p>
            {alert.acknowledged_at ? (
              <p className="mt-1 text-sm text-ink-3">{t("seenDone")}</p>
            ) : (
              <Button variant="quiet" size="sm" className="mt-1 -ml-3" onClick={() => onSeen([alert.id])}>{t("seen")}</Button>
            )}
          </li>
        ))}
      </ul>
      {seen.length > 0 && (
        <Button variant="quiet" size="sm" className="-ml-3" aria-expanded={showSeen} onClick={() => setShowSeen(!showSeen)}>
          {showSeen ? t("hideSeen") : t("showSeen", { count: seen.length })}
        </Button>
      )}
      <p className="mt-2 text-xs text-ink-3">{t("simulatedCall", { name })}</p>
    </Section>
  );
}

function Conversations({ calls }: { calls: Dashboard["calls"] }) {
  const { t, locale } = useI18n();
  const [openId, setOpenId] = useState("");

  if (!calls.length) {
    return <EmptyState action={<Link to="/phone" target="_blank" className={buttonClass()}>{t("openPhone")}</Link>}>{t("noCalls")}</EmptyState>;
  }
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {calls.map((call) => {
        const open = openId === call.id;
        const reply = [...call.transcript].reverse().find((line) => line.speaker === "patient");
        return (
          <li key={call.id} className="p-4">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-bold">{dateTime(call.started_at, locale)} · {t(call.slot)}</p>
              {call.adherence && <StatusPill status={call.adherence} />}
              {call.urgent && <StatusPill status="urgent" />}
              <Button variant="quiet" size="sm" className="ml-auto" aria-expanded={open}
                onClick={() => setOpenId(open ? "" : call.id)}>
                {t(open ? "hideTranscript" : "showTranscript")}
              </Button>
            </div>
            {reply?.text && !open && <p className="mt-1 break-words text-ink-2" lang={call.language}>“{reply.text}”</p>}
            {open && (
              <div className="mt-3 max-h-80 animate-enter overflow-y-auto">
                <Transcript lines={call.transcript} language={call.language} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function PrescriptionStatus({ prescription }: { prescription: Dashboard["prescription"] }) {
  const { t, locale } = useI18n();
  const key: Key = prescription.source === "seed" ? "rxSeed"
    : prescription.source === "manual" ? "rxManual" : "rxSample";
  return (
    <Section title={t("schedule")}>
      <p className="text-ink-2">{t(key, { date: dateTime(prescription.confirmed_at, locale) })}</p>
      <div className="mt-1 -ml-3 flex flex-wrap gap-1">
        <Link to="/prescription" className={buttonClass("quiet", "sm")}>{t("managePrescription")}</Link>
        <Link to="/settings" className={buttonClass("quiet", "sm")}>{t("callSettings")}</Link>
      </div>
    </Section>
  );
}

export default function DashboardPage() {
  const { t, locale } = useI18n();
  const toast = useToast();
  const { data, error, refresh } = useLoad(api.dashboard, POLL_MS);
  const [actionError, setActionError] = useState<unknown>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const run = async (action: () => Promise<unknown>, done: Key) => {
    try {
      await action();
      setActionError(null);
      toast(t(done));
      await refresh();
    } catch (reason) {
      setActionError(reason);
    }
  };
  const acknowledge = (ids: number[]) =>
    run(() => Promise.all(ids.map((id) => api.acknowledge(id))), "seenToast");

  if (!data) {
    return error ? <ErrorState error={error} onRetry={refresh} /> : <Skeleton rows={6} />;
  }
  const { patient } = data;
  const urgent = data.alerts.filter((a) => a.type === "urgent" && !a.acknowledged_at);

  return (
    <>
      <PageHeader
        title={patient.name}
        subtitle={<>
          {patient.age} {t("years")} · <span lang="en">{patient.village}</span> · {patient.conditions.map((c) => (c === "Diabetes" || c === "Hypertension" ? t(c) : c)).join(", ")}
          <br />
          {t("todayTitle")}, {dayLabel(data.today, locale, { weekday: "long", day: "numeric", month: "long" })} · {t("caregiver")}: <span lang="en">{patient.caregiver_name}, {patient.caregiver_city}</span>
        </>}
      />

      <div className="space-y-3">
        {error && <Notice tone="error">{t("offline")}</Notice>}
        {actionError != null && <Notice tone="error">{errorText(t, actionError)}</Notice>}
        {data.active_call && (
          <Notice tone="warn" title={t("callInProgress")}>
            <Link to="/phone" target="_blank" className="font-bold underline underline-offset-4">{t("openCall")}</Link>
          </Notice>
        )}
      </div>

      {urgent.length > 0 && (
        <div role="alert" className="mt-3 mb-8 animate-enter rounded-lg bg-danger p-5 text-white shadow-raised sm:p-6">
          <h2 className="flex items-start gap-2 text-xl font-bold">
            <Siren size={24} aria-hidden className="mt-0.5 shrink-0" />
            {t("urgentBanner", { name: patient.name })}
          </h2>
          <p className="mt-2 text-2xl font-semibold break-words">{alertText(t, urgent[0].text)}</p>
          <p className="mt-1 text-sm text-white/90">
            {dateTime(urgent[0].created_at, locale)} · {t("simulatedCall", { name: patient.caregiver_name })}
          </p>
          <Button variant="secondary" className="mt-3" onClick={() => acknowledge(urgent.map((a) => a.id))}>{t("seen")}</Button>
        </div>
      )}

      <div className="mt-3 grid items-start gap-x-8 gap-y-10 lg:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
        <div className="lg:col-start-1">
          <Today data={data} />
        </div>
        <div className="space-y-8 lg:col-start-2 lg:row-span-3 lg:row-start-1">
          <Alerts alerts={data.alerts} name={patient.caregiver_name} onSeen={acknowledge} />
          <PrescriptionStatus prescription={data.prescription} />
        </div>
        <Section className="lg:col-start-1" title={t("weekTrend")}
          action={<Link to="/report" className="text-sm font-semibold text-brand underline-offset-4 hover:underline">{t("reportTitle")}</Link>}>
          <p className="mb-3">
            <span className="text-3xl font-bold tabular-nums">{data.totals.adherence_percent ?? "–"}%</span>{" "}
            <span className="text-ink-2">{t("adherence")} · {t("confirmedOf", { taken: data.totals.taken, total: data.totals.scheduled })}</span>
          </p>
          <TrendChart days={data.week} compact />
          {data.totals.includes_sample_data && <p className="mt-2 text-xs text-ink-3">{t("sampleNote")}</p>}
        </Section>
        <Section className="lg:col-start-1" title={t("recent")}>
          <Conversations calls={data.calls} />
        </Section>
      </div>

      <div className="mt-12 border-t border-line pt-4">
        <Button variant="quiet" size="sm" className="-ml-3" onClick={() => setConfirmReset(true)}>{t("reset")}</Button>
      </div>
      <ConfirmDialog open={confirmReset} danger title={t("resetTitle")} body={t("resetAsk")} confirmLabel={t("reset")}
        onClose={() => setConfirmReset(false)} onConfirm={() => run(api.reset, "resetDone")} />
    </>
  );
}
