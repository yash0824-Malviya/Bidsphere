/**
 * ERPNext Purchasing service — Material Requests, Requests for Quotation,
 * Purchase Orders, Purchase Receipts, and Cost Centers.
 *
 * Note on naming: the original Inteva spec called this doctype "Purchase
 * Requisition", but standard ERPNext exposes the equivalent first-class
 * doctype as **Material Request** (with `material_request_type =
 * "Purchase"`). A bare Frappe install without the ERPNext app does not
 * have any "Purchase Requisition" doctype at all, which surfaces as a
 * `404 NOT FOUND` on the resource endpoint.
 *
 * The exported `getPurchaseRequisitions`, `createPurchaseRequisition`,
 * etc. names are kept as deprecated aliases that delegate to the new
 * Material Request helpers, so existing call-sites continue to compile
 * while the codebase migrates over.
 */

import {
  apiGet,
  apiPost,
  apiPut,
  buildListConfig,
  buildResourceUrl,
  erpnext,
  withSilent,
  withoutNetworkRetry,
} from "./erpnext";
import type { Filter, ListParams, SilentRequestConfig } from "./erpnext";
import type {
  CostCenter,
  MaterialRequest,
  MaterialRequestItem,
  PurchaseOrder,
  PurchaseReceipt,
  PurchaseReceiptStatus,
  RequestForQuotation,
} from "../types/erpnext";
import {
  assertERPNextDate,
  buildGrnPayload,
  buildPurchaseOrderPayload,
  resolvePoHeaderScheduleDate,
  resolvePoItemScheduleDate,
  resolvePoTransactionDate,
  todayERPNextDate,
} from "../utils/erpNextDate";
import type { IncomingPORow } from "../utils/upcomingDeliveries";
<<<<<<< HEAD
import { canCreateGRN } from "../config/roles";
=======
import { canCreateGRN, canManagePurchaseOrders, canSubmitPurchaseOrder } from "../config/roles";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
import { assertSuppliersActive } from "./supplier";
import { assertPurchaseOrderSuppliersAwardEligible, assertQuotationsAwardEligible, assertQuotationForAward } from "./supplierAwardEligibility";
import { useAuthStore } from "../store/authStore";
import { getLegalDocsByFinanceStatus, getLegalDocsByRfq } from "./legalDocs";
import { isRfqReadyForPurchaseOrder } from "./approvalWorkflow";
import { getSupplierQuotations, lookupDefaultWarehouse } from "./sourcing";
import { COMPANY } from "./erpnext";
import { queryClient } from "../queryClient";

/**
 * Refresh spend-driven dashboards after a Purchase Order is created so the
 * Category Spend Breakdown and KPI cards reflect the new committed spend without
 * a manual reload. Fire-and-forget — a failed invalidation must not break PO
 * creation.
 */
function invalidateSpendDashboards(): void {
  invalidateAllRfqNamesWithPOCache();
  void queryClient.invalidateQueries({ queryKey: ["dashboard-category-spend"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard-analytics"] });
  void queryClient.invalidateQueries({ queryKey: ["dashboard-counts"] });
  void queryClient.invalidateQueries({ queryKey: ["procurement-dashboard-kpis"] });
  void queryClient.invalidateQueries({ queryKey: ["all-rfq-names-with-po"] });
  void queryClient.invalidateQueries({ queryKey: ["rfq-list-kpis"] });
  void queryClient.invalidateQueries({ queryKey: ["rfqs"] });
  void queryClient.invalidateQueries({ queryKey: ["rfq-list-po-set"] });
}

/**
 * App-level GRN ownership guard. GRN (Purchase Receipt) creation and submission
 * belong exclusively to the Warehouse team (and Admin). This blocks the action
 * even if it is reached programmatically / via a direct call, complementing the
 * route + UI guards. Note: authoritative enforcement should also live in
 * ERPNext role permissions on the Purchase Receipt doctype.
 */
function assertCanManageGRN(): void {
  const role = useAuthStore.getState().user?.role;
  if (!canCreateGRN(role)) {
    throw new Error(
      "Only the Warehouse team can create or submit Goods Receipts (GRNs)."
    );
  }
}

const MR_DOCTYPE = "Material Request";
const MR_ITEM_DOCTYPE = "Material Request Item";
const RFQ_DOCTYPE = "Request for Quotation";
const PO_DOCTYPE = "Purchase Order";
const PRECEIPT_DOCTYPE = "Purchase Receipt";

/* -------------------------------------------------------------------------- */
/*  Module availability probe                                                 */
/* -------------------------------------------------------------------------- */

/**
 * Cheap smoke check — pings the buying doctypes and reports which are
 * present. Useful when the connected ERPNext only has the base Frappe
 * framework and is missing the buying / accounting modules.
 */
export async function checkAvailableModules(): Promise<{
  buying: boolean;
  selling: boolean;
}> {
  async function probe(doctype: string): Promise<boolean> {
    try {
      await erpnext.get(buildResourceUrl(doctype), {
        params: { limit_page_length: 1 },
        _silent: true,
      } as Parameters<typeof erpnext.get>[1] & SilentRequestConfig);
      return true;
    } catch {
      return false;
    }
  }
  const [po, sales] = await Promise.all([
    probe(PO_DOCTYPE),
    probe("Sales Order"),
  ]);
  return { buying: po, selling: sales };
}

/* -------------------------------------------------------------------------- */
/*  Material Request                                                          */
/* -------------------------------------------------------------------------- */

export interface MaterialRequestPayload {
  /** Optional human-friendly title (Inteva-custom field). */
  title?: string;
  /** Defaults to `"Purchase"` when omitted. */
  material_request_type?: MaterialRequest["material_request_type"];
  transaction_date?: string;
  /** Header-level required-by date. */
  schedule_date?: string;
  company?: string;
  cost_center?: string;
  custom_department?: string;
  custom_requested_by?: string;
  requested_by?: string;
  remarks?: string;
  items: Array<
    Partial<MaterialRequestItem> & {
      item_code: string;
      qty: number | string;
    }
  >;
}

/**
 * Ensure every MR item row has a warehouse for `company`.
 * Looks up the company warehouse dynamically — never hardcodes a name.
 */
export async function ensureMaterialRequestItemWarehouses<
  T extends { item_code: string; warehouse?: string | null },
>(company: string, items: T[]): Promise<Array<T & { warehouse: string }>> {
  const resolvedCompany = (company?.trim() || COMPANY).trim();
  const defaultWarehouse = await lookupDefaultWarehouse(resolvedCompany);
  return items.map((item) => {
    const warehouse = (item.warehouse?.trim() || defaultWarehouse).trim();
    if (!warehouse) {
      throw new Error(
        `Warehouse missing for item ${item.item_code}. ` +
          `No warehouse found for company "${resolvedCompany}".`,
      );
    }
    return { ...item, warehouse };
  });
}

/**
 * List Material Requests filtered by `material_request_type = "Purchase"`
 * by default (i.e. the buying-side requisitions). Pass `filters` to
 * narrow further; the type filter is always applied unless you override
 * it explicitly via `filters`.
 */
export async function getMaterialRequests(
  filters?: ListParams
): Promise<MaterialRequest[]> {
  const rawFilters = filters?.filters;
  const baseFilters: Filter[] = Array.isArray(rawFilters) ? rawFilters : [];
  const hasTypeFilter = baseFilters.some(
    (f) => Array.isArray(f) && f[0] === "material_request_type"
  );
  const mergedFilters: Filter[] = hasTypeFilter
    ? baseFilters
    : [
        ...baseFilters,
        ["material_request_type", "=", "Purchase"] as Filter,
      ];

  return apiGet<MaterialRequest[]>(
    buildResourceUrl(MR_DOCTYPE),
    buildListConfig({
      ...filters,
      filters: mergedFilters,
      fields: filters?.fields ?? [
        "name",
        "status",
        "transaction_date",
        "modified",
        "owner",
      ],
      order_by: filters?.order_by ?? "modified desc",
      limit_page_length: filters?.limit_page_length ?? 50,
    })
  );
}

/** Fetch a single Material Request (with child items) by `name`. */
export async function getMaterialRequest(
  name: string
): Promise<MaterialRequest> {
  return apiGet<MaterialRequest>(buildResourceUrl(MR_DOCTYPE, name));
}

/**
 * Create a Material Request via `frappe.client.save`, which is the most
 * reliable POST path on Frappe (it lets the server fill in defaults from
 * Buying Settings / Stock Settings instead of demanding a complete
 * payload).
 */
export async function createMaterialRequest(
  data: MaterialRequestPayload
): Promise<MaterialRequest> {
  if (!data.items || data.items.length === 0) {
    throw new Error("Material Request requires at least one item.");
  }

  const today = todayERPNextDate();
  const transactionDate = data.transaction_date
    ? assertERPNextDate(data.transaction_date, "transaction_date")
    : today;
  const scheduleDate = data.schedule_date
    ? assertERPNextDate(data.schedule_date, "schedule_date")
    : transactionDate;

  // Always resolve company + warehouse before posting. Department UI does not
  // collect a warehouse; ERPNext still requires one on every stock-item row.
  // Looking it up dynamically (by company) keeps Localhost / Vercel / VM
  // payloads identical even when VITE_COMPANY was omitted from a VM build.
  const company = (data.company?.trim() || COMPANY).trim();
  const withWarehouses = await ensureMaterialRequestItemWarehouses(
    company,
    data.items,
  );
  const defaultWarehouse = withWarehouses[0]?.warehouse ?? "";

  const items = withWarehouses.map((item, idx) => {
    const qty =
      typeof item.qty === "string" ? parseFloat(item.qty) || 1 : item.qty || 1;
    const uom = item.uom || "Nos";
    const row: Record<string, unknown> = {
      doctype: MR_ITEM_DOCTYPE,
      idx: idx + 1,
      item_code: item.item_code,
      item_name: item.item_name || item.item_code,
      description: item.description || item.item_name || item.item_code,
      qty,
      stock_qty: qty,
      uom,
      stock_uom: uom,
      conversion_factor: 1,
      schedule_date: item.schedule_date
        ? assertERPNextDate(item.schedule_date, "schedule_date")
        : scheduleDate,
      warehouse: item.warehouse,
    };
    if (item.rate !== undefined) row.rate = item.rate;
    if (item.amount !== undefined) row.amount = item.amount;
    if (item.cost_center) row.cost_center = item.cost_center;
    // Engineering attachments live on Material Request Item (not parent MR).
    // Previously these were dropped here, so Warehouse Review always saw
    // "No attachments available" even after Department uploaded files.
    const partName = String(item.custom_part_name ?? "").trim();
    const drawing2d = String(item.custom_2d_drawing ?? "").trim();
    const engJson = String(item.custom_engineering_attachments ?? "").trim();
    if (partName) row.custom_part_name = partName;
    if (drawing2d) row.custom_2d_drawing = drawing2d;
    if (engJson) row.custom_engineering_attachments = engJson;
    return row;
  });

  const doc: Record<string, unknown> = {
    doctype: MR_DOCTYPE,
    material_request_type: data.material_request_type || "Purchase",
    transaction_date: transactionDate,
    schedule_date: scheduleDate,
    company,
    items,
  };
  if (data.title) doc.title = data.title;
  if (data.cost_center) doc.cost_center = data.cost_center;
  if (data.remarks) doc.remarks = data.remarks;
  if (data.custom_requested_by || data.requested_by) {
    doc.custom_requested_by = data.custom_requested_by || data.requested_by;
  }
  if (data.custom_department) {
    doc.custom_department = data.custom_department;
  }

  // Always log the ERP payload (all environments) so VM vs Localhost diffs
  // are visible in browser / reverse-proxy logs without a DEV-only gate.
  // eslint-disable-next-line no-console
  console.log("[Material Request] Creating Material Request", {
    company,
    defaultWarehouse,
    itemCount: items.length,
    items: items.map((it) => ({
      item_code: it.item_code,
      warehouse: it.warehouse,
      qty: it.qty,
      uom: it.uom,
      company,
    })),
  });
  // eslint-disable-next-line no-console
  console.log(
    "[Material Request] create POST /api/method/frappe.client.save",
    JSON.stringify(doc, null, 2),
  );

  const created = await apiPost<MaterialRequest>(
    "/api/method/frappe.client.save",
    { doc },
  );

  // eslint-disable-next-line no-console
  console.log("[Material Request] create response", {
    name: created?.name,
    docstatus: created?.docstatus,
  });

  return created;
}

/** Update an existing Material Request. */
export async function updateMaterialRequest(
  name: string,
  data: Partial<MaterialRequest>
): Promise<MaterialRequest> {
  return apiPut<MaterialRequest>(buildResourceUrl(MR_DOCTYPE, name), data);
}

/** Submit a Material Request (`docstatus` 0 → 1). */
export async function submitMaterialRequest(
  name: string
): Promise<MaterialRequest> {
  return submitMaterialRequestDocument(await getMaterialRequest(name));
}

/** Frappe's submit(doc) expects the complete document, including item rows. */
export async function submitMaterialRequestDocument(
  doc: MaterialRequest,
): Promise<MaterialRequest> {
  if (!doc.name || Number(doc.docstatus) !== 0) {
    throw new Error("Only an existing ERPNext draft can be submitted.");
  }
  return apiPost<MaterialRequest>(
    "/api/method/frappe.client.submit",
    { doc: { ...doc, doctype: MR_DOCTYPE } },
    withoutNetworkRetry(withSilent()),
  );
}

/* -------------------------------------------------------------------------- */
/*  Deprecated aliases                                                        */
/*                                                                            */
/*  Older parts of the codebase still reference "Purchase Requisition"        */
/*  helpers. They now delegate to the Material Request helpers above so       */
/*  every caller hits the right ERPNext doctype.                              */
/* -------------------------------------------------------------------------- */

/** @deprecated Use `getMaterialRequests`. */
export const getPurchaseRequisitions = getMaterialRequests;
/** @deprecated Use `getMaterialRequest`. */
export const getPurchaseRequisition = getMaterialRequest;
/** @deprecated Use `createMaterialRequest`. */
export async function createPurchaseRequisition(
  data: Partial<MaterialRequest>
): Promise<MaterialRequest> {
  const items = (data.items ?? []).map((it) => ({
    item_code: it.item_code,
    item_name: it.item_name,
    description: it.description,
    qty: it.qty,
    uom: it.uom,
    rate: it.rate,
    amount: it.amount,
    warehouse: it.warehouse,
    cost_center: it.cost_center,
    schedule_date: it.schedule_date,
  }));
  return createMaterialRequest({
    title: data.title,
    transaction_date: data.transaction_date,
    schedule_date: data.schedule_date,
    company: data.company,
    cost_center: data.cost_center,
    remarks: data.remarks,
    items,
  });
}
/** @deprecated Use `updateMaterialRequest`. */
export const updatePurchaseRequisition = updateMaterialRequest;
/** @deprecated Use `submitMaterialRequest`. */
export const submitPurchaseRequisition = submitMaterialRequest;

/* -------------------------------------------------------------------------- */
/*  Request for Quotation                                                     */
/* -------------------------------------------------------------------------- */

/** List Requests for Quotation. */
export async function getRFQs(
  filters?: ListParams
): Promise<RequestForQuotation[]> {
  return apiGet<RequestForQuotation[]>(
    buildResourceUrl(RFQ_DOCTYPE),
    buildListConfig({
      fields: ["name", "status", "modified", "owner"],
      order_by: "modified desc",
      limit_page_length: 50,
      ...filters,
    })
  );
}

/** Fetch a single Request for Quotation by `name`. */
export async function getRFQ(name: string): Promise<RequestForQuotation> {
  return apiGet<RequestForQuotation>(buildResourceUrl(RFQ_DOCTYPE, name));
}

/** Create a Request for Quotation. */
export async function createRFQ(
  data: Partial<RequestForQuotation>
): Promise<RequestForQuotation> {
  return apiPost<RequestForQuotation>(buildResourceUrl(RFQ_DOCTYPE), data);
}

/** Submit a Request for Quotation. */
export async function submitRFQ(name: string): Promise<RequestForQuotation> {
  return apiPost<RequestForQuotation>("/api/method/frappe.client.submit", {
    doctype: RFQ_DOCTYPE,
    docname: name,
  });
}

/* -------------------------------------------------------------------------- */
/*  Purchase Order                                                            */
/* -------------------------------------------------------------------------- */

/** List Purchase Orders, optionally filtered. */
export async function getPurchaseOrdersStrict(
  filters?: ListParams
): Promise<PurchaseOrder[]> {
  return apiGet<PurchaseOrder[]>(
    buildResourceUrl(PO_DOCTYPE),
    buildListConfig({
      fields: [
        "name",
        "supplier",
        "status",
        "transaction_date",
        "schedule_date",
        "grand_total",
        "currency",
        "per_received",
        "per_billed",
        "modified",
      ],
      order_by: "modified desc",
      limit_page_length: 50,
      ...filters,
    })
  );
}

/** Tolerant list used by dashboards that should degrade to an empty state. */
export async function getPurchaseOrders(
  filters?: ListParams
): Promise<PurchaseOrder[]> {
  try {
    return await getPurchaseOrdersStrict(filters);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[Purchase Orders] 403/Error:", message);
    return [];
  }
}

/** Fetch a single Purchase Order by `name`. */
export async function getPurchaseOrder(name: string): Promise<PurchaseOrder> {
  return apiGet<PurchaseOrder>(buildResourceUrl(PO_DOCTYPE, name));
}

/**
 * Approved Purchase Orders that are still awaiting receipt — i.e. submitted
 * (docstatus 1), not fully received, and with no completed GRN yet
 * (status "To Receive" / "To Receive and Bill"). Powers the warehouse
 * "Upcoming Deliveries" view, receiving KPIs and notifications.
 */
/**
 * Names of POs that already have a Goods Receipt — including **draft** GRNs.
 *
 * ERPNext only updates a PO's `per_received` / status when a Purchase Receipt
 * is *submitted*, so a draft GRN would otherwise leave the PO sitting in
 * "Upcoming Deliveries". We read the Purchase Receipt Item child table (which
 * carries `purchase_order`) for any non-cancelled receipt (docstatus < 2) so a
 * PO drops out of the inbound queue the moment a draft GRN is created.
 */
export async function getPurchaseOrderNamesWithReceipt(): Promise<Set<string>> {
  try {
    const rows = await apiGet<Array<{ purchase_order?: string }>>(
      buildResourceUrl("Purchase Receipt Item"),
      buildListConfig({
        fields: ["purchase_order"],
        filters: [
          ["parenttype", "=", "Purchase Receipt"],
          // Only DRAFT (unsubmitted) receipts — a PO with an in-progress
          // GRN draft shouldn't be picked again from "Incoming Deliveries"
          // until that draft is submitted/discarded. A SUBMITTED receipt
          // must NOT exclude the PO here: POs are routinely received across
          // multiple GRNs (partial/staggered shipments), and `per_received`
          // (checked by the caller) is the authoritative signal for whether
          // anything is left to receive.
          ["docstatus", "=", 0],
          ["purchase_order", "!=", ""],
        ],
        limit_page_length: 2000,
      })
    );
    const set = new Set<string>();
    for (const r of rows) {
      if (r.purchase_order) set.add(r.purchase_order);
    }
    return set;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[POs with receipt] error:", message);
    return new Set();
  }
}

export async function getIncomingPurchaseOrders(): Promise<IncomingPORow[]> {
  try {
    const [rows, receiptedPOs] = await Promise.all([
      apiGet<IncomingPORow[]>(
        buildResourceUrl(PO_DOCTYPE),
        buildListConfig({
          fields: [
            "name",
            "supplier",
            "supplier_name",
            "schedule_date",
            "grand_total",
            "currency",
            "status",
            "per_received",
            "transaction_date",
          ],
          filters: [
            ["docstatus", "=", 1],
            ["status", "in", ["To Receive", "To Receive and Bill"]],
          ],
          order_by: "schedule_date asc",
          limit_page_length: 100,
        })
      ),
      getPurchaseOrderNamesWithReceipt(),
    ]);
    // Exclude anything already fully received (per_received is ERPNext's own
    // running total across ALL submitted receipts, so it correctly reflects
    // partial receiving) or that has an in-progress DRAFT GRN already open.
    return rows.filter(
      (r) => (r.per_received ?? 0) < 100 && !receiptedPOs.has(r.name)
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn("[Incoming POs] error:", message);
    return [];
  }
}

/* -------------------------------------------------------------------------- */
/*  Create Purchase Order                                                      */
/* -------------------------------------------------------------------------- */

/**
 * Create a Purchase Order via `frappe.client.save`.
 *
 * Uses `/api/method/frappe.client.save` (whitelisted method) which lets
 * Frappe fill server-side defaults. No Server Script dependency.
 */
export async function createPurchaseOrder(
  data: Partial<PurchaseOrder>
): Promise<PurchaseOrder> {
<<<<<<< HEAD
=======
  const currentUserRole = useAuthStore.getState().user?.role;
  if (currentUserRole && !canManagePurchaseOrders(currentUserRole)) {
    throw new Error(
      "Purchase Order creation is restricted to authorized roles. Procurement Manager has read-only access."
    );
  }
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  await assertPurchaseOrderSuppliersAwardEligible(data.supplier, data.items);
  if (data.supplier) {
    await assertSuppliersActive([data.supplier]);
  }

  const normalized = buildPurchaseOrderPayload({ ...data });

  const PO_ITEM_DOCTYPE = "Purchase Order Item";
  const items = (normalized.items ?? []).map(
    (item, idx) => ({
      doctype: PO_ITEM_DOCTYPE,
      idx: idx + 1,
      item_code: item.item_code,
      item_name: item.item_name ?? item.item_code,
      description: item.description ?? item.item_name ?? item.item_code,
      qty: item.qty,
      stock_qty: item.qty,
      uom: item.uom ?? "Nos",
      stock_uom: item.uom ?? "Nos",
      conversion_factor: 1,
      rate: item.rate,
      amount: item.amount,
      schedule_date: item.schedule_date,
      ...(item.warehouse ? { warehouse: item.warehouse } : {}),
      ...(item.supplier_quotation
        ? { supplier_quotation: item.supplier_quotation }
        : {}),
    })
  );

  const doc: Record<string, unknown> = {
    doctype: PO_DOCTYPE,
    supplier: normalized.supplier,
    transaction_date: normalized.transaction_date,
    schedule_date: normalized.schedule_date,
    items,
  };
  if (normalized.company) doc.company = normalized.company;
  if (normalized.remarks) doc.remarks = normalized.remarks;

  const API_METHOD = "/api/method/frappe.client.save";

  // eslint-disable-next-line no-console
  console.log("[PO Create] Backend method:", API_METHOD);
  // eslint-disable-next-line no-console
  console.log("[PO Create] Supplier:", doc.supplier);
  // eslint-disable-next-line no-console
  console.log("[PO Create] Items:", items.length);
  // eslint-disable-next-line no-console
  console.log("[PO Create] Full doc payload:", JSON.stringify(doc, null, 2));

  try {
    const created = await apiPost<PurchaseOrder>(API_METHOD, { doc });

    // eslint-disable-next-line no-console
    console.log("[PO Create] SUCCESS:", {
      poName: created.name,
      status: created.status,
      supplier: created.supplier,
      grandTotal: created.grand_total,
      method: API_METHOD,
    });

    invalidateSpendDashboards();
    return created;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console
    console.error("[PO Create] FAILED", {
      method: API_METHOD,
      supplier: doc.supplier,
      itemCount: items.length,
      errorMessage: errMsg,
      axiosStatus: (err as { response?: { status?: number } })?.response?.status,
      axiosData: (err as { response?: { data?: unknown } })?.response?.data,
    });

    if (/server.?script/i.test(errMsg) || /safe_exec/i.test(errMsg)) {
      // eslint-disable-next-line no-console
      console.error(
        "[PO Create] ERPNext Server Script configuration blocked creation. " +
        "Check ERPNext → Setup → Server Script for Purchase Order records."
      );
      throw new Error(
        "Purchase Order creation blocked by a Server Script in ERPNext. " +
        "An administrator must review the Purchase Order Server Script configuration in ERPNext."
      );
    }

    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/*  Consolidated RFQ → PO creation endpoint                                   */
/* -------------------------------------------------------------------------- */

export interface CreatePOFromRFQResult {
  po: PurchaseOrder;
  poName: string;
  supplier: string;
  grandTotal: number;
}

/**
 * `create_purchase_order_from_rfq(rfq_id)` — all-in-one endpoint.
 *
 * 1. Preserves ERPNext's existing document lifecycle validation.
 * 2. Loads the approved RFQ from ERPNext.
 * 3. Reads the selected supplier from the Legal Document Review record
 *    (ERPNext — the single source of truth for Legal + Finance approval).
 * 4. Fetches the winning Supplier Quotation for rates.
 * 5. Builds the PO payload with proper dates, warehouse, and SQ link.
 * 6. Creates a Draft PO via `frappe.client.save` (no Server Script dependency).
 * 7. Links the PO to the RFQ via the `remarks` field.
 * 8. Returns the PO document with its generated name.
 */
export async function createPurchaseOrderFromRFQ(
  rfqId: string
): Promise<CreatePOFromRFQResult> {
  const currentUserRole = useAuthStore.getState().user?.role;
  if (currentUserRole && !canManagePurchaseOrders(currentUserRole)) {
    throw new Error(
      "Purchase Order creation is restricted to authorized roles. Procurement Manager has read-only access."
    );
  }
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] ===== Starting PO creation from RFQ =====");
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] RFQ ID:", rfqId);

  // 1. Load the Legal Document Review (ERPNext) and validate both approvals
  const legalDoc = await getLegalDocsByRfq(rfqId);
  const isReadyForPO = isRfqReadyForPurchaseOrder(legalDoc);
  if (!isReadyForPO) {
    throw new Error(
      "This RFQ requires completed Legal e-signatures, verified integrity, and Finance approval. " +
      `Legal: ${legalDoc?.review_status ?? "N/A"}, ` +
      `Finance: ${legalDoc?.finance_status ?? "N/A"}`
    );
  }

  const selectedSupplier = legalDoc!.supplier;
  if (!selectedSupplier) {
    throw new Error("No supplier has been selected for this RFQ.");
  }

  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Selected supplier (from approval):", selectedSupplier);

  // 2. Check for existing PO
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Checking for existing PO...");
  await assertNoPOForRFQ(rfqId);

  // 3. Load the RFQ from ERPNext
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Fetching RFQ from ERPNext...");
  const rfq = await getRFQ(rfqId);
  if (!rfq || !rfq.name) {
    throw new Error(`RFQ "${rfqId}" not found in ERPNext.`);
  }
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] RFQ loaded:", rfq.name, "| items:", (rfq.items ?? []).length);

  // 4. Load supplier quotations to get rates
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Fetching supplier quotations...");
  const allQuotations = await getSupplierQuotations(rfqId);
  const winningSq = legalDoc!.sq_name
    ? allQuotations.find(sq => sq.name === legalDoc!.sq_name && sq.supplier === selectedSupplier)
    : allQuotations.filter(sq => sq.supplier === selectedSupplier && sq.docstatus === 1 && sq.status !== "Cancelled")
      .sort((a, b) => b.name.localeCompare(a.name))[0];
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Winning SQ:", winningSq?.name ?? "(no match)", "| total SQs:", allQuotations.length);

  if (!winningSq) {
    throw new Error("A submitted Supplier Quotation matching the approved supplier and RFQ is required before creating a Purchase Order.");
  }
  assertQuotationForAward(rfqId, selectedSupplier, winningSq);
  await assertQuotationsAwardEligible(rfqId, [winningSq]);
  const resolvedSupplierId = winningSq.supplier;

  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Selected supplier (approval state):", selectedSupplier);
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Resolved ERPNext supplier ID:", resolvedSupplierId);
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Supplier name (display):", winningSq?.supplier_name ?? selectedSupplier);

  // Validate supplier exists in ERPNext before attempting PO creation
  try {
    await assertSuppliersActive([resolvedSupplierId]);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console
    console.error("[createPOFromRFQ] Supplier validation failed:", {
      selectedSupplier,
      resolvedSupplierId,
      error: msg,
    });
    throw new Error(
      `Supplier "${selectedSupplier}" not found in ERPNext Supplier Master. ` +
      `Please verify the supplier record exists and is active.`
    );
  }

  // 5. Resolve dates and warehouse
  const poTransactionDate = resolvePoTransactionDate();
  const warehouse = await lookupDefaultWarehouse(COMPANY);
  const winnerItems = winningSq?.items ?? [];

  // 5b. If this RFQ went through a completed Reverse Bidding auction, the
  // negotiated final rates in `bid_items` supersede the pre-auction Supplier
  // Quotation rates — otherwise the PO would silently ignore the auction
  // savings. Best-effort and additive: any failure (no auction, fields not
  // provisioned, etc.) leaves the existing SQ-based pricing untouched.
  const winnerRateByItem = new Map<string, number>();
  try {
    const auctions = await apiGet<
      Array<{ name: string; auction_status?: string; winning_supplier?: string }>
    >(
      buildResourceUrl("Reverse Bidding"),
      buildListConfig({
        fields: ["name", "auction_status", "winning_supplier"],
        filters: [["rfq", "=", rfqId]],
        order_by: "modified desc",
        limit_page_length: 5,
      }),
    );
    const completed = (auctions ?? []).find(
      (a) => a.auction_status === "Completed" && a.winning_supplier,
    );
    if (
      completed &&
      (completed.winning_supplier === resolvedSupplierId ||
        completed.winning_supplier === selectedSupplier)
    ) {
      const full = await apiGet<{
        bid_items?: Array<{ supplier: string; item_code: string; current_rate?: number }>;
      }>(buildResourceUrl("Reverse Bidding", completed.name));
      for (const it of full.bid_items ?? []) {
        if (
          (it.supplier === resolvedSupplierId || it.supplier === selectedSupplier) &&
          (it.current_rate ?? 0) > 0
        ) {
          winnerRateByItem.set(it.item_code, it.current_rate!);
        }
      }
      // eslint-disable-next-line no-console
      console.log(
        "[createPOFromRFQ] Applying negotiated auction rates from",
        completed.name,
        "for",
        winnerRateByItem.size,
        "item(s)",
      );
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn("[createPOFromRFQ] Reverse auction rate lookup skipped:", err);
  }

  // 6. Build PO items
  const poItems = (rfq.items ?? []).map((it) => {
    const auctionRate = winnerRateByItem.get(it.item_code);
    const sqItem = winnerItems.find((si) => si.item_code === it.item_code);
    const rate = auctionRate ?? sqItem?.rate ?? 0;
    const scheduleDate = resolvePoItemScheduleDate(it.schedule_date, poTransactionDate);
    return {
      item_code: it.item_code,
      item_name: it.item_name ?? it.item_code,
      description: it.description ?? it.item_name ?? it.item_code,
      qty: it.qty,
      uom: it.uom ?? "Nos",
      rate,
      amount: rate * it.qty,
      schedule_date: scheduleDate,
      warehouse,
      ...(winningSq?.name ? { supplier_quotation: winningSq.name } : {}),
    };
  });

  const poScheduleDate = resolvePoHeaderScheduleDate(
    poItems.map((item) => item.schedule_date),
    poTransactionDate
  );

  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Payload ready — calling createPurchaseOrder...");

  // 7. Create PO via frappe.client.save; the gateway revalidates signature and Finance approval.
  const po = await createPurchaseOrder({
    supplier: resolvedSupplierId,
    company: COMPANY,
    transaction_date: poTransactionDate,
    schedule_date: poScheduleDate,
    remarks: rfq.name,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: poItems as any,
  });

  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] ===== PO CREATED SUCCESSFULLY =====");
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] PO Name:", po.name);
  // eslint-disable-next-line no-console
  console.log("[createPOFromRFQ] Grand Total:", po.grand_total);

  return {
    po,
    poName: po.name,
    supplier: resolvedSupplierId,
    grandTotal: po.grand_total ?? 0,
  };
}

const SQ_DOCTYPE = "Supplier Quotation";

export interface LinkedPORow {
  name: string;
  supplier: string;
  supplier_name: string;
  grand_total: number;
  transaction_date: string;
  remarks?: string;
  rfq_name?: string;
  docstatus?: number;
  status?: string;
}

const LINKED_PO_LIST_FIELDS = [
  "name",
  "supplier",
  "supplier_name",
  "grand_total",
  "transaction_date",
  "docstatus",
  "status",
] as const;

async function listPOsByFilter(
  filters: Filter[],
  limit_page_length = 20
): Promise<LinkedPORow[]> {
  try {
    return await apiGet<LinkedPORow[]>(
      buildResourceUrl(PO_DOCTYPE),
      buildListConfig({
        fields: [...LINKED_PO_LIST_FIELDS],
        filters,
        order_by: "creation desc",
        limit_page_length,
      })
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.warn(
        "[getPOsForRFQ] listPOsByFilter failed:",
        filters,
        err instanceof Error ? err.message : err
      );
    }
    return [];
  }
}

/** Supplier Quotation names linked to an RFQ (via child-table filter). */
async function getSupplierQuotationNamesForRFQ(
  rfqName: string
): Promise<string[]> {
  try {
    const rows = await apiGet<Array<{ name: string }>>(
      buildResourceUrl(SQ_DOCTYPE),
      buildListConfig({
        fields: ["name"],
        filters: [["items.request_for_quotation", "=", rfqName]],
        limit_page_length: 50,
      })
    );
    return [...new Set(rows.map((r) => r.name))];
  } catch {
    return [];
  }
}

function mergeLinkedPOs(...groups: LinkedPORow[][]): LinkedPORow[] {
  const seen = new Set<string>();
  const merged: LinkedPORow[] = [];
  for (const group of groups) {
    for (const row of group) {
      if (!row?.name || seen.has(row.name)) continue;
      seen.add(row.name);
      merged.push(row);
    }
  }
  return merged;
}

/**
 * Match POs explicitly linked to this RFQ via header fields or supplier quotation items.
 */
async function getPOsByItemSignature(
  rfqName: string,
  sqNames: string[] = []
): Promise<LinkedPORow[]> {
  let rfq: RequestForQuotation;
  try {
    rfq = await getRFQ(rfqName);
  } catch {
    return [];
  }

  const suppliers = [
    ...new Set(
      (rfq.suppliers ?? [])
        .map((s) => s.supplier)
        .filter((s): s is string => !!s)
    ),
  ];

  if (suppliers.length === 0) return [];

  const sqSet = new Set(sqNames);
  const candidates = mergeLinkedPOs(
    await listPOsByFilter([["supplier", "in", suppliers]], 50)
  );

  const matched: LinkedPORow[] = [];
  for (const candidate of candidates) {
    try {
      const full = await getPurchaseOrder(candidate.name);
      const headerRemarks = (full as { remarks?: string }).remarks;
      const headerRfqName = (full as { rfq_name?: string }).rfq_name;
      const explicitlyLinked =
        headerRemarks === rfqName || headerRfqName === rfqName;
      const linkedViaSq = (full.items ?? []).some((it) => {
        const sq = (it as { supplier_quotation?: string }).supplier_quotation;
        return !!sq && sqSet.has(sq);
      });

      // Require an explicit RFQ link — item signature alone matches unrelated POs
      // that share the same supplier and line items as another RFQ.
      if (explicitlyLinked || linkedViaSq) {
        matched.push({
          name: full.name,
          supplier: full.supplier,
          supplier_name: full.supplier_name ?? full.supplier,
          grand_total: full.grand_total ?? 0,
          transaction_date: full.transaction_date,
          remarks: headerRemarks,
          rfq_name: headerRfqName,
        });
      }
    } catch {
      /* skip unreadable PO */
    }
  }

  if (import.meta.env.DEV && matched.length > 0) {
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] explicit RFQ link match:", matched);
  }

  return matched;
}

/**
 * Find Purchase Orders created from a given RFQ.
 *
 * Strategies (merged, deduplicated):
 *   1. Child `Purchase Order Item.supplier_quotation` for each SQ on this RFQ
 *   2. POs from RFQ suppliers with explicit RFQ link (remarks, rfq_name, or SQ on items)
 *   3. Header `remarks` / `rfq_name` on fetched PO documents (when set)
 *
 * Note: this ERPNext install rejects list filters on `rfq_name`, `remarks`, and
 * `request_for_quotation` on Purchase Order — those are checked via full-doc
 * fetch inside the item-signature pass instead.
 */
export async function getPOsForRFQ(rfqName: string): Promise<LinkedPORow[]> {
  const sqNames = await getSupplierQuotationNamesForRFQ(rfqName);

  const bySqGroups = await Promise.all(
    sqNames.map((sq) =>
      listPOsByFilter([
        ["Purchase Order Item", "supplier_quotation", "=", sq],
      ])
    )
  );

  const bySupplierQuotation = mergeLinkedPOs(...bySqGroups);
  const byItemSignature = await getPOsByItemSignature(rfqName, sqNames);

  const merged = mergeLinkedPOs(bySupplierQuotation, byItemSignature);

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] RFQ:", rfqName);
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] SQ names:", sqNames);
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] by supplier_quotation:", bySupplierQuotation);
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] by item signature:", byItemSignature);
    // eslint-disable-next-line no-console
    console.log("[getPOsForRFQ] merged:", merged);
  }

  return merged;
}

/**
 * Bulk "which of these RFQs already have a linked Purchase Order?" lookup,
 * for the RFQ LIST view.
 *
 * Performance: replaces the previous N+1 that ran the heavy `getPOsForRFQ()`
 * (multiple list calls + full-document fetches per candidate) once PER RFQ
 * row. For each RFQ we resolve its Supplier Quotations and check, with a
 * single light query, whether any Purchase Order item references them.
 *
 * NOTE: We deliberately do NOT read the Purchase Order `remarks` field here.
 * This ERPNext install rejects `remarks` in `get_list` field selections
 * (`DataError: Field not permitted in query: remarks`), so the link is
 * resolved through the queryable `Supplier Quotation` →
 * `Purchase Order Item.supplier_quotation` chain instead.
 *
 * This is intentionally a lighter heuristic than the detail page's
 * authoritative `getPOsForRFQ()`. The list only needs a fast "Completed"
 * badge; the RFQ detail page still performs the full, exact PO validation.
 * Tolerant: any failure yields an empty set (rows fall back to RFQ status).
 */
/**
 * In-memory cache for all RFQ names that have linked Purchase Orders.
 * Caches for 30s to avoid redundant calls across list queries and KPI cards.
 */
let _allRfqNamesWithPOCache: { at: number; data: Set<string> } | null = null;
let _allRfqNamesWithPOInflight: Promise<Set<string>> | null = null;

export function invalidateAllRfqNamesWithPOCache(): void {
  _allRfqNamesWithPOCache = null;
}

/**
 * Global batch lookup of all RFQs that have at least one linked Purchase Order.
 *
 * Efficient 2-hop query without N+1:
 *   1. Read all active Purchase Orders with their items.supplier_quotation
 *   2. Read all Supplier Quotations linked to those POs with items.request_for_quotation
 *   3. Collect distinct RFQ names
 *
 * Runs in < 700ms and returns the complete, authoritative set of RFQs with POs.
 */
export async function getAllRfqNamesWithPO(): Promise<Set<string>> {
  const now = Date.now();
  if (_allRfqNamesWithPOCache && now - _allRfqNamesWithPOCache.at < 30_000) {
    return _allRfqNamesWithPOCache.data;
  }
  if (_allRfqNamesWithPOInflight) {
    return _allRfqNamesWithPOInflight;
  }

  _allRfqNamesWithPOInflight = (async (): Promise<Set<string>> => {
    try {
      // Step 1: Fetch PO items referencing Supplier Quotations
      const poRows = await apiGet<Array<{ name: string; supplier_quotation?: string }>>(
        buildResourceUrl(PO_DOCTYPE),
        buildListConfig({
          fields: ["name", "items.supplier_quotation"],
          filters: [["docstatus", "!=", 2]],
          limit_page_length: 1000,
        })
      );

      const sqsWithPo = Array.from(
        new Set(
          (poRows ?? [])
            .map((r) =>
              (
                r.supplier_quotation ??
                (r as Record<string, unknown>)["items.supplier_quotation"]
              )?.toString().trim()
            )
            .filter((sq): sq is string => Boolean(sq))
        )
      );

      if (sqsWithPo.length === 0) {
        const empty = new Set<string>();
        _allRfqNamesWithPOCache = { at: Date.now(), data: empty };
        return empty;
      }

      // Step 2: Fetch SQs referencing RFQs
      const sqRows = await apiGet<Array<{ name: string; request_for_quotation?: string }>>(
        buildResourceUrl(SQ_DOCTYPE),
        buildListConfig({
          fields: ["name", "items.request_for_quotation"],
          filters: [
            ["name", "in", sqsWithPo],
            ["docstatus", "!=", 2],
          ],
          limit_page_length: 1000,
        })
      );

      const rfqSet = new Set<string>();
      for (const row of sqRows ?? []) {
        const rfq = (
          row.request_for_quotation ??
          (row as Record<string, unknown>)["items.request_for_quotation"]
        )?.toString().trim();
        if (rfq) rfqSet.add(rfq);
      }

      _allRfqNamesWithPOCache = { at: Date.now(), data: rfqSet };
      return rfqSet;
    } catch (err) {
      if (import.meta.env.DEV) {
        // eslint-disable-next-line no-console
        console.warn(
          "[getAllRfqNamesWithPO] Batch PO lookup failed, returning empty set:",
          err instanceof Error ? err.message : err
        );
      }
      return new Set<string>();
    }
  })().finally(() => {
    _allRfqNamesWithPOInflight = null;
  });

  return _allRfqNamesWithPOInflight;
}

export async function getRFQNamesWithPO(
  rfqNames: string[]
): Promise<Set<string>> {
  const matched = new Set<string>();
  if (rfqNames.length === 0) return matched;

  try {
    const all = await getAllRfqNamesWithPO();
    for (const name of rfqNames) {
      if (all.has(name)) matched.add(name);
    }
    return matched;
  } catch (err) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.warn(
        "[getRFQNamesWithPO] PO lookup failed:",
        err instanceof Error ? err.message : err
      );
    }
    return matched;
  }
}

/** Return the first Purchase Order linked to an RFQ, or null. */
export async function getPurchaseOrderByRFQ(
  rfqName: string
): Promise<LinkedPORow | null> {
  const rows = await getPOsForRFQ(rfqName);
  return rows[0] ?? null;
}

/** Throws when a Purchase Order already exists for the RFQ. */
/** RFQ that has cleared both Legal and Finance review but has no PO yet. */
export interface ApprovedRFQRow {
  rfq: string;
  supplier: string;
  approved_value: number;
  approval_date: string;
  submitted_by: string;
}

/**
 * RFQs that have fully cleared Legal + Finance review (ERPNext `Legal
 * Document Review`: `review_status = "Approved"` AND
 * `finance_status = "Approved"`) and do not yet have a Purchase Order.
 *
 * This is the single ERPNext-backed definition of "Ready for PO" shared by
 * the New PO Queue page and the Admin/Procurement dashboard KPI — neither
 * may derive this count from a client-side cache.
 */
export async function getApprovedRFQsAwaitingPO(): Promise<ApprovedRFQRow[]> {
  const financeApproved = await getLegalDocsByFinanceStatus({ status: "Approved" });
  const readyRows = financeApproved.filter(
    (doc) => isRfqReadyForPurchaseOrder(doc) && doc.rfq_name
  );

  const withPoCheck = await Promise.all(
    readyRows.map(async (doc) => {
      let hasPO = false;
      try {
        const pos = await getPOsForRFQ(doc.rfq_name!);
        hasPO = pos.length > 0;
      } catch {
        hasPO = false;
      }
      return { doc, hasPO };
    })
  );

  const items: ApprovedRFQRow[] = withPoCheck
    .filter(({ hasPO }) => !hasPO)
    .map(({ doc }) => ({
      rfq: doc.rfq_name!,
      supplier: doc.supplier || "—",
      approved_value: doc.grand_total ?? 0,
      approval_date:
        doc.finance_approved_on ?? doc.approved_on ?? doc.submission_date ?? "",
      submitted_by: doc.procurement_manager ?? "—",
    }));

  items.sort((a, b) => (b.approval_date ?? "").localeCompare(a.approval_date ?? ""));
  return items;
}

export async function assertNoPOForRFQ(rfqName: string): Promise<void> {
  const existing = await getPOsForRFQ(rfqName);
  if (existing.length > 0) {
    throw new Error(
      `Purchase Order already exists for this RFQ (${existing[0].name})`
    );
  }
}

/** Update an existing Purchase Order. */
export async function updatePurchaseOrder(
  name: string,
  data: Partial<PurchaseOrder>
): Promise<PurchaseOrder> {
  return apiPut<PurchaseOrder>(buildResourceUrl(PO_DOCTYPE, name), data);
}

/**
 * Submit a Purchase Order — transitions docstatus 0 → 1.
 *
 * Uses the resource PUT approach:
 *  1. GET the latest doc to capture its exact `modified` timestamp.
 *  2. PUT { docstatus: 1, modified } to advance the document to Submitted.
 */
export async function submitPurchaseOrder(
  name: string
): Promise<PurchaseOrder> {
<<<<<<< HEAD
=======
  const currentUserRole = useAuthStore.getState().user?.role;
  if (currentUserRole && !canSubmitPurchaseOrder(currentUserRole)) {
    throw new Error(
      "Purchase Order submission is restricted to authorized roles. Procurement Manager has read-only access."
    );
  }
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  const endpoint = buildResourceUrl(PO_DOCTYPE, name);

  // eslint-disable-next-line no-console
  console.log("[PO Submit] Backend method: PUT", endpoint);

  const fresh = await apiGet<PurchaseOrder>(endpoint);
  const modified =
    (fresh as { modified?: string }).modified ??
    (fresh as { data?: { modified?: string } }).data?.modified;

  // eslint-disable-next-line no-console
  console.log("[PO Submit] Document:", { name, modified, status: fresh.status });

  const payload: Record<string, unknown> = { docstatus: 1 };
  if (modified) payload.modified = modified;

  try {
    const response = await apiPut<PurchaseOrder>(endpoint, payload);
    // eslint-disable-next-line no-console
    console.log("[PO Submit] SUCCESS:", { name, status: response.status });
    return response;
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : String(err);
    // eslint-disable-next-line no-console
    console.error("[PO Submit] FAILED", {
      endpoint,
      poName: name,
      payload,
      errorMessage: errMsg,
      axiosStatus: (err as { response?: { status?: number } })?.response?.status,
      axiosData: (err as { response?: { data?: unknown } })?.response?.data,
    });

    if (/server.?script/i.test(errMsg) || /safe_exec/i.test(errMsg)) {
      throw new Error(
        "PO submission blocked by a Server Script in ERPNext. " +
        "An administrator must disable or delete Server Scripts configured " +
        "for the Purchase Order DocType in ERPNext Setup."
      );
    }

    throw err;
  }
}

/* -------------------------------------------------------------------------- */
/*  Purchase Receipt (GRN)                                                    */
/* -------------------------------------------------------------------------- */

/** List Purchase Receipts (Goods Receipt Notes). */
export async function getPurchaseReceipts(
  filters?: ListParams
): Promise<PurchaseReceipt[]> {
  return apiGet<PurchaseReceipt[]>(
    buildResourceUrl(PRECEIPT_DOCTYPE),
    buildListConfig({
      fields: [
        "name",
        "supplier",
        "supplier_name",
        "status",
        "posting_date",
        "grand_total",
        "modified",
      ],
      order_by: "modified desc",
      limit_page_length: 50,
      ...filters,
    })
  );
}

/**
 * A fully-resolved Goods Receipt row for the warehouse GRN List page:
 * header fields plus per-receipt aggregates (Purchase Order, warehouse,
 * total items, accepted/rejected quantities) derived from its child items.
 */
export interface GrnListRow {
  name: string;
  supplier?: string;
  supplier_name?: string;
  status?: PurchaseReceiptStatus;
  posting_date?: string;
  modified?: string;
  creation?: string;
  owner?: string;
  total_qty?: number;
  grand_total?: number;
  currency?: string;
  docstatus?: number;
  purchase_order?: string;
  /** Resolved display warehouse: single warehouse name or "Multiple Warehouses". */
  warehouse?: string;
  /** Header default warehouse (Purchase Receipt.set_warehouse), used as fallback. */
  set_warehouse?: string;
  total_items: number;
  accepted_qty: number;
  rejected_qty: number;
}

interface GrnAggregate {
  purchase_order?: string;
  /** Distinct warehouses across all Purchase Receipt Item rows for this GRN. */
  warehouses: Set<string>;
  total_items: number;
  accepted_qty: number;
  rejected_qty: number;
}

/**
 * Aggregate Purchase Receipt Item child rows for a set of GRNs in one pass.
 * Names are chunked to keep the `in` filter (and URL) within safe limits and
 * fetched in parallel. Never throws — a failed chunk contributes nothing.
 */
async function fetchGrnItemAggregates(
  names: string[]
): Promise<Map<string, GrnAggregate>> {
  const map = new Map<string, GrnAggregate>();
  if (names.length === 0) return map;

  const CHUNK = 50;
  const chunks: string[][] = [];
  for (let i = 0; i < names.length; i += CHUNK) {
    chunks.push(names.slice(i, i + CHUNK));
  }

  type PrItemRow = {
    parent?: string;
    purchase_order?: string;
    warehouse?: string;
    qty?: number;
    rejected_qty?: number;
  };

  const results = await Promise.all(
    chunks.map((chunk) =>
      apiGet<PrItemRow[]>(buildResourceUrl("Purchase Receipt Item"), {
        ...buildListConfig({
          fields: ["parent", "purchase_order", "warehouse", "qty", "rejected_qty"],
          filters: [["parent", "in", chunk]],
          limit_page_length: 5000,
        }),
        ...withSilent(),
      }).catch(() => [] as PrItemRow[])
    )
  );

  for (const rows of results) {
    for (const row of rows ?? []) {
      if (!row.parent) continue;
      const agg =
        map.get(row.parent) ??
        {
          total_items: 0,
          accepted_qty: 0,
          rejected_qty: 0,
          warehouses: new Set<string>(),
        };
      agg.total_items += 1;
      agg.accepted_qty += row.qty ?? 0;
      agg.rejected_qty += row.rejected_qty ?? 0;
      if (!agg.purchase_order && row.purchase_order) {
        agg.purchase_order = row.purchase_order;
      }
      if (row.warehouse) agg.warehouses.add(row.warehouse);
      map.set(row.parent, agg);
    }
  }

  return map;
}

/**
 * Fetch all Goods Receipt Notes (Purchase Receipts) for the warehouse GRN List,
 * enriched with per-receipt aggregates from their child items. Live ERPNext
 * data only — no demo/static rows. Degrades to an empty list on failure.
 */
export async function getGrnList(params?: {
  filters?: Filter[];
  limit?: number;
}): Promise<GrnListRow[]> {
  const headers = await apiGet<Array<Partial<GrnListRow>>>(
    buildResourceUrl(PRECEIPT_DOCTYPE),
    {
      ...buildListConfig({
        fields: [
          "name",
          "supplier",
          "supplier_name",
          "status",
          "posting_date",
          "creation",
          "owner",
          "total_qty",
          "grand_total",
          "currency",
          "docstatus",
          "set_warehouse",
        ],
        filters: params?.filters,
        order_by: "creation desc",
        limit_page_length: params?.limit ?? 500,
      }),
      ...withSilent(),
    }
  ).catch(() => [] as Array<Partial<GrnListRow>>);

  const list = headers ?? [];
  const names = list
    .map((h) => h.name)
    .filter((n): n is string => !!n);
  const aggregates = await fetchGrnItemAggregates(names);

  return list.map((h) => {
    const agg =
      aggregates.get(h.name ?? "") ??
      {
        total_items: 0,
        accepted_qty: 0,
        rejected_qty: 0,
        warehouses: new Set<string>(),
      };

    // Resolve the warehouse for display: a single warehouse name when all
    // items share one, "Multiple Warehouses" when they differ, otherwise fall
    // back to the header default warehouse (set_warehouse). Never blank when
    // any warehouse data exists.
    const distinctWarehouses = Array.from(agg.warehouses);
    const warehouse =
      distinctWarehouses.length > 1
        ? "Multiple Warehouses"
        : distinctWarehouses.length === 1
          ? distinctWarehouses[0]
          : h.set_warehouse || undefined;

    return {
      name: h.name ?? "",
      supplier: h.supplier,
      supplier_name: h.supplier_name,
      status: h.status,
      posting_date: h.posting_date,
      creation: h.creation,
      owner: h.owner,
      total_qty: h.total_qty,
      grand_total: h.grand_total,
      currency: h.currency,
      docstatus: h.docstatus,
      purchase_order: agg.purchase_order,
      warehouse,
      set_warehouse: h.set_warehouse,
      total_items: agg.total_items,
      accepted_qty: agg.accepted_qty,
      rejected_qty: agg.rejected_qty,
    };
  });
}

/**
 * Cancel a submitted Purchase Receipt (docstatus 1 → 2). ERPNext enforces the
 * real permission/stock-ledger rules; if it rejects the cancel, the caller
 * surfaces a friendly message. The current `modified` timestamp is included to
 * avoid a document-timestamp mismatch.
 */
export async function cancelPurchaseReceipt(
  name: string
): Promise<PurchaseReceipt> {
  assertCanManageGRN();
  const fresh = await apiGet<PurchaseReceipt>(
    buildResourceUrl(PRECEIPT_DOCTYPE, name)
  );
  const modified = (fresh as { modified?: string }).modified;
  const payload: Record<string, unknown> = { docstatus: 2 };
  if (modified) payload.modified = modified;

  return apiPut<PurchaseReceipt>(
    buildResourceUrl(PRECEIPT_DOCTYPE, name),
    payload,
    { ...withSilent() }
  );
}

/**
 * Fetch all Purchase Receipts (GRNs) linked to a specific Purchase Order.
 *
 * Uses a child-table 4-tuple filter `["Purchase Receipt Item",
 * "purchase_order", "=", poName]` which is the standard ERPNext way to
 * query a parent doctype by a field that lives in its child table.
 *
 * Returns an empty array on error so callers never have to guard against null.
 */
export async function getGRNsForPO(
  poName: string
): Promise<
  Array<{
    name: string;
    supplier?: string;
    supplier_name?: string;
    posting_date?: string;
    status?: string;
    grand_total?: number;
    /** 0 = Draft, 1 = Submitted, 2 = Cancelled */
    docstatus?: number;
    modified?: string;
  }>
> {
  try {
    return await apiGet(
      buildResourceUrl(PRECEIPT_DOCTYPE),
      buildListConfig({
        fields: [
          "name",
          "supplier",
          "supplier_name",
          "posting_date",
          "status",
          "grand_total",
          "docstatus",
          "modified",
        ],
        filters: [
          ["Purchase Receipt Item", "purchase_order", "=", poName],
        ],
        order_by: "modified desc",
        limit_page_length: 20,
      })
    ) as Array<{
      name: string;
      supplier?: string;
      supplier_name?: string;
      posting_date?: string;
      status?: string;
      grand_total?: number;
      docstatus?: number;
      modified?: string;
    }>;
  } catch {
    return [];
  }
}

/** Fetch a single Purchase Receipt by `name`. */
export async function getPurchaseReceipt(
  name: string
): Promise<PurchaseReceipt> {
  return apiGet<PurchaseReceipt>(buildResourceUrl(PRECEIPT_DOCTYPE, name));
}

/**
 * Update an existing Purchase Receipt (GRN).
 * When `allowSignedEsignFields` is set, only allowlisted e-sign fields may be
 * written on an already-signed GRN (see warehouseSignatureIntegrity).
 */
export async function updatePurchaseReceipt(
  name: string,
  data: Partial<PurchaseReceipt> | Record<string, unknown>,
  opts?: { allowSignedEsignFields?: boolean; silent?: boolean },
): Promise<PurchaseReceipt> {
  const endpoint = buildResourceUrl(PRECEIPT_DOCTYPE, name);
  let payload: Record<string, unknown> = { ...data };

  // Never mutate Warehouse E-Sign Envelope on a submitted GRN.
  if (Object.prototype.hasOwnProperty.call(payload, "warehouse_esign_envelope")) {
    try {
      const fresh = await apiGet<PurchaseReceipt>(endpoint);
      if (Number(fresh?.docstatus) === 1) {
        delete payload.warehouse_esign_envelope;
      }
    } catch {
      delete payload.warehouse_esign_envelope;
    }
  }

  if (opts?.allowSignedEsignFields) {
    const { assertSignedGrnMutationAllowed } = await import(
      "./warehouseSignatureIntegrity"
    );
    const fresh = await apiGet<PurchaseReceipt>(endpoint);
    if (Number(fresh?.docstatus) === 1) {
      delete payload.warehouse_esign_envelope;
    }
    assertSignedGrnMutationAllowed(fresh, payload);
  }

  return apiPut<PurchaseReceipt>(
    endpoint,
    payload,
    opts?.silent ? withSilent() : undefined,
  );
}

/**
 * Create a Purchase Receipt (GRN). Dates are normalized to YYYY-MM-DD.
 *
 * Future-date policy is enforced server-side by a Before Validate Server
 * Script that checks Stock Settings > allow_future_grn_dates.  The
 * frontend does NOT need to send any special flags or use alternate API
 * endpoints — the standard resource API is used for all environments.
 *
 * Setup: `node scripts/setup-future-grn.mjs`
 */
export async function createPurchaseReceipt(
  data: Partial<PurchaseReceipt>
): Promise<PurchaseReceipt> {
  assertCanManageGRN();
  // eslint-disable-next-line no-console
  console.log("[createPurchaseReceipt] posting_date before buildGrnPayload:", data.posting_date);
  const payload = buildGrnPayload({ ...data });
  // eslint-disable-next-line no-console
  console.log("[createPurchaseReceipt] posting_date after buildGrnPayload (Axios body):", payload.posting_date);

  // eslint-disable-next-line no-console
  console.group("GRN CREATE DEBUG");
  // eslint-disable-next-line no-console
  console.log("Supplier:", payload.supplier);
  // eslint-disable-next-line no-console
  console.log("Company:", payload.company);
  // eslint-disable-next-line no-console
  console.log("Posting Date (YYYY-MM-DD wire):", payload.posting_date);
  // eslint-disable-next-line no-console
  console.log("Posting Time:", payload.posting_time);
  // eslint-disable-next-line no-console
  console.log("set_posting_time:", payload.set_posting_time);
  // eslint-disable-next-line no-console
  console.log("Currency:", payload.currency);
  // eslint-disable-next-line no-console
  console.log("Items count:", payload.items?.length ?? 0);
  // eslint-disable-next-line no-console
  console.log("Items:", JSON.stringify(payload.items, null, 2));
  // eslint-disable-next-line no-console
  console.log("[GRN PAYLOAD]", JSON.parse(JSON.stringify(payload)));
  // eslint-disable-next-line no-console
  console.groupEnd();

  try {
    const response = await apiPost<PurchaseReceipt>(
      buildResourceUrl(PRECEIPT_DOCTYPE),
      payload,
      { ...withSilent() }
    );
    // eslint-disable-next-line no-console
    console.log("[GRN CREATE SUCCESS]", response);
    return response;
  } catch (err: unknown) {
    const axErr = err as { response?: { status?: number; data?: unknown }; message?: string };
    // eslint-disable-next-line no-console
    console.group("GRN CREATE FAILED");
    // eslint-disable-next-line no-console
    console.error("Error message:", axErr.message);
    // eslint-disable-next-line no-console
    console.error("HTTP Status:", axErr.response?.status);
    // eslint-disable-next-line no-console
    console.error("ERPNext Response:", axErr.response?.data);
    // eslint-disable-next-line no-console
    console.error("[GRN PAYLOAD sent]", JSON.parse(JSON.stringify(payload)));
    // eslint-disable-next-line no-console
    console.groupEnd();
    throw err;
  }
}

/**
 * Submit a Purchase Receipt — transitions docstatus 0 → 1.
 *
 * Uses the resource PUT approach (same as submitPurchaseOrder / submitRFQ)
 * because `frappe.client.submit(doctype, docname)` raises
 * "submit() missing 1 required positional argument: 'doc'".
 */
export async function submitPurchaseReceipt(
  name: string
): Promise<PurchaseReceipt> {
  assertCanManageGRN();
  const fresh = await apiGet<PurchaseReceipt>(
    buildResourceUrl(PRECEIPT_DOCTYPE, name)
  );
  const modified =
    (fresh as { modified?: string }).modified ??
    (fresh as { data?: { modified?: string } }).data?.modified;

  // eslint-disable-next-line no-console
  console.log("[GRN] Submitting:", { name, modified });

  const payload: Record<string, unknown> = { docstatus: 1 };
  if (modified) payload.modified = modified;

  // eslint-disable-next-line no-console
  console.log("[GRN] Submit payload:", JSON.stringify(payload));

  const response = await apiPut<PurchaseReceipt>(
    buildResourceUrl(PRECEIPT_DOCTYPE, name),
    payload
  );

  // eslint-disable-next-line no-console
  console.log("[GRN] Submit response:", response);
  return response;
}

/* -------------------------------------------------------------------------- */
/*  Cost Centers                                                               */
/*  (Used in Material Request form to pick the charging cost center.)         */
/* -------------------------------------------------------------------------- */

/** List Cost Centers — used to populate hierarchy pickers. */
export async function getCostCentres(
  filters?: ListParams
): Promise<CostCenter[]> {
  return apiGet<CostCenter[]>(
    buildResourceUrl("Cost Center"),
    buildListConfig({
      fields: [
        "name",
        "cost_center_name",
        "parent_cost_center",
        "is_group",
        "company",
        "modified",
      ],
      order_by: "modified desc",
      limit_page_length: 100,
      ...filters,
    })
  );
}

/** Fetch a single Cost Center by `name`. */
export async function getCostCentre(name: string): Promise<CostCenter> {
  return apiGet<CostCenter>(buildResourceUrl("Cost Center", name));
}
