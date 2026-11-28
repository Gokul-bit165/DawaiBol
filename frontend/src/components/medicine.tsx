// Medicines shown as tablets in a blister strip, using only confirmed data.
import { useEffect, useState, type ReactNode } from "react";
import { api } from "../api/client";
import type { LanguageList, Medication } from "../api/types";
import { useI18n } from "../i18n";

let cache: Promise<LanguageList> | null = null;

/** Configured patient languages (shared request; retried after a failure). */
export function useLanguages(): LanguageList | null {
  const [data, setData] = useState<LanguageList | null>(null);
  useEffect(() => {
    let alive = true;
    cache ??= api.languages().catch((error) => {
      cache = null;
      throw error;
    });
    cache.then((value) => alive && setData(value), () => {});
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

/** Medicine attribute words in the screen language, taken from the backend language files. */
export function useMedicineWords() {
  const { lang, t } = useI18n();
  const vocabulary = useLanguages()?.languages.find((x) => x.code.startsWith(lang))?.vocabulary;
  const word = (group: "food" | "purpose" | "colour", key: string, fallback: string) =>
    vocabulary?.[group][key] || fallback;
  return {
    colour: (key: string) => word("colour", key, key === "none" ? t("colourNone") : key),
    purpose: (key: string) => word("purpose", key, key === "other" ? t("purposeOther") : key),
    food: (key: string) => word("food", key, key === "any" ? t("foodAny") : key),
  };
}

export function frequency(med: Pick<Medication, "morning" | "night">, t: ReturnType<typeof useI18n>["t"]) {
  const times = [med.morning && t("morning"), med.night && t("night")].filter(Boolean).join(" + ");
  return times ? `${times} · ${t(med.morning && med.night ? "twiceDaily" : "onceDaily")}` : "";
}

const TABLET: Record<string, string> = {
  yellow: "#f0c02c", white: "#ffffff", pink: "#ec86ab", blue: "#5d8fd6",
  red: "#d4544f", green: "#57a76b", orange: "#ea8636",
};

export function Tablet({ colour, size = 36 }: { colour: string; size?: number }) {
  const fill = TABLET[colour];
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" aria-hidden className="shrink-0">
      <circle cx="18" cy="18" r="17" fill="#e7ecea" stroke="#c9d3ce" />
      <circle cx="18" cy="18" r="11.5" fill={fill ?? "none"} stroke={fill ? "rgb(0 0 0 / 0.22)" : "#8b9b94"}
        strokeDasharray={fill ? undefined : "3 3"} />
      {fill && <path d="M10 18h16" stroke="rgb(0 0 0 / 0.18)" strokeWidth="1.5" />}
    </svg>
  );
}

/** One row per tablet: what it looks like, what it is, and anything about its state. */
export function BlisterStrip({ medications, trailing, large = false }: {
  medications: Medication[];
  trailing?: (med: Medication) => ReactNode;
  large?: boolean;
}) {
  const { t } = useI18n();
  const words = useMedicineWords();
  return (
    <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
      {medications.map((med) => (
        <li key={med.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-3">
          <Tablet colour={med.colour} size={large ? 44 : 36} />
          <div className="min-w-0 flex-1 basis-40">
            <p className={`font-bold ${large ? "text-lg" : ""}`}>
              <span lang="en">{med.name}</span> <span className="font-normal text-ink-2" lang="en">{med.strength}</span>
            </p>
            <p className="text-sm text-ink-2">
              {words.colour(med.colour)} · {words.purpose(med.purpose)} · {words.food(med.food_relation)}
              {med.quantity !== "1" && ` · ${med.quantity} ${t("tablets")}`}
            </p>
          </div>
          {trailing?.(med)}
        </li>
      ))}
    </ul>
  );
}
