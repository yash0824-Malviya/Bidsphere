import type {
  DebitNoteRecord,
  PurchaseReturnMeta,
  PurchaseReturnStatus,
  ReturnDispatchInfo,
  ReturnLineInput,
} from "../../api/purchaseReturnCore";

export type {
  DebitNoteRecord,
  PurchaseReturnMeta,
  PurchaseReturnStatus,
  ReturnDispatchInfo,
  ReturnLineInput,
};

export interface PurchaseReturnDoc {
  name: string;
  supplier: string;
  supplier_name?: string;
  posting_date?: string;
  grand_total?: number;
  currency?: string;
  docstatus?: number;
  return_against?: string;
  custom_return_status?: PurchaseReturnStatus;
  return_meta?: PurchaseReturnMeta | null;
  items?: Array<{
    name?: string;
    item_code: string;
    item_name?: string;
    qty: number;
    rate: number;
    uom?: string;
    warehouse?: string;
    rejected_warehouse?: string;
    purchase_order?: string;
    purchase_order_item?: string;
    purchase_receipt_item?: string;
    custom_rejection_reason?: string;
  }>;
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  try {
    const token =
      sessionStorage.getItem("bidsphere-access-token") ||
      localStorage.getItem("bidsphere-access-token-remember") ||
      sessionStorage.getItem("bidsphere-supplier-access-token") ||
      localStorage.getItem("bidsphere-supplier-access-token-remember");
    if (token) headers["X-Bidsphere-Access-Token"] = token;
  } catch {
    /* ignore */
  }
  return headers;
}

async function parseResponse<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as { data?: T; message?: string };
  if (!res.ok) {
    throw new Error(json.message || `Purchase Return request failed (${res.status}).`);
  }
  return (json.data ?? json) as T;
}

export async function getPurchaseReturnDetail(id: string): Promise<PurchaseReturnDoc> {
  const res = await fetch(`/api/purchase-return?id=${encodeURIComponent(id)}`, {
    headers: authHeaders(),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function listPurchaseReturnsForGrn(grnName: string): Promise<PurchaseReturnDoc[]> {
  const res = await fetch(`/api/purchase-return?grn=${encodeURIComponent(grnName)}`, {
    headers: authHeaders(),
  });
  return parseResponse<PurchaseReturnDoc[]>(res);
}

export async function listPurchaseReturnsForSupplier(supplier: string): Promise<PurchaseReturnDoc[]> {
  const res = await fetch(`/api/purchase-return?supplier=${encodeURIComponent(supplier)}`, {
    headers: authHeaders(),
  });
  return parseResponse<PurchaseReturnDoc[]>(res);
}

export async function createPurchaseReturn(input: {
  grn_name: string;
  items: ReturnLineInput[];
  notes?: string;
  attachments?: Array<{ name: string; file_url: string }>;
  response_due_days?: number;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "create", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function supplierAcceptReplace(input: {
  return_name: string;
  replacement_qty: number;
  replacement_date: string;
  comment?: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "accept_replace", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function supplierAcceptRefund(input: {
  return_name: string;
  comment?: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "accept_refund", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function supplierDisputeReturn(input: {
  return_name: string;
  dispute_reason: string;
  dispute_attachments: Array<{ name: string; file_url: string }>;
  comment?: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "dispute", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function supplierAskMoreInfo(input: {
  return_name: string;
  comment: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "ask_info", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function supplierConfirmReceived(return_name: string): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "confirm_received", return_name }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function warehouseMarkDispatched(input: {
  return_name: string;
  dispatch_info: ReturnDispatchInfo;
  comment?: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "mark_dispatched", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function warehouseResolveDispute(input: {
  return_name: string;
  resolution: "accept_dispute" | "reject_dispute";
  comment?: string;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: input.resolution, return_name: input.return_name, comment: input.comment }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}

export async function completeReplacementForReturn(input: {
  return_name: string;
  replacement_grn_name: string;
  accepted_qty?: number;
}): Promise<PurchaseReturnDoc> {
  const res = await fetch("/api/purchase-return", {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ action: "complete_replacement", ...input }),
  });
  return parseResponse<PurchaseReturnDoc>(res);
}
