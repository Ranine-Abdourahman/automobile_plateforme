import { describe, expect, it } from "vitest";
import { ValidationError } from "@/core/errors/app-error";
import { parsePeriod } from "@/modules/reports";

/** Periods of the reports (lot 22): calendar days of Djibouti (UTC+3), half-open intervals. */
describe("report periods", () => {
  it("reads a day as the 24 hours of that day in Djibouti", () => {
    const period = parsePeriod({ kind: "day", day: "2026-12-09" });

    expect(period.from.toISOString()).toBe("2026-12-08T21:00:00.000Z");
    expect(period.to.toISOString()).toBe("2026-12-09T21:00:00.000Z");
    expect(period).toMatchObject({ firstDay: "2026-12-09", lastDay: "2026-12-09", granularity: "day" });
    expect(period.buckets).toHaveLength(1);
  });

  it("includes both ends of an interval and groups by day up to 31 days, by month beyond", () => {
    const short = parsePeriod({ kind: "range", from: "2026-11-25", to: "2026-12-05" });
    expect(short.buckets.map((bucket) => bucket.key)).toHaveLength(11);
    expect(short.to.toISOString()).toBe("2026-12-05T21:00:00.000Z");

    const long = parsePeriod({ kind: "range", from: "2026-11-20", to: "2027-01-10" });
    expect(long.granularity).toBe("month");
    expect(long.buckets.map((bucket) => bucket.key)).toEqual(["2026-11", "2026-12", "2027-01"]);
    // The first and last months are cut at the ends of the interval.
    expect(long.buckets[0]?.from).toEqual(long.from);
    expect(long.buckets[2]?.to).toEqual(long.to);
  });

  it("reads a month and a year, February of a leap year included", () => {
    expect(parsePeriod({ kind: "month", month: "2028-02" })).toMatchObject({ firstDay: "2028-02-01", lastDay: "2028-02-29" });
    const year = parsePeriod({ kind: "year", year: "2026" });
    expect(year).toMatchObject({ firstDay: "2026-01-01", lastDay: "2026-12-31", granularity: "month" });
    expect(year.buckets).toHaveLength(12);
  });

  it("takes the current month in Djibouti when nothing is chosen, even when it is still the previous month in UTC", () => {
    expect(parsePeriod({}, new Date("2026-11-30T22:00:00Z")).firstDay).toBe("2026-12-01");
  });

  it("refuses a date that does not exist, an interval upside down and an unknown kind", () => {
    for (const input of [
      { kind: "day", day: "2026-02-30" },
      { kind: "day", day: "09/12/2026" },
      { kind: "range", from: "2026-12-10", to: "2026-12-01" },
      { kind: "month", month: "2026-13" },
      { kind: "year", year: "1990" },
      { kind: "week" },
    ]) {
      expect(() => parsePeriod(input)).toThrow(ValidationError);
    }
  });
});
