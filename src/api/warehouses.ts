import type {
  CreateWarehouseInput,
  PagedWarehouseResult,
  UpdateWarehouseInput,
  WarehouseListQuery,
  WarehouseRecord,
  WarehouseStatus,
} from "../../api/warehousesCore";

export type {
  CreateWarehouseInput,
  PagedWarehouseResult,
  UpdateWarehouseInput,
  WarehouseListQuery,
  WarehouseRecord,
  WarehouseStatus,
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

export function canManageWarehouses(role?: string): boolean {
  return role === "admin" || role === "warehouse";
}

export async function fetchWarehouseTypes(): Promise<string[]> {
  const res = await fetch("/api/warehouses?types=1", {
    headers: authHeaders(),
  });
  const json = await parseJson<{ data: string[] }>(res);
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchWarehousesPaged(
  query: WarehouseListQuery = {},
): Promise<PagedWarehouseResult> {
  const params = new URLSearchParams();
  if (query.search) params.set("search", query.search);
  if (query.status) params.set("status", query.status);
  if (query.company) params.set("company", query.company);
  params.set("page", String(query.page ?? 1));
  params.set("page_size", String(query.page_size ?? 20));
  const res = await fetch(`/api/warehouses?${params.toString()}`, {
    headers: authHeaders(),
  });
  return parseJson<PagedWarehouseResult>(res);
}

export async function createWarehouseApi(
  input: CreateWarehouseInput,
): Promise<WarehouseRecord> {
  const res = await fetch("/api/warehouses", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const json = await parseJson<{ data: WarehouseRecord }>(res);
  return json.data;
}

export async function updateWarehouseApi(
  input: UpdateWarehouseInput,
): Promise<WarehouseRecord> {
  const res = await fetch("/api/warehouses", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify(input),
  });
  const json = await parseJson<{ data: WarehouseRecord }>(res);
  return json.data;
}

export async function deactivateWarehouseApi(id: string): Promise<WarehouseRecord> {
  const res = await fetch("/api/warehouses", {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ id, action: "deactivate" }),
  });
  const json = await parseJson<{ data: WarehouseRecord }>(res);
  return json.data;
}

export async function deleteWarehouseApi(id: string): Promise<void> {
  const res = await fetch(`/api/warehouses?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: authHeaders(),
  });
  await parseJson<{ action: string }>(res);
}
