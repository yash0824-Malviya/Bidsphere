import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireInternalAuth, RbacError } from "./rbacAuth.js";
import {
  createErpWarehouseStore,
  createWarehouse,
  deleteOrDeactivateWarehouse,
  listWarehousesPaged,
  updateWarehouse,
  WarehouseApiError,
  type WarehouseStatus,
} from "./warehousesCore.js";

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    const principal = requireInternalAuth(req.headers as Record<string, unknown>);
    const store = createErpWarehouseStore();

    if (req.method === "GET") {
      if (String(req.query.types ?? "") === "1") {
        const types = (await store.listWarehouseTypes?.()) ?? [];
        res.status(200).json({ data: types });
        return;
      }
      const result = await listWarehousesPaged(store, {
        search: String(req.query.search ?? ""),
        status: (String(req.query.status ?? "") as WarehouseStatus | "") || "",
        company: String(req.query.company ?? ""),
        page: Number(req.query.page ?? 1),
        page_size: Number(req.query.page_size ?? 20),
      });
      res.status(200).json(result);
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;

    if (req.method === "POST") {
      const created = await createWarehouse(store, principal, {
        code: String(body.code ?? ""),
        name: String(body.name ?? ""),
        type: body.type !== undefined ? String(body.type) : undefined,
        address: String(body.address ?? ""),
        status: (body.status as WarehouseStatus) ?? "Active",
      });
      res.status(201).json({ data: created });
      return;
    }

    if (req.method === "PUT" || req.method === "PATCH") {
      const id = String(body.id ?? req.query.id ?? "");
      if (body.action === "deactivate") {
        const out = await deleteOrDeactivateWarehouse(store, principal, id, "deactivate");
        res.status(200).json({ data: out.warehouse });
        return;
      }
      const updated = await updateWarehouse(store, principal, {
        id,
        code: body.code !== undefined ? String(body.code) : undefined,
        name: body.name !== undefined ? String(body.name) : undefined,
        type: body.type !== undefined ? String(body.type) : undefined,
        address: body.address !== undefined ? String(body.address) : undefined,
        status: body.status !== undefined ? (String(body.status) as WarehouseStatus) : undefined,
      });
      res.status(200).json({ data: updated });
      return;
    }

    if (req.method === "DELETE") {
      const id = String(req.query.id ?? body.id ?? "");
      const out = await deleteOrDeactivateWarehouse(store, principal, id, "delete");
      res.status(200).json(out);
      return;
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    if (err instanceof RbacError || err instanceof WarehouseApiError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Warehouse API failed";
    res.status(500).json({ error: message });
  }
}
