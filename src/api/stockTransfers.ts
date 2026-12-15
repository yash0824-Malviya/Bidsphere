import type {
  CreateStockTransferInput,
  PagedStockTransferResult,
  StockTransferAuditEntry,
  StockTransferItem,
  StockTransferItemInput,
  StockTransferListQuery,
  StockTransferRecord,
  StockTransferStatus,
} from "../../api/stockTransferCore";
import { fetchInventorySnapshot } from "./warehouseInventoryService";

export type {
  CreateStockTransferInput,
  PagedStockTransferResult,
  StockTransferAuditEntry,
  StockTransferItem,
  StockTransferItemInput,
  StockTransferListQuery,
  StockTransferRecord,
  StockTransferStatus,
};

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const token =
      sessionStorage.getItem("bidsphere-access-token") ||
      localStorage.getItem("bidsphere-access-token-remember");
    if (token) headers["X-Bidsphere-Access-Token"] = token;
  } catch {
    /* ignore */
  }
  return headers;
}

async function parseJson<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as {
    data?: T;
    error?: string;
    message?: string;
  };
  if (!res.ok) {
    throw new Error(json.error || json.message || `Request failed (${res.status}).`);
  }
  return json as unknown as T;
}

export async function fetchStockTransfersPaged(
  query: StockTransferListQuery = {},
): Promise<PagedStockTransferResult> {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.status) params.set("status", query.status);
  if (query.warehouse) params.set("warehouse", query.warehouse);
  params.set("page", String(query.page ?? 1));
  params.set("page_size", String(query.page_size ?? 20));
  const res = await fetch(`/api/stock-transfer?${params.toString()}`, {
    headers: authHeaders(),
  });
  return parseJson<PagedStockTransferResult>(res);
}

export async function createStockTransferApi(
  input: CreateStockTransferInput,
): Promise<StockTransferRecord> {
  const res = await fetch("/api/stock-transfer", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const json = await parseJson<{ data: StockTransferRecord }>(res);
  return json.data;
}

export async function updateStockTransferApi(
  id: string,
  input: Partial<CreateStockTransferInput>,
): Promise<StockTransferRecord> {
  const res = await fetch("/api/stock-transfer", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ id, ...input }),
  });
  const json = await parseJson<{ data: StockTransferRecord }>(res);
  return json.data;
}

export async function completeStockTransferApi(
  id: string,
): Promise<StockTransferRecord> {
  const res = await fetch("/api/stock-transfer", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ id, action: "complete" }),
  });
  const json = await parseJson<{ data: StockTransferRecord }>(res);
  return json.data;
}

export async function cancelStockTransferApi(
  id: string,
): Promise<StockTransferRecord> {
  const res = await fetch("/api/stock-transfer", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ id, action: "cancel" }),
  });
  const json = await parseJson<{ data: StockTransferRecord }>(res);
  return json.data;
}

export interface SourceWarehouseItemStock {
  item_code: string;
  item_name: string;
  uom: string;
  current_stock: number;
  reserved_qty: number;
  available_qty: number;
}

export async function fetchSourceWarehouseStock(
  warehouseId: string,
): Promise<SourceWarehouseItemStock[]> {
  if (!warehouseId) return [];
  const snapshot = await fetchInventorySnapshot({ warehouse: warehouseId });
  return snapshot.rows
    .map((r) => ({
      item_code: r.item_code,
      item_name: r.item_name,
      uom: r.uom,
      current_stock: r.actual_qty,
      reserved_qty: r.reserved_qty,
      available_qty: r.available_qty,
    }))
    .sort((a, b) => a.item_name.localeCompare(b.item_name));
}
