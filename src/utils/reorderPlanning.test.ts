import { describe, expect, it } from "vitest";

import {
  formatReorderLevelDisplay,
  getStockStatus,
  isEligibleForAutoMaterialRequest,
  listItemsEligibleForAutoReorderMr,
  LOW_STOCK_THRESHOLD,
  matchesStockStatusFilter,
  resolveReorderStockStatus,
  shouldHighlightReorderLevel,
} from "./reorderPlanning";

describe("reorderPlanning", () => {
  it("uses LOW_STOCK_THRESHOLD = 20 and computes getStockStatus(qty) accurately", () => {
    expect(LOW_STOCK_THRESHOLD).toBe(20);
    expect(getStockStatus(0)).toBe("Out of Stock");
    expect(getStockStatus(1)).toBe("Low Stock");
    expect(getStockStatus(19)).toBe("Low Stock");
    expect(getStockStatus(20)).toBe("In Stock");
    expect(getStockStatus(111)).toBe("In Stock");
    // Alias stays aligned
    expect(resolveReorderStockStatus(15, 50)).toBe("Low Stock");
  });

  it("displays '20 (default)' when reorder level is not configured", () => {
    expect(formatReorderLevelDisplay(0)).toBe("20 (default)");
    expect(formatReorderLevelDisplay(null)).toBe("20 (default)");
    expect(formatReorderLevelDisplay(50, "Nos")).toBe("50 Nos");
  });

  it("highlights reorder column when current stock is below active threshold", () => {
    expect(shouldHighlightReorderLevel(5, 10)).toBe(true);
    expect(shouldHighlightReorderLevel(20, 10)).toBe(false);
    expect(shouldHighlightReorderLevel(0, 0)).toBe(true);
    expect(shouldHighlightReorderLevel(20, 0)).toBe(false);
  });

  it("selects auto-MR candidates when below reorder", () => {
    const eligible = listItemsEligibleForAutoReorderMr([
      {
        item_code: "ST-001",
        current_stock: 2,
        reorder_level: 10,
        warehouse: "Stores",
      },
      {
        item_code: "OK-001",
        current_stock: 50,
        reorder_level: 10,
      },
      {
        item_code: "NC-001",
        current_stock: 0,
        reorder_level: 0,
      },
    ]);
    expect(eligible.map((r) => r.item_code)).toEqual(["ST-001"]);
    expect(
      isEligibleForAutoMaterialRequest({
        current_stock: 0,
        reorder_level: 5,
      }),
    ).toBe(true);
  });

  it("filters items accurately across in_stock, low_stock, and out_of_stock", () => {
    const items = [
      { id: "A", current_stock: 0 },
      { id: "B", current_stock: 1 },
      { id: "C", current_stock: 19 },
      { id: "D", current_stock: 20 },
      { id: "E", current_stock: 111 },
    ];
    expect(items.filter((i) => matchesStockStatusFilter(i.current_stock, "out_of_stock")).map((i) => i.id)).toEqual(["A"]);
    expect(items.filter((i) => matchesStockStatusFilter(i.current_stock, "low_stock")).map((i) => i.id)).toEqual(["B", "C"]);
    expect(items.filter((i) => matchesStockStatusFilter(i.current_stock, "in_stock")).map((i) => i.id)).toEqual(["D", "E"]);
  });
});
