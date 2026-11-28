// Screen language for the whole interface: English, Hindi or Tamil.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { strings, type Key } from "./strings";

export type { Key };
export type UiLang = "en" | "hi" | "ta";
export const UI_LANGUAGES: { code: UiLang; label: string; name: string }[] = [
  { code: "en", label: "EN", name: "English" },
  { code: "hi", label: "हि", name: "हिन्दी" },
  { code: "ta", label: "த", name: "தமிழ்" },
];
const COLUMN: Record<UiLang, 0 | 1 | 2> = { en: 0, hi: 1, ta: 2 };

export type Params = Record<string, string | number>;

export function translate(lang: UiLang, key: Key, params: Params = {}): string {
  return strings[key][COLUMN[lang]].replace(/\{(\w+)\}/g, (whole, name) =>
    name in params ? String(params[name]) : whole);
}

interface I18n {
  lang: UiLang;
  locale: string;
  setLang(lang: UiLang): void;
  t(key: Key, params?: Params): string;
}

const Context = createContext<I18n>(null!);

function stored(): UiLang {
  try {
    const value = localStorage.getItem("dawai-ui-lang");
    return value === "hi" || value === "ta" ? value : "en";
  } catch {
    return "en";
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<UiLang>(stored);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const value = useMemo<I18n>(() => ({
    lang,
    locale: `${lang}-IN`,
    setLang(next) {
      setLangState(next);
      try {
        localStorage.setItem("dawai-ui-lang", next);
      } catch {
        /* the preference is optional */
      }
    },
    t: (key, params) => translate(lang, key, params),
  }), [lang]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useI18n = () => useContext(Context);
