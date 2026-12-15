import { describe, expect, it } from "vitest";
import {
  DEFAULT_PAGE_SIZE,
  PAGE_SIZE_OPTIONS,
  paginateRows,
} from "./usePagination";

describe("paginateRows", () => {
  const sample = Array.from({ length: 45 }, (_, i) => ({
    id: `ITEM-${String(i + 1).padStart(3, "0")}`,
    name: `Item ${String(i + 1).padStart(3, "0")}`,
  }));

  it("uses DEFAULT_PAGE_SIZE = 20 and allowed options [10, 20, 50, 100]", () => {
    expect(DEFAULT_PAGE_SIZE).toBe(20);
    expect([...PAGE_SIZE_OPTIONS]).toEqual([10, 20, 50, 100]);
  });

  it("returns page 1 and last page with no duplicate rows across pages", () => {
    const p1 = paginateRows(sample, 1, 20);
    const p2 = paginateRows(sample, 2, 20);
    const p3 = paginateRows(sample, 3, 20);

    expect(p1.total).toBe(45);
    expect(p1.total_pages).toBe(3);
    expect(p1.page).toBe(1);
    expect(p1.page_size).toBe(20);
    expect(p1.data).toHaveLength(20);
    expect(p2.data).toHaveLength(20);
    expect(p3.data).toHaveLength(5);
    expect(p3.page).toBe(3);

    const allIds = [...p1.data, ...p2.data, ...p3.data].map((r) => r.id);
    expect(new Set(allIds).size).toBe(45);
  });

  it("clamps out-of-range page to last valid page and normalizes invalid page_size", () => {
    const clamped = paginateRows(sample, 99, 25);
    expect(clamped.page_size).toBe(20);
    expect(clamped.total_pages).toBe(3);
    expect(clamped.page).toBe(3);
    expect(clamped.data).toHaveLength(5);

    const empty = paginateRows([], 4, 20);
    expect(empty.total).toBe(0);
    expect(empty.total_pages).toBe(1);
    expect(empty.page).toBe(1);
    expect(empty.data).toEqual([]);
  });
});
