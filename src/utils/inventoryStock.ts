/**
 * Shared inventory quantity math for Warehouse / Stock Overview / MR review.
 *
 * Rules:
 * - Available Qty comes from ERPNext on-hand stock (Bin.actual_qty / Stock Balance)
 * - Available Qty is never negative in UI
 * - Shortage is computed separately and never reduces inventory below zero
 * - NEVER: availableQty = currentStock - requestedQty
 * - Stock status / reorder planning: see `reorderPlanning.ts`
 */

import {
  getStockStatus,
  type WarehouseReorderStockStatus,
} from "./reorderPlanning";

export type InventoryStockStatus = WarehouseReorderStockStatus;

/** Coerce to a finite non-negative quantity. */
export function nonNegativeQty(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

/**
 * Map ERPNext on-hand stock into UI quantities.
 *
 * availableQty = max(0, currentStock - reservedQty)
 */
export function computeBinAvailability(
  actualQty?: unknown,
  reservedQty?: unknown,
): {
  currentStock: number;
  reservedQty: number;
  availableQty: number;
  /** Raw ERPNext actual before clamp — for diagnostics only. */
  rawActualQty: number;
} {
  const rawActual = Number(actualQty);
  const rawActualQty = Number.isFinite(rawActual) ? rawActual : 0;
  const currentStock = nonNegativeQty(actualQty);
  const reserved = nonNegativeQty(reservedQty);
  const availableQty = Math.max(0, currentStock - reserved);
  return { currentStock, reservedQty: reserved, availableQty, rawActualQty };
}

/** True when reserved_qty exceeds current on-hand stock (over-reserved). */
export function isOverReservedStock(
  currentStock: unknown,
  reservedQty: unknown,
): boolean {
  return nonNegativeQty(reservedQty) > nonNegativeQty(currentStock);
}

/** Guard for reservation creation: ensures reserveQty <= availableQty. */
export function assertReservationWithinAvailableQty(
  reserveQty: unknown,
  availableQty: unknown,
): void {
  const req = nonNegativeQty(reserveQty);
  const avail = nonNegativeQty(availableQty);
  if (req <= 0) {
    throw new Error("Reserve quantity must be greater than zero.");
  }
  if (req > avail) {
    throw new Error(
      `Cannot reserve ${req}: only ${avail} available in stock.`,
    );
  }
}

/** shortageQty = max(0, requestedQty - availableQty) */
export function computeShortageQty(
  requestedQty: unknown,
  availableQty: unknown,
): number {
  return Math.max(
    0,
    nonNegativeQty(requestedQty) - nonNegativeQty(availableQty),
  );
}

/** remainingQty = max(0, availableQty - issueQty) */
export function computeRemainingAfterIssue(
  availableQty: unknown,
  issueQty: unknown,
): number {
  return Math.max(0, nonNegativeQty(availableQty) - nonNegativeQty(issueQty));
}

/**
 * Inventory status from Available Qty:
 * - available <= 0      → Out of Stock (red)
 * - 0 < available < 20  → Low Stock (amber)
 * - available >= 20     → In Stock (green)
 */
export function resolveInventoryStockStatus(
  availableQty: unknown,
  _reorderLevel: unknown = 0,
): InventoryStockStatus {
  return getStockStatus(availableQty);
}

/** Shared Stock Overview KPI summary derived from `available_qty` + `getStockStatus`. */
export function computeStockOverviewKpis<
  T extends { available_qty: number },
>(rows: readonly T[]): {
  totalAvailableQty: number;
  lowStockCount: number;
  outOfStockCount: number;
} {
  let totalAvailableQty = 0;
  let lowStockCount = 0;
  let outOfStockCount = 0;
  for (const row of rows) {
    const avail = nonNegativeQty(row.available_qty);
    totalAvailableQty += avail;
    const status = getStockStatus(avail);
    if (status === "Low Stock") lowStockCount += 1;
    else if (status === "Out of Stock") outOfStockCount += 1;
  }
  return { totalAvailableQty, lowStockCount, outOfStockCount };
}
