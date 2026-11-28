// What was said in a call. Spoken lines stay in the patient's language.
import type { Dashboard } from "../api/types";
import { useI18n } from "../i18n";

type Line = Dashboard["calls"][number]["transcript"][number];

export function Transcript({ lines, language }: { lines: Line[]; language: string }) {
  const { t } = useI18n();
  return (
    <ol className="space-y-2">
      {lines.map((line, i) => {
        const patient = line.speaker === "patient";
        return (
          <li key={i} className={`flex ${patient ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[88%] min-w-0 rounded-lg px-3 py-2 break-words ${patient ? "bg-brand-soft" : "bg-sunken"}`}>
              <p className="text-xs font-bold text-ink-3">
                {t(patient ? "patient" : "system")}
                {patient && line.input_source && ` · ${t(line.input_source === "typed" ? "typed" : "spoken")}`}
              </p>
              <p lang={language}>{line.text || <em lang="en">({t("silence")})</em>}</p>
              {!patient && line.romanized && line.romanized !== line.text && (
                <p className="text-sm text-ink-3" lang="en">{line.romanized}</p>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
