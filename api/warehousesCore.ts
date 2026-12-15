/**
 * Warehouse Management — backend core (ERPNext `Warehouse` + `Bin` + transaction guard).
 *
 * Shared by:
 *   - api/warehouses.ts (Vercel)
 *   - vite.config.ts middleware (local dev)
 */
import type { AccessPrincipal } from "./rbacAuth.js";

export type WarehouseStatus = "Active" | "Inactive";

export interface WarehouseRecord {
  id: string;
  code: string;
  name: string;
  type: string;
  address: string;
  status: WarehouseStatus;
  company: string;
  total_stock: number;
  has_transactions?: boolean;
}

export interface WarehouseListQuery {
  search?: string;
  status?: WarehouseStatus | "";
  company?: string;
  page?: number;
  page_size?: number;
}

export interface PagedWarehouseResult {
  data: WarehouseRecord[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

export interface CreateWarehouseInput {
  code: string;
  name: string;
  type?: string;
  address?: string;
  status?: WarehouseStatus;
}

export interface UpdateWarehouseInput {
  id: string;
  code?: string;
  name?: string;
  type?: string;
  address?: string;
  status?: WarehouseStatus;
}

export class WarehouseApiError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "WarehouseApiError";
    this.status = status;
  }
}

export interface WarehouseStore {
  listWarehouses(): Promise<WarehouseRecord[]>;
  listWarehouseTypes?(): Promise<string[]>;
  getWarehouse(id: string): Promise<WarehouseRecord | null>;
  createWarehouse(input: {
    code: string;
    name: string;
    type: string;
    address: string;
    status: WarehouseStatus;
    company: string;
  }): Promise<WarehouseRecord>;
  updateWarehouse(
    id: string,
    patch: Partial<{
      code: string;
      name: string;
      type: string;
      address: string;
      status: WarehouseStatus;
    }>,
  ): Promise<WarehouseRecord>;
  hasStockOrTransactions(id: string): Promise<{
    hasStock: boolean;
    hasTransactions: boolean;
  }>;
  deleteWarehouse(id: string): Promise<void>;
}

const ALLOWED_PAGE_SIZES = [10, 20, 50, 100] as const;
const DEFAULT_COMPANY = process.env.VITE_COMPANY || "Netlink";

export function canMutateWarehouses(principal: AccessPrincipal): boolean {
  return (
    principal.typ === "internal" &&
    (principal.role === "admin" || principal.role === "warehouse")
  );
}

export function assertCanMutateWarehouses(principal: AccessPrincipal): void {
  if (!canMutateWarehouses(principal)) {
    throw new WarehouseApiError(
      "Only Admin and Warehouse Manager can create or edit warehouses.",
      403,
    );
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
    throw new WarehouseApiError("ERPNext credentials are not configured.", 500);
  }
  return { baseUrl, key, secret };
}

/** Strip Frappe/ERPNext exception class prefixes and HTML tags into a readable message. */
export function formatReadableFrappeError(raw: unknown): string {
  const text = String(raw ?? "")
    .replace(/<[^>]+>/g, " ")
    .split(/\r?\n/)[0]
    .trim();
  const stripped = text
    .replace(/^(?:frappe|erpnext)(?:\.[A-Za-z0-9_]+)+:\s*/i, "")
    .trim();
  return stripped || "ERP request failed";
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
  };
  if (!res.ok) {
    throw new WarehouseApiError(
      formatReadableFrappeError(json.exception || json.message || `ERP request failed (${res.status})`),
      res.status >= 500 ? 502 : 400,
    );
  }
  return (json.data ?? json) as T;
}

interface RawErpWarehouse {
  name: string;
  warehouse_name?: string;
  warehouse_type?: string;
  company?: string;
  is_group?: number;
  disabled?: number;
  address_line_1?: string;
  custom_warehouse_code?: string;
}

function deriveCodeFromWarehouse(raw: RawErpWarehouse): string {
  if (raw.custom_warehouse_code?.trim()) return raw.custom_warehouse_code.trim();
  const label = (raw.warehouse_name || raw.name || "").trim();
  const clean = label.replace(/\s*-\s*[A-Z0-9]+$/i, "").trim();
  return clean
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 24) || raw.name;
}

function mapErpWarehouse(raw: RawErpWarehouse, totalStock = 0): WarehouseRecord {
  return {
    id: raw.name,
    code: deriveCodeFromWarehouse(raw),
    name: (raw.warehouse_name || raw.name).trim(),
    type: String(raw.warehouse_type ?? "").trim(),
    address: String(raw.address_line_1 ?? "").trim(),
    status: raw.disabled ? "Inactive" : "Active",
    company: String(raw.company ?? DEFAULT_COMPANY),
    total_stock: totalStock,
  };
}

export function createErpWarehouseStore(): WarehouseStore {
  return {
    async listWarehouseTypes() {
      const rows = await erpReq<Array<{ name?: string }>>(
        "POST",
        "method/frappe.client.get_list",
        {
          doctype: "Warehouse Type",
          fields: ["name"],
          limit_page_length: 200,
          order_by: "name asc",
        },
      ).catch(() => []);
      return (Array.isArray(rows) ? rows : [])
        .map((r) => String(r.name ?? "").trim())
        .filter(Boolean);
    },

    async listWarehouses() {
      const fields = JSON.stringify([
        "name",
        "warehouse_name",
        "warehouse_type",
        "company",
        "is_group",
        "disabled",
        "address_line_1",
      ]);
      const filters = JSON.stringify([
        ["company", "=", DEFAULT_COMPANY],
        ["is_group", "=", 0],
      ]);
      const rows = await erpReq<RawErpWarehouse[]>(
        "GET",
        `resource/Warehouse?fields=${encodeURIComponent(fields)}&filters=${encodeURIComponent(filters)}&limit_page_length=500&order_by=${encodeURIComponent("warehouse_name asc, name asc")}`,
      );
      const list = Array.isArray(rows) ? rows : [];
      const whNames = list.map((w) => w.name).filter(Boolean);
      const stockByWh = new Map<string, number>();
      if (whNames.length > 0) {
        const binFields = JSON.stringify(["warehouse", "actual_qty"]);
        const binFilters = JSON.stringify([["warehouse", "in", whNames]]);
        const bins = await erpReq<Array<{ warehouse?: string; actual_qty?: number }>>(
          "GET",
          `resource/Bin?fields=${encodeURIComponent(binFields)}&filters=${encodeURIComponent(binFilters)}&limit_page_length=5000`,
        ).catch(() => []);
        for (const b of Array.isArray(bins) ? bins : []) {
          const wh = String(b.warehouse ?? "").trim();
          const qty = Math.max(0, Number(b.actual_qty) || 0);
          if (wh) stockByWh.set(wh, (stockByWh.get(wh) ?? 0) + qty);
        }
      }
      return list.map((raw) => mapErpWarehouse(raw, stockByWh.get(raw.name) ?? 0));
    },

    async getWarehouse(id: string) {
      const all = await this.listWarehouses();
      return all.find((w) => w.id === id) ?? null;
    },

    async createWarehouse(input) {
      const payload: Record<string, unknown> = {
        doctype: "Warehouse",
        warehouse_name: input.name,
        company: input.company || DEFAULT_COMPANY,
        is_group: 0,
        disabled: input.status === "Inactive" ? 1 : 0,
      };
      if (input.type) payload.warehouse_type = input.type;
      if (input.address) payload.address_line_1 = input.address;
      const created = await erpReq<RawErpWarehouse>("POST", "resource/Warehouse", payload);
      return {
        ...mapErpWarehouse(created, 0),
        code: input.code,
      };
    },

    async updateWarehouse(id, patch) {
      const body: Record<string, unknown> = {};
      if (patch.name !== undefined) body.warehouse_name = patch.name;
      if (patch.type !== undefined && patch.type !== "") {
        body.warehouse_type = patch.type;
      } else if (patch.type === "") {
        body.warehouse_type = null;
      }
      if (patch.address !== undefined) body.address_line_1 = patch.address;
      if (patch.status !== undefined) body.disabled = patch.status === "Inactive" ? 1 : 0;
      const updated = await erpReq<RawErpWarehouse>(
        "PUT",
        `resource/Warehouse/${encodeURIComponent(id)}`,
        body,
      );
      const current = await this.getWarehouse(id);
      return {
        ...mapErpWarehouse(updated, current?.total_stock ?? 0),
        code: patch.code ?? current?.code ?? deriveCodeFromWarehouse(updated),
      };
    },

    async hasStockOrTransactions(id: string) {
      const binFilters = JSON.stringify([["warehouse", "=", id]]);
      const bins = await erpReq<Array<{ actual_qty?: number; reserved_qty?: number }>>(
        "GET",
        `resource/Bin?fields=${encodeURIComponent(JSON.stringify(["actual_qty", "reserved_qty"]))}&filters=${encodeURIComponent(binFilters)}&limit_page_length=100`,
      ).catch(() => []);
      const hasStock = (Array.isArray(bins) ? bins : []).some(
        (b) => (Number(b.actual_qty) || 0) !== 0 || (Number(b.reserved_qty) || 0) !== 0,
      );
      const sleFilters = JSON.stringify([["warehouse", "=", id]]);
      const sles = await erpReq<Array<{ name?: string }>>(
        "GET",
        `resource/Stock Ledger Entry?fields=${encodeURIComponent(JSON.stringify(["name"]))}&filters=${encodeURIComponent(sleFilters)}&limit_page_length=1`,
      ).catch(() => []);
      return {
        hasStock,
        hasTransactions: Array.isArray(sles) && sles.length > 0,
      };
    },

    async deleteWarehouse(id: string) {
      await erpReq("DELETE", `resource/Warehouse/${encodeURIComponent(id)}`);
    },
  };
}

export async function listWarehousesPaged(
  store: WarehouseStore,
  query: WarehouseListQuery = {},
): Promise<PagedWarehouseResult> {
  const all = await store.listWarehouses();
  const q = (query.search ?? "").trim().toLowerCase();
  const status = query.status ?? "";
  const company = (query.company ?? "").trim().toLowerCase();

  const filtered = all
    .filter((w) => {
      if (status && w.status !== status) return false;
      if (company && w.company.toLowerCase() !== company) return false;
      if (!q) return true;
      return (
        w.id.toLowerCase().includes(q) ||
        w.code.toLowerCase().includes(q) ||
        w.name.toLowerCase().includes(q) ||
        w.type.toLowerCase().includes(q) ||
        w.company.toLowerCase().includes(q) ||
        w.address.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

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

export async function createWarehouse(
  store: WarehouseStore,
  principal: AccessPrincipal,
  input: CreateWarehouseInput,
): Promise<WarehouseRecord> {
  assertCanMutateWarehouses(principal);

  const code = String(input.code ?? "").trim();
  const name = String(input.name ?? "").trim();
  if (!name) throw new WarehouseApiError("Warehouse Name is required.", 400);
  if (!code) throw new WarehouseApiError("Warehouse Code is required.", 400);

  const existing = await store.listWarehouses();
  if (existing.some((w) => w.name.toLowerCase() === name.toLowerCase())) {
    throw new WarehouseApiError(`Warehouse name "${name}" already exists.`, 409);
  }
  if (existing.some((w) => w.code.toLowerCase() === code.toLowerCase())) {
    throw new WarehouseApiError(`Warehouse code "${code}" already exists.`, 409);
  }

  const type = String(input.type ?? "").trim();
  if (type && store.listWarehouseTypes) {
    const validTypes = await store.listWarehouseTypes();
    if (validTypes.length > 0 && !validTypes.includes(type)) {
      throw new WarehouseApiError(`Could not find Warehouse Type: ${type}`, 400);
    }
  }

  return store.createWarehouse({
    code,
    name,
    type,
    address: String(input.address ?? "").trim(),
    status: input.status === "Inactive" ? "Inactive" : "Active",
    company: DEFAULT_COMPANY,
  });
}

export async function updateWarehouse(
  store: WarehouseStore,
  principal: AccessPrincipal,
  input: UpdateWarehouseInput,
): Promise<WarehouseRecord> {
  assertCanMutateWarehouses(principal);

  const id = String(input.id ?? "").trim();
  if (!id) throw new WarehouseApiError("Warehouse id is required.", 400);

  const current = await store.getWarehouse(id);
  if (!current) throw new WarehouseApiError(`Warehouse "${id}" not found.`, 404);

  const existing = await store.listWarehouses();
  const patch: Partial<{
    code: string;
    name: string;
    type: string;
    address: string;
    status: WarehouseStatus;
  }> = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new WarehouseApiError("Warehouse Name is required.", 400);
    if (existing.some((w) => w.id !== id && w.name.toLowerCase() === name.toLowerCase())) {
      throw new WarehouseApiError(`Warehouse name "${name}" already exists.`, 409);
    }
    patch.name = name;
  }

  if (input.code !== undefined) {
    const code = input.code.trim();
    if (!code) throw new WarehouseApiError("Warehouse Code is required.", 400);
    if (existing.some((w) => w.id !== id && w.code.toLowerCase() === code.toLowerCase())) {
      throw new WarehouseApiError(`Warehouse code "${code}" already exists.`, 409);
    }
    patch.code = code;
  }

  if (input.type !== undefined) {
    const type = input.type.trim();
    if (type && store.listWarehouseTypes) {
      const validTypes = await store.listWarehouseTypes();
      if (validTypes.length > 0 && !validTypes.includes(type)) {
        throw new WarehouseApiError(`Could not find Warehouse Type: ${type}`, 400);
      }
    }
    if (type || current.type) {
      patch.type = type;
    }
  }
  if (input.address !== undefined) patch.address = input.address.trim();
  if (input.status !== undefined) {
    patch.status = input.status === "Inactive" ? "Inactive" : "Active";
  }

  // Update keeps `id` unchanged so Bin, GRN, Issue, and Material Request links stay intact.
  return store.updateWarehouse(id, patch);
}

export async function deleteOrDeactivateWarehouse(
  store: WarehouseStore,
  principal: AccessPrincipal,
  id: string,
  mode: "delete" | "deactivate" = "deactivate",
): Promise<{ action: "deleted" | "deactivated"; warehouse?: WarehouseRecord }> {
  assertCanMutateWarehouses(principal);
  const targetId = String(id ?? "").trim();
  if (!targetId) throw new WarehouseApiError("Warehouse id is required.", 400);

  const current = await store.getWarehouse(targetId);
  if (!current) throw new WarehouseApiError(`Warehouse "${targetId}" not found.`, 404);

  if (mode === "deactivate") {
    const warehouse = await store.updateWarehouse(targetId, { status: "Inactive" });
    return { action: "deactivated", warehouse };
  }

  const { hasStock, hasTransactions } = await store.hasStockOrTransactions(targetId);
  if (hasStock || hasTransactions) {
    throw new WarehouseApiError(
      "Cannot delete a warehouse that has stock or transactions. Deactivate it instead.",
      409,
    );
  }
  await store.deleteWarehouse(targetId);
  return { action: "deleted" };
}
