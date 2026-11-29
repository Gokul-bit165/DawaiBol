// Caregiver only: when the patient's phone rings, in which language and pace, and a preview of
// what each call will ask about. The safety rules are fixed and are not a setting.
import { CalendarClock, Phone, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { api } from "../../api/client";
import type { CareSettings, Slot, SpeechPace } from "../../api/types";
import { useToast } from "../../components/feedback";
import { BlisterStrip, useLanguages } from "../../components/medicine";
import {
  Button, buttonClass, CheckRow, dateTime, ErrorState, errorText, Field, inputClass, Notice,
  PageHeader, Section, Segmented, Skeleton, useLoad,
} from "../../components/ui";
import { useI18n } from "../../i18n";
import { SLOTS } from "../dashboard/summary";

const PACES: SpeechPace[] = ["slow", "normal", "fast"];

function SchedulePreview({ saved }: { saved: CareSettings }) {
  const { t, locale } = useI18n();
  const board = useLoad(api.dashboard);
  const preview = useLoad(api.schedule);
  // Reload the preview whenever saved times change.
  useEffect(() => {
    preview.refresh();
  }, [saved.morning_time, saved.night_time, saved.auto_call]);

  if (!board.data || !preview.data) {
    const failed = board.error ?? preview.error;
    return failed ? <ErrorState error={failed} onRetry={() => { board.refresh(); preview.refresh(); }} /> : <Skeleton rows={4} />;
  }
  const medications = board.data.prescription.medications;
  const next = preview.data.next_call;

  return (
    <Section title={t("schedulePreview")}
      action={<Link to="/prescription" className="text-sm font-semibold text-brand underline-offset-4 hover:underline">{t("editPrescription")}</Link>}>
      <p className="mb-4 text-ink-2">{t("previewHint")}</p>
      <p className="mb-5 flex items-start gap-2 font-semibold" role="status">
        <CalendarClock size={20} aria-hidden className="mt-0.5 shrink-0 text-brand" />
        {next ? t("nextCall", { slot: t(next.slot), when: dateTime(next.at, locale) }) : t("autoOff")}
      </p>
      <ol className="space-y-6">
        {SLOTS.map((slot: Slot) => {
          const due = medications.filter((m) => m[slot]);
          const time = preview.data!.slots.find((s) => s.slot === slot)?.time ?? "";
          return (
            <li key={slot}>
              <h3 className="mb-2 flex items-baseline gap-2 font-bold">
                {t(slot)} <span className="font-normal text-ink-3 tabular-nums">{time}</span>
              </h3>
              {due.length ? <BlisterStrip medications={due} /> : <p className="text-ink-2">{t("noMedsAtTime")}</p>}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}

export default function SettingsPage() {
  const { t } = useI18n();
  const toast = useToast();
  const languages = useLanguages();
  const loaded = useLoad(api.settings);
  const patient = useLoad(api.dashboard).data?.patient.name ?? "";
  const [form, setForm] = useState<CareSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<unknown>(null);

  useEffect(() => {
    if (loaded.data && !form) setForm(loaded.data);
  }, [loaded.data, form]);

  if (!form || !loaded.data) {
    return loaded.error ? <ErrorState error={loaded.error} onRetry={loaded.refresh} /> : <Skeleton rows={6} />;
  }
  const saved = loaded.data;
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const set = <K extends keyof CareSettings>(key: K, value: CareSettings[K]) => setForm({ ...form, [key]: value });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const result = await api.saveSettings(form);
      setForm(result);
      await loaded.refresh();
      setSaveError(null);
      toast(t("settingsSaved"));
    } catch (reason) {
      setSaveError(reason);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader title={t("settingsTitle")} subtitle={t("settingsSubtitle", { name: patient })}
        actions={
          <a href="/phone" target="_blank" rel="noreferrer" className={buttonClass("secondary")}>
            <Phone size={18} aria-hidden />
            {t("openPhone")}
          </a>
        } />

      <div className="grid items-start gap-x-10 gap-y-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <form onSubmit={submit} className="space-y-8" noValidate>
          <Section raised title={t("whenToCall")}>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("morningCall")}>
                <input type="time" required className={`${inputClass} tabular-nums`} value={form.morning_time}
                  onChange={(e) => set("morning_time", e.target.value)} />
              </Field>
              <Field label={t("nightCall")}>
                <input type="time" required className={`${inputClass} tabular-nums`} value={form.night_time}
                  onChange={(e) => set("night_time", e.target.value)} />
              </Field>
            </div>
            <div className="mt-3">
              <CheckRow label={t("autoCall")} checked={form.auto_call} onChange={(value) => set("auto_call", value)} />
            </div>
          </Section>

          <Section raised title={t("howItSounds")}>
            <div className="space-y-5">
              <Field label={t("patientLanguage")}>
                <select className={inputClass} value={form.language} onChange={(e) => set("language", e.target.value)}>
                  {(languages?.languages ?? [{ code: form.language, label: form.language }]).map((item) => (
                    <option key={item.code} value={item.code}>{item.label}</option>
                  ))}
                </select>
              </Field>
              <div>
                <p className="mb-1 text-sm font-semibold text-ink-2">{t("speechSpeed")}</p>
                <Segmented<SpeechPace> label={t("speechSpeed")} value={form.speech_rate}
                  onChange={(value) => set("speech_rate", value)}
                  options={PACES.map((value) => ({ value, label: t(`speed_${value}`) }))} />
              </div>
              <div>
                <p className="mb-1 text-sm font-semibold text-ink-2">{t("replies")}</p>
                <p className="flex items-start gap-2 rounded-md bg-ok-soft p-3 text-sm text-ink-2">
                  <ShieldCheck size={18} aria-hidden className="mt-0.5 shrink-0 text-ok" />
                  {t("repliesFixed")}
                </p>
              </div>
            </div>
          </Section>

          <div className="space-y-3">
            {saveError != null && <Notice tone="error">{errorText(t, saveError)}</Notice>}
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={!dirty || saving}>{t("saveSettings")}</Button>
              {dirty && <p className="text-sm text-warn">{t("unsaved")}</p>}
            </div>
          </div>
        </form>

        <SchedulePreview saved={saved} />
      </div>
    </>
  );
}
