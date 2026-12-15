import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireInternalAuth, RbacError } from "./rbacAuth.js";
import {
  completeStockTransfer,
  createErpStockTransferStore,
  createStockTransfer,
  listStockTransfersPaged,
  StockTransferError,
  updateOrCancelStockTransfer,
  type StockTransferItemInput,
  type StockTransferStatus,
} from "./stockTransferCore.js";
import { WarehouseApiError } from "./warehousesCore.js";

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
    const store = createErpStockTransferStore();

    if (req.method === "GET") {
      const result = await listStockTransfersPaged(store, {
        search: String(req.query.search ?? ""),
        status: (String(req.query.status ?? "") as StockTransferStatus | "") || "",
        warehouse: String(req.query.warehouse ?? ""),
        page: Number(req.query.page ?? 1),
        page_size: Number(req.query.page_size ?? 20),
      });
      res.status(200).json(result);
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;

    if (req.method === "POST") {
      const action = String(body.action ?? "create");
      if (action === "complete") {
        const completed = await completeStockTransfer(
          store,
          principal,
          String(body.id ?? ""),
        );
        res.status(200).json({ data: completed });
        return;
      }
      if (action === "cancel") {
        const cancelled = await updateOrCancelStockTransfer(
          store,
          principal,
          String(body.id ?? ""),
          "cancel",
        );
        res.status(200).json({ data: cancelled });
        return;
      }

      const created = await createStockTransfer(store, principal, {
        from_warehouse_id: String(body.from_warehouse_id ?? ""),
        to_warehouse_id: String(body.to_warehouse_id ?? ""),
        transfer_date: String(body.transfer_date ?? ""),
        remarks: String(body.remarks ?? ""),
        items: Array.isArray(body.items) ? (body.items as StockTransferItemInput[]) : [],
        complete_immediately: Boolean(body.complete_immediately),
      });
      res.status(201).json({ data: created });
      return;
    }

    if (req.method === "PUT" || req.method === "PATCH") {
      const id = String(body.id ?? req.query.id ?? "");
      const updated = await updateOrCancelStockTransfer(
        store,
        principal,
        id,
        "update",
        {
          from_warehouse_id: body.from_warehouse_id !== undefined ? String(body.from_warehouse_id) : undefined,
          to_warehouse_id: body.to_warehouse_id !== undefined ? String(body.to_warehouse_id) : undefined,
          transfer_date: body.transfer_date !== undefined ? String(body.transfer_date) : undefined,
          remarks: body.remarks !== undefined ? String(body.remarks) : undefined,
          items: Array.isArray(body.items) ? (body.items as StockTransferItemInput[]) : undefined,
        },
      );
      res.status(200).json({ data: updated });
      return;
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    if (
      err instanceof RbacError ||
      err instanceof StockTransferError ||
      err instanceof WarehouseApiError
    ) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const message = err instanceof Error ? err.message : "Stock Transfer API failed";
    res.status(500).json({ error: message });
  }
}
