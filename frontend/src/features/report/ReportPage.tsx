// One-page weekly record for the doctor and caregiver. Every number comes from the API.
import { Printer } from "lucide-react";
import { api } from "../../api/client";
import { MedicineBreakdown, TrendChart } from "../../components/charts";
import { frequency, useMedicineWords } from "../../components/medicine";
import {
  Button, dateTime, dayLabel, ErrorState, PageHeader, Skeleton, useLoad,
} from "../../components/ui";
import { useI18n } from "../../i18n";
import { alertText } from "../../i18n/server";

const MAX_LINES = 8; // keeps the printed report short

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="break-inside-avoid">
      <h2 className="mb-2 text-lg font-bold print:mb-1 print:text-[12px]">{title}</h2>
      {children}
    </section>
  );
}

export default function ReportPage() {
  const { t, locale } = useI18n();
  const words = useMedicineWords();
  const { data, error, refresh } = useLoad(api.weekly);

  if (!data) {
    return error ? <ErrorState error={error} onRetry={refresh} /> : <Skeleton rows={6} />;
  }
  const { totals, patient } = data;

  const spoken = (items: { created_at: string; text: string }[], translate = false) =>
    items.length ? (
      <ul className="space-y-1">
        {items.slice(-MAX_LINES).map((item, i) => (
          <li key={i} className="break-words">
            <span className="text-ink-3">{dateTime(item.created_at, locale)}: </span>
            <strong>{translate ? alertText(t, item.text) : `“${item.text}”`}</strong>
          </li>
        ))}
        {items.length > MAX_LINES && <li className="text-ink-3">{t("earlier", { count: items.length - MAX_LINES })}</li>}
      </ul>
    ) : <p className="text-ink-2">{t("none")}</p>;

  const gaps = Object.entries(
    data.missed.reduce<Record<string, { label: string; names: string[] }>>((groups, dose) => {
      const key = `${dose.date}|${dose.slot}|${dose.status}`;
      groups[key] ??= { label: `${dayLabel(dose.date, locale)} · ${t(dose.slot)} · ${t(dose.status)}`, names: [] };
      groups[key].names.push(`${dose.name} ${dose.strength}`);
      return groups;
    }, {}));

  const stats = [
    { label: t("adherence"), value: totals.adherence_percent === null ? "–" : `${totals.adherence_percent}%` },
    { label: t("taken"), value: totals.taken },
    { label: t("missed"), value: totals.missed },
    { label: t("unconfirmed"), value: totals.unclear + totals.no_answer },
    { label: t("urgentCount"), value: data.complaints.length, alarm: data.complaints.length > 0 },
  ];

  return (
    <>
      <PageHeader
        title={t("reportTitle")}
        subtitle={<><span lang="en">{patient.name}</span>, {patient.age} · <span lang="en">{patient.village}</span> · {dayLabel(data.start, locale)} – {dayLabel(data.end, locale)}</>}
        actions={<Button className="no-print" icon={<Printer size={18} aria-hidden />} onClick={() => window.print()}>{t("print")}</Button>}
      />

      <article className="space-y-8 rounded-lg border border-line bg-surface p-5 shadow-raised sm:p-8 print:space-y-3 print:border-0 print:p-0 print:shadow-none">
        <div>
          <p className="text-xl font-semibold print:text-[13px]">
            {totals.scheduled
              ? t("summaryLine", { name: patient.name, taken: totals.taken, total: totals.scheduled })
              : t("summaryNothing")}{" "}
            {data.complaints.length
              ? <span className="text-danger">{t("summaryUrgent", { count: data.complaints.length })}</span>
              : t("summaryNoUrgent")}
          </p>
          {totals.includes_sample_data && <p className="mt-1 text-sm font-semibold text-warn">{t("sampleNote")}</p>}
        </div>

        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-line bg-line sm:grid-cols-5 print:grid-cols-5">
          {stats.map((stat) => (
            <div key={stat.label} className={`p-3 last:max-sm:col-span-2 print:p-1.5 ${stat.alarm ? "bg-danger-soft text-danger" : "bg-surface"}`}>
              <dt className="text-sm text-ink-3">{stat.label}</dt>
              <dd className="text-2xl font-bold tabular-nums print:text-[16px]">{stat.value}</dd>
            </div>
          ))}
        </dl>

        <Block title={t("complaints")}>{spoken(data.complaints)}</Block>
        {data.dose_concerns.length > 0 && <Block title={t("concerns")}>{spoken(data.dose_concerns, true)}</Block>}

        <div className="grid gap-8 print:grid-cols-2 print:gap-4 lg:grid-cols-2">
          <Block title={t("byDay")}><TrendChart days={data.days} compact /></Block>
          <Block title={t("missedByDate")}>
            {gaps.length ? (
              <ul className="space-y-1.5">
                {gaps.map(([key, group]) => (
                  <li key={key}>
                    <p className="font-semibold">{group.label}</p>
                    <p className="text-sm text-ink-2" lang="en">{group.names.join(", ")}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="text-ink-2">{t("none")}</p>}
          </Block>
        </div>

        <Block title={t("byMedicine")}><MedicineBreakdown rows={data.by_medicine} /></Block>
        <Block title={t("questions")}>{spoken(data.questions)}</Block>

        <Block title={t("medicines")}>
          <ul className="grid gap-x-6 sm:grid-cols-2 print:grid-cols-2">
            {data.medications.map((m) => (
              <li key={m.id}>
                <strong lang="en">{m.name} {m.strength}</strong> × {m.quantity} · {frequency(m, t)} · {words.food(m.food_relation)}
              </li>
            ))}
          </ul>
        </Block>

        <footer className="border-t border-line pt-3 text-sm text-ink-3">{t("notAdvice")}</footer>
      </article>
    </>
  );
}
