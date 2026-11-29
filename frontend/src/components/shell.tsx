// App frame: sidebar on wide screens, top bar and bottom tabs on phones.
import { ClipboardList, ExternalLink, FileText, FlaskConical, Home, Phone, SlidersHorizontal } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { UI_LANGUAGES, useI18n, type Key } from "../i18n";
import { Segmented } from "./ui";

export const NAV: { path: string; key: Key; Icon: typeof Home }[] = [
  { path: "/", key: "dashboard", Icon: Home },
  { path: "/settings", key: "callSettings", Icon: SlidersHorizontal },
  { path: "/prescription", key: "prescription", Icon: FileText },
  { path: "/report", key: "report", Icon: ClipboardList },
  { path: "/testlab", key: "testlab", Icon: FlaskConical },
];

function Brand() {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-3">
      <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden className="shrink-0">
        <rect width="36" height="36" rx="10" fill="#12684a" />
        <rect x="7" y="14" width="14" height="8" rx="4" fill="#fff" transform="rotate(-38 14 18)" />
        <path d="M23 13a7 7 0 0 1 0 10M27 10a12 12 0 0 1 0 16" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <div className="min-w-0">
        <p className="text-lg leading-tight font-bold" lang="en">Dawai Bol</p>
        <p className="hidden text-xs text-ink-3 lg:block">{t("tagline")}</p>
      </div>
    </div>
  );
}

function LanguageSwitch() {
  const { lang, setLang, t } = useI18n();
  return (
    <Segmented label={t("screenLanguage")} value={lang} onChange={setLang}
      options={UI_LANGUAGES.map((x) => ({ value: x.code, name: x.name, label: <span lang={x.code}>{x.label}</span> }))} />
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const { pathname } = useLocation();

  useEffect(() => {
    const page = NAV.find((item) => item.path === pathname);
    document.title = page ? `${t(page.key)} · Dawai Bol` : "Dawai Bol";
    window.scrollTo(0, 0);
  }, [pathname, t]);

  return (
    <div className="lg:grid lg:min-h-screen lg:grid-cols-[17rem_minmax(0,1fr)] lg:bg-[linear-gradient(to_right,var(--color-surface)_calc(17rem-1px),var(--color-line)_calc(17rem-1px),var(--color-line)_17rem,var(--color-canvas)_17rem)] print:block print:bg-none">
      <a href="#content" className="sr-only z-50 rounded-md bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3">
        {t("skip")}
      </a>

      <aside className="no-print sticky top-0 hidden h-screen flex-col gap-8 border-r border-line bg-surface p-5 lg:flex">
        <Brand />
        <nav aria-label={t("mainNav")} className="flex flex-col gap-1">
          {NAV.map(({ path, key, Icon }) => (
            <NavLink key={path} to={path} end className={({ isActive }) =>
              `flex min-h-12 items-center gap-3 rounded-md px-3 font-semibold transition-colors ${
                isActive ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-sunken hover:text-ink"}`}>
              <Icon size={20} aria-hidden />
              {t(key)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          <a href="/phone" target="_blank" rel="noreferrer"
            className="flex min-h-12 items-center gap-3 rounded-md border border-line-strong px-3 font-semibold text-ink-2 hover:bg-sunken hover:text-ink">
            <Phone size={20} aria-hidden />
            {t("openPhone")}
            <ExternalLink size={16} aria-hidden className="ml-auto" />
          </a>
          <p className="text-xs text-ink-3">{t("demoData")}</p>
          <LanguageSwitch />
        </div>
      </aside>

      <header className="no-print flex items-center justify-between gap-3 border-b border-line bg-surface px-4 py-3 lg:hidden">
        <Brand />
        <div className="w-36 shrink-0">
          <LanguageSwitch />
        </div>
      </header>

      <main id="content" tabIndex={-1} className="min-w-0 px-4 pt-6 pb-28 outline-none sm:px-8 lg:py-10 print:p-0">
        <div key={pathname} className="mx-auto max-w-6xl animate-enter">
          {children}
        </div>
        <p className="no-print mx-auto mt-10 max-w-6xl text-xs text-ink-3 lg:hidden">{t("demoData")}</p>
      </main>

      <nav aria-label={t("mainNav")} className="no-print fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface pb-[env(safe-area-inset-bottom,0px)] lg:hidden">
        {NAV.map(({ path, key, Icon }) => (
          <NavLink key={path} to={path} end className={({ isActive }) =>
            `flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-0.5 text-center text-[0.6875rem] leading-tight font-semibold ${
              isActive ? "text-brand" : "text-ink-3"}`}>
            <Icon size={22} aria-hidden />
            <span className="max-w-full break-words">{t(key)}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
