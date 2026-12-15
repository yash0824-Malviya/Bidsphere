/**
 * Warehouse reorder planning — inventory status + future auto-MR hooks.
 *
 * Status rules (Current Stock / on-hand):
 * - qty <= 0            → Out of Stock
 * - 0 < qty < 20        → Low Stock
 * - qty >= 20           → In Stock
 *
 * Future: items with status Low Stock / Out of Stock can feed
 * automatic Warehouse Material Request generation without UI changes —
 * use `listItemsEligibleForAutoReorderMr` / `isEligibleForAutoMaterialRequest`.
 */

export const LOW_STOCK_THRESHOLD = 20;
export const DEFAULT_LOW_STOCK_THRESHOLD = LOW_STOCK_THRESHOLD;

export type WarehouseReorderStockStatus =
  | "In Stock"
  | "Low Stock"
  | "Out of Stock";

export type StockStatusFilterValue = "" | "in_stock" | "low_stock" | "out_of_stock";

/** @deprecated Prefer WarehouseReorderStockStatus — kept for older "Reorder Required" call sites. */
export type LegacyLowStockStatus = "Reorder Required";

export interface ReorderPlanningInput {
  item_code: string;
  item_name?: string;
  /** Bin / on-hand quantity (Current Stock). */
  current_stock: number;
  /** Free-to-promise quantity when distinct from current (optional). */
  available_qty?: number;
  /** Item.safety_stock mapped as reorder_level. 0 / empty = not configured. */
  reorder_level: number;
  warehouse?: string;
  stock_uom?: string;
}

export interface ReorderPlanningSnapshot {
  item_code: string;
  item_name: string;
  current_stock: number;
  available_qty: number;
  reorder_level: number;
  reorder_configured: boolean;
  status: WarehouseReorderStockStatus;
  warehouse: string;
  stock_uom: string;
  /** True when an auto MR could be raised once that feature is enabled. */
  eligible_for_auto_mr: boolean;
}

export function nonNegativeReorderQty(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return n;
}

export function isReorderLevelConfigured(reorderLevel: unknown): boolean {
  return nonNegativeReorderQty(reorderLevel) > 0;
}

export function resolveReorderThreshold(reorderLevel: unknown): number {
  const level = nonNegativeReorderQty(reorderLevel);
  return level > 0 ? level : DEFAULT_LOW_STOCK_THRESHOLD;
}

/** Display helper — empty reorder shows "20 (default)". */
export function formatReorderLevelDisplay(
  reorderLevel: unknown,
  uom?: string,
): string {
  const level = nonNegativeReorderQty(reorderLevel);
  if (level <= 0) return `${DEFAULT_LOW_STOCK_THRESHOLD} (default)`;
  const unit = String(uom ?? "").trim();
  return unit ? `${level.toLocaleString()} ${unit}` : level.toLocaleString();
}

/**
 * Single shared stock-status rule used by UI badges, backend filters, and Excel export:
 * - qty <= 0            → Out of Stock
 * - 0 < qty < 20        → Low Stock
 * - qty >= 20           → In Stock
 */
export function getStockStatus(qty: unknown): WarehouseReorderStockStatus {
  const current = nonNegativeReorderQty(qty);
  if (current <= 0) return "Out of Stock";
  if (current < LOW_STOCK_THRESHOLD) return "Low Stock";
  return "In Stock";
}

/** Alias for `getStockStatus` kept for existing call sites. */
export function resolveReorderStockStatus(
  currentStock: unknown,
  _reorderLevel: unknown = 0,
): WarehouseReorderStockStatus {
  return getStockStatus(currentStock);
}

/** Shared stock-status filter predicate aligned with `getStockStatus`. */
export function matchesStockStatusFilter(
  currentStock: unknown,
  filter?: StockStatusFilterValue | string,
): boolean {
  if (!filter) return true;
  const status = getStockStatus(currentStock);
  if (filter === "out_of_stock") return status === "Out of Stock";
  if (filter === "low_stock") return status === "Low Stock";
  if (filter === "in_stock") return status === "In Stock";
  return true;
}

export function isBelowReorderLevel(
  currentStock: unknown,
  _reorderLevel: unknown = 0,
): boolean {
  const status = getStockStatus(currentStock);
  return status === "Low Stock" || status === "Out of Stock";
}

/** Highlight Reorder Level cell when stock is below `LOW_STOCK_THRESHOLD`. */
export function shouldHighlightReorderLevel(
  currentStock: unknown,
  _reorderLevel: unknown = 0,
): boolean {
  const current = nonNegativeReorderQty(currentStock);
  return current < LOW_STOCK_THRESHOLD;
}

export function buildReorderPlanningSnapshot(
  input: ReorderPlanningInput,
): ReorderPlanningSnapshot {
  const current = nonNegativeReorderQty(input.current_stock);
  const available =
    input.available_qty != null
      ? nonNegativeReorderQty(input.available_qty)
      : current;
  const reorder = nonNegativeReorderQty(input.reorder_level);
  const status = resolveReorderStockStatus(current, reorder);
  return {
    item_code: input.item_code,
    item_name: input.item_name ?? input.item_code,
    current_stock: current,
    available_qty: available,
    reorder_level: reorder,
    reorder_configured: reorder > 0,
    status,
    warehouse: String(input.warehouse ?? "").trim(),
    stock_uom: String(input.stock_uom ?? "").trim(),
    eligible_for_auto_mr: isEligibleForAutoMaterialRequest({
      current_stock: current,
      reorder_level: reorder,
    }),
  };
}

/**
 * Future auto Material Request gate.
 * When auto-MR generation is enabled, call this to select candidates.
 * Does not create documents today — planning structure only.
 */
export function isEligibleForAutoMaterialRequest(input: {
  current_stock: unknown;
  reorder_level: unknown;
}): boolean {
  if (!isReorderLevelConfigured(input.reorder_level)) return false;
  return isBelowReorderLevel(input.current_stock, input.reorder_level);
}

/** Filter helper for future auto-MR jobs / scheduled warehouse tasks. */
export function listItemsEligibleForAutoReorderMr(
  items: ReorderPlanningInput[],
): ReorderPlanningSnapshot[] {
  return items
    .map(buildReorderPlanningSnapshot)
    .filter((row) => row.eligible_for_auto_mr);
}
