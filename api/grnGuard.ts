/**
 * Server-side validation & immutability guard for Purchase Receipt (GRN) writes.
 *
 * Enforces:
 * 1. Per-row rejected_warehouse and rejection reason when rejected_qty > 0
 *    (returns HTTP 400 naming the exact row and field).
 * 2. Accepted + rejected === received when received_qty is provided.
 * 3. Blocks editing a finalized/submitted GRN (docstatus === 1).
 */

export class GrnGuardError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = "GrnGuardError";
    this.status = status;
  }
}

export interface GrnGuardItem {
  item_code?: string;
  qty?: number;
  received_qty?: number;
  rejected_qty?: number;
  warehouse?: string;
  rejected_warehouse?: string;
  custom_rejection_reason?: string;
  rejection_reason?: string;
}

export interface GrnGuardDoc {
  name?: string;
  doctype?: string;
  docstatus?: number;
  is_return?: number;
  rejected_warehouse?: string;
  items?: GrnGuardItem[];
}

export function validateGrnRejectionRows(doc: GrnGuardDoc): void {
  if (Number(doc.is_return) === 1) return;
  const items = Array.isArray(doc.items) ? doc.items : [];
  for (let i = 0; i < items.length; i++) {
    const row = items[i];
    const rowNum = i + 1;
    const itemLabel = row.item_code ? ` for Item ${row.item_code}` : "";
    const accepted = Number(row.qty ?? 0);
    const rejected = Number(row.rejected_qty ?? 0);
    const received = row.received_qty != null ? Number(row.received_qty) : accepted + rejected;

    if (rejected < 0 || accepted < 0 || received < 0) {
      throw new GrnGuardError(`Row #${rowNum}: Quantities cannot be negative${itemLabel}.`, 400);
    }

    if (row.received_qty != null && Math.abs(accepted + rejected - received) > 1e-6) {
      throw new GrnGuardError(
        `Row #${rowNum}: Accepted (${accepted}) + Rejected (${rejected}) must equal Received (${received})${itemLabel}.`,
        400,
      );
    }

    if (rejected > 0) {
      const rejWh = String(row.rejected_warehouse || doc.rejected_warehouse || "").trim();
      if (!rejWh) {
        throw new GrnGuardError(
          `Row #${rowNum}: Rejected Warehouse is mandatory for the rejected Item ${row.item_code || rowNum}.`,
          400,
        );
      }
      if (row.warehouse && rejWh === String(row.warehouse).trim()) {
        throw new GrnGuardError(
          `Row #${rowNum}: Rejected Warehouse cannot be the same as Target Warehouse (${rejWh}).`,
          400,
        );
      }
      const reason = String(row.custom_rejection_reason || row.rejection_reason || "").trim();
      if (!reason) {
        throw new GrnGuardError(
          `Row #${rowNum}: Rejection Reason is mandatory for the rejected Item ${row.item_code || rowNum}.`,
          400,
        );
      }
    }
  }
}

export function assertGrnMutable(persisted: GrnGuardDoc | null | undefined, incoming: GrnGuardDoc): void {
  if (!persisted) return;
  const wasFinalized = Number(persisted.docstatus) === 1;
  // Allow only pure docstatus=1 submission transition from draft (0 -> 1); block edits once finalized.
  if (wasFinalized) {
    const keys = Object.keys(incoming).filter(
      (k) => k !== "modified" && k !== "doctype" && k !== "name",
    );
    const onlyCancel = keys.length === 1 && keys[0] === "docstatus" && Number(incoming.docstatus) === 2;
    if (!onlyCancel) {
      throw new GrnGuardError(
        `GRN ${persisted.name || ""} is already finalized and locked against edits.`,
        409,
      );
    }
  }
}

export async function assertPurchaseReceiptWrite(input: {
  apiPath: string;
  method: string;
  body?: unknown;
  loadDocument: (doctype: string, name: string) => Promise<GrnGuardDoc>;
}): Promise<void> {
  const path = decodeURIComponent(input.apiPath).replace(/^\/+|\/+$/g, "");
  const method = input.method.toUpperCase();
  if (["GET", "HEAD", "OPTIONS"].includes(method)) return;
  const match = /^resource\/Purchase Receipt(?:\/(.+))?$/.exec(path);
  if (!match) return;
  const docName = match[1] ? match[1].trim() : "";
  const doc = (input.body && typeof input.body === "object" ? input.body : {}) as GrnGuardDoc;
  if (docName && (method === "PUT" || method === "PATCH")) {
    const persisted = await input.loadDocument("Purchase Receipt", docName).catch(() => null);
    assertGrnMutable(persisted, doc);
  }
  if (Array.isArray(doc.items)) {
    validateGrnRejectionRows(doc);
  }
}
