/**
 * Stock Transfer between warehouses — backend core.
 *
 * Models:
 *   - stock_transfers (id, transfer_no, from_warehouse_id, to_warehouse_id, status, transfer_date, remarks, created_by, created_at)
 *   - stock_transfer_items (id, transfer_id, item_id, item_name, quantity, uom)
 *   - stock_ledger_entries (transfer-out & transfer-in with transfer_no reference)
 *   - audit_trail (who moved what, when, from where to where)
 *
 * Shared by:
 *   - api/stock-transfer.ts (Vercel)
 *   - vite.config.ts middleware (local dev)
 */
import type { AccessPrincipal } from "./rbacAuth.js";
import {
  assertCanMutateWarehouses,
  formatReadableFrappeError,
} from "./warehousesCore.js";

export type StockTransferStatus = "Draft" | "Completed" | "Cancelled";

export interface StockTransferItem {
  id: string;
  transfer_id: string;
  item_id: string;
  item_name?: string;
  quantity: number;
  uom: string;
}

export interface StockTransferAuditEntry {
  at: string;
  actor: string;
  role: string;
  action: "Created" | "Updated" | "Completed" | "Cancelled";
  from_warehouse_id: string;
  to_warehouse_id: string;
  transfer_no: string;
  items: Array<{ item_id: string; quantity: number; uom: string }>;
  remarks?: string;
}

export interface StockTransferRecord {
  id: string;
  transfer_no: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  company?: string;
  warehouse_warning?: string;
  status: StockTransferStatus;
  transfer_date: string;
  remarks: string;
  created_by: string;
  created_at: string;
  items: StockTransferItem[];
  audit_trail: StockTransferAuditEntry[];
}

export interface StockLedgerEntryRecord {
  id: string;
  voucher_no: string;
  entry_type: "transfer-out" | "transfer-in";
  warehouse_id: string;
  item_id: string;
  qty_change: number;
  uom: string;
  posting_date: string;
  created_by: string;
}

export interface StockBalanceRecord {
  warehouse_id: string;
  item_id: string;
  current_stock: number;
  reserved_qty: number;
}

export interface StockTransferListQuery {
  search?: string;
  status?: StockTransferStatus | "";
  warehouse?: string;
  page?: number;
  page_size?: number;
}

export interface PagedStockTransferResult {
  data: StockTransferRecord[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface StockTransferItemInput {
  item_id: string;
  item_name?: string;
  quantity: number;
  uom?: string;
}

export interface CreateStockTransferInput {
  from_warehouse_id: string;
  to_warehouse_id: string;
  transfer_date: string;
  remarks?: string;
  items: StockTransferItemInput[];
  complete_immediately?: boolean;
}

export class StockTransferError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "StockTransferError";
    this.status = status;
  }
}

export interface StockTransferTxContext {
  getBalance(warehouseId: string, itemId: string): Promise<StockBalanceRecord>;
  adjustBalance(warehouseId: string, itemId: string, deltaQty: number): Promise<void>;
  writeLedgerEntry(entry: Omit<StockLedgerEntryRecord, "id">): Promise<void>;
  saveTransfer(transfer: StockTransferRecord): Promise<StockTransferRecord>;
}

export interface StockTransferStore {
  listTransfers(): Promise<StockTransferRecord[]>;
  getTransfer(id: string): Promise<StockTransferRecord | null>;
  isWarehouseActive(warehouseId: string): Promise<boolean>;
  getWarehouseCompany?(warehouseId: string): Promise<string | null>;
  getBalance(warehouseId: string, itemId: string): Promise<StockBalanceRecord>;
  createDraft(transfer: StockTransferRecord): Promise<StockTransferRecord>;
  updateDraft(transfer: StockTransferRecord): Promise<StockTransferRecord>;
  deleteDraft?(id: string): Promise<void>;
  runInTransaction<T>(
    lockKeys: string[],
    fn: (tx: StockTransferTxContext) => Promise<T>,
  ): Promise<T>;
}

const ALLOWED_PAGE_SIZES = [10, 20, 50, 100] as const;
const DEFAULT_COMPANY = process.env.VITE_COMPANY || "Netlink";

export function computeAvailableQty(currentStock: number, reservedQty: number): number {
  const cur = Number.isFinite(currentStock) ? Math.max(0, currentStock) : 0;
  const res = Number.isFinite(reservedQty) ? Math.max(0, reservedQty) : 0;
  return Math.max(0, cur - res);
}

// Per-key async mutex chain so concurrent transfers on the same (warehouse, item) serialize cleanly.
const keyLocks = new Map<string, Promise<void>>();

export async function withSortedLocks<T>(
  rawKeys: string[],
  fn: () => Promise<T>,
): Promise<T> {
  const keys = [...new Set(rawKeys)].sort();
  const releases: Array<() => void> = [];

  for (const key of keys) {
    const prev = keyLocks.get(key) ?? Promise.resolve();
    let release!: () => void;
    const next = new Promise<void>((resolve) => {
      release = resolve;
    });
    keyLocks.set(key, prev.then(() => next));
    await prev;
    releases.push(release);
  }

  try {
    return await fn();
  } finally {
    for (const release of releases.reverse()) {
      release();
    }
  }
}

function readErpConfig() {
  const baseUrl = (
    process.env.ERPNEXT_URL ||
    process.env.VITE_PROXY_TARGET ||
    process.env.VITE_ERPNEXT_URL ||
    ""
  )
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/, "");
  const key = (process.env.ERP_API_KEY || process.env.VITE_API_KEY || "").trim();
  const secret = (process.env.ERP_API_SECRET || process.env.VITE_API_SECRET || "").trim();
  if (!baseUrl || !key || !secret) {
    throw new StockTransferError("ERPNext credentials are not configured.", 500);
  }
  return { baseUrl, key, secret };
}

export function formatStockTransferErpError(
  raw: unknown,
  httpStatus = 400,
): { message: string; status: number } {
  const readable = formatReadableFrappeError(raw);
  if (
    httpStatus === 403 ||
    /PermissionError|Not permitted|Insufficient Permission|No permission/i.test(String(raw ?? ""))
  ) {
    return {
      message: `Permission denied: you do not have permission to delete or cancel Stock Entry drafts. (${readable})`,
      status: 403,
    };
  }
  return {
    message: readable,
    status: httpStatus >= 500 ? 502 : 400,
  };
}

async function erpReq<T>(
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const cfg = readErpConfig();
  const res = await fetch(`${cfg.baseUrl}/api/${path.replace(/^\//, "")}`, {
    method,
    headers: {
      Authorization: `token ${cfg.key}:${cfg.secret}`,
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => ({}))) as {
    data?: T;
    message?: string;
    exception?: string;
    exc_type?: string;
  };
  if (!res.ok) {
    const formatted = formatStockTransferErpError(
      json.exception || json.exc_type || json.message || `ERP request failed (${res.status})`,
      res.status,
    );
    throw new StockTransferError(formatted.message, formatted.status);
  }
  return (json.data ?? json) as T;
}

interface RawErpStockEntry {
  name: string;
  company?: string;
  docstatus?: number;
  posting_date?: string;
  from_warehouse?: string;
  to_warehouse?: string;
  remarks?: string;
  owner?: string;
  creation?: string;
  items?: Array<{
    name?: string;
    item_code?: string;
    item_name?: string;
    qty?: number;
    uom?: string;
    s_warehouse?: string;
    t_warehouse?: string;
  }>;
}

function mapErpStockEntry(raw: RawErpStockEntry): StockTransferRecord {
  const status: StockTransferStatus =
    raw.docstatus === 1
      ? "Completed"
      : raw.docstatus === 2
        ? "Cancelled"
        : "Draft";
  const items: StockTransferItem[] = (raw.items ?? []).map((it, idx) => ({
    id: it.name || `${raw.name}-item-${idx + 1}`,
    transfer_id: raw.name,
    item_id: String(it.item_code ?? ""),
    item_name: String(it.item_name ?? it.item_code ?? ""),
    quantity: Number(it.qty) || 0,
    uom: String(it.uom ?? "Nos"),
  }));
  const fromWh = raw.from_warehouse || raw.items?.[0]?.s_warehouse || "";
  const toWh = raw.to_warehouse || raw.items?.[0]?.t_warehouse || "";
  return {
    id: raw.name,
    transfer_no: raw.name,
    from_warehouse_id: fromWh,
    to_warehouse_id: toWh,
    company: raw.company || DEFAULT_COMPANY,
    status,
    transfer_date: String(raw.posting_date ?? "").slice(0, 10),
    remarks: String(raw.remarks ?? ""),
    created_by: String(raw.owner ?? "System"),
    created_at: String(raw.creation ?? new Date().toISOString()),
    items,
    audit_trail: [
      {
        at: String(raw.creation ?? new Date().toISOString()),
        actor: String(raw.owner ?? "System"),
        role: "warehouse",
        action: status === "Completed" ? "Completed" : status === "Cancelled" ? "Cancelled" : "Created",
        from_warehouse_id: fromWh,
        to_warehouse_id: toWh,
        transfer_no: raw.name,
        items: items.map((i) => ({ item_id: i.item_id, quantity: i.quantity, uom: i.uom })),
        remarks: String(raw.remarks ?? ""),
      },
    ],
  };
}

export function createErpStockTransferStore(): StockTransferStore {
  return {
    async listTransfers() {
      const fields = JSON.stringify([
        "name",
        "company",
        "docstatus",
        "posting_date",
        "from_warehouse",
        "to_warehouse",
        "remarks",
        "owner",
        "creation",
      ]);
      const filters = JSON.stringify([
        ["company", "=", DEFAULT_COMPANY],
        ["stock_entry_type", "=", "Material Transfer"],
      ]);
      const whFilters = JSON.stringify([
        ["company", "=", DEFAULT_COMPANY],
        ["is_group", "=", 0],
        ["disabled", "=", 0],
      ]);
      const [rows, validWarehouses] = await Promise.all([
        erpReq<RawErpStockEntry[]>(
          "GET",
          `resource/Stock Entry?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=500&order_by=${encodeURIComponent("posting_date desc, name desc")}`,
        ),
        erpReq<Array<{ name?: string }>>(
          "GET",
          `resource/Warehouse?fields=${encodeURIComponent(JSON.stringify(["name"]))}&filters=${encodeURIComponent(whFilters)}&limit_page_length=500`,
        ).catch(() => []),
      ]);
      const validWhSet = new Set(
        (Array.isArray(validWarehouses) ? validWarehouses : [])
          .map((w) => String(w.name ?? "").trim())
          .filter(Boolean),
      );
      const list = Array.isArray(rows) ? rows : [];
      const detailed = await Promise.all(
        list.map((r) =>
          erpReq<RawErpStockEntry>("GET", `resource/Stock Entry/${encodeURIComponent(r.name)}`).catch(
            () => r,
          ),
        ),
      );
      return detailed.map((raw) => {
        const mapped = mapErpStockEntry(raw);
        if (mapped.status === "Draft" && validWhSet.size > 0) {
          const invalidFrom = mapped.from_warehouse_id && !validWhSet.has(mapped.from_warehouse_id);
          const invalidTo = mapped.to_warehouse_id && !validWhSet.has(mapped.to_warehouse_id);
          if (invalidFrom || invalidTo) {
            const bad = invalidFrom ? mapped.from_warehouse_id : mapped.to_warehouse_id;
            mapped.warehouse_warning = `Warehouse "${bad}" does not belong to company ${DEFAULT_COMPANY} or is inactive.`;
          }
        }
        return mapped;
      });
    },

    async getTransfer(id: string) {
      try {
        const raw = await erpReq<RawErpStockEntry>(
          "GET",
          `resource/Stock Entry/${encodeURIComponent(id)}`,
        );
        return mapErpStockEntry(raw);
      } catch {
        return null;
      }
    },

    async isWarehouseActive(warehouseId: string) {
      try {
        const wh = await erpReq<{ name?: string; disabled?: number; is_group?: number }>(
          "GET",
          `resource/Warehouse/${encodeURIComponent(warehouseId)}`,
        );
        return Boolean(wh?.name) && !wh.disabled && !wh.is_group;
      } catch {
        return false;
      }
    },

    async getWarehouseCompany(warehouseId: string) {
      try {
        const wh = await erpReq<{ company?: string }>(
          "GET",
          `resource/Warehouse/${encodeURIComponent(warehouseId)}`,
        );
        return wh?.company?.trim() || null;
      } catch {
        return null;
      }
    },

    async getBalance(warehouseId: string, itemId: string) {
      const filters = JSON.stringify([
        ["warehouse", "=", warehouseId],
        ["item_code", "=", itemId],
      ]);
      const bins = await erpReq<Array<{ actual_qty?: number; reserved_qty?: number }>>(
        "GET",
        `resource/Bin?fields=${encodeURIComponent(JSON.stringify(["actual_qty", "reserved_qty"]))}&filters=${encodeURIComponent(filters)}&limit_page_length=1`,
      ).catch(() => []);
      const bin = Array.isArray(bins) ? bins[0] : undefined;
      return {
        warehouse_id: warehouseId,
        item_id: itemId,
        current_stock: Math.max(0, Number(bin?.actual_qty) || 0),
        reserved_qty: Math.max(0, Number(bin?.reserved_qty) || 0),
      };
    },

    async createDraft(transfer) {
      const fromCompany =
        (await this.getWarehouseCompany?.(transfer.from_warehouse_id)) ||
        DEFAULT_COMPANY;
      const created = await erpReq<RawErpStockEntry>("POST", "resource/Stock Entry", {
        doctype: "Stock Entry",
        company: fromCompany,
        stock_entry_type: "Material Transfer",
        purpose: "Material Transfer",
        posting_date: transfer.transfer_date,
        from_warehouse: transfer.from_warehouse_id,
        to_warehouse: transfer.to_warehouse_id,
        remarks: transfer.remarks,
        docstatus: 0,
        items: transfer.items.map((it) => ({
          doctype: "Stock Entry Detail",
          item_code: it.item_id,
          qty: it.quantity,
          uom: it.uom,
          s_warehouse: transfer.from_warehouse_id,
          t_warehouse: transfer.to_warehouse_id,
        })),
      });
      return mapErpStockEntry(created);
    },

    async updateDraft(transfer) {
      const docstatus = transfer.status === "Cancelled" ? 2 : 0;
      const fromCompany =
        docstatus === 0
          ? (await this.getWarehouseCompany?.(transfer.from_warehouse_id)) ||
            DEFAULT_COMPANY
          : undefined;
      const updated = await erpReq<RawErpStockEntry>(
        "PUT",
        `resource/Stock Entry/${encodeURIComponent(transfer.id)}`,
        {
          ...(fromCompany ? { company: fromCompany } : {}),
          posting_date: transfer.transfer_date,
          from_warehouse: transfer.from_warehouse_id,
          to_warehouse: transfer.to_warehouse_id,
          remarks: transfer.remarks,
          docstatus,
          items: transfer.items.map((it) => ({
            doctype: "Stock Entry Detail",
            item_code: it.item_id,
            qty: it.quantity,
            uom: it.uom,
            s_warehouse: transfer.from_warehouse_id,
            t_warehouse: transfer.to_warehouse_id,
          })),
        },
      );
      return mapErpStockEntry(updated);
    },

    async deleteDraft(id: string) {
      // ERPNext Draft Stock Entries (docstatus 0) cannot be cancelled; delete via frappe.client.delete.
      await erpReq("POST", "method/frappe.client.delete", {
        doctype: "Stock Entry",
        name: id,
      });
    },

    async runInTransaction(lockKeys, fn) {
      const storeRef = this;
      return withSortedLocks(lockKeys, async () => {
        const tx: StockTransferTxContext = {
          getBalance: (wh, item) => storeRef.getBalance(wh, item),
          async adjustBalance() {
            // Handled atomically by ERPNext on Stock Entry submit (`docstatus: 1`).
          },
          async writeLedgerEntry() {
            // Handled atomically by ERPNext Stock Ledger Entry on submit (`docstatus: 1`).
          },
          async saveTransfer(transfer) {
            const updated = await erpReq<RawErpStockEntry>(
              "PUT",
              `resource/Stock Entry/${encodeURIComponent(transfer.id)}`,
              { docstatus: 1 },
            );
            return mapErpStockEntry(updated);
          },
        };
        return fn(tx);
      });
    },
  };
}

export async function listStockTransfersPaged(
  store: StockTransferStore,
  query: StockTransferListQuery = {},
): Promise<PagedStockTransferResult> {
  const all = await store.listTransfers();
  const q = (query.search ?? "").trim().toLowerCase();
  const status = query.status ?? "";
  const wh = (query.warehouse ?? "").trim().toLowerCase();

  const filtered = all
    .filter((t) => {
      if (status && t.status !== status) return false;
      if (
        wh &&
        t.from_warehouse_id.toLowerCase() !== wh &&
        t.to_warehouse_id.toLowerCase() !== wh
      ) {
        return false;
      }
      if (!q) return true;
      return (
        t.transfer_no.toLowerCase().includes(q) ||
        t.from_warehouse_id.toLowerCase().includes(q) ||
        t.to_warehouse_id.toLowerCase().includes(q) ||
        t.remarks.toLowerCase().includes(q) ||
        t.items.some((i) => i.item_id.toLowerCase().includes(q))
      );
    })
    .sort(
      (a, b) =>
        b.transfer_date.localeCompare(a.transfer_date) ||
        b.id.localeCompare(a.id),
    );

  const rawSize = Number(query.page_size);
  const pageSize = (ALLOWED_PAGE_SIZES as readonly number[]).includes(rawSize)
    ? rawSize
    : 20;
  const total = filtered.length;
  const total_pages = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(Math.max(1, Math.floor(Number(query.page) || 1)), total_pages);
  const start = (page - 1) * pageSize;

  return {
    data: filtered.slice(start, start + pageSize),
    total,
    page,
    page_size: pageSize,
    total_pages,
  };
}

async function validateTransferDraftInput(
  store: StockTransferStore,
  input: CreateStockTransferInput,
): Promise<StockTransferItem[]> {
  const fromWh = String(input.from_warehouse_id ?? "").trim();
  const toWh = String(input.to_warehouse_id ?? "").trim();
  if (!fromWh) throw new StockTransferError("Source (From) warehouse is required.", 400);
  if (!toWh) throw new StockTransferError("Destination (To) warehouse is required.", 400);
  if (fromWh === toWh) {
    throw new StockTransferError("From Warehouse and To Warehouse must be different.", 400);
  }

  const [fromActive, toActive] = await Promise.all([
    store.isWarehouseActive(fromWh),
    store.isWarehouseActive(toWh),
  ]);
  if (!fromActive) {
    throw new StockTransferError(`Source warehouse "${fromWh}" is inactive or not found.`, 400);
  }
  if (!toActive) {
    throw new StockTransferError(`Destination warehouse "${toWh}" is inactive or not found.`, 400);
  }

  if (store.getWarehouseCompany) {
    const [fromCompany, toCompany] = await Promise.all([
      store.getWarehouseCompany(fromWh),
      store.getWarehouseCompany(toWh),
    ]);
    if (fromCompany && toCompany && fromCompany !== toCompany) {
      throw new StockTransferError(
        `From Warehouse "${fromWh}" (${fromCompany}) and To Warehouse "${toWh}" (${toCompany}) must belong to the same company.`,
        400,
      );
    }
  }

  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new StockTransferError("At least one item is required for a stock transfer.", 400);
  }

  const seenItems = new Set<string>();
  const normalized: StockTransferItem[] = [];

  for (let i = 0; i < input.items.length; i += 1) {
    const row = input.items[i];
    const itemId = String(row.item_id ?? "").trim();
    if (!itemId) {
      throw new StockTransferError(`Row ${i + 1}: Item is required.`, 400);
    }
    if (seenItems.has(itemId)) {
      throw new StockTransferError(`Duplicate item "${itemId}" in the same transfer.`, 400);
    }
    seenItems.add(itemId);

    const qty = Number(row.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      throw new StockTransferError(`Row ${i + 1} (${itemId}): Transfer quantity must be greater than 0.`, 400);
    }

    const bal = await store.getBalance(fromWh, itemId);
    const available = computeAvailableQty(bal.current_stock, bal.reserved_qty);
    if (qty > available) {
      throw new StockTransferError(
        `Row ${i + 1} (${itemId}): Transfer qty (${qty}) exceeds available qty (${available}) in ${fromWh}.`,
        400,
      );
    }

    normalized.push({
      id: `item-${i + 1}`,
      transfer_id: "",
      item_id: itemId,
      item_name: String(row.item_name ?? itemId).trim(),
      quantity: qty,
      uom: String(row.uom ?? "Nos").trim() || "Nos",
    });
  }

  return normalized;
}

export async function createStockTransfer(
  store: StockTransferStore,
  principal: AccessPrincipal,
  input: CreateStockTransferInput,
): Promise<StockTransferRecord> {
  assertCanMutateWarehouses(principal);

  const items = await validateTransferDraftInput(store, input);
  const now = new Date().toISOString();
  const actor = principal.typ === "internal" ? principal.email || principal.sub : principal.sub;
  const id = `ST-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
  const draft: StockTransferRecord = {
    id,
    transfer_no: id,
    from_warehouse_id: input.from_warehouse_id.trim(),
    to_warehouse_id: input.to_warehouse_id.trim(),
    status: "Draft",
    transfer_date: String(input.transfer_date || now.slice(0, 10)).slice(0, 10),
    remarks: String(input.remarks ?? "").trim(),
    created_by: actor,
    created_at: now,
    items: items.map((it) => ({ ...it, transfer_id: id })),
    audit_trail: [
      {
        at: now,
        actor,
        role: principal.typ === "internal" ? principal.role : "supplier",
        action: "Created",
        from_warehouse_id: input.from_warehouse_id.trim(),
        to_warehouse_id: input.to_warehouse_id.trim(),
        transfer_no: id,
        items: items.map((i) => ({ item_id: i.item_id, quantity: i.quantity, uom: i.uom })),
        remarks: String(input.remarks ?? "").trim(),
      },
    ],
  };

  const saved = await store.createDraft(draft);
  if (input.complete_immediately) {
    return completeStockTransfer(store, principal, saved.id);
  }
  return saved;
}

export async function completeStockTransfer(
  store: StockTransferStore,
  principal: AccessPrincipal,
  transferId: string,
): Promise<StockTransferRecord> {
  assertCanMutateWarehouses(principal);

  const existing = await store.getTransfer(transferId);
  if (!existing) {
    throw new StockTransferError(`Stock transfer "${transferId}" not found.`, 404);
  }
  if (existing.status === "Completed") {
    throw new StockTransferError("Completed transfers cannot be modified.", 409);
  }
  if (existing.status === "Cancelled") {
    throw new StockTransferError("Cancelled transfers cannot be completed.", 409);
  }

  const [fromActive, toActive] = await Promise.all([
    store.isWarehouseActive(existing.from_warehouse_id),
    store.isWarehouseActive(existing.to_warehouse_id),
  ]);
  if (!fromActive || !toActive) {
    throw new StockTransferError("Both source and destination warehouses must be active.", 400);
  }
  if (store.getWarehouseCompany) {
    const [fromCompany, toCompany] = await Promise.all([
      store.getWarehouseCompany(existing.from_warehouse_id),
      store.getWarehouseCompany(existing.to_warehouse_id),
    ]);
    if (fromCompany && toCompany && fromCompany !== toCompany) {
      throw new StockTransferError(
        `From Warehouse "${existing.from_warehouse_id}" (${fromCompany}) and To Warehouse "${existing.to_warehouse_id}" (${toCompany}) must belong to the same company.`,
        400,
      );
    }
    if (existing.company && toCompany && existing.company !== toCompany) {
      throw new StockTransferError(
        `Warehouse "${existing.to_warehouse_id}" does not belong to company ${existing.company}.`,
        400,
      );
    }
  }

  const lockKeys = existing.items.flatMap((it) => [
    `${existing.from_warehouse_id}::${it.item_id}`,
    `${existing.to_warehouse_id}::${it.item_id}`,
  ]);
  const actor = principal.typ === "internal" ? principal.email || principal.sub : principal.sub;
  const now = new Date().toISOString();

  return store.runInTransaction(lockKeys, async (tx) => {
    // Re-read and lock inside transaction to prevent concurrent negative stock.
    for (const item of existing.items) {
      const bal = await tx.getBalance(existing.from_warehouse_id, item.item_id);
      const available = computeAvailableQty(bal.current_stock, bal.reserved_qty);
      if (item.quantity > available || bal.current_stock - item.quantity < 0) {
        throw new StockTransferError(
          `Insufficient available stock for ${item.item_id} in ${existing.from_warehouse_id} (requested ${item.quantity}, available ${available}).`,
          409,
        );
      }
    }

    for (const item of existing.items) {
      await tx.adjustBalance(existing.from_warehouse_id, item.item_id, -item.quantity);
      await tx.adjustBalance(existing.to_warehouse_id, item.item_id, item.quantity);

      await tx.writeLedgerEntry({
        voucher_no: existing.transfer_no,
        entry_type: "transfer-out",
        warehouse_id: existing.from_warehouse_id,
        item_id: item.item_id,
        qty_change: -item.quantity,
        uom: item.uom,
        posting_date: existing.transfer_date,
        created_by: actor,
      });

      await tx.writeLedgerEntry({
        voucher_no: existing.transfer_no,
        entry_type: "transfer-in",
        warehouse_id: existing.to_warehouse_id,
        item_id: item.item_id,
        qty_change: item.quantity,
        uom: item.uom,
        posting_date: existing.transfer_date,
        created_by: actor,
      });
    }

    const completed: StockTransferRecord = {
      ...existing,
      status: "Completed",
      audit_trail: [
        ...existing.audit_trail,
        {
          at: now,
          actor,
          role: principal.typ === "internal" ? principal.role : "supplier",
          action: "Completed",
          from_warehouse_id: existing.from_warehouse_id,
          to_warehouse_id: existing.to_warehouse_id,
          transfer_no: existing.transfer_no,
          items: existing.items.map((i) => ({
            item_id: i.item_id,
            quantity: i.quantity,
            uom: i.uom,
          })),
          remarks: existing.remarks,
        },
      ],
    };
    return tx.saveTransfer(completed);
  });
}

export async function updateOrCancelStockTransfer(
  store: StockTransferStore,
  principal: AccessPrincipal,
  transferId: string,
  action: "update" | "cancel",
  patch?: Partial<CreateStockTransferInput>,
): Promise<StockTransferRecord> {
  assertCanMutateWarehouses(principal);

  const existing = await store.getTransfer(transferId);
  if (!existing) {
    throw new StockTransferError(`Stock transfer "${transferId}" not found.`, 404);
  }
  if (existing.status === "Completed") {
    throw new StockTransferError(
      "Completed transfers cannot be edited or cancelled. Create a new transfer back to reverse.",
      409,
    );
  }
  if (existing.status === "Cancelled") {
    throw new StockTransferError("Cancelled transfers cannot be modified.", 409);
  }

  const actor = principal.typ === "internal" ? principal.email || principal.sub : principal.sub;
  const now = new Date().toISOString();

  if (action === "cancel") {
    const cancelledRecord: StockTransferRecord = {
      ...existing,
      status: "Cancelled",
      audit_trail: [
        ...existing.audit_trail,
        {
          at: now,
          actor,
          role: principal.typ === "internal" ? principal.role : "supplier",
          action: "Cancelled",
          from_warehouse_id: existing.from_warehouse_id,
          to_warehouse_id: existing.to_warehouse_id,
          transfer_no: existing.transfer_no,
          items: existing.items.map((i) => ({
            item_id: i.item_id,
            quantity: i.quantity,
            uom: i.uom,
          })),
        },
      ],
    };
    if (store.deleteDraft) {
      await store.deleteDraft(existing.id);
      return cancelledRecord;
    }
    return store.updateDraft(cancelledRecord);
  }

  const mergedInput: CreateStockTransferInput = {
    from_warehouse_id: patch?.from_warehouse_id ?? existing.from_warehouse_id,
    to_warehouse_id: patch?.to_warehouse_id ?? existing.to_warehouse_id,
    transfer_date: patch?.transfer_date ?? existing.transfer_date,
    remarks: patch?.remarks ?? existing.remarks,
    items: patch?.items ?? existing.items,
  };
  const validatedItems = await validateTransferDraftInput(store, mergedInput);
  const resolvedCompany = store.getWarehouseCompany
    ? (await store.getWarehouseCompany(mergedInput.from_warehouse_id)) ?? existing.company
    : existing.company;

  return store.updateDraft({
    ...existing,
    from_warehouse_id: mergedInput.from_warehouse_id,
    to_warehouse_id: mergedInput.to_warehouse_id,
    company: resolvedCompany,
    warehouse_warning: undefined,
    transfer_date: mergedInput.transfer_date,
    remarks: mergedInput.remarks ?? "",
    items: validatedItems.map((it) => ({ ...it, transfer_id: existing.id })),
    audit_trail: [
      ...existing.audit_trail,
      {
        at: now,
        actor,
        role: principal.typ === "internal" ? principal.role : "supplier",
        action: "Updated",
        from_warehouse_id: mergedInput.from_warehouse_id,
        to_warehouse_id: mergedInput.to_warehouse_id,
        transfer_no: existing.transfer_no,
        items: validatedItems.map((i) => ({
          item_id: i.item_id,
          quantity: i.quantity,
          uom: i.uom,
        })),
      },
    ],
  });
}
