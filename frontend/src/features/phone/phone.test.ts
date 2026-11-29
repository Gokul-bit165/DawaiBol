import { describe, expect, it } from "vitest";
import { demoSlot } from "./PhonePage";

const times = { morning_time: "08:00", night_time: "20:00" };

describe("demo call slot", () => {
  it("uses the dose nearer in the day", () => {
    expect(demoSlot("07:00", times)).toBe("morning");
    expect(demoSlot("13:59", times)).toBe("morning");
    expect(demoSlot("14:00", times)).toBe("night");
    expect(demoSlot("23:30", times)).toBe("night");
  });

  it("follows the caregiver's saved times", () => {
    expect(demoSlot("12:00", { morning_time: "06:00", night_time: "16:00" })).toBe("night");
  });

  it("uses the slot a link asks for, and ignores anything else", () => {
    expect(demoSlot("07:00", times, "night")).toBe("night");
    expect(demoSlot("21:00", times, "morning")).toBe("morning");
    expect(demoSlot("21:00", times, "noon")).toBe("night");
  });
});
