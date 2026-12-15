import { describe, expect, it } from "vitest";
import { aggregateBinsByItem } from "./itemMaster";
import {
  assertReservationWithinAvailableQty,
  computeBinAvailability,
  computeStockOverviewKpis,
  isOverReservedStock,
} from "../utils/inventoryStock";
import { getStockStatus } from "../utils/reorderPlanning";

describe("aggregateBinsByItem", () => {
  it("sums stock across multiple warehouses and computes available = max(0, current - reserved)", () => {
    const map = aggregateBinsByItem([
      { item_code: "DIR-STE-018", warehouse: "Stores - NSGAI", actual_qty: 15, reserved_qty: 3 },
      { item_code: "DIR-STE-018", warehouse: "Finished Goods - NSGAI", actual_qty: 5, reserved_qty: 0 },
      { item_code: "DIR-STE-018", warehouse: "Rejected Goods - NSGAI", actual_qty: 0, reserved_qty: 0 },
    ] as never);

    const row = map.get("DIR-STE-018");
    expect(row).toBeDefined();
    expect(row?.current_stock).toBe(20);
    expect(row?.reserved_qty).toBe(3);
    expect(row?.available_qty).toBe(17);
    expect(row?.warehouses).toEqual(["Stores - NSGAI", "Finished Goods - NSGAI"]);
    expect(row?.warehouse).toBe("Stores - NSGAI, Finished Goods - NSGAI");
  });

  it("clamps over-reserved available_qty to 0 and derives stock status from available_qty", () => {
    const overReserved = computeBinAvailability(14, 30);
    expect(overReserved.availableQty).toBe(0);
    expect(getStockStatus(overReserved.availableQty)).toBe("Out of Stock");
    expect(isOverReservedStock(14, 30)).toBe(true);

    const low = computeBinAvailability(14, 0);
    expect(low.availableQty).toBe(14);
    expect(getStockStatus(low.availableQty)).toBe("Low Stock");

    const healthy = computeBinAvailability(100, 30);
    expect(healthy.availableQty).toBe(70);
    expect(getStockStatus(healthy.availableQty)).toBe("In Stock");

    expect(() => assertReservationWithinAvailableQty(15, 14)).toThrow(
      /Cannot reserve 15: only 14 available/,
    );
    expect(() => assertReservationWithinAvailableQty(14, 14)).not.toThrow();
  });

  it("aligns Stock Overview card counts with table badge counts", () => {
    const rows = [
      { available_qty: 0 },
      { available_qty: 1 },
      { available_qty: 19 },
      { available_qty: 20 },
    ];
    const badges = rows.map((r) => getStockStatus(r.available_qty));
    expect(badges).toEqual([
      "Out of Stock",
      "Low Stock",
      "Low Stock",
      "In Stock",
    ]);

    const kpis = computeStockOverviewKpis(rows);
    expect(kpis.totalAvailableQty).toBe(40);
    expect(kpis.lowStockCount).toBe(
      badges.filter((b) => b === "Low Stock").length,
    );
    expect(kpis.outOfStockCount).toBe(
      badges.filter((b) => b === "Out of Stock").length,
    );
  });
});
