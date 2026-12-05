import { describe, expect, it } from "vitest";
import { DISPLAY_TIME_ZONE, formatDate, formatDateTime, fromDisplayDateTimeInput, toDisplayCalendarDate, toDisplayDateTimeInput } from "@/core/time/display-time";

// The test run forces the machine time zone to America/Los_Angeles (see
// vitest.config.mts): any accidental use of local time gives a different day.
const LATE_EVENING_UTC = new Date("2026-11-18T21:30:00.000Z");

describe("display time", () => {
  it("uses the Djibouti time zone", () => {
    expect(DISPLAY_TIME_ZONE).toBe("Africa/Djibouti");
  });

  it("gives the calendar day in Djibouti, three hours ahead of UTC", () => {
    expect(toDisplayCalendarDate(LATE_EVENING_UTC)).toBe("2026-11-19");
    expect(toDisplayCalendarDate(new Date("2026-11-18T20:59:59.999Z"))).toBe("2026-11-18");
  });

  it("formats a date in French for Djibouti", () => {
    expect(formatDate(LATE_EVENING_UTC, "fr")).toBe("19 novembre 2026");
  });

  it("formats a date in English for Djibouti", () => {
    expect(formatDate(LATE_EVENING_UTC, "en")).toBe("November 19, 2026");
  });

  it("formats date and time with the Djibouti clock", () => {
    const text = formatDateTime(LATE_EVENING_UTC, "fr");

    expect(text).toContain("19 novembre 2026");
    expect(text).toContain("00:30");
  });

  it("reads and writes date-and-time fields in Djibouti time", () => {
    expect(toDisplayDateTimeInput(new Date("2026-12-05T21:45:00Z"))).toBe("2026-12-06T00:45");
    expect(fromDisplayDateTimeInput("2026-12-06T00:45")?.toISOString()).toBe("2026-12-05T21:45:00.000Z");
    expect(fromDisplayDateTimeInput("")).toBeNull();
    expect(Number.isNaN(fromDisplayDateTimeInput("06/12/2026")?.getTime())).toBe(true);
  });
});
