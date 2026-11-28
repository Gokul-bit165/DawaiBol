import { describe, expect, it } from "vitest";
import classifier from "../../../backend/app/domain/classifier.py?raw";
import { nextDose, todayCounts } from "../features/dashboard/summary";
import { translate } from ".";
import { alertText, REASONS } from "./server";
import { strings, type Key } from "./strings";

const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort().join();

describe("interface strings", () => {
  it("has English, Hindi and Tamil for every key, with the same placeholders", () => {
    for (const [key, values] of Object.entries(strings)) {
      expect(values, key).toHaveLength(3);
      for (const value of values) {
        expect(value.trim(), key).not.toBe("");
        expect(placeholders(value), key).toBe(placeholders(values[0]));
      }
    }
  });

  it("writes Hindi in Devanagari and Tamil in Tamil script", () => {
    for (const [key, [, hindi, tamil]] of Object.entries(strings)) {
      expect(hindi, key).toMatch(/\p{Script=Devanagari}/u);
      expect(tamil, key).toMatch(/\p{Script=Tamil}/u);
    }
  });

  it("fills parameters", () => {
    expect(translate("en", "checkedCount", { done: 2, total: 4 })).toBe("2 of 4 checked");
  });

  it("translates every reason the classifier can give", () => {
    const reasons = [...classifier.matchAll(/(?:result\([^\n]*?|reason=)"([A-Z'][^"]+)"/g)].map((m) => m[1]);
    const extra = ["Tablet count does not match the schedule", "Possible extra dose",
      "Said the dose was taken", "Answered yes"];
    for (const reason of [...reasons, ...extra]) expect(REASONS, reason).toHaveProperty([reason]);
    expect(reasons.length).toBeGreaterThan(12);
  });

  it("translates system alerts but never the patient's own words", () => {
    const t = (key: Key) => translate("ta", key);
    expect(alertText(t, "No answer after 3 calls")).toBe(strings.alert_three_calls[2]);
    expect(alertText(t, "Tablet count unclear: do goli le li"))
      .toBe(`${strings.alert_count[2]}: “do goli le li”`);
    expect(alertText(t, "chakkar aa raha hai")).toBe("“chakkar aa raha hai”");
  });
});

describe("dashboard summaries", () => {
  const dose = (slot: "morning" | "night", status: "pending" | "taken") =>
    ({ slot, status, date: "2026-11-28", urgent: false, source: "live" as const, name: "A", strength: "1" });
  const schedule = { morning: "08:00", night: "20:00" };

  it("counts only taken doses as confirmed", () => {
    expect(todayCounts([dose("morning", "taken"), dose("night", "pending")])).toEqual({ taken: 1, total: 2 });
  });

  it("separates an unanswered past dose from the next one", () => {
    const doses = [dose("morning", "pending"), dose("night", "pending")];
    expect(nextDose(doses, schedule, "12:00")).toEqual({ waiting: "morning", next: { slot: "night", tomorrow: false } });
    expect(nextDose(doses, schedule, "07:00")).toEqual({ waiting: null, next: { slot: "morning", tomorrow: false } });
    expect(nextDose([dose("morning", "taken")], schedule, "21:00"))
      .toEqual({ waiting: null, next: { slot: "morning", tomorrow: true } });
  });
});
