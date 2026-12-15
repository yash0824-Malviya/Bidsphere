/**
 * Purchase Return, Supplier Returns, Debit Note & Replacement Workflow — backend core.
 *
 * Shared by:
 *   - api/purchase-return.ts (Vercel)
 *   - vite.config.ts middleware (local dev)
 */
import type { AccessPrincipal } from "./rbacAuth.js";

export type PurchaseReturnStatus =
  | "Submitted"
  | "Supplier Review"
  | "Accepted-Replace"
  | "Accepted-Refund"
  | "Disputed"
  | "Return Dispatched"
  | "Supplier Received"
  | "Replacement Pending"
  | "Closed";

export type SupplierReturnAction =
  | "accept_replace"
  | "accept_refund"
  | "dispute"
  | "ask_info"
  | "confirm_received";

export interface ReturnLineInput {
  item_code: string;
  item_name?: string;
  return_qty: number;
  rate: number;
  uom?: string;
  source_warehouse: string;
  reason?: string;
  purchase_order?: string;
  purchase_order_item?: string;
  purchase_receipt_item?: string;
}

export interface ReturnAuditEntry {
  at: string;
  actor: string;
  role: string;
  action: string;
  from_status?: PurchaseReturnStatus;
  to_status?: PurchaseReturnStatus;
  qty?: number;
  notes?: string;
}

export interface DebitNoteRecord {
  debit_note_id: string;
  return_id: string;
  grn_name: string;
  po_name: string;
  supplier: string;
  amount: number;
  currency: string;
  status: "Issued" | "Applied";
  created_at: string;
  voucher_id?: string;
}

export interface ReturnDispatchInfo {
  date: string;
  transporter: string;
  tracking_number: string;
  dispatched_by?: string;
}

export interface PurchaseReturnMeta {
  id?: string;
  status: PurchaseReturnStatus;
  grn_name: string;
  po_name: string;
  supplier: string;
  supplier_name?: string;
  items?: ReturnLineInput[];
  attachments?: Array<{ name: string; file_url: string }>;
  supplier_action?: SupplierReturnAction;
  supplier_choice?: "replacement" | "refund";
  supplier_comment?: string;
  replacement_qty?: number;
  replacement_date?: string;
  dispute_reason?: string;
  dispute_attachments?: Array<{ name: string; file_url: string }>;
  dispute_resolution?: "accept_dispute" | "reject_dispute";
  response_due_date: string;
  dispatch_info?: ReturnDispatchInfo;
  replacement_grn?: string;
  debit_note?: DebitNoteRecord;
  audit_trail: ReturnAuditEntry[];
}

export class PurchaseReturnError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "PurchaseReturnError";
    this.status = status;
  }
}

export interface ErpAdminConfig {
  baseUrl: string;
  key: string;
  secret: string;
}

export const DEFAULT_RESPONSE_DUE_DAYS = 3;

export function normalizeSupplierKey(value: string | null | undefined): string {
  let s = String(value ?? "").trim();
  if (
    (s.startsWith('"') && s.endsWith('"')) ||
    (s.startsWith("'") && s.endsWith("'"))
  ) {
    s = s.slice(1, -1).trim();
  }
  return s.toLowerCase();
}

export function supplierOwnsReturn(
  principal: AccessPrincipal,
  docSupplier?: string,
  docSupplierName?: string,
): boolean {
  if (principal.typ !== "supplier") return true;
  const supId = normalizeSupplierKey(principal.supplier);
  const supCode = normalizeSupplierKey(principal.supplier_code);
  const targetId = normalizeSupplierKey(docSupplier);
  const targetName = normalizeSupplierKey(docSupplierName);
  if (supId && (supId === targetId || supId === targetName)) return true;
  if (supCode && (supCode === targetId || supCode === targetName)) return true;
  return false;
}

export function readErpConfig(): ErpAdminConfig {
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
    throw new PurchaseReturnError("ERPNext credentials are not configured.", 500);
  }
  return { baseUrl, key, secret };
}

async function erpRequest<T>(
  cfg: ErpAdminConfig,
  method: "GET" | "POST" | "PUT" | "DELETE",
  path: string,
  body?: unknown,
): Promise<T> {
  const url = `${cfg.baseUrl}/api/${path.replace(/^\//, "")}`;
  const res = await fetch(url, {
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
    const msg = json.exception || json.message || `ERP request failed (${res.status})`;
    throw new PurchaseReturnError(msg, res.status >= 500 ? 502 : 400);
  }
  return (json.data ?? json) as T;
}

export function computeReturnableRows(
  grn: {
    name?: string;
    rejected_warehouse?: string;
    items?: Array<{
      name?: string;
      item_code: string;
      item_name?: string;
      rejected_qty?: number;
      rate?: number;
      uom?: string;
      rejected_warehouse?: string;
      warehouse?: string;
      custom_rejection_reason?: string;
      rejection_reason?: string;
      purchase_order?: string;
      purchase_order_item?: string;
    }>;
  },
  existingReturns: Array<{
    docstatus?: number;
    custom_return_status?: string;
    items?: Array<{
      item_code: string;
      qty?: number;
      rejected_qty?: number;
      purchase_receipt_item?: string;
    }>;
  }>,
) {
  const returnedByKey = new Map<string, number>();
  for (const ret of existingReturns) {
    if (Number(ret.docstatus ?? 0) === 2) continue;
    for (const rItem of ret.items ?? []) {
      const qty = Math.abs(Number(rItem.qty ?? 0)) + Math.abs(Number(rItem.rejected_qty ?? 0));
      const key = rItem.purchase_receipt_item || rItem.item_code;
      returnedByKey.set(key, (returnedByKey.get(key) ?? 0) + qty);
      if (rItem.purchase_receipt_item) {
        returnedByKey.set(rItem.item_code, (returnedByKey.get(rItem.item_code) ?? 0) + qty);
      }
    }
  }

  return (grn.items ?? [])
    .filter((it) => Number(it.rejected_qty ?? 0) > 0)
    .map((it) => {
      const rejectedQty = Number(it.rejected_qty ?? 0);
      const alreadyReturned =
        (it.name && returnedByKey.has(it.name)
          ? returnedByKey.get(it.name)
          : returnedByKey.get(it.item_code)) ?? 0;
      const remaining = Math.max(0, rejectedQty - alreadyReturned);
      return {
        purchase_receipt_item: it.name || "",
        item_code: it.item_code,
        item_name: it.item_name || it.item_code,
        rejected_qty: rejectedQty,
        already_returned_qty: alreadyReturned,
        remaining_returnable_qty: remaining,
        rate: Number(it.rate ?? 0),
        uom: it.uom || "Nos",
        source_warehouse: it.rejected_warehouse || grn.rejected_warehouse || "",
        reason: it.custom_rejection_reason || it.rejection_reason || "",
        purchase_order: it.purchase_order || "",
        purchase_order_item: it.purchase_order_item || "",
      };
    });
}

export function validateReturnCreation(
  grn: { name?: string; docstatus?: number; is_return?: number },
  returnableRows: ReturnType<typeof computeReturnableRows>,
  requestedItems: ReturnLineInput[],
): void {
  if (Number(grn.is_return) === 1) {
    throw new PurchaseReturnError("Cannot create a Purchase Return from another Return.", 400);
  }
  if (Number(grn.docstatus ?? 0) !== 1) {
    throw new PurchaseReturnError(
      `GRN ${grn.name || ""} must be signed and finalized before creating a Purchase Return.`,
      400,
    );
  }
  const active = requestedItems.filter((it) => Number(it.return_qty) > 0);
  if (active.length === 0) {
    throw new PurchaseReturnError("Enter a return quantity greater than 0 for at least one item.", 400);
  }
  for (const reqItem of active) {
    const match = returnableRows.find(
      (r) =>
        (reqItem.purchase_receipt_item && r.purchase_receipt_item === reqItem.purchase_receipt_item) ||
        r.item_code === reqItem.item_code,
    );
    if (!match) {
      throw new PurchaseReturnError(
        `Item ${reqItem.item_code} has no rejected quantity on GRN ${grn.name || ""}.`,
        400,
      );
    }
    if (Number(reqItem.return_qty) > match.remaining_returnable_qty) {
      throw new PurchaseReturnError(
        `Cannot return ${reqItem.return_qty} of ${reqItem.item_code}; only ${match.remaining_returnable_qty} remaining returnable.`,
        400,
      );
    }
    if (!reqItem.source_warehouse && !match.source_warehouse) {
      throw new PurchaseReturnError(
        `Source Rejected Warehouse is required to return ${reqItem.item_code}.`,
        400,
      );
    }
  }
}

export function derivePoStatusFromAcceptedQty(
  items: Array<{ qty?: number; received_qty?: number }>,
): "To Receive and Bill" | "Partially Received" | "Completed" {
  let totalOrdered = 0;
  let totalAccepted = 0;
  for (const it of items) {
    totalOrdered += Number(it.qty ?? 0);
    totalAccepted += Math.min(Number(it.qty ?? 0), Number(it.received_qty ?? 0));
  }
  if (totalOrdered > 0 && totalAccepted >= totalOrdered) return "Completed";
  if (totalAccepted > 0) return "Partially Received";
  return "To Receive and Bill";
}

/**
 * Pure state-transition validator for Supplier & Warehouse actions on a Return Request.
 */
export function applyReturnTransition(
  meta: PurchaseReturnMeta,
  input: {
    actor: string;
    role: string;
    action:
      | "accept_replace"
      | "accept_refund"
      | "dispute"
      | "ask_info"
      | "mark_dispatched"
      | "confirm_received"
      | "accept_dispute"
      | "reject_dispute"
      | "complete_replacement";
    comment?: string;
    replacement_qty?: number;
    replacement_date?: string;
    dispute_reason?: string;
    dispute_attachments?: Array<{ name: string; file_url: string }>;
    dispatch_info?: ReturnDispatchInfo;
    replacement_grn_name?: string;
    accepted_qty?: number;
  },
  nowIso: string = new Date().toISOString(),
): { nextMeta: PurchaseReturnMeta; shouldCreateDebitNote: boolean; shouldSubmitReturnStock: boolean } {
  const currentStatus = meta.status;
  const totalReturnQty = (meta.items ?? []).reduce((s, it) => s + Number(it.return_qty || 0), 0);
  let nextStatus: PurchaseReturnStatus = currentStatus;
  let shouldCreateDebitNote = false;
  let shouldSubmitReturnStock = false;
  let actionLabel: string = input.action;

  const isSupplierReviewStage =
    currentStatus === "Submitted" || currentStatus === "Supplier Review";

  switch (input.action) {
    case "accept_replace": {
      if (!isSupplierReviewStage) {
        throw new PurchaseReturnError(`Cannot accept replacement while return is in "${currentStatus}".`, 409);
      }
      const repQty = Number(input.replacement_qty ?? 0);
      if (repQty <= 0 || (totalReturnQty > 0 && repQty > totalReturnQty)) {
        throw new PurchaseReturnError(
          `Replacement qty (${repQty}) must be between 1 and ${totalReturnQty}.`,
          400,
        );
      }
      if (!input.replacement_date?.trim()) {
        throw new PurchaseReturnError("Replacement expected date is required.", 400);
      }
      nextStatus = "Accepted-Replace";
      meta.supplier_action = "accept_replace";
      meta.supplier_choice = "replacement";
      meta.replacement_qty = repQty;
      meta.replacement_date = input.replacement_date.trim();
      meta.supplier_comment = input.comment?.trim() || meta.supplier_comment;
      actionLabel = "Supplier Accepted (Replace)";
      break;
    }

    case "accept_refund": {
      if (!isSupplierReviewStage) {
        throw new PurchaseReturnError(`Cannot accept refund while return is in "${currentStatus}".`, 409);
      }
      nextStatus = "Accepted-Refund";
      meta.supplier_action = "accept_refund";
      meta.supplier_choice = "refund";
      meta.supplier_comment = input.comment?.trim() || meta.supplier_comment;
      shouldCreateDebitNote = true;
      actionLabel = "Supplier Accepted (Refund — Debit Note Issued)";
      break;
    }

    case "dispute": {
      if (!isSupplierReviewStage) {
        throw new PurchaseReturnError(`Cannot dispute while return is in "${currentStatus}".`, 409);
      }
      if (!input.dispute_reason?.trim()) {
        throw new PurchaseReturnError("Dispute reason is required.", 400);
      }
      if (!input.dispute_attachments || input.dispute_attachments.length === 0) {
        throw new PurchaseReturnError("At least one supporting attachment is required to dispute.", 400);
      }
      nextStatus = "Disputed";
      meta.supplier_action = "dispute";
      meta.dispute_reason = input.dispute_reason.trim();
      meta.dispute_attachments = input.dispute_attachments;
      meta.supplier_comment = input.comment?.trim() || input.dispute_reason.trim();
      actionLabel = "Supplier Disputed Return";
      break;
    }

    case "ask_info": {
      if (!isSupplierReviewStage) {
        throw new PurchaseReturnError(`Cannot request info while return is in "${currentStatus}".`, 409);
      }
      if (!input.comment?.trim()) {
        throw new PurchaseReturnError("Comment is required when asking for more info.", 400);
      }
      nextStatus = "Supplier Review";
      meta.supplier_action = "ask_info";
      meta.supplier_comment = input.comment.trim();
      actionLabel = "Supplier Requested More Info";
      break;
    }

    case "mark_dispatched": {
      if (currentStatus !== "Accepted-Replace" && currentStatus !== "Accepted-Refund") {
        throw new PurchaseReturnError(
          `Return must be accepted by supplier before dispatching (current: "${currentStatus}").`,
          409,
        );
      }
      const di = input.dispatch_info;
      if (!di?.date?.trim() || !di.transporter?.trim() || !di.tracking_number?.trim()) {
        throw new PurchaseReturnError("Dispatch date, transporter, and tracking number are required.", 400);
      }
      nextStatus = "Return Dispatched";
      meta.dispatch_info = {
        date: di.date.trim(),
        transporter: di.transporter.trim(),
        tracking_number: di.tracking_number.trim(),
        dispatched_by: input.actor,
      };
      shouldSubmitReturnStock = true;
      actionLabel = "Return Dispatched (Stock Deducted from Rejected Warehouse)";
      break;
    }

    case "confirm_received": {
      if (currentStatus !== "Return Dispatched") {
        throw new PurchaseReturnError(
          `Goods can only be confirmed received after dispatch (current: "${currentStatus}").`,
          409,
        );
      }
      meta.supplier_action = "confirm_received";
      if (meta.supplier_choice === "replacement") {
        nextStatus = "Replacement Pending";
        actionLabel = "Supplier Confirmed Goods Received — Replacement Pending";
      } else {
        nextStatus = "Closed";
        actionLabel = "Supplier Confirmed Goods Received — Return Closed";
      }
      break;
    }

    case "accept_dispute": {
      if (currentStatus !== "Disputed") {
        throw new PurchaseReturnError(`Cannot resolve dispute when status is "${currentStatus}".`, 409);
      }
      nextStatus = "Closed";
      meta.dispute_resolution = "accept_dispute";
      actionLabel = "Buyer Accepted Dispute — Return Closed Without Refund";
      break;
    }

    case "reject_dispute": {
      if (currentStatus !== "Disputed") {
        throw new PurchaseReturnError(`Cannot reject dispute when status is "${currentStatus}".`, 409);
      }
      nextStatus = "Accepted-Refund";
      meta.dispute_resolution = "reject_dispute";
      shouldCreateDebitNote = true;
      actionLabel = "Buyer Rejected Dispute — Debit Note Issued & Escalated";
      break;
    }

    case "complete_replacement": {
      if (
        currentStatus !== "Replacement Pending" &&
        currentStatus !== "Accepted-Replace" &&
        currentStatus !== "Supplier Received" &&
        currentStatus !== "Return Dispatched"
      ) {
        throw new PurchaseReturnError(
          `Cannot complete replacement from status "${currentStatus}".`,
          409,
        );
      }
      nextStatus = "Closed";
      meta.replacement_grn = input.replacement_grn_name;
      actionLabel = "Replacement GRN Finalized — Return Closed";
      break;
    }
  }

  meta.status = nextStatus;
  meta.audit_trail = [
    ...(meta.audit_trail ?? []),
    {
      at: nowIso,
      actor: input.actor,
      role: input.role,
      action: actionLabel,
      from_status: currentStatus,
      to_status: nextStatus,
      qty: input.replacement_qty ?? input.accepted_qty,
      notes: input.comment || input.dispute_reason || undefined,
    },
  ];

  return { nextMeta: meta, shouldCreateDebitNote, shouldSubmitReturnStock };
}

export function evaluateReturnSla(
  meta: Pick<PurchaseReturnMeta, "status" | "response_due_date">,
  now: Date = new Date(),
): { state: "on_track" | "reminder_due" | "overdue" | "completed"; hoursRemaining: number } {
  if (meta.status !== "Submitted" && meta.status !== "Supplier Review") {
    return { state: "completed", hoursRemaining: 0 };
  }
  const due = new Date(meta.response_due_date);
  const diffHours = (due.getTime() - now.getTime()) / (1000 * 60 * 60);
  if (diffHours < 0) return { state: "overdue", hoursRemaining: Math.round(diffHours) };
  if (diffHours <= 24) return { state: "reminder_due", hoursRemaining: Math.round(diffHours) };
  return { state: "on_track", hoursRemaining: Math.round(diffHours) };
}

function parseMeta(raw?: string): PurchaseReturnMeta | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as PurchaseReturnMeta;
  } catch {
    return null;
  }
}

export async function getPurchaseReturnDetail(returnName: string) {
  const cfg = readErpConfig();
  const doc = await erpRequest<Record<string, unknown>>(
    cfg,
    "GET",
    `resource/Purchase Receipt/${encodeURIComponent(returnName)}`,
  );
  return {
    ...doc,
    return_meta: parseMeta(String(doc.custom_return_meta_json ?? "")),
  };
}

export async function listPurchaseReturnsForGrn(grnName: string) {
  const cfg = readErpConfig();
  const list = await erpRequest<Array<{ name: string }>>(
    cfg,
    "GET",
    `resource/Purchase Receipt?${new URLSearchParams({
      filters: JSON.stringify([
        ["is_return", "=", 1],
        ["return_against", "=", grnName],
      ]),
      fields: JSON.stringify(["name"]),
      limit_page_length: "50",
    }).toString()}`,
  );
  const docs = await Promise.all(
    list.map((r) =>
      erpRequest<Record<string, unknown>>(
        cfg,
        "GET",
        `resource/Purchase Receipt/${encodeURIComponent(r.name)}`,
      ),
    ),
  );
  return docs.map((d) => ({
    ...d,
    return_meta: parseMeta(String(d.custom_return_meta_json ?? "")),
  }));
}

export async function listPurchaseReturnsForSupplier(supplier: string) {
  const cfg = readErpConfig();
  const cleanName = supplier.replace(/^"+|"+$/g, "").trim();
  const list = await erpRequest<Array<{ name: string }>>(
    cfg,
    "GET",
    `resource/Purchase Receipt?${new URLSearchParams({
      filters: JSON.stringify([
        ["is_return", "=", 1],
        ["supplier", "in", [supplier, cleanName, `"${cleanName}"`]],
      ]),
      fields: JSON.stringify(["name"]),
      order_by: "creation desc",
      limit_page_length: "100",
    }).toString()}`,
  );
  const docs = await Promise.all(
    list.map((r) =>
      erpRequest<Record<string, unknown>>(
        cfg,
        "GET",
        `resource/Purchase Receipt/${encodeURIComponent(r.name)}`,
      ),
    ),
  );
  return docs.map((d) => ({
    ...d,
    return_meta: parseMeta(String(d.custom_return_meta_json ?? "")),
  }));
}

export async function createPurchaseReturn(
  principal: AccessPrincipal,
  input: {
    grn_name: string;
    items: ReturnLineInput[];
    notes?: string;
    attachments?: Array<{ name: string; file_url: string }>;
    response_due_days?: number;
  },
) {
  const cfg = readErpConfig();
  const grn = await erpRequest<Record<string, unknown>>(
    cfg,
    "GET",
    `resource/Purchase Receipt/${encodeURIComponent(input.grn_name)}`,
  );
  const existingReturns = await listPurchaseReturnsForGrn(input.grn_name);
  const returnable = computeReturnableRows(
    grn as Parameters<typeof computeReturnableRows>[0],
    existingReturns as Parameters<typeof computeReturnableRows>[1],
  );
  validateReturnCreation(
    grn as { name?: string; docstatus?: number; is_return?: number },
    returnable,
    input.items,
  );

  const activeItems = input.items.filter((it) => Number(it.return_qty) > 0);
  const totalReturnQty = activeItems.reduce((s, it) => s + Number(it.return_qty), 0);
  const poName =
    activeItems.find((i) => i.purchase_order)?.purchase_order ||
    returnable.find((r) => r.purchase_order)?.purchase_order ||
    "";
  const now = new Date();
  const dueDays = Math.max(1, Number(input.response_due_days ?? DEFAULT_RESPONSE_DUE_DAYS));
  const dueDate = new Date(now.getTime() + dueDays * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const meta: PurchaseReturnMeta = {
    status: "Supplier Review",
    grn_name: String(grn.name || input.grn_name),
    po_name: poName,
    supplier: String(grn.supplier || ""),
    supplier_name: String(grn.supplier_name || grn.supplier || ""),
    items: activeItems,
    attachments: input.attachments ?? [],
    response_due_date: dueDate,
    audit_trail: [
      {
        at: now.toISOString(),
        actor: principal.email || principal.sub || "Warehouse Manager",
        role: principal.role || "warehouse",
        action: "Return Request Created & Sent to Supplier",
        from_status: "Submitted",
        to_status: "Supplier Review",
        qty: totalReturnQty,
        notes: input.notes || `Response due by ${dueDate}.`,
      },
    ],
  };

  // Created as Draft (docstatus=0) so rejected stock leaves rejected_warehouse only when Dispatched.
  const returnPayload = {
    doctype: "Purchase Receipt",
    is_return: 1,
    return_against: input.grn_name,
    supplier: grn.supplier,
    company: grn.company,
    currency: grn.currency || "USD",
    posting_date: now.toISOString().slice(0, 10),
    remarks: [
      `Purchase Return Request against ${input.grn_name}`,
      `Response Due: ${dueDate}`,
      input.notes || "",
    ]
      .filter(Boolean)
      .join("\n"),
    custom_return_status: "Supplier Review",
    custom_return_meta_json: JSON.stringify(meta),
    items: activeItems.map((it) => {
      const match = returnable.find((r) => r.item_code === it.item_code);
      const wh = it.source_warehouse || match?.source_warehouse || "";
      return {
        item_code: it.item_code,
        item_name: it.item_name || match?.item_name || it.item_code,
        qty: -Math.abs(Number(it.return_qty)),
        received_qty: -Math.abs(Number(it.return_qty)),
        rate: Number(it.rate || match?.rate || 0),
        uom: it.uom || match?.uom || "Nos",
        warehouse: wh,
        rejected_warehouse: wh,
        purchase_order: it.purchase_order || match?.purchase_order || undefined,
        purchase_order_item: it.purchase_order_item || match?.purchase_order_item || undefined,
        purchase_receipt_item: it.purchase_receipt_item || match?.purchase_receipt_item || undefined,
        custom_rejection_reason: it.reason || match?.reason || undefined,
      };
    }),
  };

  const created = await erpRequest<{ name: string }>(
    cfg,
    "POST",
    "resource/Purchase Receipt",
    returnPayload,
  );
  meta.id = created.name;
  await erpRequest(
    cfg,
    "PUT",
    `resource/Purchase Receipt/${encodeURIComponent(created.name)}`,
    { custom_return_meta_json: JSON.stringify(meta) },
  ).catch(() => undefined);

  await notifyParty(cfg, {
    subject: `New Return Request ${created.name} (Due ${dueDate})`,
    content: `Warehouse created Return Request ${created.name} for ${totalReturnQty} rejected unit(s) on GRN ${input.grn_name}. Please review and respond by ${dueDate}.`,
    docname: created.name,
  });

  return {
    ...created,
    custom_return_status: "Supplier Review",
    return_meta: meta,
  };
}

async function notifyParty(
  cfg: ErpAdminConfig,
  input: { subject: string; content: string; docname: string },
) {
  await erpRequest(cfg, "POST", "resource/Notification Log", {
    subject: input.subject,
    email_content: input.content,
    type: "Alert",
    document_type: "Purchase Receipt",
    document_name: input.docname,
  }).catch(() => undefined);
}

export async function syncDebitNoteToVoucher(
  cfg: ErpAdminConfig,
  grnName: string,
  debitNote: DebitNoteRecord,
) {
  const vouchers = await erpRequest<Array<{
    name: string;
    custom_debit_notes_json?: string;
    custom_debit_note_total?: number;
  }>>(
    cfg,
    "GET",
    `resource/Voucher?${new URLSearchParams({
      filters: JSON.stringify([["grn_reference", "=", grnName]]),
      fields: JSON.stringify(["name", "custom_debit_notes_json", "custom_debit_note_total"]),
      limit_page_length: "5",
    }).toString()}`,
  );
  for (const v of vouchers) {
    let notes: DebitNoteRecord[] = [];
    try {
      notes = v.custom_debit_notes_json ? (JSON.parse(v.custom_debit_notes_json) as DebitNoteRecord[]) : [];
    } catch {
      notes = [];
    }
    const idx = notes.findIndex((n) => n.debit_note_id === debitNote.debit_note_id);
    const nextNote = { ...debitNote, voucher_id: v.name };
    if (idx >= 0) notes[idx] = nextNote;
    else notes.push(nextNote);
    const total = notes.reduce((s, n) => s + Number(n.amount || 0), 0);
    await erpRequest(cfg, "PUT", `resource/Voucher/${encodeURIComponent(v.name)}`, {
      custom_debit_notes_json: JSON.stringify(notes),
      custom_debit_note_total: Math.round(total * 100) / 100,
    });
  }
}

export async function transitionPurchaseReturn(
  principal: AccessPrincipal,
  input: Parameters<typeof applyReturnTransition>[1] & { return_name: string },
) {
  const cfg = readErpConfig();
  const doc = await erpRequest<Record<string, unknown>>(
    cfg,
    "GET",
    `resource/Purchase Receipt/${encodeURIComponent(input.return_name)}`,
  );

  if (!supplierOwnsReturn(principal, String(doc.supplier ?? ""), String(doc.supplier_name ?? ""))) {
    throw new PurchaseReturnError("You do not have permission to access this return request.", 403);
  }

  const meta = parseMeta(String(doc.custom_return_meta_json ?? ""));
  if (!meta) {
    throw new PurchaseReturnError("Return metadata not found.", 404);
  }

  const { nextMeta, shouldCreateDebitNote, shouldSubmitReturnStock } = applyReturnTransition(
    meta,
    input,
  );

  if (shouldCreateDebitNote && !nextMeta.debit_note) {
    const debitAmount = (nextMeta.items ?? []).reduce(
      (s, it) => s + Number(it.return_qty) * Number(it.rate || 0),
      0,
    );
    const debitNoteId = `DN-${new Date().getFullYear()}-${String(Date.now()).slice(-5)}`;
    nextMeta.debit_note = {
      debit_note_id: debitNoteId,
      return_id: input.return_name,
      grn_name: nextMeta.grn_name,
      po_name: nextMeta.po_name,
      supplier: nextMeta.supplier,
      amount: Math.round(debitAmount * 100) / 100,
      currency: String(doc.currency || "USD"),
      status: "Applied",
      created_at: new Date().toISOString(),
    };
    await syncDebitNoteToVoucher(cfg, nextMeta.grn_name, nextMeta.debit_note).catch(() => undefined);
  }

  const putBody: Record<string, unknown> = {
    custom_return_status: nextMeta.status,
    custom_return_meta_json: JSON.stringify(nextMeta),
  };
  if (shouldSubmitReturnStock && Number(doc.docstatus ?? 0) === 0) {
    putBody.docstatus = 1;
  }

  const updated = await erpRequest<Record<string, unknown>>(
    cfg,
    "PUT",
    `resource/Purchase Receipt/${encodeURIComponent(input.return_name)}`,
    putBody,
  );

  await notifyParty(cfg, {
    subject: `Return ${input.return_name} → ${nextMeta.status}`,
    content: `Return ${input.return_name} updated to ${nextMeta.status} by ${input.actor}.`,
    docname: input.return_name,
  });

  if (input.action === "complete_replacement" && nextMeta.po_name) {
    const po = await erpRequest<{ items?: Array<{ qty?: number; received_qty?: number }> }>(
      cfg,
      "GET",
      `resource/Purchase Order/${encodeURIComponent(nextMeta.po_name)}`,
    ).catch(() => null);
    if (po?.items) {
      const nextPoStatus = derivePoStatusFromAcceptedQty(po.items);
      await erpRequest(
        cfg,
        "PUT",
        `resource/Purchase Order/${encodeURIComponent(nextMeta.po_name)}`,
        { status: nextPoStatus },
      ).catch(() => undefined);
    }
  }

  return { ...updated, custom_return_status: nextMeta.status, return_meta: nextMeta };
}
