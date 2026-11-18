import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE,
  MAX_PAGE_SIZE,
  buildPage,
  paginationSchema,
  toSkipTake,
} from "@/core/pagination/pagination";

describe("paginationSchema", () => {
  it("defaults to the first page with the default size", () => {
    expect(paginationSchema.parse({})).toEqual({ page: 1, pageSize: DEFAULT_PAGE_SIZE });
  });

  it("reads numbers sent as query-string text", () => {
    expect(paginationSchema.parse({ page: "3", pageSize: "50" })).toEqual({ page: 3, pageSize: 50 });
  });

  it("rejects a page size above the maximum", () => {
    expect(paginationSchema.safeParse({ pageSize: MAX_PAGE_SIZE + 1 }).success).toBe(false);
  });

  it("rejects a page number beyond the maximum", () => {
    expect(paginationSchema.safeParse({ page: MAX_PAGE }).success).toBe(true);
    expect(paginationSchema.safeParse({ page: MAX_PAGE + 1 }).success).toBe(false);
  });

  it("rejects page zero and fractional pages", () => {
    expect(paginationSchema.safeParse({ page: 0 }).success).toBe(false);
    expect(paginationSchema.safeParse({ page: 1.5 }).success).toBe(false);
  });
});

describe("toSkipTake", () => {
  it("skips the rows of the previous pages", () => {
    expect(toSkipTake({ page: 3, pageSize: 20 })).toEqual({ skip: 40, take: 20 });
  });
});

describe("buildPage", () => {
  it("counts a partial last page", () => {
    const page = buildPage(["a"], 41, { page: 3, pageSize: 20 });

    expect(page).toEqual({ items: ["a"], total: 41, page: 3, pageSize: 20, pageCount: 3 });
  });

  it("reports zero pages when there is no result", () => {
    expect(buildPage([], 0, { page: 1, pageSize: 20 }).pageCount).toBe(0);
  });
});
