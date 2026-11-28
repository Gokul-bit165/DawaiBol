// Pure summaries of dashboard data.
import type { Dose, Slot } from "../../api/types";

export const SLOTS: Slot[] = ["morning", "night"];

export function todayCounts(doses: Dose[]) {
  return { taken: doses.filter((d) => d.status === "taken").length, total: doses.length };
}

/** `time` is "HH:MM" in India. A past slot with no answer is "waiting", not "next". */
export function nextDose(doses: Dose[], schedule: Record<Slot, string>, time: string) {
  const pending = SLOTS.filter((slot) => doses.some((d) => d.slot === slot && d.status === "pending"));
  const waiting = pending.find((slot) => schedule[slot] <= time) ?? null;
  const upcoming = pending.find((slot) => schedule[slot] > time);
  return {
    waiting,
    next: upcoming
      ? { slot: upcoming, tomorrow: false }
      : { slot: "morning" as Slot, tomorrow: true },
  };
}

export const indiaTime = (now = new Date()) =>
  new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" })
    .format(now);
