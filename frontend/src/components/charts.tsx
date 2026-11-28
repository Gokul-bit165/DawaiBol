// Small HTML charts drawn from API totals. Every value is also printed or in a table.
import { useState } from "react";
import type { Totals } from "../api/types";
import { useI18n } from "../i18n";
import { dayLabel } from "./ui";

type Day = Totals & { date: string };

const unconfirmed = (row: Totals) => row.unclear + row.no_answer;

/** Share of due doses confirmed taken, one bar per day, on a fixed 0-100% scale. */
export function TrendChart({ days, compact = false }: { days: Day[]; compact?: boolean }) {
  const { t, locale } = useI18n();
  const [table, setTable] = useState(false);
  const label = (day: Day) => t("confirmedOf", { taken: day.taken, total: day.scheduled });

  return (
    <div>
      <div className={`flex items-stretch gap-2 ${compact ? "h-28" : "h-36"}`}>
        {days.map((day) => (
          <div key={day.date} tabIndex={0} className="group relative flex min-w-0 flex-1 flex-col items-center rounded-sm"
            aria-label={`${dayLabel(day.date, locale)}: ${label(day)}`}>
            <span className="text-xs font-semibold text-ink-2 tabular-nums">
              {day.adherence_percent === null ? "–" : `${day.adherence_percent}%`}
            </span>
            <div className="flex w-full max-w-9 flex-1 items-end border-b border-line-strong">
              <div className="w-full origin-bottom animate-grow rounded-t-[4px] bg-chart-taken transition-[height] duration-500"
                style={{ height: `${day.adherence_percent ?? 0}%` }} />
            </div>
            <span className="mt-1 w-full truncate text-center text-xs text-ink-3">
              <span className="sm:hidden">{dayLabel(day.date, locale, { weekday: "narrow" })}</span>
              <span className="hidden sm:inline">{dayLabel(day.date, locale, { weekday: "short" })}</span>
            </span>
            <span role="tooltip" className="pointer-events-none absolute -top-9 z-10 hidden rounded-sm bg-ink px-2 py-1 text-xs whitespace-nowrap text-white group-hover:block group-focus:block">
              {dayLabel(day.date, locale)} · {label(day)}
            </span>
          </div>
        ))}
      </div>
      <button type="button" aria-expanded={table} className="no-print mt-2 text-sm font-semibold text-brand underline-offset-4 hover:underline" onClick={() => setTable(!table)}>
        {t(table ? "hideTable" : "showTable")}
      </button>
      {table && (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm tabular-nums">
            <thead className="text-ink-3">
              <tr>
                {[t("date"), t("due"), t("taken"), t("missed"), t("unconfirmed")].map((h) => (
                  <th key={h} className="py-1 pr-3 font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {days.map((day) => (
                <tr key={day.date} className="border-t border-line">
                  <td className="py-1 pr-3 whitespace-nowrap">{dayLabel(day.date, locale)}</td>
                  <td>{day.scheduled}</td>
                  <td>{day.taken}</td>
                  <td>{day.missed}</td>
                  <td>{unconfirmed(day)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/** Each medicine's due doses split into taken, missed, unconfirmed and still awaited. */
export function MedicineBreakdown({ rows }: { rows: (Totals & { name: string; strength: string })[] }) {
  const { t } = useI18n();
  const parts = [
    { key: "taken" as const, fill: "bg-chart-taken", value: (r: Totals) => r.taken },
    { key: "missed" as const, fill: "bg-chart-missed", value: (r: Totals) => r.missed },
    { key: "unconfirmed" as const, fill: "bg-chart-unconfirmed", value: unconfirmed },
    { key: "pending" as const, fill: "bg-sunken", value: (r: Totals) => r.pending },
  ];
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink-2">
        {parts.map((part) => (
          <li key={part.key} className="flex items-center gap-1.5">
            <span className={`size-3 rounded-[3px] border border-line-strong ${part.fill}`} aria-hidden />
            {t(part.key)}
          </li>
        ))}
      </ul>
      {rows.map((row) => (
        <div key={`${row.name} ${row.strength}`} className="grid items-center gap-x-3 gap-y-1 sm:grid-cols-[11rem_minmax(0,1fr)_11rem]">
          <p className="font-semibold" lang="en">{row.name} <span className="font-normal text-ink-2">{row.strength}</span></p>
          <div className="flex h-3 gap-0.5" aria-hidden>
            {parts.map((part) => part.value(row) > 0 && (
              <div key={part.key} className={`rounded-[3px] ${part.fill}`} style={{ flexGrow: part.value(row), flexBasis: 0 }} />
            ))}
          </div>
          <p className="text-sm text-ink-2 tabular-nums">
            {t("confirmedOf", { taken: row.taken, total: row.scheduled })}
            <span className="sr-only">
              {parts.map((part) => `, ${t(part.key)} ${part.value(row)}`).join("")}
            </span>
          </p>
        </div>
      ))}
    </div>
  );
}
