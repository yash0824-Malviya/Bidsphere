import type { VercelRequest, VercelResponse } from "@vercel/node";
import { requireAnyAuth, requireInternalAuth, requireRoles, RbacError } from "./rbacAuth.js";
import {
  createPurchaseReturn,
  getPurchaseReturnDetail,
  listPurchaseReturnsForGrn,
  listPurchaseReturnsForSupplier,
  PurchaseReturnError,
  supplierOwnsReturn,
  transitionPurchaseReturn,
} from "./purchaseReturnCore.js";

const SUPPLIER_ACTIONS = new Set([
  "accept_replace",
  "accept_refund",
  "dispute",
  "ask_info",
  "confirm_received",
]);

const WAREHOUSE_ACTIONS = new Set([
  "mark_dispatched",
  "accept_dispute",
  "reject_dispute",
  "complete_replacement",
]);

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  try {
    const principal = requireAnyAuth(req.headers as Record<string, unknown>);
    if (req.method === "GET") {
      const id = String(req.query.id ?? "").trim();
      const grn = String(req.query.grn ?? "").trim();
      const supplier = String(req.query.supplier ?? "").trim();
      if (id) {
        const doc = await getPurchaseReturnDetail(id);
        if (!supplierOwnsReturn(principal, String((doc as Record<string, unknown>).supplier ?? ""), String((doc as Record<string, unknown>).supplier_name ?? ""))) {
          throw new RbacError("You do not have permission to view this return.", 403);
        }
        res.status(200).json({ data: doc });
        return;
      }
      if (grn) {
        const rows = await listPurchaseReturnsForGrn(grn);
        const filtered = principal.typ === "supplier"
          ? rows.filter((r) => supplierOwnsReturn(principal, String((r as Record<string, unknown>).supplier ?? ""), String((r as Record<string, unknown>).supplier_name ?? "")))
          : rows;
        res.status(200).json({ data: filtered });
        return;
      }
      if (supplier) {
        if (principal.typ === "supplier" && !supplierOwnsReturn(principal, supplier, supplier)) {
          throw new RbacError("You do not have permission to view another supplier's returns.", 403);
        }
        const rows = await listPurchaseReturnsForSupplier(supplier);
        res.status(200).json({ data: rows });
        return;
      }
      res.status(400).json({ message: "Provide id, grn, or supplier query parameter." });
      return;
    }

    if (req.method === "POST") {
      const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
      const action = String(body.action ?? "create").trim();

      if (SUPPLIER_ACTIONS.has(action)) {
        if (principal.typ !== "supplier") {
          throw new RbacError("Only the supplier may perform this action.", 403);
        }
        const result = await transitionPurchaseReturn(principal, {
          return_name: String(body.return_name ?? ""),
          actor: principal.supplier || principal.email || "Supplier",
          role: "supplier",
          action: action as "accept_replace" | "accept_refund" | "dispute" | "ask_info" | "confirm_received",
          comment: body.comment ? String(body.comment) : undefined,
          replacement_qty: body.replacement_qty != null ? Number(body.replacement_qty) : undefined,
          replacement_date: body.replacement_date ? String(body.replacement_date) : undefined,
          dispute_reason: body.dispute_reason ? String(body.dispute_reason) : undefined,
          dispute_attachments: Array.isArray(body.dispute_attachments)
            ? (body.dispute_attachments as Array<{ name: string; file_url: string }>)
            : undefined,
        });
        res.status(200).json({ data: result });
        return;
      }

      const internal = requireInternalAuth(req.headers as Record<string, unknown>);
      requireRoles(internal, ["warehouse", "procurement", "admin"]);

      if (WAREHOUSE_ACTIONS.has(action)) {
        const result = await transitionPurchaseReturn(internal, {
          return_name: String(body.return_name ?? ""),
          actor: internal.email || internal.sub || "Warehouse Manager",
          role: internal.role || "warehouse",
          action: action as "mark_dispatched" | "accept_dispute" | "reject_dispute" | "complete_replacement",
          comment: body.comment ? String(body.comment) : undefined,
          dispatch_info: body.dispatch_info as { date: string; transporter: string; tracking_number: string } | undefined,
          replacement_grn_name: body.replacement_grn_name ? String(body.replacement_grn_name) : undefined,
          accepted_qty: body.accepted_qty != null ? Number(body.accepted_qty) : undefined,
        });
        res.status(200).json({ data: result });
        return;
      }

      const result = await createPurchaseReturn(internal, {
        grn_name: String(body.grn_name ?? ""),
        items: Array.isArray(body.items) ? (body.items as Parameters<typeof createPurchaseReturn>[1]["items"]) : [],
        notes: body.notes ? String(body.notes) : undefined,
        attachments: Array.isArray(body.attachments)
          ? (body.attachments as Array<{ name: string; file_url: string }>)
          : undefined,
        response_due_days: body.response_due_days != null ? Number(body.response_due_days) : undefined,
      });
      res.status(201).json({ data: result });
      return;
    }

    res.status(405).json({ message: "Method Not Allowed" });
  } catch (err) {
    if (err instanceof PurchaseReturnError || err instanceof RbacError) {
      res.status(err.status).json({ message: err.message });
      return;
    }
    res.status(500).json({
      message: err instanceof Error ? err.message : "Purchase Return request failed.",
    });
  }
}
