// Prescription verification. Nothing is saved until every row is checked and confirmed.
// An uploaded photo stays in this browser: it is only used for the on-screen preview.
import { Camera, FileText, Plus } from "lucide-react";
import { useEffect, useState, type ChangeEvent } from "react";
import { api } from "../../api/client";
import type { MedicationRow } from "../../api/types";
import { ConfirmDialog, useToast } from "../../components/feedback";
import { BlisterStrip, frequency, Tablet, useMedicineWords } from "../../components/medicine";
import {
  Button, buttonClass, CheckRow, dateTime, EmptyState, ErrorState, errorText, Field, inputClass,
  Notice, PageHeader, Section, Skeleton, useLoad,
} from "../../components/ui";
import { useI18n, type Key } from "../../i18n";

const MAX_BYTES = 5 * 1024 * 1024;
const LOW_CONFIDENCE = 0.7;

// Every field starts empty: the app never suggests a medicine, dose or timing.
const blank = (): MedicationRow => ({
  name: "", strength: "", quantity: "", purpose: "", colour: "", food_relation: "",
  morning: false, night: false, row_confirmed: false,
});

const CHOICES = {
  quantity: ["1/2", "1", "1.5", "2", "3", "4"],
  purpose: ["sugar", "bp", "cholesterol", "other"],
  colour: ["yellow", "white", "pink", "blue", "red", "green", "orange", "none"],
  food_relation: ["before", "after", "any"],
};

const complete = (row: MedicationRow) =>
  Boolean(row.name.trim() && row.strength.trim() && row.quantity && row.purpose &&
    row.colour && row.food_relation && (row.morning || row.night));

const touched = (row: MedicationRow) =>
  Boolean(row.name || row.strength || row.quantity || row.purpose || row.colour ||
    row.food_relation || row.morning || row.night);

type Draft = { source: "sample_extraction" | "manual"; image: string; rows: MedicationRow[] };
type Ask = { kind: "save" } | { kind: "discard" } | { kind: "remove"; index: number } | null;

function Steps({ current }: { current: 1 | 2 | 3 }) {
  const { t } = useI18n();
  const steps: Key[] = ["stepPhoto", "stepCheck", "stepConfirm"];
  return (
    <ol className="flex flex-wrap gap-x-6 gap-y-2">
      {steps.map((key, i) => {
        const state = i + 1 < current ? "done" : i + 1 === current ? "now" : "next";
        return (
          <li key={key} aria-current={state === "now" ? "step" : undefined}
            className={`flex items-center gap-2 font-semibold ${state === "next" ? "text-ink-3" : "text-ink"}`}>
            <span className={`flex size-7 items-center justify-center rounded-full text-sm ${
              state === "next" ? "bg-sunken" : "bg-brand text-white"}`}>{i + 1}</span>
            {t(key)}
          </li>
        );
      })}
    </ol>
  );
}

export default function PrescriptionPage() {
  const { t, locale } = useI18n();
  const words = useMedicineWords();
  const toast = useToast();
  const current = useLoad(api.dashboard);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [badFile, setBadFile] = useState(false);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState<"sample" | "save" | null>(null);
  const [ask, setAsk] = useState<Ask>(null);

  useEffect(() => {
    const image = draft?.image;
    return () => {
      if (image?.startsWith("blob:")) URL.revokeObjectURL(image);
    };
  }, [draft?.image]);

  const reset = () => {
    setError(null);
    setBadFile(false);
    setSaved(false);
  };

  const loadSample = async () => {
    reset();
    setBusy("sample");
    try {
      const sample = await api.sampleExtraction();
      setDraft({
        source: "sample_extraction",
        image: "/sample-prescription.svg",
        rows: sample.medications.map((m) => ({ ...m, row_confirmed: false })),
      });
    } catch (reason) {
      setError(reason);
    }
    setBusy(null);
  };

  const upload = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    reset();
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > MAX_BYTES) {
      setBadFile(true);
      return;
    }
    setDraft({ source: "manual", image: URL.createObjectURL(file), rows: [blank()] });
  };

  // Any edit clears that row's check.
  const edit = (index: number, change: Partial<MedicationRow>) =>
    setDraft((d) => d && {
      ...d,
      rows: d.rows.map((row, i) => (i === index ? { ...row, row_confirmed: false, ...change } : row)),
    });
  const remove = (index: number) =>
    setDraft((d) => d && { ...d, rows: d.rows.filter((_, i) => i !== index) });

  const checkedRows = draft?.rows.filter((r) => complete(r) && r.row_confirmed).length ?? 0;
  const ready = Boolean(draft?.rows.length && checkedRows === draft.rows.length);

  const save = async () => {
    if (!draft || !ready) return;
    setBusy("save");
    try {
      await api.confirmPrescription(draft.source, draft.rows);
      setDraft(null);
      setSaved(true);
      setError(null);
      toast(t("saved"));
      await current.refresh();
    } catch (reason) {
      setError(reason);
    }
    setBusy(null);
  };

  const optionLabel = (field: keyof typeof CHOICES, value: string) =>
    field === "purpose" ? words.purpose(value) : field === "colour" ? words.colour(value)
      : field === "food_relation" ? words.food(value) : value;

  const select = (row: MedicationRow, index: number, field: keyof typeof CHOICES, label: string) => (
    <Field label={label}>
      <select name={field} className={inputClass} value={row[field]} onChange={(e) => edit(index, { [field]: e.target.value })}>
        <option value="" disabled>{t("choose")}</option>
        {CHOICES[field].map((value) => <option key={value} value={value}>{optionLabel(field, value)}</option>)}
      </select>
    </Field>
  );

  const rx = current.data?.prescription;
  const rxKey: Key = rx?.source === "seed" ? "rxSeed" : rx?.source === "manual" ? "rxManual" : "rxSample";

  return (
    <>
      <PageHeader title={t("prescription")} subtitle={t("saveHint")} />
      <div className="space-y-4">
        {error != null && <Notice tone="error">{errorText(t, error)}</Notice>}
        {badFile && <Notice tone="error">{t("badFile")}</Notice>}
        {saved && <Notice tone="ok">{t("saved")}</Notice>}
      </div>

      {!draft && (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Section title={t("currentRx")}>
            {current.error && <ErrorState error={current.error} onRetry={current.refresh} />}
            {!current.data && !current.error && <Skeleton rows={4} />}
            {rx && (
              <>
                <div className="mb-3">
                  <Notice tone={rx.source === "seed" ? "warn" : "ok"}>
                    {t(rxKey, { date: dateTime(rx.confirmed_at, locale) })}
                  </Notice>
                </div>
                <BlisterStrip medications={rx.medications}
                  trailing={(med) => <span className="text-sm font-semibold text-ink-2">{frequency(med, t)}</span>} />
              </>
            )}
          </Section>

          <Section raised title={t("addRx")}>
            <p className="mb-4 text-ink-2">{t("addRxHint")}</p>
            <div className="flex flex-col gap-3">
              <Button size="lg" disabled={busy === "sample"} icon={<FileText size={20} aria-hidden />} onClick={loadSample}>
                {t("useSample")}
              </Button>
              <label className={`${buttonClass("secondary", "lg")} cursor-pointer focus-within:outline-3 focus-within:outline-brand`}>
                <Camera size={20} aria-hidden />
                {t("uploadPhoto")}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={upload} />
              </label>
            </div>
          </Section>
        </div>
      )}

      {draft && (
        <div className="mt-4 space-y-6">
          <Steps current={ready ? 3 : 2} />
          <Notice tone="warn">{t(draft.source === "manual" ? "manualEntry" : "simulatedExtraction")}</Notice>

          <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
            <figure className="lg:sticky lg:top-6">
              <img src={draft.image} alt={t("preview")} className="max-h-[75vh] w-full rounded-lg border border-line bg-surface object-contain shadow-raised" />
              <figcaption className="mt-2 text-sm text-ink-3">{t("preview")}</figcaption>
            </figure>

            <div className="min-w-0 space-y-4">
              {!draft.rows.length && <EmptyState>{t("noRows")}</EmptyState>}
              {draft.rows.map((row, index) => {
                const doubtful = row.confidence !== undefined && row.confidence < LOW_CONFIDENCE;
                const done = row.row_confirmed && complete(row);
                return (
                  <fieldset key={index} className={`min-w-0 animate-enter rounded-lg border-2 bg-surface p-4 transition-colors ${
                    done ? "border-brand" : doubtful ? "border-warn" : "border-line"}`}>
                    <legend className="sr-only">{`${t("medicine")} ${index + 1}`}</legend>
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <Tablet colour={row.colour} />
                      <p className="mr-auto font-bold">#{index + 1} <span lang="en">{row.name}</span></p>
                      <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${done ? "bg-ok-soft text-ok" : "bg-info-soft text-info"}`}>
                        {t(done ? "checkedState" : draft.source === "manual" ? "entered" : "extracted")}
                      </span>
                      {doubtful && !done && <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-sm font-semibold text-warn">{t("lowConfidence")}</span>}
                    </div>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      <Field label={t("medicine")}>
                        <input name="name" lang="en" className={inputClass} value={row.name} maxLength={60} onChange={(e) => edit(index, { name: e.target.value })} />
                      </Field>
                      <Field label={t("strength")}>
                        <input name="strength" lang="en" className={inputClass} value={row.strength} maxLength={30} onChange={(e) => edit(index, { strength: e.target.value })} />
                      </Field>
                      {select(row, index, "quantity", t("quantity"))}
                      {select(row, index, "purpose", t("purpose"))}
                      {select(row, index, "colour", t("colour"))}
                      {select(row, index, "food_relation", t("food"))}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-x-6">
                      <span className="text-sm font-semibold text-ink-2">{t("timing")}</span>
                      {(["morning", "night"] as const).map((slot) => (
                        <CheckRow key={slot} label={t(slot)} checked={row[slot]} onChange={(value) => edit(index, { [slot]: value })} />
                      ))}
                      <span className="text-sm text-ink-3">{frequency(row, t)}</span>
                    </div>
                    <div className={`mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md px-3 py-1 ${done ? "bg-ok-soft" : "bg-sunken"}`}>
                      <div>
                        <CheckRow label={<strong>{t("checked")}</strong>} checked={row.row_confirmed} disabled={!complete(row)} onChange={(value) => edit(index, { row_confirmed: value })} />
                        {!complete(row) && <p className="pb-2 text-sm text-ink-3">{t("fillFirst")}</p>}
                      </div>
                      <Button variant="quiet" size="sm" className="text-danger!" onClick={() => (touched(row) ? setAsk({ kind: "remove", index }) : remove(index))}>
                        {t("remove")}
                      </Button>
                    </div>
                  </fieldset>
                );
              })}

              <Button variant="secondary" disabled={draft.rows.length >= 20} icon={<Plus size={18} aria-hidden />}
                onClick={() => setDraft({ ...draft, rows: [...draft.rows, blank()] })}>
                {t("addRow")}
              </Button>

              <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-surface p-3 shadow-overlay lg:bottom-4">
                <div className="mr-auto min-w-40">
                  <p className="font-bold" role="status">{t("checkedCount", { done: checkedRows, total: draft.rows.length })}</p>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-sunken" aria-hidden>
                    <div className="h-full bg-brand transition-[width] duration-300" style={{ width: `${draft.rows.length ? (100 * checkedRows) / draft.rows.length : 0}%` }} />
                  </div>
                </div>
                <Button variant="secondary" onClick={() => setAsk({ kind: "discard" })}>{t("discard")}</Button>
                <Button disabled={!ready || busy === "save"} onClick={() => setAsk({ kind: "save" })}>{t("save")}</Button>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={ask !== null}
        danger={ask?.kind !== "save"}
        title={t(ask?.kind === "discard" ? "discardTitle" : ask?.kind === "remove" ? "removeTitle" : "confirmTitle")}
        body={ask?.kind === "save" ? (
          <>
            <p>{t("confirmAsk")}</p>
            <ul className="mt-3 space-y-1 text-ink">
              {draft?.rows.map((row, i) => (
                <li key={i}><strong lang="en">{row.name} {row.strength}</strong> × {row.quantity} · {frequency(row, t)} · {words.food(row.food_relation)}</li>
              ))}
            </ul>
          </>
        ) : ask?.kind === "discard" ? t("discardAsk") : undefined}
        confirmLabel={t(ask?.kind === "discard" ? "discard" : ask?.kind === "remove" ? "remove" : "save")}
        onClose={() => setAsk(null)}
        onConfirm={() => {
          if (ask?.kind === "save") save();
          else if (ask?.kind === "discard") {
            setDraft(null);
            reset();
          } else if (ask?.kind === "remove") remove(ask.index);
        }}
      />
    </>
  );
}
