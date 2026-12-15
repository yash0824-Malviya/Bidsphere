/**
 * BidSphere Material Request workflow API.
 *
 * Uses ERPNext standard Material Request + Stock Entry for material issue.
 * Workflow status is stored in `custom_bidsphere_status` when provisioned via
 * scripts/setup-material-request-workflow.mjs. List queries never filter on
 * custom fields (client-side filter) and fall back to standard fields if a
 * custom field is not queryable.
 * RFQ integration is in createRFQFromMaterialRequest.ts — not here.
 */

import {
  apiDelete,
  apiGet,
  apiPost,
  apiPut,
  buildListConfig,
  buildResourceUrl,
  COMPANY,
  getCount,
  withSilent,
  withoutNetworkRetry,
  getApiErrorMessage,
} from "./erpnext";
import type { Filter } from "./erpnext";
import {
  erpErrorMessage,
  isFieldPermissionError,
  nextFieldsAfterPermissionError,
} from "../utils/erpListFieldRetry";
import {
  createMaterialRequest,
  getMaterialRequest,
  submitMaterialRequest,
  submitMaterialRequestDocument,
  updateMaterialRequest,
  type MaterialRequestPayload,
} from "./purchasing";
import { lookupDefaultWarehouse } from "./sourcing";
import { overlayMrStatusFromReceipts } from "./mrPendingAcceptanceOverlay";
import { parseForwardedItemsJsonFromRemarks } from "../utils/warehouseIssueFulfillmentSync";
import {
  applyCostCentersToStockEntryDoc,
  fetchMrItemCostCenters,
} from "./stockEntryCostCenter";
import { assertMaterialRequestIsWarehouseCompany } from "./warehouseCompany";
import type { MaterialRequest, MaterialRequestItem } from "../types/erpnext";
import { assertProcurementTypeCategory } from "../config/procurementCategory";
import {
  ADMIN_REVIEW_STATUSES,
  MR_PROCUREMENT_TYPE_FIELD,
  MR_PROCUREMENT_CATEGORY_FIELD,
  MR_REQUEST_MODE_FIELD,
  MR_WORKFLOW_FIELD,
  normalizeWorkflowStatus,
  resolveProcurementType,
  resolveRequestMode,
  toErpBidsphereStatus,
  type MaterialRequestMode,
  type MaterialRequestPriority,
  type MaterialRequestProcurementType,
  type MaterialRequestStockCheck,
  type MaterialRequestStockLine,
  type MaterialRequestWorkflowFields,
  type MaterialRequestWorkflowStatus,
} from "../types/materialRequestWorkflow";
import { nowERPDateTime, toERPDateTime, todayERPNextDate } from "../utils/erpDate";
import { hydrateMaterialRequestItemsWithAttachments } from "../utils/materialRequestItemFiles";
import {
  nonNegativeQty,
  resolveInventoryStockStatus,
} from "../utils/inventoryStock";
import {
  assertCanIssueQuantity,
  resolveLineActionPlan,
} from "../utils/warehouseStockActionRules";
import { WAREHOUSE_POLICY } from "../config/warehousePolicy";
import { getAvailableQty, getItemStockAcrossWarehouses } from "./warehouseInventoryService";
import { sanitizeFrappeError } from "../utils/friendlyError";

const MR_DOCTYPE = "Material Request";

export const MR_WORKFLOW_STATUSES: MaterialRequestWorkflowStatus[] = [
  "Draft",
  "Submitted",
  "Admin Review",
  "Under Warehouse Review",
  "Stock Available",
  "Material Issued",
  "Pending Department Acceptance",
  "Procurement Required",
  "Forwarded to Procurement",
  "RFQ Created",
  "Completed",
  "Cancelled",
];

/** MRs awaiting warehouse action (stock check, issue, or forward). */
export const WAREHOUSE_PENDING_STATUSES: MaterialRequestWorkflowStatus[] = [
  "Submitted",
  "Admin Review", // legacy Indirect rows — warehouse picks these up
  "Under Warehouse Review",
  "Stock Available",
];

/** MRs visible on the warehouse dashboard tallies. */
export const WAREHOUSE_DASHBOARD_STATUSES: MaterialRequestWorkflowStatus[] = [
  "Submitted",
  "Under Warehouse Review",
  "Stock Available",
  "Material Issued",
  "Pending Department Acceptance",
  "Procurement Required",
];

const LOG_PREFIX = "[Material Request API]";

function logMrApi(
  phase: "request" | "response" | "processed",
  detail: unknown,
) {
  if (!import.meta.env.DEV) return;
  console.log(`${LOG_PREFIX} ${phase}:`, detail);
}

export type MaterialRequestWorkflowRecord = MaterialRequest &
  MaterialRequestWorkflowFields;

export interface MaterialRequestUserIdentity {
  email?: string;
  name?: string;
  fullName?: string;
}

function normalizeIdentityValue(
  value: string | undefined | null,
): string | null {
  const normalized = value?.trim().toLowerCase();
  return normalized ? normalized : null;
}

export function buildMaterialRequestIdentitySet(
  identity: MaterialRequestUserIdentity | undefined,
): Set<string> {
  const values = [identity?.email, identity?.name, identity?.fullName]
    .map((value) => normalizeIdentityValue(value))
    .filter((value): value is string => Boolean(value));
  return new Set(values);
}

export function isMaterialRequestOwnedByUser(
  mr: MaterialRequestWorkflowRecord,
  identity: MaterialRequestUserIdentity | undefined,
): boolean {
  const identities = buildMaterialRequestIdentitySet(identity);
  if (identities.size === 0) return true;

  return [mr.owner, mr.custom_requested_by, mr.requested_by]
    .map((value) => normalizeIdentityValue(value))
    .some((value) => value !== null && identities.has(value));
}

export interface CreateMaterialRequestWorkflowInput {
  company?: string;
  transaction_date?: string;
  schedule_date?: string;
  department?: string;
  procurement_type?: MaterialRequestProcurementType;
  procurement_category?: string;
  /** Existing (default/legacy) | New — item not yet in Item Master */
  request_mode?: MaterialRequestMode;
  priority?: MaterialRequestPriority;
  purpose?: string;
  requested_by?: string;
  remarks?: string;
  items: Array<
    Partial<MaterialRequestItem> & {
      item_code: string;
      item_name?: string;
      qty: number | string;
      warehouse?: string;
      schedule_date?: string;
      description?: string;
      uom?: string;
      item_group?: string;
    }
  >;
}

const MR_LIST_FIELDS_STANDARD = [
  "name",
  "creation",
  "status",
  "transaction_date",
  "schedule_date",
  "modified",
  "modified_by",
  "owner",
  "company",
  "material_request_type",
  "docstatus",
  // NOTE: never include `remarks` here — ERPNext rejects it on
  // /api/resource/Material Request list queries (HTTP 417 DataError:
  // "Field not permitted in query: remarks"). Read remarks only via
  // get_doc / fetchMaterialRequestWorkflow after listing.
] as const;

/**
 * Custom workflow fields safe for /api/resource list `fields=`.
 *
 * NEVER include:
 *   - remarks (417 Field not permitted)
 *   - Small Text customs: custom_purpose, custom_*_remarks (same 417 class)
 *   - custom_request_mode (417 on this ERP site — not in list permission)
 *   - custom_forwarded_* (417 — optional fields, often not provisioned for list)
 * Read those only via get_doc / fetchMaterialRequestWorkflow.
 */
const MR_CUSTOM_QUERY_FIELDS = [
  MR_WORKFLOW_FIELD,
  MR_PROCUREMENT_TYPE_FIELD,
  "custom_department",
  "custom_priority",
  "custom_linked_rfq",
  "custom_requested_by",
] as const;

const MR_LIST_FIELDS_FULL: string[] = [
  ...MR_LIST_FIELDS_STANDARD,
  ...MR_CUSTOM_QUERY_FIELDS,
];

/** Fields permanently rejected by ERP list queries (process lifetime). */
const mrUnsupportedListFields = new Set<string>();

/** Avoid repeating failed list queries when custom fields are absent or not queryable. */
let mrListUsesCustomFields: boolean | null = null;

/** Bump when list field sets change so a prior 417 cache cannot stick on STANDARD-only. */
const MR_LIST_FIELDS_REVISION = 4;
let mrListFieldsRevisionSeen = 0;

function mrListFieldsForAttempt(preferCustom: boolean): string[] {
  const base = preferCustom
    ? MR_LIST_FIELDS_FULL
    : [...MR_LIST_FIELDS_STANDARD];
  return base.filter((f) => !mrUnsupportedListFields.has(f));
}

function mrListFieldModes(): Array<{ fields: string[]; useCustom: boolean }> {
  if (mrListFieldsRevisionSeen !== MR_LIST_FIELDS_REVISION) {
    mrListFieldsRevisionSeen = MR_LIST_FIELDS_REVISION;
    mrListUsesCustomFields = null;
    mrUnsupportedListFields.clear();
  }
  if (mrListUsesCustomFields === false) {
    return [{ fields: mrListFieldsForAttempt(false), useCustom: false }];
  }
  // Always keep STANDARD as a same-request fallback — a sticky "custom OK"
  // cache must not prevent recovery when ERP later rejects a field.
  return [
    { fields: mrListFieldsForAttempt(true), useCustom: true },
    { fields: mrListFieldsForAttempt(false), useCustom: false },
  ];
}

function linkedRfqFromRemarks(remarks?: string | null): string | undefined {
  if (!remarks) return undefined;
  const match = remarks.match(/\[BidSphere RFQ:([^\]]+)\]/);
  return match?.[1]?.trim() || undefined;
}

/**
 * Resolve linked RFQ name from MR fields (custom link + BidSphere tags).
 * Does not hit the RFQ Item table — use {@link findRfqNameForMaterialRequest}
 * when the custom field may be missing after a partial save.
 */
export function getLinkedRfqName(
  doc: MaterialRequestWorkflowRecord | null | undefined,
): string | undefined {
  if (!doc) return undefined;
  const fromField = String(doc.custom_linked_rfq ?? "").trim();
  if (fromField) return fromField;
  return (
    linkedRfqFromRemarks(doc.remarks) ||
    linkedRfqFromRemarks(doc.custom_warehouse_remarks) ||
    linkedRfqFromRemarks(doc.custom_procurement_remarks)
  );
}

function linkedRfqFromDoc(
  doc: MaterialRequestWorkflowRecord,
): string | undefined {
  return getLinkedRfqName(doc);
}

/**
 * Look up an existing RFQ via Request for Quotation Item.material_request.
 * Source of truth when `custom_linked_rfq` was not persisted.
 */
export async function findRfqNameForMaterialRequest(
  mrName: string,
): Promise<string | undefined> {
  const name = String(mrName || "").trim();
  if (!name) return undefined;
  try {
    const rows = await apiGet<Array<{ parent?: string; material_request?: string }>>(
      buildResourceUrl("Request for Quotation Item"),
      buildListConfig({
        fields: ["parent", "material_request"],
        filters: [["material_request", "=", name]],
        limit_page_length: 1,
        order_by: "creation asc",
      }),
    );
    const parent = String(rows?.[0]?.parent ?? "").trim();
    return parent || undefined;
  } catch {
    return undefined;
  }
}

/** Batch MR name → RFQ parent for procurement queue enrichment. */
export async function batchFindRfqNamesForMaterialRequests(
  mrNames: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const names = [...new Set(mrNames.map((n) => String(n || "").trim()).filter(Boolean))];
  if (names.length === 0) return out;
  try {
    const rows = await apiGet<Array<{ parent?: string; material_request?: string }>>(
      buildResourceUrl("Request for Quotation Item"),
      buildListConfig({
        fields: ["parent", "material_request"],
        filters: [["material_request", "in", names]],
        limit_page_length: Math.min(1000, Math.max(names.length * 4, 50)),
        order_by: "creation asc",
      }),
    );
    for (const row of rows ?? []) {
      const mr = String(row.material_request ?? "").trim();
      const parent = String(row.parent ?? "").trim();
      if (mr && parent && !out.has(mr)) out.set(mr, parent);
    }
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR] batch RFQ lookup failed:", err);
    }
  }
  return out;
}

function workflowStatusFromStandardFields(
  doc: MaterialRequestWorkflowRecord,
): MaterialRequestWorkflowStatus {
  const docstatus = doc.docstatus ?? 0;
  const stdStatus = (doc.status ?? "").trim();

  if (docstatus === 0) return "Draft";
  if (docstatus === 2 || stdStatus === "Cancelled" || stdStatus === "Stopped") {
    return "Cancelled";
  }
  if (stdStatus === "Issued") {
    return doc.material_request_type === "Material Issue"
      ? "Material Issued"
      : "Completed";
  }

  // Fallback only when `custom_bidsphere_status` is unset/unavailable.
  // Department Material Issue MRs → Under Warehouse Review after submit.
  // Warehouse-created Purchase shortfall MRs must NOT use this fallback (they
  // carry BidSphere Status=Draft in ERP); mis-labeling them as Under Warehouse
  // Review made Department show them while Pending Review correctly hid them.
  if (doc.material_request_type === "Purchase") {
    if (linkedRfqFromDoc(doc)) return "RFQ Created";
    // Prefer "Submitted" over fake warehouse-queue status when BidSphere
    // status is missing — avoids phantom Pending Review rows.
    if (docstatus === 1) return "Submitted";
  }

  if (docstatus === 1 && doc.material_request_type === "Material Issue") {
    return "Under Warehouse Review";
  }
  if (docstatus === 1) return "Submitted";

  return "Draft";
}

/**
 * Detect Purchase MRs created by Warehouse "Forward to Procurement". These must
 * resolve as forwarded even when `custom_bidsphere_status` was never persisted
 * (draft save without workflow fields, or a swallowed status write).
 */
export function isWarehouseCreatedPurchaseMr(
  doc: MaterialRequestWorkflowRecord,
): boolean {
  if (doc.material_request_type !== "Purchase") return false;
  const blob = [
    doc.remarks,
    doc.custom_warehouse_remarks,
    doc.custom_purpose,
    ...(doc.items ?? []).map((i) => i.description),
  ]
    .filter(Boolean)
    .join("\n");
  return /Created from warehouse decision|Shortfall from\s|\[BidSphere:ForwardedItems:/i.test(
    blob,
  );
}

/**
 * Department source MR for a Warehouse-created Purchase MR.
 * Used to recover engineering attachment URL refs that were not copied onto
 * Purchase MR items (or for older Purchase MRs created before that copy).
 */
export function extractSourceDepartmentMrName(mr: {
  custom_warehouse_remarks?: string | null;
  remarks?: string | null;
  items?: Array<{ description?: string | null } | null> | null;
}): string | undefined {
  const remarks = String(mr.custom_warehouse_remarks ?? mr.remarks ?? "");
  const fromDecision = remarks.match(
    /Created from warehouse decision on\s+([A-Z0-9/-]+)/i,
  );
  if (fromDecision?.[1]?.trim()) return fromDecision[1].trim();

  const fromReview = remarks.match(
    /Created from warehouse review of\s+([A-Z0-9/-]+)/i,
  );
  if (fromReview?.[1]?.trim()) return fromReview[1].trim();

  for (const it of mr.items ?? []) {
    const m = String(it?.description ?? "").match(
      /\[Shortfall from\s+([^\]]+)\]/i,
    );
    if (m?.[1]?.trim()) return m[1].trim();
  }
  return undefined;
}

<<<<<<< HEAD
/**
 * Shortfall Purchase MR spawned from a Warehouse Review of a Department MR.
 * Extracted from `Purchase MR for shortfall: <MR-NAME>` in warehouse remarks.
 */
export function extractLinkedShortfallPurchaseMrName(mr: {
  custom_warehouse_remarks?: string | null;
  remarks?: string | null;
}): string | undefined {
  const remarks = String(mr.custom_warehouse_remarks ?? mr.remarks ?? "");
  const m = remarks.match(/Purchase MR for shortfall:\s*([A-Z0-9-]+)/i);
  return m?.[1]?.trim() || undefined;
}

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
export function getMaterialRequestBusinessStatus(
  doc: MaterialRequestWorkflowRecord,
): MaterialRequestWorkflowStatus {
  // ERPNext (`custom_bidsphere_status`) is the single source of truth; normalize
  // legacy values (e.g. "Forwarded to Procurement", "Rejected") to the canonical
  // set so existing records keep working without a data migration.
  const custom = normalizeWorkflowStatus(doc[MR_WORKFLOW_FIELD]);
  if (custom) return custom;

  // Preserve literal "Waiting for RFQ" when stored (not in the canonical union).
  const raw = String(doc[MR_WORKFLOW_FIELD] ?? "").trim();
  if (raw === "Waiting for RFQ") {
    return "Draft"; // queue treats Waiting for RFQ via raw-field check
  }

  return workflowStatusFromStandardFields(doc);
}

async function fetchMaterialRequestListRows(
  filters: Filter[],
  limit?: number,
): Promise<MaterialRequestWorkflowRecord[]> {
  logMrApi("request", { filters, limit: limit ?? "all", doctype: MR_DOCTYPE });
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[Material Request] Applied Filters", filters);
  }

  const modes = mrListFieldModes();
  let lastError: unknown;

  for (const mode of modes) {
    let fields = [...mode.fields];
    for (let attempt = 0; attempt < 12; attempt++) {
      if (fields.length === 0) break;
      try {
        const pageSize = limit ?? 500;
        let start = 0;
        const rows: MaterialRequestWorkflowRecord[] = [];

        while (true) {
          const page = await apiGet<MaterialRequestWorkflowRecord[]>(
            buildResourceUrl(MR_DOCTYPE),
            withSilent(
              buildListConfig({
                fields,
                filters: filters.length > 0 ? filters : undefined,
                order_by: "creation desc",
                limit_page_length: pageSize,
                limit_start: start,
              }),
            ),
          );

          const currentPage = page ?? [];
          rows.push(...currentPage);

          if (limit !== undefined || currentPage.length < pageSize) {
            break;
          }

          start += currentPage.length;
        }

        mrListUsesCustomFields =
          mode.useCustom &&
          fields.some((f) => f.startsWith("custom_"));
        if (import.meta.env.DEV) {
          // eslint-disable-next-line no-console
          console.log("[Material Request] List OK", {
            useCustomFields: mrListUsesCustomFields,
            fields,
            rowCount: rows.length,
          });
        }
        logMrApi("response", {
          rowCount: rows.length,
          useCustomFields: mrListUsesCustomFields,
          firstRecord: rows[0]
            ? {
              name: rows[0].name,
              creation: rows[0].creation,
              status: rows[0].status,
              docstatus: rows[0].docstatus,
            }
            : null,
          lastRecord: rows.at(-1)
            ? {
              name: rows.at(-1)?.name,
              creation: rows.at(-1)?.creation,
              status: rows.at(-1)?.status,
              docstatus: rows.at(-1)?.docstatus,
            }
            : null,
        });
        return rows;
      } catch (err) {
        lastError = err;
        const next = nextFieldsAfterPermissionError(fields, err);
        if (next && next.fields.length > 0 && next.fields.length < fields.length) {
          for (const removed of next.removed) {
            mrUnsupportedListFields.add(removed);
            // eslint-disable-next-line no-console
            console.warn(
              `[Material Request] Field not permitted in query: "${removed}" — retrying without it`,
            );
          }
          fields = next.fields;
          mrListUsesCustomFields = false;
          continue;
        }
        // Non-field errors (auth, network, 5xx) — surface immediately.
        if (!next) throw err;
        // Field error but nothing left to strip in this mode — try next mode.
        // eslint-disable-next-line no-console
        console.warn(
          "[Material Request] List query field rejected; trying safer field set:",
          erpErrorMessage(err),
        );
        mrListUsesCustomFields = false;
        break;
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Failed to list Material Requests.");
}

function matchesWorkflowStatusFilter(
  doc: MaterialRequestWorkflowRecord,
  statuses: MaterialRequestWorkflowStatus[],
): boolean {
  return statuses.includes(getMaterialRequestWorkflowStatus(doc));
}

export function getMaterialRequestWorkflowStatus(
  doc: MaterialRequestWorkflowRecord,
): MaterialRequestWorkflowStatus {
  const base = getMaterialRequestBusinessStatus(doc);
  // ERP stores "Material Issued" (or still "Forwarded to Procurement") while
  // Warehouse↔Department acceptance is open — restore UI status from MIR tags
  // on remarks + local receipts.
  const overlaid = overlayMrStatusFromReceipts(
    doc.name,
    base,
    doc.custom_warehouse_remarks ?? doc.remarks,
  );
  return (overlaid || base) as MaterialRequestWorkflowStatus;
}

/**
 * Resolve the procurement type (Direct / Indirect) of a Material Request.
 * Records created before this feature have no `custom_procurement_type` and are
 * treated as Direct so the legacy warehouse-first flow keeps working.
 */
export function getMaterialRequestProcurementType(
  doc: MaterialRequestWorkflowRecord,
): MaterialRequestProcurementType {
  return resolveProcurementType(doc[MR_PROCUREMENT_TYPE_FIELD]);
}

/**
 * Resolve Request Mode. Legacy MRs without `custom_request_mode` → Existing
 * (maps old Direct → Direct+Existing, Indirect → Indirect+Existing).
 */
export function getMaterialRequestMode(
  doc: MaterialRequestWorkflowRecord,
): MaterialRequestMode {
  return resolveRequestMode(doc[MR_REQUEST_MODE_FIELD]);
}

/**
 * For Request Mode = New: ensure each line's item_code exists in Item Master.
 * Creates a minimal Item when missing so Material Request Link validation passes.
 */
export async function ensureItemsExistForNewMode(
  items: CreateMaterialRequestWorkflowInput["items"],
  procurementType: MaterialRequestProcurementType,
): Promise<void> {
  for (const row of items) {
    const code = String(row.item_code || "").trim();
    if (!code) continue;
    try {
      await apiGet(buildResourceUrl("Item", code), withSilent());
      continue; // already exists
    } catch {
      /* create below */
    }
    const group =
      String(row.item_group || "").trim() ||
      (procurementType === "Indirect" ? "Stationery" : "Raw Material");
    try {
      await apiPost(
        buildResourceUrl("Item"),
        {
          item_code: code,
          item_name: String(row.item_name || code).trim() || code,
          item_group: group,
          stock_uom: String(row.uom || "Nos").trim() || "Nos",
          description: String(row.description || row.item_name || code).trim(),
          is_stock_item: procurementType === "Direct" ? 1 : 0,
          is_purchase_item: 1,
        },
        withSilent(),
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Duplicate / already created in parallel — OK
      if (/Duplicate|already exists|Item Code/i.test(msg)) continue;
      throw new Error(
        `Could not create Item "${code}" for new request: ${sanitizeFrappeError(msg)}`,
      );
    }
  }
}

export interface FetchMaterialRequestWorkflowOptions {
  /** When true, avoids making child HTTP requests for attachments (for fast list/queue views). */
  skipItemAttachmentHydration?: boolean;
  /** Verification must not join an older, pre-mutation request. */
  fresh?: boolean;
}

// React Query owns freshness. A second TTL cache here used to return Draft to
// post-submit verification even after ERPNext had persisted warehouse review.
const mrWorkflowDocInflight = new Map<
  string,
  Promise<MaterialRequestWorkflowRecord>
>();

export function logMaterialRequestDocument(doc: MaterialRequest): void {
  if (!import.meta.env.DEV) return;
  const fields = new Set([
    "name", "owner", "company", "material_request_type", "transaction_date",
    "schedule_date", "status", "workflow_state", "docstatus", "modified",
  ]);
  console.debug("[MR DEBUG] ERPNext document", Object.fromEntries(
    Object.entries(doc).filter(([key]) => fields.has(key) || key.startsWith("custom_")),
  ));
}

export async function fetchMaterialRequestWorkflow(
  name: string,
  opts?: FetchMaterialRequestWorkflowOptions,
): Promise<MaterialRequestWorkflowRecord> {
  const skipHydrate = Boolean(opts?.skipItemAttachmentHydration);
  const cacheKey = `${name}:${skipHydrate ? "fast" : "full"}`;
  const inflight = mrWorkflowDocInflight.get(cacheKey);
  if (inflight && !opts?.fresh) return inflight;

  const promise = (async () => {
    const doc = await getMaterialRequest(name);
    logMaterialRequestDocument(doc);
    const hydratedItems = skipHydrate
      ? (doc.items ?? [])
      : await hydrateMaterialRequestItemsWithAttachments(
<<<<<<< HEAD
        doc.name,
        doc.items ?? [],
      );
=======
          doc.name,
          doc.items ?? [],
        );
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    const record = {
      ...doc,
      items: hydratedItems,
    } as MaterialRequestWorkflowRecord;

    if (import.meta.env.DEV && !skipHydrate) {
      // eslint-disable-next-line no-console
      console.log("[MR attachments] fetchMaterialRequestWorkflow", {
        mr: record.name,
        itemCount: hydratedItems.length,
        items: hydratedItems.map((row) => ({
          item_code: row.item_code,
          child_name: row.name,
          attachment_count: row.attachment_count ?? 0,
          file_name: row.attachment_file_name ?? null,
          file_url: row.attachment_file_url ?? null,
          has_json: Boolean(
            String(row.custom_engineering_attachments ?? "").trim(),
          ),
          has_legacy_2d: Boolean(String(row.custom_2d_drawing ?? "").trim()),
        })),
      });
    }

    return record;
  })().finally(() => {
    if (mrWorkflowDocInflight.get(cacheKey) === promise) {
      mrWorkflowDocInflight.delete(cacheKey);
    }
  });

  mrWorkflowDocInflight.set(cacheKey, promise);
  return promise;
}

/**
 * Resolve a requester's full name from ERPNext. Accepts either an email
 * (looked up against the User doctype) or an already-human name (returned
 * as-is). Returns null when nothing usable is found so callers can fall back
 * to a friendly default. Never throws — degrades to null on any failure.
 */
export async function getUserFullName(
  identifier: string | undefined | null,
): Promise<string | null> {
  const value = (identifier ?? "").trim();
  if (!value) return null;
  // Already a human-readable name (not an email/login id) — use directly.
  if (!value.includes("@")) return value;
  try {
    const rows = await apiGet<Array<{ full_name?: string }>>(
      buildResourceUrl("User"),
      {
        ...buildListConfig({
          fields: ["full_name"],
          filters: [["email", "=", value]],
          limit_page_length: 1,
        }),
        ...withSilent(),
      },
    );
    const fullName = rows?.[0]?.full_name?.trim();
    return fullName || null;
  } catch {
    return null;
  }
}

/** Short-lived share of the submitted-MR list across queue + history on one paint. */
let submittedMrsCache:
  | { at: number; data: MaterialRequestWorkflowRecord[] }
  | null = null;
let submittedMrsInflight: Promise<MaterialRequestWorkflowRecord[]> | null =
  null;
const SUBMITTED_MRS_TTL_MS = 30_000;

/** Deduped list of submitted MRs (used by procurement queue + history). */
export async function listSubmittedMaterialRequestsCached(
  limit = 500,
): Promise<MaterialRequestWorkflowRecord[]> {
  const now = Date.now();
  if (
    submittedMrsCache &&
    now - submittedMrsCache.at < SUBMITTED_MRS_TTL_MS &&
    submittedMrsCache.data.length >= 0
  ) {
    return submittedMrsCache.data;
  }
  if (submittedMrsInflight) return submittedMrsInflight;

  submittedMrsInflight = listMaterialRequestsWorkflow({
    limit,
    docstatus: 1,
  })
    .then((data) => {
      submittedMrsCache = { at: Date.now(), data };
      return data;
    })
    .catch(() => [] as MaterialRequestWorkflowRecord[])
    .finally(() => {
      submittedMrsInflight = null;
    });

  return submittedMrsInflight;
}

export async function listMaterialRequestsWorkflow(params?: {
  owner?: string;
  workflowStatus?:
  MaterialRequestWorkflowStatus | MaterialRequestWorkflowStatus[];
  docstatus?: 0 | 1 | 2;
  materialRequestType?: "Material Issue" | "Purchase";
  limit?: number;
}): Promise<MaterialRequestWorkflowRecord[]> {
  const filters: Filter[] = [];
  if (params?.owner) filters.push(["owner", "=", params.owner]);
  if (params?.docstatus !== undefined) {
    filters.push(["docstatus", "=", params.docstatus]);
  }
  if (params?.materialRequestType) {
    filters.push(["material_request_type", "=", params.materialRequestType]);
  }

  const rows = await fetchMaterialRequestListRows(filters, params?.limit);

  if (!params?.workflowStatus) {
    logMrApi("processed", {
      returned: rows.length,
      workflowFilter: null,
      firstRecord: rows[0]?.name,
      lastRecord: rows.at(-1)?.name,
    });
    return rows;
  }

  const statuses = Array.isArray(params.workflowStatus)
    ? params.workflowStatus
    : [params.workflowStatus];

  const filtered = rows.filter((row) =>
    matchesWorkflowStatusFilter(row, statuses),
  );
  logMrApi("processed", {
    fetched: rows.length,
    workflowFilter: statuses,
    returned: filtered.length,
    statuses: filtered.map((r) => ({
      name: r.name,
      workflow: getMaterialRequestWorkflowStatus(r),
    })),
  });
  return filtered;
}

/**
 * Warehouse review queue — submitted Material Requests pending warehouse action.
 * Both Direct and Indirect requests enter this queue after submission.
 *
 * IMPORTANT: do NOT hard-filter by `material_request_type`. Legacy/ERP-created
 * requests may be `"Purchase"` while still legitimately entering the warehouse
 * stage ("Under Warehouse Review"). Filtering to `"Material Issue"` causes
 * Department dashboards to show the request while Warehouse queues return none.
 */
export async function listWarehouseMaterialRequestQueue(
  limit = 500,
): Promise<MaterialRequestWorkflowRecord[]> {
  // Fetch submitted MRs then filter on BidSphere status. Cap the ERP page size
  // so dashboard loads do not pull/hydrate hundreds of unrelated documents.
  // Oversample a bit so newer non-pending rows don't push pending ones out.
  const fetchLimit = Math.min(Math.max(limit * 4, limit), 200);
  const rows = await listMaterialRequestsWorkflow({
    docstatus: 1,
    materialRequestType: "Material Issue",
    limit: fetchLimit,
  });

  console.log("ERP Response", {
    page: "listWarehouseMaterialRequestQueue",
    fetched: rows.length,
    sample: rows.slice(0, 15).map((m) => ({
      name: m.name,
      purpose: m.material_request_type,
      docstatus: m.docstatus,
      status: m.status,
      bidsphere_status: m.custom_bidsphere_status ?? null,
      request_type: m.custom_procurement_type ?? null,
    })),
  });

  const rejected: Array<{ name: string; reason: string }> = [];
  const pending = rows.filter((mr) => {
    if (mr.material_request_type && mr.material_request_type !== "Material Issue") {
      rejected.push({
        name: mr.name,
        reason: `material_request_type=${mr.material_request_type} not Material Issue`,
      });
      return false;
    }
    const status = getMaterialRequestBusinessStatus(mr);
    if (!WAREHOUSE_PENDING_STATUSES.includes(status)) {
      rejected.push({
        name: mr.name,
        reason: `bidsphere_status=${mr.custom_bidsphere_status || status} not in Pending Review statuses [${WAREHOUSE_PENDING_STATUSES.join(", ")}]`,
      });
      return false;
    }
    return true;
  });

  console.log("[MR Workflow] Filter table", {
    Page: "Warehouse → Pending Review (list)",
    API: "listMaterialRequestsWorkflow(docstatus=1)",
    "Filter Used": {
      docstatus: 1,
      bidsphere_status_in: WAREHOUSE_PENDING_STATUSES,
    },
    "Records Returned": pending.length,
    "Reason Records Rejected": rejected.slice(0, 40),
  });

  return pending.slice(0, limit);
}

/**
 * Admin approval queue — submitted INDIRECT Material Requests awaiting admin
 * review. This is the gate that must pass before an Indirect MR reaches
 * Procurement. Live ERPNext data, no mock records.
 */
export async function listAdminReviewQueue(
  limit = 200,
): Promise<MaterialRequestWorkflowRecord[]> {
  const rows = await listMaterialRequestsWorkflow({
    docstatus: 1,
    workflowStatus: ADMIN_REVIEW_STATUSES,
    limit,
  });
  return rows.filter(
    (mr) => getMaterialRequestProcurementType(mr) === "Indirect",
  );
}

/**
 * Admin approves an Indirect Material Request. Indirect requests have no
 * warehouse-owned "Procurement Required" stage (there's no stock review) —
 * approval itself IS the forward action, so this writes "Forwarded to
 * Procurement" directly (plus the same forwarded_by/forwarded_on audit fields
 * `forwardMaterialRequestToProcurement` writes for the Direct path), which is
 * where the RFQ flow begins — identical to the direct path once a request is
 * with Procurement.
 */
export async function approveIndirectMaterialRequest(
  name: string,
  adminRemarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  const result = await updateMaterialRequestWorkflowStatus(
    name,
    "Forwarded to Procurement",
    { custom_admin_remarks: adminRemarks },
  );
  await writeForwardMetadata(
    name,
    result.modified_by || result.owner || "Admin",
    new Date().toISOString(),
  );
  return result;
}

/**
 * Admin rejects an Indirect Material Request. It returns to the requester as a
 * cancelled request with the admin's reason recorded.
 */
export async function rejectIndirectMaterialRequest(
  name: string,
  adminRemarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  return updateMaterialRequestWorkflowStatus(name, "Cancelled", {
    custom_admin_remarks: adminRemarks,
  });
}

/**
 * In-flight create dedupe. If the same create payload is requested while a
 * previous create is still pending (double-click / double mutate), reuse the
 * same Promise instead of POSTing a second Material Request to ERPNext.
 */
const inflightCreates = new Map<string, Promise<MaterialRequestWorkflowRecord>>();

function buildCreateDedupeKey(input: CreateMaterialRequestWorkflowInput): string {
  const itemsKey = (input.items ?? [])
    .map((row) =>
      [
        row.item_code,
        String(row.qty),
        row.uom ?? "",
        row.warehouse ?? "",
        row.schedule_date ?? "",
      ].join(":"),
    )
    .sort()
    .join("|");
  return [
    input.company ?? COMPANY,
    input.transaction_date ?? "",
    input.schedule_date ?? "",
    input.department ?? "",
    input.procurement_type ?? "Direct",
    input.priority ?? "",
    input.purpose ?? "",
    input.requested_by ?? "",
    input.remarks ?? "",
    itemsKey,
  ].join("::");
}

export async function createMaterialRequestWorkflow(
  input: CreateMaterialRequestWorkflowInput,
): Promise<MaterialRequestWorkflowRecord> {
  const dedupeKey = buildCreateDedupeKey(input);
  const existing = inflightCreates.get(dedupeKey);
  if (existing) {
    logMrApi("request", {
      action: "create",
      deduped: true,
      message: "Reusing in-flight create — blocked duplicate POST",
    });
    return existing;
  }

  const createPromise = (async () => {
    const company = (input.company ?? COMPANY).trim() || COMPANY;
    const procurementType = input.procurement_type ?? "Direct";
    const requestMode = input.request_mode ?? "Existing";
    const procurementCategory = input.procurement_category?.trim() ?? "";
    if (procurementCategory) {
      assertProcurementTypeCategory(procurementType, procurementCategory);
    }

    if (requestMode === "New") {
      await ensureItemsExistForNewMode(input.items, procurementType);
    }

    const payload: MaterialRequestPayload = {
      company,
      material_request_type: "Material Issue",
      transaction_date: input.transaction_date,
      schedule_date: input.schedule_date,
      remarks: input.remarks ?? input.purpose,
      items: input.items.map((row) => ({
        item_code: row.item_code,
        item_name: row.item_name,
        description: row.description,
        qty: row.qty,
        uom: row.uom,
        warehouse: row.warehouse,
        schedule_date: row.schedule_date ?? input.schedule_date,
        item_group: row.item_group,
        custom_part_name: row.custom_part_name,
        custom_2d_drawing: row.custom_2d_drawing,
        custom_engineering_attachments: row.custom_engineering_attachments,
      })),
    };

    logMrApi("request", {
      action: "create",
      deduped: false,
      company,
      itemCount: payload.items.length,
      department: input.department,
      procurement_type: procurementType,
      request_mode: requestMode,
      items: payload.items.map((row) => ({
        item_code: row.item_code,
        warehouse: row.warehouse ?? "(resolve in createMaterialRequest)",
        qty: row.qty,
        uom: row.uom,
      })),
    });

    const created = await createMaterialRequest(payload);
    const updates: Record<string, unknown> = {
      [MR_WORKFLOW_FIELD]: toErpBidsphereStatus("Draft"),
      // Every MR is classified at creation. Defaults to Direct when the caller
      // doesn't supply a type, preserving the legacy warehouse-first behaviour.
      [MR_PROCUREMENT_TYPE_FIELD]: procurementType,
      // Legacy MRs without mode → Existing. New creates always write the mode.
      [MR_REQUEST_MODE_FIELD]: requestMode,
    };
    if (input.department) updates.custom_department = input.department;
    if (input.priority) updates.custom_priority = input.priority;
    if (input.purpose) updates.custom_purpose = input.purpose;
    if (input.requested_by) updates.custom_requested_by = input.requested_by;
    if (input.procurement_category?.trim()) {
      updates[MR_PROCUREMENT_CATEGORY_FIELD] = input.procurement_category.trim();
    }

    try {
      await updateMaterialRequest(created.name, updates);
    } catch (err) {
      if (!isFieldPermissionError(err)) throw err;
    }

    const result = await fetchMaterialRequestWorkflow(created.name);
    logMrApi("processed", {
      action: "create",
      name: result.name,
      workflowStatus: getMaterialRequestWorkflowStatus(result),
    });
    return result;
  })();

  inflightCreates.set(dedupeKey, createPromise);
  try {
    return await createPromise;
  } finally {
    inflightCreates.delete(dedupeKey);
  }
}

/**
 * Department submits the Material Request.
 *
 * ERP source of truth:
 *   • docstatus 0 → 1 (frappe submit) when still a draft document
 *   • custom_bidsphere_status → Under Warehouse Review (Direct and Indirect)
 *
 * Also recovers orphaned docs that were submitted (docstatus=1) but still carry
 * BidSphere Status = Draft (e.g. Warehouse-created Purchase MRs) by writing the
 * correct workflow status without re-submitting.
 */
const mrSubmissions = new Map<string, Promise<MaterialRequestWorkflowRecord>>();

/** Coalesce double clicks without creating documents or replaying failed writes. */
export function submitMaterialRequestWorkflow(
  name: string,
  actor?: { email?: string; name?: string; full_name?: string },
): Promise<MaterialRequestWorkflowRecord> {
  const inflight = mrSubmissions.get(name);
  if (inflight) return inflight;
  const submission = performMaterialRequestSubmission(name, actor)
    .catch((error: unknown) => {
      const response = (error as { response?: { status?: number; data?: unknown } })?.response;
      console.error("[MR SUBMIT ERROR]", {
        name, status: response?.status, data: response?.data,
        message: getApiErrorMessage(error),
      });
      throw new Error(getApiErrorMessage(error), { cause: error });
    })
    .finally(() => mrSubmissions.delete(name));
  mrSubmissions.set(name, submission);
  return submission;
}

async function performMaterialRequestSubmission(
  name: string,
  actor?: { email?: string; name?: string; full_name?: string },
): Promise<MaterialRequestWorkflowRecord> {
  const endpoint = buildResourceUrl(MR_DOCTYPE, name);
  const fresh = await apiGet<MaterialRequestWorkflowRecord>(endpoint);
  logMaterialRequestDocument(fresh);
  const currentStatus = getMaterialRequestBusinessStatus(fresh);
  const docstatus = fresh.docstatus ?? 0;
  if (docstatus === 2 || currentStatus === "Cancelled") {
    throw new Error("Cancelled Material Requests cannot be submitted.");
  }
  if (docstatus !== 0 && docstatus !== 1) {
    throw new Error(`Material Request ${name} has an invalid ERPNext docstatus: ${docstatus}.`);
  }
  const targetStatus: MaterialRequestWorkflowStatus = "Under Warehouse Review";
  // A retry after an uncertain response is read-only if ERP already committed.
  if (docstatus === 1 && fresh[MR_WORKFLOW_FIELD] === targetStatus) {
    const verified = await assertMaterialRequestBidsphereStatus(name, targetStatus);
    if (verified.docstatus !== 1) {
      throw new Error(`Material Request ${name} changed during submission verification. Refresh and try again.`);
    }
    submittedMrsCache = null;
    return verified;
  }
  if (currentStatus !== "Draft" && currentStatus !== "Submitted") {
    throw new Error(`Material Request ${name} cannot be submitted from "${currentStatus}".`);
  }
  if (!(MR_WORKFLOW_FIELD in fresh)) {
    throw new Error(`ERPNext did not return ${MR_WORKFLOW_FIELD}. Check the Material Request field configuration and permissions.`);
  }
  if (fresh.name !== name || !fresh.company || !fresh.items?.length ||
<<<<<<< HEAD
    fresh.items.some((item) => !item.item_code || !Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0)) {
=======
      fresh.items.some((item) => !item.item_code || !Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0)) {
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    throw new Error(`Material Request ${name} requires a company and valid item quantities before submission.`);
  }

  const submittedBy =
    actor?.full_name || actor?.email || actor?.name || fresh.owner || "Unknown";
  const submittedOn = new Date().toISOString();

  logMrApi("request", {
    action: "submit",
    name,
    docstatus,
    currentStatus,
    targetStatus,
  });

  if (docstatus === 0) {
<<<<<<< HEAD
=======
    const hasMissingWarehouse = (fresh.items || []).some(
      (item) => !item.warehouse?.trim(),
    );
    const resolvedCompany = fresh.company || COMPANY;
    const defaultWarehouse = hasMissingWarehouse
      ? await lookupDefaultWarehouse(resolvedCompany)
      : "";

    const validatedItems = (fresh.items || []).map((item) => {
      const warehouse = (item.warehouse?.trim() || defaultWarehouse).trim();
      return {
        ...item,
        warehouse: warehouse || undefined,
      };
    });

>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    // This site's Frappe Workflow is inactive. BidSphere's warehouse queue and
    // stock issue require native submission; submit the full ERP document and
    // business field in ONE Frappe transaction, preserving all existing items.
    await submitMaterialRequestDocument({
      ...fresh,
<<<<<<< HEAD
=======
      items: validatedItems,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      [MR_WORKFLOW_FIELD]: toErpBidsphereStatus(targetStatus),
    });
  } else {
    // Recover an already-submitted native document without resubmitting it.
    // The live field is allow_on_submit=1; preserve optimistic concurrency.
    await apiPut(endpoint, {
      [MR_WORKFLOW_FIELD]: toErpBidsphereStatus(targetStatus),
      modified: fresh.modified,
    }, withoutNetworkRetry(withSilent()));
  }

  const result = await assertMaterialRequestBidsphereStatus(name, targetStatus);
  if (result.docstatus !== 1) {
    throw new Error(`ERPNext did not submit Material Request ${name}: docstatus is ${result.docstatus}.`);
  }
  submittedMrsCache = null;
  submittedMrsInflight = null;

  // Activity Log — Created is recorded at insert; this is the Submit audit.
  try {
    await apiPost(
      "/api/method/frappe.client.insert",
      {
        doc: {
          doctype: "Activity Log",
          subject: `Material Request ${name} submitted by ${submittedBy}`,
          content: [
            `MR Number: ${name}`,
            `Created: ${fresh.creation ?? "—"}`,
            `Submitted: Yes`,
            `Submitted By: ${submittedBy}`,
            `Submitted On: ${submittedOn}`,
            `BidSphere Status: ${targetStatus}`,
            `Docstatus: 1`,
          ].join("\n"),
          operation: "Submit",
          status: "Success",
          reference_doctype: MR_DOCTYPE,
          reference_name: name,
          user: submittedBy,
        },
      },
      withSilent(),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR submit] Activity Log skipped:", err);
    }
  }

  console.log("MR after update", {
    name: result.name,
    docstatus: result.docstatus,
    custom_bidsphere_status: result[MR_WORKFLOW_FIELD],
    resolvedStatus: getMaterialRequestWorkflowStatus(result),
  });

  logMrApi("processed", {
    action: "submit",
    name,
    workflowStatus: getMaterialRequestWorkflowStatus(result),
    docstatus: result.docstatus,
  });
  return result;
}

export interface MaterialRequestDeleteActor {
  email?: string;
  name?: string;
  role?: string;
}

/** Count child rows that link a downstream document to this Material Request. */
async function countLinkedChildRows(
  childDoctype: string,
  mrName: string,
): Promise<number> {
  try {
    return await getCount(childDoctype, [["material_request", "=", mrName]]);
  } catch (err) {
    // The Draft + docstatus gate is authoritative — a draft cannot be
    // referenced by a submitted downstream doc — so a failed link probe (e.g.
    // permission/field quirk) must not falsely block a legitimate delete.
    if (import.meta.env.DEV) {
      console.warn(`[MR delete] link probe failed for ${childDoctype}:`, err);
    }
    return 0;
  }
}

/**
 * Records an immutable deletion audit entry in ERPNext's "Activity Log". This
 * is a standalone DocType (not a child of the MR), so it survives the deletion
 * and shows up in the existing Audit Trail views. Best-effort/non-fatal.
 */
async function recordMaterialRequestDeletionAudit(audit: {
  mr_name: string;
  deleted_by: string;
  deleted_on: string;
  user_role: string;
  company: string;
}): Promise<void> {
  console.log("[Material Request Deleted]", audit);
  const content = [
    `MR Number: ${audit.mr_name}`,
    `Deleted By: ${audit.deleted_by}`,
    `Deleted On: ${audit.deleted_on}`,
    `User Role: ${audit.user_role}`,
    `Company: ${audit.company}`,
  ].join("\n");
  try {
    // NOTE: do NOT set reference_doctype/reference_name to the Material
    // Request here. This audit runs AFTER the MR is deleted, so ERPNext's link
    // validation on `reference_name` would fail with a LinkValidationError
    // ("Reference Name … does not exist"), which the global axios interceptor
    // surfaces as a toast even though this call is best-effort. The MR number
    // is already captured in the subject + content. `_silent` is an extra
    // guard so any other insert failure never toasts after a successful delete.
    await apiPost(
      "/api/method/frappe.client.insert",
      {
        doc: {
          doctype: "Activity Log",
          subject: `Material Request ${audit.mr_name} deleted by ${audit.deleted_by}`,
          content,
          operation: "Delete",
          status: "Success",
          user: audit.deleted_by,
        },
      },
      withSilent(),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR delete] Activity Log audit insert skipped:", err);
    }
  }
}

/**
 * Permanently delete a Draft Material Request from ERPNext.
 *
 * Enforces the full delete guard server-side (independent of the UI): the doc
 * must be an unsubmitted Draft with no procurement linkage (RFQ / Purchase
 * Order / Stock Entry). Throws a user-facing error when a guard fails; on
 * success removes the doc and writes a deletion audit entry.
 */
export async function deleteMaterialRequestWorkflow(
  name: string,
  actor?: MaterialRequestDeleteActor,
): Promise<void> {
  const mr = await fetchMaterialRequestWorkflow(name);
  const status = getMaterialRequestWorkflowStatus(mr);
  const docstatus = mr.docstatus ?? 0;

  // Gate 1 — Draft & unsubmitted only.
  if (docstatus !== 0 || status !== "Draft") {
    throw new Error("Only Draft Material Requests can be deleted.");
  }

  // Gate 2 — no RFQ has been created from this MR. NOTE: we deliberately do NOT
  // check `material_request_type === "Purchase"` here — it defaults to
  // "Purchase" for every requisition and is not evidence of a started purchase
  // flow, so checking it blocked deletion of every legitimate draft.
  if (mr.custom_linked_rfq || linkedRfqFromDoc(mr)) {
    throw new Error("Cannot delete because an RFQ has already been created.");
  }

  // Gate 3 — no downstream child documents reference this MR.
  const [rfqItems, poItems, stockEntryLines] = await Promise.all([
    countLinkedChildRows("Request for Quotation Item", name),
    countLinkedChildRows("Purchase Order Item", name),
    countLinkedChildRows("Stock Entry Detail", name),
  ]);
  if (rfqItems > 0) {
    throw new Error("Cannot delete because an RFQ has already been created.");
  }
  if (poItems + stockEntryLines > 0) {
    throw new Error(
      "This Material Request is already part of the procurement workflow and cannot be deleted.",
    );
  }

  logMrApi("request", { action: "delete", name });
  await apiDelete(buildResourceUrl(MR_DOCTYPE, name));

  await recordMaterialRequestDeletionAudit({
    mr_name: name,
    deleted_by: actor?.email || actor?.name || mr.owner || "Unknown",
    deleted_on: new Date().toISOString(),
    user_role: actor?.role || "Unknown",
    company: mr.company || COMPANY,
  });

  logMrApi("processed", { action: "delete", name, result: "deleted" });
}

export async function updateMaterialRequestWorkflowStatus(
  name: string,
  status: MaterialRequestWorkflowStatus,
  extra?: Partial<MaterialRequestWorkflowFields>,
): Promise<MaterialRequestWorkflowRecord> {
  // Translate the UI label to the value ERPNext's Select field accepts. This is
  // the single write path for every workflow transition, so mapping here fixes
  // the "BidSphere Status cannot be …" ValidationError for ALL callers
  // (warehouse forward, RFQ creation, issue, complete, cancel, etc.).
  const erpStatus = toErpBidsphereStatus(status);
  const erpExtra: Partial<MaterialRequestWorkflowFields> = { ...extra };
  if (erpExtra[MR_WORKFLOW_FIELD]) {
    erpExtra[MR_WORKFLOW_FIELD] = toErpBidsphereStatus(
      erpExtra[MR_WORKFLOW_FIELD],
    ) as MaterialRequestWorkflowStatus;
  }

  try {
    await apiPut(buildResourceUrl(MR_DOCTYPE, name), {
      ...erpExtra,
      [MR_WORKFLOW_FIELD]: erpStatus,
    }, withoutNetworkRetry(withSilent()));
  } catch (err) {
    console.error("[MR STATUS ERROR]", { name, expected: erpStatus, message: getApiErrorMessage(err) });
    throw err;
  }
  submittedMrsCache = null;
  return assertMaterialRequestBidsphereStatus(name, status);
}

/**
 * Available qty for an item in one warehouse.
 * Delegates to shared warehouseInventoryService (ERPNext Bin).
 */
export async function getBinQuantity(
  itemCode: string,
  warehouse: string,
): Promise<number> {
  return getAvailableQty(itemCode, warehouse);
}

export type ItemStockStatusLabel =
  | "In Stock"
  | "Low Stock"
  | "Reorder Required"
  | "Out of Stock";

/** Sum stock levels across all warehouse bins for an item. */
export async function getItemStockSummary(itemCode: string): Promise<{
  current_stock: number;
  available_qty: number;
}> {
  const across = await getItemStockAcrossWarehouses(itemCode);
  return {
    current_stock: across.total_actual,
    available_qty: across.total_available,
  };
}

/** @deprecated Use getItemStockSummary */
export async function getItemTotalAvailableStock(
  itemCode: string,
): Promise<number> {
  const summary = await getItemStockSummary(itemCode);
  return summary.available_qty;
}

export function resolveStockStatusLabel(
  availableQty: number,
  requestedQty?: number,
  reorderLevel?: number,
): ItemStockStatusLabel {
  const available = nonNegativeQty(availableQty);
  // Inventory-style status when a reorder level is provided.
  if (reorderLevel != null && reorderLevel > 0) {
    return resolveInventoryStockStatus(available, reorderLevel);
  }
  if (available <= 0) return "Out of Stock";
  // MR context: partial cover of requested qty is shown as Low Stock.
  if (requestedQty != null && requestedQty > 0 && available < requestedQty) {
    return "Low Stock";
  }
  return "In Stock";
}

export async function checkMaterialRequestStock(
  name: string,
): Promise<MaterialRequestStockCheck> {
  const mr = await fetchMaterialRequestWorkflow(name);
  // Warehouse module: Netlink only (never Company Bidsphere warehouses).
  const company = COMPANY;
  if ((mr.company || "").trim() && (mr.company || "").trim() !== COMPANY) {
    // eslint-disable-next-line no-console
    console.warn(
      "[WarehouseInventory] MR company differs from Warehouse module company — using Netlink for stock",
      { mr: name, mrCompany: mr.company, warehouseCompany: COMPANY },
    );
  }
  const defaultWarehouse = await lookupDefaultWarehouse(company);
  const items = mr.items ?? [];

  // Parallel per-item stock (shared company scope) — was sequential await-in-loop.
  const stockRows = await Promise.all(
    items.map(async (row) => {
      const required = Number(row.qty) || 0;
      try {
        const across = await getItemStockAcrossWarehouses(row.item_code, {
          company,
          forIssue: true,
        });
        const available = across.total_available;
        const bestWh =
          across.by_warehouse.sort((a, b) => b.available_qty - a.available_qty)[0]
            ?.warehouse ||
          row.warehouse ||
          defaultWarehouse ||
          "—";
        return {
          item_code: row.item_code,
          warehouse: bestWh,
          required_qty: required,
          available_qty: available,
          sufficient: available >= required,
          uom: row.uom,
        } satisfies MaterialRequestStockLine;
      } catch (err) {
        // eslint-disable-next-line no-console
        console.error("[DashboardLoad] checkMaterialRequestStock line failed", {
          mr: name,
          item_code: row.item_code,
          err,
        });
        return {
          item_code: row.item_code,
          warehouse: row.warehouse || defaultWarehouse || "—",
          required_qty: required,
          available_qty: 0,
          sufficient: false,
          uom: row.uom,
        } satisfies MaterialRequestStockLine;
      }
    }),
  );

  return {
    mr_name: name,
    all_sufficient: stockRows.length > 0 && stockRows.every((l) => l.sufficient),
    lines: stockRows,
  };
}

async function extractMappedDoc(
  result: unknown,
): Promise<Record<string, unknown>> {
  if (!result || typeof result !== "object") {
    throw new Error("ERPNext did not return a Stock Entry draft.");
  }
  const obj = result as Record<string, unknown>;
  if (obj.message && typeof obj.message === "object") {
    return obj.message as Record<string, unknown>;
  }
  if (obj.data && typeof obj.data === "object") {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

const MAKE_STOCK_ENTRY_METHOD =
  "/api/method/erpnext.stock.doctype.material_request.material_request.make_stock_entry";

/**
 * Call ERPNext `make_stock_entry(source_name, …)`.
 * Must pass `source_name` (Material Request name) — not `material_request_id`.
 */
export async function makeStockEntryDraftFromMaterialRequest(
  sourceName: string,
  context?: {
    company?: string;
    warehouse?: string;
    receiver?: string;
    items?: Array<{
      item_code?: string;
      issue_qty?: number;
      qty?: number;
    }>;
  },
): Promise<Record<string, unknown> & { doctype?: string; items?: Array<Record<string, unknown>> }> {
  const source_name = String(sourceName || "").trim();
  if (!source_name) {
    throw new Error(
      "Material Request reference is missing. Stock Entry cannot be created.",
    );
  }

  // eslint-disable-next-line no-console
  console.log("[make_stock_entry] request", {
    material_request: source_name,
    source_name,
    company: context?.company || "",
    warehouse: context?.warehouse || "",
    receiver: context?.receiver || "",
    items: (context?.items || []).map((i) => ({
      item_code: i.item_code,
      issue_qty: i.issue_qty ?? i.qty,
    })),
  });

  try {
    const mapped = await apiPost<unknown>(MAKE_STOCK_ENTRY_METHOD, {
      source_name,
    });
    const draft = (await extractMappedDoc(mapped)) as Record<string, unknown> & {
      doctype?: string;
      name?: string;
      items?: Array<Record<string, unknown>>;
    };
    draft.doctype = "Stock Entry";
    // eslint-disable-next-line no-console
    console.log("[make_stock_entry] response", {
      material_request: source_name,
      stock_entry_draft: draft.name || "(new)",
      item_count: Array.isArray(draft.items) ? draft.items.length : 0,
    });
    return draft;
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error("[make_stock_entry] ERPNext Error", {
      material_request: source_name,
      source_name,
      error: err instanceof Error ? err.message : String(err),
    });
    throw err;
  }
}

/**
 * Issue material via ERPNext standard Stock Entry (Material Issue).
 * Requires submitted MR and sufficient bin quantities.
 */
export async function issueMaterialRequest(
  name: string,
  options?: { warehouse_remarks?: string; partial?: boolean },
): Promise<{ stock_entry: string; mr: MaterialRequestWorkflowRecord }> {
  const stockCheck = await checkMaterialRequestStock(name);
  if (!stockCheck.all_sufficient && !options?.partial) {
    throw new Error("Insufficient stock. Forward this request to Procurement.");
  }

  // Backend guard: never issue inventory that does not exist.
  for (const line of stockCheck.lines) {
    const available = nonNegativeQty(line.available_qty);
    const requested = nonNegativeQty(line.required_qty);
    const plannedIssue = options?.partial
      ? Math.min(available, requested)
      : requested;
    if (plannedIssue > 0) {
      assertCanIssueQuantity(line.item_code, available, plannedIssue);
    }
  }
  const anyIssuable = stockCheck.lines.some(
    (l) =>
      nonNegativeQty(l.available_qty) > 0 && nonNegativeQty(l.required_qty) > 0,
  );
  if (!anyIssuable) {
    throw new Error(
      "Cannot issue material when Available Qty is 0. Forward this request to Procurement.",
    );
  }

  const draft = (await makeStockEntryDraftFromMaterialRequest(name, {
    items: stockCheck.lines.map((l) => ({
      item_code: l.item_code,
      issue_qty: l.available_qty,
    })),
  })) as Record<string, unknown> & {
    doctype?: string;
    items?: Array<Record<string, unknown>>;
  };

  // For partial issues, filter/adjust the items table in the draft stock entry
  if (options?.partial && draft && Array.isArray(draft.items)) {
    const adjustedItems = [];
    for (const item of draft.items) {
      const stockLine = stockCheck.lines.find(
        (l) => l.item_code === item.item_code,
      );
      const available = stockLine ? nonNegativeQty(stockLine.available_qty) : 0;
      if (available > 0) {
        const requested = Number(item.qty) || 0;
        const issueQty = Math.min(requested, available);
        assertCanIssueQuantity(
          String(item.item_code || ""),
          available,
          issueQty,
        );
        item.qty = issueQty;
        item.transfer_qty = issueQty;
        adjustedItems.push(item);
      }
    }
    if (adjustedItems.length === 0) {
      throw new Error(
        "Cannot issue material when Available Qty is 0. Forward this request to Procurement.",
      );
    }
    draft.items = adjustedItems;
  } else if (draft && Array.isArray(draft.items)) {
    for (const item of draft.items) {
      const stockLine = stockCheck.lines.find(
        (l) => l.item_code === item.item_code,
      );
      const available = stockLine ? nonNegativeQty(stockLine.available_qty) : 0;
      const issueQty = Number(item.qty) || 0;
      assertCanIssueQuantity(String(item.item_code || ""), available, issueQty);
    }
  }

  // Remap Cost Center to Material Request company (reject Main - B / Bidsphere).
  const mrCostCenters = await fetchMrItemCostCenters(name);
  const seCompany = assertMaterialRequestIsWarehouseCompany(
    String(
      (draft as { company?: string }).company ||
      (await fetchMaterialRequestWorkflow(name).catch(() => null))?.company ||
      COMPANY,
    ),
  );
  (draft as { company?: string }).company = seCompany;
  const costCenter = await applyCostCentersToStockEntryDoc(draft, {
    mrItemCostCenters: mrCostCenters,
  });
  // eslint-disable-next-line no-console
  console.log("[issueMaterialRequest] before Stock Entry save", {
    company: seCompany,
    costCenter,
    warehouse:
      String(
        (draft as { from_warehouse?: string }).from_warehouse ||
        draft.items?.[0]?.s_warehouse ||
        "",
      ) || null,
  });

  const saved = await apiPost<{ name?: string } & Record<string, unknown>>(
    "/api/method/frappe.client.save",
    { doc: draft },
  );
  const stockEntryName = saved.name;
  if (!stockEntryName) {
    throw new Error("Stock Entry was not created.");
  }

  await apiPost("/api/method/frappe.client.submit", {
    doc: saved,
  });

  const mr = await updateMaterialRequestWorkflowStatus(
    name,
    "Pending Department Acceptance",
    {
      custom_warehouse_remarks: options?.warehouse_remarks,
    },
  );

  // Department Issue Receipts hydrate from Material Issue Receipt + MIR sidecar.
  try {
    const { createMaterialIssueReceipt } = await import(
      "./materialIssueReceipt"
    );
    const lines = Array.isArray(saved.items)
      ? (saved.items as Array<Record<string, unknown>>)
        .map((item) => {
          const issued = Math.max(0, Number(item.qty) || 0);
          if (issued <= 0 || !item.item_code) return null;
          return {
            item_code: String(item.item_code),
            item_name: String(item.item_name || item.item_code),
            uom: String(item.uom || "Nos"),
            required_qty: issued,
            issued_qty: issued,
          };
        })
        .filter((l): l is NonNullable<typeof l> => Boolean(l))
      : [];
    if (lines.length > 0) {
      const firstLine = Array.isArray(saved.items)
        ? (saved.items as Array<Record<string, unknown>>)[0]
        : undefined;
      const warehouse = String(
        (saved as { from_warehouse?: string }).from_warehouse ||
        firstLine?.s_warehouse ||
        "",
      );
      await createMaterialIssueReceipt({
        stock_entry: stockEntryName,
        mr_name: name,
        department:
          mr.custom_department ||
          (mr as { department?: string }).department ||
          "General",
        warehouse,
        issued_by: String((saved as { owner?: string }).owner || "Warehouse"),
        receiver: "Department User",
        issue_type: options?.partial ? "Partial Issue" : "Full Issue",
        lines,
      });
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn(
      "[issueMaterialRequest] Department receipt sync failed:",
      err,
    );
    throw err instanceof Error
      ? err
      : new Error("Material issued but Department Issue Receipt was not created.");
  }

  return { stock_entry: stockEntryName, mr };
}

export interface WarehouseReviewRecord {
  doctype?: "Warehouse Review";
  name?: string;
  material_request: string;
  warehouse_remarks?: string;
  decision: "Material Issued" | "Partially Issued" | "Forwarded to Procurement" | "Rejected";
  issued_qty?: number;
  remaining_qty?: number;
  forwarded_qty?: number;
  review_date?: string;
  warehouse_user?: string;
}

export async function createWarehouseReview(
  review: WarehouseReviewRecord,
): Promise<WarehouseReviewRecord | null> {
  try {

    console.log("[Warehouse Review Saved]", {
      material_request: review.material_request,
      decision: review.decision,
      issued_qty: review.issued_qty,
      remaining_qty: review.remaining_qty,
      forwarded_qty: review.forwarded_qty,
      warehouse_remarks: review.warehouse_remarks,
      review_date: todayERPNextDate(),
    });
    const res = await apiPost<WarehouseReviewRecord>(
      "/api/method/frappe.client.save",
      {
        doc: {
          doctype: "Warehouse Review",
          review_date: todayERPNextDate(),
          ...review,
        },
      },
    );
    return res;
  } catch (err) {
    if (import.meta.env.DEV) {

      console.warn("[createWarehouseReview] Note: Warehouse Review post skipped:", err);
    }
    return null;
  }
}

/**
 * Warehouse stock-check outcome: all requested items are available. Moves the
 * MR to "Stock Available", which is what enables the Issue Material action.
 * Persisted in ERPNext so the enabled/disabled state survives refresh and is
 * consistent across devices/reviewers.
 */
export async function markMaterialRequestStockAvailable(
  name: string,
  warehouseRemarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  return updateMaterialRequestWorkflowStatus(name, "Stock Available", {
    custom_warehouse_remarks: warehouseRemarks,
  });
}

/**
 * Final closure of a fully-fulfilled request. Reached after material has been
 * issued (and, for procurement, after goods are received) — this is the
 * terminal "Completed" state on the dashboard.
 */
export async function completeMaterialRequest(
  name: string,
  remarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  return updateMaterialRequestWorkflowStatus(name, "Completed", {
    custom_warehouse_remarks: remarks,
  });
}

export interface ForwardToProcurementOptions {
  /** Human/email of the warehouse user performing the forward (audit). */
  forwardedBy?: string;
  /**
   * Skip the stock-shortage validation. Used by the full warehouse-review flow
   * (`processWarehouseDecisions`), which has already computed the shortage.
   */
  skipStockCheck?: boolean;
}

/** ERPNext datetime (`YYYY-MM-DD HH:mm:ss`) — never ISO-8601. */
function toErpDateTime(iso: string): string {
  return toERPDateTime(iso, "datetime");
}

/**
 * Best-effort structured forward metadata. Persists the who/when flags on the
 * MR only if those custom fields exist in ERPNext; a missing-field failure is
 * swallowed because the canonical audit lives in the `[BidSphere:Forwarded:…]`
 * remarks tag + the Warehouse Review record.
 */
async function writeForwardMetadata(
  name: string,
  forwardedBy: string,
  forwardedOn: string,
): Promise<void> {
  try {
    await apiPost(
      "/api/method/frappe.client.set_value",
      {
        doctype: MR_DOCTYPE,
        name,
        fieldname: {
          custom_forwarded_to_procurement: 1,
          custom_forwarded_by: forwardedBy,
          custom_forwarded_on: toErpDateTime(forwardedOn),
        },
      },
      withSilent(),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn(
        "[MR forward] optional forward-metadata fields not persisted:",
        err,
      );
    }
  }
}

/**
 * Persist forward audit fields (who / when / flag). Safe to call from Warehouse
 * UI after creating a Purchase MR or updating the source MR.
 */
export async function setMaterialRequestForwardMetadata(
  name: string,
  forwardedBy: string,
  forwardedOn?: string,
): Promise<void> {
  await writeForwardMetadata(
    name,
    forwardedBy,
    forwardedOn ?? nowERPDateTime(),
  );
}

export interface PromotePurchaseMrInput {
  purchaseMrName: string;
  sourceMrName: string;
  /** Request Type — Direct / Indirect (`custom_procurement_type`). */
  requestType?: MaterialRequestProcurementType;
  /** Request Mode — Existing / New (`custom_request_mode`). */
  requestMode?: MaterialRequestMode;
  department?: string;
  warehouse?: string;
  priority?: MaterialRequestPriority;
  requestedBy?: string;
  forwardedBy: string;
  /** Shortfall lines embedded for RFQ prefill / queue grouping. */
  forwardedItems: Array<{
    item_code: string;
    item_name?: string;
    requested_qty: number;
    issued_qty?: number;
    forward_qty: number;
    uom?: string;
    warehouse?: string;
  }>;
  warehouseRemarks?: string;
}

/**
 * Re-fetch an MR and prove BidSphere Status persisted. Logs `[MR DEBUG] ERPNext document`
 * for diagnostics. Throws when ERPNext did not store the expected status.
 */
export async function assertMaterialRequestBidsphereStatus(
  name: string,
  expected: MaterialRequestWorkflowStatus,
): Promise<MaterialRequestWorkflowRecord> {
  const doc = await fetchMaterialRequestWorkflow(name, { fresh: true, skipItemAttachmentHydration: true });

  const raw = String(doc[MR_WORKFLOW_FIELD] ?? "").trim();
  const resolved = getMaterialRequestBusinessStatus(doc);
  const expectedErp = toErpBidsphereStatus(expected);
  // Never accept a docstatus fallback or a local receipt/comment overlay as
  // proof that the exact field we wrote was saved by ERPNext.
  if (doc.name !== name || raw !== expectedErp) {
    throw new Error(
      `ERPNext did not persist MR ${name}. Expected ${MR_WORKFLOW_FIELD}="${expectedErp}", got "${raw || "(missing)"}" (business status: ${resolved}).`,
    );
  }
  return doc;
}

/**
 * Finalize a Warehouse-created Purchase Material Request for Procurement:
 * Purpose = Purchase, BidSphere Status = Forwarded to Procurement, forward
 * metadata, ForwardedItems snapshot, then submit so queues and RFQ accept it.
 */
export async function promotePurchaseMrToProcurementQueue(
  input: PromotePurchaseMrInput,
): Promise<MaterialRequestWorkflowRecord> {
  const forwardedOn = nowERPDateTime();
  const forwardingData = JSON.stringify(
    input.forwardedItems.map((item) => ({
      item_code: item.item_code,
      item_name: item.item_name || item.item_code,
      requested_qty: item.requested_qty,
      issued_qty: item.issued_qty ?? 0,
      forward_qty: item.forward_qty,
      uom: item.uom || "Nos",
      warehouse: item.warehouse || input.warehouse || "",
    })),
  );

  const remarkParts = [
    input.warehouseRemarks?.trim() || "",
    `Created from warehouse decision on ${input.sourceMrName}. Items requiring procurement sourcing.`,
    `[BidSphere:Forwarded:${input.forwardedBy}|${forwardedOn}]`,
    `[BidSphere:ForwardedItems:${forwardingData}]`,
  ].filter(Boolean);
  const remarksBlock = remarkParts.join("\n");

  const targetStatus: MaterialRequestWorkflowStatus = "Forwarded to Procurement";
  const workflowFields: Record<string, unknown> = {
    material_request_type: "Purchase",
    [MR_WORKFLOW_FIELD]: toErpBidsphereStatus(targetStatus),
    custom_warehouse_remarks: remarksBlock,
    custom_forwarded_to_procurement: 1,
    custom_forwarded_by: input.forwardedBy,
    custom_forwarded_on: toErpDateTime(forwardedOn),
  };
  if (input.requestType) {
    workflowFields[MR_PROCUREMENT_TYPE_FIELD] = input.requestType;
  }
  if (input.requestMode) {
    workflowFields[MR_REQUEST_MODE_FIELD] = input.requestMode;
  }
  if (input.department) {
    workflowFields.custom_department = input.department;
  }
  if (input.priority) workflowFields.custom_priority = input.priority;
  if (input.requestedBy) workflowFields.custom_requested_by = input.requestedBy;

  let warehouse = input.warehouse?.trim() || "";
  if (!warehouse) {
    try {
      warehouse = (await lookupDefaultWarehouse(COMPANY)) || "";
    } catch {
      warehouse = "";
    }
  }
  if (warehouse) workflowFields.set_warehouse = warehouse;

  console.log("[Warehouse] Promoting Purchase MR for Procurement:", {
    purchaseMr: input.purchaseMrName,
    sourceMr: input.sourceMrName,
    purpose: "Purchase",
    bidsphere_status: targetStatus,
    forwarded_to_procurement: 1,
    forwarded_by: input.forwardedBy,
    forwarded_on: forwardedOn,
    warehouse: warehouse || null,
    department: input.department ?? null,
  });

  // Prefer set_value for BidSphere status — more reliable on drafts than a
  // wide PUT that can fail when optional custom fields are missing.
  try {
    await apiPost(
      "/api/method/frappe.client.set_value",
      {
        doctype: MR_DOCTYPE,
        name: input.purchaseMrName,
        fieldname: {
          [MR_WORKFLOW_FIELD]: toErpBidsphereStatus(targetStatus),
          custom_warehouse_remarks: remarksBlock,
          custom_forwarded_to_procurement: 1,
          custom_forwarded_by: input.forwardedBy,
          custom_forwarded_on: toErpDateTime(forwardedOn),
          ...(input.requestType
            ? { [MR_PROCUREMENT_TYPE_FIELD]: input.requestType }
            : {}),
          ...(input.requestMode
            ? { [MR_REQUEST_MODE_FIELD]: input.requestMode }
            : {}),
          ...(input.department
            ? { custom_department: input.department }
            : {}),
          ...(input.priority ? { custom_priority: input.priority } : {}),
          ...(input.requestedBy
            ? { custom_requested_by: input.requestedBy }
            : {}),
          ...(warehouse ? { set_warehouse: warehouse } : {}),
        },
      },
    );
  } catch (err) {
    // Fall back to resource PUT / workflow helper.
    console.warn(
      "[Warehouse] set_value promote failed, falling back to updateMaterialRequest:",
      err,
    );
    try {
      await updateMaterialRequest(input.purchaseMrName, workflowFields);
    } catch (err2) {
      if (!isFieldPermissionError(err2)) {
        throw err2 instanceof Error
          ? err2
          : new Error(
            "Unable to set BidSphere Status on the Purchase Material Request.",
          );
      }
      await updateMaterialRequestWorkflowStatus(
        input.purchaseMrName,
        targetStatus,
        { custom_warehouse_remarks: remarksBlock },
      );
    }
  }

  await writeForwardMetadata(
    input.purchaseMrName,
    input.forwardedBy,
    forwardedOn,
  );

  // Submit so ERP list filters that use docstatus=1 still see the Purchase MR.
  const current = await fetchMaterialRequestWorkflow(input.purchaseMrName);
  if ((current.docstatus ?? 0) === 0) {
    try {
      await submitMaterialRequest(input.purchaseMrName);
    } catch (err) {
      // Submission can fail on missing mandatory stock fields — keep Draft but
      // status must still be Forwarded so RFQ + Procurement queue work.
      console.warn(
        "[Warehouse] Purchase MR submit skipped (status still required):",
        err,
      );
    }
    // Re-assert status after submit (hooks can clear customs).
    try {
      await updateMaterialRequestWorkflowStatus(
        input.purchaseMrName,
        targetStatus,
        { custom_warehouse_remarks: remarksBlock },
      );
      await writeForwardMetadata(
        input.purchaseMrName,
        input.forwardedBy,
        forwardedOn,
      );
    } catch (err) {
      console.warn("[Warehouse] Post-submit status re-assert failed:", err);
    }
  }

  return assertMaterialRequestBidsphereStatus(
    input.purchaseMrName,
    targetStatus,
  );
}

/** Immutable Activity Log entry recording a forward-to-procurement action. */
async function recordForwardAudit(audit: {
  mr_name: string;
  forwarded_by: string;
  forwarded_on: string;
}): Promise<void> {
  try {
    await apiPost(
      "/api/method/frappe.client.insert",
      {
        doc: {
          doctype: "Activity Log",
          subject: `Material Request ${audit.mr_name} forwarded to Procurement by ${audit.forwarded_by}`,
          content: [
            `MR Number: ${audit.mr_name}`,
            `Status: Procurement Required`,
            `Forwarded By: ${audit.forwarded_by}`,
            `Forwarded On: ${audit.forwarded_on}`,
          ].join("\n"),
          operation: "Update",
          status: "Success",
          reference_doctype: MR_DOCTYPE,
          reference_name: audit.mr_name,
          user: audit.forwarded_by,
        },
      },
      withSilent(),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR forward] Activity Log audit insert skipped:", err);
    }
  }
}

/**
 * Forward a reviewed Material Request with insufficient stock to Procurement.
 *
 * Called as the final step of Confirm & Process All Decisions (Stock Decision
 * page). There is no separate "Send to Procurement" UI action.
 *
 * Backend validation:
 *   • MR must be submitted (`docstatus = 1`);
 *   • must NOT already be Forwarded / RFQ Created / Completed;
 *   • stock review must show a genuine shortage (unless `skipStockCheck`).
 *
 * On success: status → "Forwarded to Procurement", forward metadata + audit
 * log, surfaces in Procurement Queue and Forwarded History.
 */
export async function forwardMaterialRequestToProcurement(
  name: string,
  warehouseRemarks?: string,
  options?: ForwardToProcurementOptions,
): Promise<MaterialRequestWorkflowRecord> {
  const current = await fetchMaterialRequestWorkflow(name);

  // 1 — must be submitted.
  if ((current.docstatus ?? 0) !== 1) {
    throw new Error(
      "This Material Request must be submitted before it can be sent to Procurement.",
    );
  }

  // 2 — prevent double-forwarding. "Procurement Required" is the expected
  // PRE-forward state (warehouse reviewed, shortage recorded, not yet sent) —
  // it must NOT be treated as already-forwarded, or every genuine "Send to
  // Procurement" click would fail with a false "already forwarded" error.
  const currentStatus = getMaterialRequestWorkflowStatus(current);
  if (
    currentStatus === "Forwarded to Procurement" ||
    currentStatus === "RFQ Created" ||
    currentStatus === "Completed"
  ) {
    throw new Error(
      `Material Request ${name} has already been forwarded to Procurement.`,
    );
  }

  // 3 — stock review must show a real shortage.
  if (!options?.skipStockCheck) {
    const stock = await checkMaterialRequestStock(name);
    if (stock.lines.length === 0) {
      throw new Error(
        "Stock review is incomplete. Complete the warehouse review before forwarding.",
      );
    }
    if (stock.all_sufficient) {
      throw new Error(
        "All items are in stock — issue the material instead of forwarding to Procurement.",
      );
    }
  }

  const forwardedBy =
    options?.forwardedBy?.trim() || current.owner || "Warehouse";
  const forwardedOn = nowERPDateTime();

  // eslint-disable-next-line no-console
  console.log("[Process Selected] Forward to Procurement request", {
    mr: name,
    forwardedBy,
    forwardedOn,
    warehouseRemarks,
    skipStockCheck: Boolean(options?.skipStockCheck),
    currentStatus,
  });

  // Embed a machine-readable forward audit tag so who/when survives even when
  // the dedicated custom fields aren't provisioned in ERPNext. IMPORTANT: when
  // the caller doesn't pass fresh remarks (e.g. the dashboard/queue "Send to
  // Procurement" quick action), fall back to the MR's EXISTING
  // custom_warehouse_remarks rather than blanking it — that field carries the
  // `[BidSphere:ForwardedItems:...]` shortage snapshot the warehouse recorded
  // during review, which `parseForwardedItemsFromMr` (and the RFQ prefill)
  // depend on. Overwriting it here previously wiped that snapshot, causing the
  // RFQ to silently fall back to the MR's full original item quantities.
  const baseRemarks =
    warehouseRemarks ?? current.custom_warehouse_remarks ?? current.remarks ?? "";
  const remarkParts: string[] = [];
  if (baseRemarks) remarkParts.push(baseRemarks);
  if (!/\[BidSphere:Forwarded:/.test(baseRemarks)) {
    remarkParts.push(`[BidSphere:Forwarded:${forwardedBy}|${forwardedOn}]`);
  }
  const remarksBlock = remarkParts.join("\n");

  const saved = await updateMaterialRequestWorkflowStatus(
    name,
    "Forwarded to Procurement",
    { custom_warehouse_remarks: remarksBlock || undefined },
  );

  // eslint-disable-next-line no-console
  console.log("[Process Selected] Forward to Procurement response", {
    mr: name,
    storedStatus: saved[MR_WORKFLOW_FIELD] ?? null,
    resolvedStatus: getMaterialRequestWorkflowStatus(saved),
    forwarded_to_procurement: 1,
    forwarded_at: forwardedOn,
    forwarded_by: forwardedBy,
  });

  // Best-effort structured metadata (optional fields) — never blocks the move.
  await writeForwardMetadata(name, forwardedBy, forwardedOn);

  // `decision` is the Warehouse Review audit DocType's own Select field — its
  // options are independent of the MR workflow status, so it keeps its legacy
  // label to avoid a DocType schema change.
  await createWarehouseReview({
    material_request: name,
    warehouse_remarks: remarksBlock,
    decision: "Forwarded to Procurement",
    warehouse_user: forwardedBy,
  });
  await recordForwardAudit({
    mr_name: name,
    forwarded_by: forwardedBy,
    forwarded_on: forwardedOn,
  });

  // Prove ERPNext stored BidSphere Status before reporting success.
  const result = await assertMaterialRequestBidsphereStatus(
    name,
    "Forwarded to Procurement",
  );

  // If Warehouse Review drafted a linked Purchase MR, promote it too so
  // Procurement / RFQ can use either document id.
  const purchaseLink = String(
    result.custom_warehouse_remarks ?? result.remarks ?? "",
  ).match(/Purchase MR for shortfall:\s*([A-Z0-9-]+)/i);
  if (purchaseLink?.[1] && purchaseLink[1] !== name) {
    try {
      const forwardedItems = parseForwardedItemsFromMr(result).map((fi) => ({
        item_code: fi.item_code,
        item_name: fi.item_name,
        requested_qty: fi.requested_qty ?? fi.forward_qty ?? 0,
        issued_qty: fi.issued_qty ?? 0,
        forward_qty: fi.forward_qty ?? fi.requested_qty ?? 0,
        uom: fi.uom,
        warehouse: fi.warehouse,
      }));
      await promotePurchaseMrToProcurementQueue({
        purchaseMrName: purchaseLink[1],
        sourceMrName: name,
        requestType: getMaterialRequestProcurementType(result),
        requestMode: getMaterialRequestMode(result),
        department: result.custom_department || result.department,
        priority: result.custom_priority,
        requestedBy: result.custom_requested_by || result.owner,
        forwardedBy,
        warehouseRemarks: warehouseRemarks,
        forwardedItems:
          forwardedItems.length > 0
            ? forwardedItems
            : (result.items ?? []).map((it) => ({
              item_code: it.item_code,
              item_name: it.item_name,
              requested_qty: Number(it.qty) || 0,
              issued_qty: 0,
              forward_qty: Number(it.qty) || 0,
              uom: it.uom,
              warehouse: it.warehouse,
            })),
      });
    } catch (err) {
      console.warn(
        "[Warehouse] Linked Purchase MR promote failed (source MR still forwarded):",
        err,
      );
    }
  }

  console.log("[Warehouse] Response:", {
    mr: result.name,
    resolvedStatus: getMaterialRequestWorkflowStatus(result),
    forwarded_to_procurement: result.custom_forwarded_to_procurement ?? 1,
    forwarded_by: result.custom_forwarded_by ?? forwardedBy,
    forwarded_on: result.custom_forwarded_on ?? forwardedOn,
    linkedPurchaseMr: purchaseLink?.[1] ?? null,
    success: true,
  });
  return result;
}

export async function rejectMaterialRequest(
  name: string,
  warehouseRemarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  const result = await updateMaterialRequestWorkflowStatus(name, "Cancelled", {
    custom_warehouse_remarks: warehouseRemarks,
  });
  await createWarehouseReview({
    material_request: name,
    warehouse_remarks: warehouseRemarks,
    decision: "Rejected",
  });
  return result;
}

export async function markMaterialRequestRfqCreated(
  name: string,
  rfqName: string,
  procurementRemarks?: string,
): Promise<MaterialRequestWorkflowRecord> {
  const result = await updateMaterialRequestWorkflowStatus(name, "RFQ Created", {
    custom_linked_rfq: rfqName,
    custom_procurement_remarks: procurementRemarks,
  });
  // Best-effort optional field — never blocks RFQ creation if unprovisioned.
  try {
    await apiPost(
      "/api/method/frappe.client.set_value",
      {
        doctype: MR_DOCTYPE,
        name,
        fieldname: { custom_rfq_created_at: nowERPDateTime() },
      },
      withSilent(),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR RFQ] optional custom_rfq_created_at not persisted:", err);
    }
  }

  // Cross-synchronize: if this MR has a linked shortfall Purchase MR, update it too
  const linkedPurchaseMr = extractLinkedShortfallPurchaseMrName(result);
  if (linkedPurchaseMr && linkedPurchaseMr !== name) {
    try {
      await updateMaterialRequestWorkflowStatus(linkedPurchaseMr, "RFQ Created", {
        custom_linked_rfq: rfqName,
        custom_procurement_remarks: procurementRemarks,
      });
    } catch (err) {
      console.warn("[MR RFQ] could not sync linked shortfall Purchase MR:", linkedPurchaseMr, err);
    }
  }

  // Cross-synchronize: if this MR was created from a source Department MR, update it too
  const sourceDeptMr = extractSourceDepartmentMrName(result);
  if (sourceDeptMr && sourceDeptMr !== name) {
    try {
      await updateMaterialRequestWorkflowStatus(sourceDeptMr, "RFQ Created", {
        custom_linked_rfq: rfqName,
        custom_procurement_remarks: procurementRemarks,
      });
    } catch (err) {
      console.warn("[MR RFQ] could not sync source Department MR:", sourceDeptMr, err);
    }
  }

  return result;
}

/* ─── Warehouse decision helpers ─────────────────────────────────────────── */

export type WarehouseItemDecisionStatus =
  "Pending Review" | "Issued" | "Partially Issued" | "Forwarded to Procurement";

export interface WarehouseItemDecision {
  item_code: string;
  item_name: string;
  uom: string;
  warehouse: string;
  requested_qty: number;
  available_qty: number;
  shortage_qty: number;
  /** Qty to issue from stock. */
  issue_qty: number;
  /**
   * Qty already issued from stock, as persisted in the forwarded-items JSON
   * (`[BidSphere:ForwardedItems:...]`). Present on parsed forwarded items.
   */
  issued_qty?: number;
  /** Qty to forward to procurement. */
  forward_qty: number;
  status: WarehouseItemDecisionStatus;
}

export interface ProcessWarehouseDecisionResult {
  /** Set if any stock was issued. */
  stock_entry?: string;
  /** Items with forward_qty > 0. */
  forwarded_items: WarehouseItemDecision[];
  mr: MaterialRequestWorkflowRecord;
  overall_status:
  | "Material Issued"
  | "Partially Issued"
  | "Forwarded to Procurement";
}

export function buildWarehouseDecisions(
  stockCheck: MaterialRequestStockCheck,
  mrItems: Array<{ item_code: string; item_name?: string; uom?: string }>,
): WarehouseItemDecision[] {
  return stockCheck.lines.map((line) => {
    const meta = mrItems.find((i) => i.item_code === line.item_code);
    const requested_qty = nonNegativeQty(line.required_qty);
    const available_qty = nonNegativeQty(line.available_qty);
    const plan = resolveLineActionPlan(
      available_qty,
      requested_qty,
      WAREHOUSE_POLICY.partialIssuePolicy,
    );
    const issue_qty = plan.issueQty;
    const forward_qty = plan.forwardQty;
    const shortage_qty = Math.max(0, requested_qty - available_qty);

    let status: WarehouseItemDecisionStatus;
    if (issue_qty > 0 && forward_qty <= 0) {
      status = "Issued";
    } else if (issue_qty > 0 && forward_qty > 0) {
      status = "Partially Issued";
    } else {
      status = "Forwarded to Procurement";
    }

    return {
      item_code: line.item_code,
      item_name: meta?.item_name ?? line.item_code,
      uom: meta?.uom ?? line.uom ?? "Nos",
      warehouse: line.warehouse,
      requested_qty,
      available_qty,
      shortage_qty,
      issue_qty,
      forward_qty,
      status,
    };
  });
}

export async function processWarehouseDecisions(
  mrName: string,
  warehouseRemarks?: string,
): Promise<ProcessWarehouseDecisionResult> {
  const [stockCheck, mr] = await Promise.all([
    checkMaterialRequestStock(mrName),
    fetchMaterialRequestWorkflow(mrName),
  ]);

  const decisions = buildWarehouseDecisions(stockCheck, mr.items ?? []);
  const hasAnyStock = decisions.some((d) => d.issue_qty > 0);
  const hasAnyShortage = decisions.some((d) => d.forward_qty > 0);
  const forwarded_items = decisions.filter((d) => d.forward_qty > 0);

  // Case 1: All in stock (no shortages)
  if (hasAnyStock && !hasAnyShortage) {
    const result = await issueMaterialRequest(mrName, {
      warehouse_remarks: warehouseRemarks,
    });
    await createWarehouseReview({
      material_request: mrName,
      warehouse_remarks: warehouseRemarks,
      decision: "Material Issued",
      issued_qty: decisions.reduce((acc, d) => acc + d.issue_qty, 0),
    });
    return {
      stock_entry: result.stock_entry,
      forwarded_items: [],
      mr: result.mr,
      overall_status: "Material Issued",
    };
  }

  // Case 2: Partial stock (some items have stock, some don't)
  if (hasAnyStock && hasAnyShortage) {
    for (const d of decisions) {
      if (d.issue_qty > 0) {
        assertCanIssueQuantity(d.item_code, d.available_qty, d.issue_qty);
      }
    }
    const draft = (await makeStockEntryDraftFromMaterialRequest(mrName, {
      items: decisions.map((d) => ({
        item_code: d.item_code,
        issue_qty: d.issue_qty,
      })),
    })) as Record<string, unknown> & {
      doctype?: string;
      name?: string;
      items?: Array<Record<string, unknown>>;
    };

    if (Array.isArray(draft.items)) {
      draft.items = draft.items
        .map((item) => {
          const decision = decisions.find(
            (d) => d.item_code === (item.item_code as string),
          );
          if (!decision || decision.issue_qty <= 0) return null;
          assertCanIssueQuantity(
            decision.item_code,
            decision.available_qty,
            decision.issue_qty,
          );
          item.qty = decision.issue_qty;
          item.transfer_qty = decision.issue_qty;
          return item;
        })
        .filter((item): item is Record<string, unknown> => item !== null);
    }

    const mrCostCenters = await fetchMrItemCostCenters(mrName);
    const seCompany = assertMaterialRequestIsWarehouseCompany(
      String(mr.company || COMPANY),
    );
    (draft as { company?: string }).company = seCompany;
    const costCenter = await applyCostCentersToStockEntryDoc(draft, {
      mrItemCostCenters: mrCostCenters,
    });
    // eslint-disable-next-line no-console
    console.log("[processWarehouseDecisions] before Stock Entry save", {
      company: seCompany,
      costCenter,
      warehouse:
        String(
          (draft as { from_warehouse?: string }).from_warehouse ||
          draft.items?.[0]?.s_warehouse ||
          "",
        ) || null,
    });

    const saved = await apiPost<{ name?: string } & Record<string, unknown>>(
      "/api/method/frappe.client.save",
      { doc: draft },
    );
    const savedName = saved.name;
    if (!savedName) {
      throw new Error("Partial Stock Entry was not created.");
    }

    await apiPost("/api/method/frappe.client.submit", {
      doc: saved,
    });

    const forwardingData = JSON.stringify(
      forwarded_items.map((d) => ({
        item_code: d.item_code,
        item_name: d.item_name,
        requested_qty: d.requested_qty,
        issued_qty: d.issue_qty,
        forward_qty: d.forward_qty,
        uom: d.uom,
        warehouse: d.warehouse,
      })),
    );
    const remarkParts: string[] = [];
    if (warehouseRemarks) remarkParts.push(warehouseRemarks);
    remarkParts.push(`[BidSphere:PartialIssue:${savedName}]`);
    remarkParts.push(`[BidSphere:ForwardedItems:${forwardingData}]`);
    const warehouseRemarksBlock = remarkParts.join("\n");

    await createWarehouseReview({
      material_request: mrName,
      warehouse_remarks: warehouseRemarksBlock,
      decision: "Partially Issued",
      issued_qty: decisions.reduce((acc, d) => acc + d.issue_qty, 0),
      forwarded_qty: decisions.reduce((acc, d) => acc + d.forward_qty, 0),
    });

    // Single final step — forward shortage lines to Procurement (no second click).
    const freshMr = await forwardMaterialRequestToProcurement(
      mrName,
      warehouseRemarksBlock,
      { skipStockCheck: true },
    );
    return {
      stock_entry: savedName,
      forwarded_items,
      mr: freshMr,
      overall_status: "Partially Issued",
    };
  }

  // Case 3: No stock — record shortage snapshot and forward in one step.
  const forwardingData = JSON.stringify(
    forwarded_items.map((d) => ({
      item_code: d.item_code,
      item_name: d.item_name,
      requested_qty: d.requested_qty,
      issued_qty: 0,
      forward_qty: d.requested_qty,
      uom: d.uom,
      warehouse: d.warehouse,
    })),
  );
  const remarkParts: string[] = [];
  if (warehouseRemarks) remarkParts.push(warehouseRemarks);
  remarkParts.push(`[BidSphere:ForwardedItems:${forwardingData}]`);
  const remarksBlock = remarkParts.join("\n");

  const freshMr = await forwardMaterialRequestToProcurement(
    mrName,
    remarksBlock,
    { skipStockCheck: true },
  );
  return {
    stock_entry: undefined,
    forwarded_items,
    mr: freshMr,
    overall_status: "Forwarded to Procurement",
  };
}

export function parseForwardedItemsFromMr(
  mr: MaterialRequestWorkflowRecord,
): WarehouseItemDecision[] {
  // Look for [BidSphere:ForwardedItems:...] in custom_warehouse_remarks or remarks
  const raw = mr.custom_warehouse_remarks ?? mr.remarks ?? "";
  return parseForwardedItemsJsonFromRemarks(raw) as WarehouseItemDecision[];
}

/**
 * ERPNext STORED values of `custom_bidsphere_status` that mean "this MR has been
 * forwarded to Procurement" (through RFQ creation, up to but excluding
 * Completed). Includes the canonical write value ("Forwarded to Procurement" —
 * see UI_TO_ERP_STATUS) plus every legacy alias, so a targeted server-side
 * query catches historical records too. This is the reliable forwarded marker
 * and is queried directly (not via the generic list path, whose custom-field
 * inclusion is gated by a session-global fallback flag).
 *
 * "Procurement Required" is warehouse-owned (pre-forward / legacy) and is
 * intentionally excluded from forwarded history queries.
 */
const FORWARDED_ERP_STATUS_VALUES = [
  "Forwarded to Procurement",
  "Procurement Review",
  "Procurement Pending",
  "RFQ Pending",
  "RFQ Requested",
  "RFQ Created",
] as const;

/**
 * Server-side query for forwarded MRs, filtered on a specific custom field.
 * Returns [] (never throws) when the field isn't queryable so the caller can
 * fall back to the client-side status scan. Requests full fields so downstream
 * status resolution always has `custom_bidsphere_status` + remarks available.
 */
async function fetchForwardedMrsByField(
  filter: Filter,
): Promise<MaterialRequestWorkflowRecord[]> {
  try {
    const rows = await apiGet<MaterialRequestWorkflowRecord[]>(
      buildResourceUrl(MR_DOCTYPE),
      withSilent(
        buildListConfig({
          fields: MR_LIST_FIELDS_FULL,
          filters: [["docstatus", "=", 1], filter],
          order_by: "modified desc",
          limit_page_length: 500,
        }),
      ),
    );
    return rows ?? [];
  } catch (err) {
    // Field-query 417s and other list failures degrade to the client-side scan.
    if (isFieldPermissionError(err) && import.meta.env.DEV) {
      console.warn(
        "[Procurement Queue] Field not permitted in query — falling back:",
        erpErrorMessage(err),
      );
    } else if (import.meta.env.DEV) {
      console.warn("[Procurement Queue] targeted forwarded query failed:", err);
    }
    return [];
  }
}

/**
 * Procurement → Forwarded Material Requests eligibility.
 * Warehouse-owned "Procurement Required" is EXCLUDED — those stay on
 * Warehouse until Confirm & Process All Decisions forwards them.
 */
function isProcurementQueueEligible(
  doc: MaterialRequestWorkflowRecord,
): boolean {
  if ((doc.docstatus ?? 0) === 2) return false;

  const raw = String(doc[MR_WORKFLOW_FIELD] ?? "").trim();
  const status = getMaterialRequestWorkflowStatus(doc);

  // Explicit forward only — written by Confirm & Process / forward API.
  // "RFQ Created" stays eligible when the linked RFQ was Cancelled/Rejected
  // (active-RFQ gate is applied separately in fetchProcurementQueue).
  if (status === "Forwarded to Procurement" || status === "RFQ Created") {
    return true;
  }
  if (
    raw === "Procurement Review" ||
    raw === "Procurement Pending" ||
    raw === "RFQ Pending" ||
    raw === "RFQ Requested" ||
    raw === "Waiting for RFQ"
  ) {
    return true;
  }
  if (
    Number(doc.custom_forwarded_to_procurement) === 1 &&
    status !== "Procurement Required" &&
    status !== "Completed" &&
    status !== "Cancelled"
  ) {
    return true;
  }
  return false;
}

export async function fetchProcurementQueue(opts?: {
  /** Cap get_doc hydration for dashboard table (full queue pages omit this). */
  hydrateLimit?: number;
  /** When true, return all forwarded MRs including those with an active RFQ (stamped on custom_linked_rfq). */
  includeWithRfq?: boolean;
  /** React Query may pass QueryFunctionContext — ignore non-option shapes. */
  queryKey?: unknown;
}): Promise<MaterialRequestWorkflowRecord[]> {
  const hydrateLimit =
    opts && typeof opts === "object" && typeof opts.hydrateLimit === "number"
      ? opts.hydrateLimit
      : undefined;
  const includeWithRfq = Boolean(
    opts && typeof opts === "object" && "includeWithRfq" in opts && opts.includeWithRfq
  );
  const appliedFilters = {
    custom_bidsphere_status: [
      "Forwarded to Procurement",
      "Procurement Review",
      "Procurement Pending",
      "RFQ Pending",
      "RFQ Requested",
      "Waiting for RFQ",
    ],
    custom_forwarded_to_procurement: 1,
    exclude: ["Procurement Required", "Under Warehouse Review", "Draft"],
    docstatus: [0, 1],
  };

  console.log("[Procurement] Loading Forwarded Material Requests...", {
    filters: appliedFilters,
    hydrateLimit: hydrateLimit ?? "all",
    includeWithRfq,
  });

  const forwardedStatusValues = [
    ...FORWARDED_ERP_STATUS_VALUES,
    "Waiting for RFQ",
  ] as const;

  const [byStoredStatus, byForwardFlag, allSubmitted, purchaseDrafts] =
    await Promise.all([
      fetchForwardedMrsByField([
        MR_WORKFLOW_FIELD,
        "in",
        [...forwardedStatusValues],
      ]),
      fetchForwardedMrsByField(["custom_forwarded_to_procurement", "=", 1]),
      listSubmittedMaterialRequestsCached(500),
      listMaterialRequestsWorkflow({
        materialRequestType: "Purchase",
        docstatus: 0,
        limit: 200,
      }).catch(() => [] as MaterialRequestWorkflowRecord[]),
    ]);

  console.log("Material Request API Response", {
    page: "Procurement → Forwarded Material Requests",
    byStoredStatus: byStoredStatus.length,
    byForwardFlag: byForwardFlag.length,
    allSubmitted: allSubmitted.length,
    purchaseDrafts: purchaseDrafts.length,
    sampleSubmitted: allSubmitted.slice(0, 8).map((m) => ({
      name: m.name,
      custom_bidsphere_status: m.custom_bidsphere_status,
      material_request_type: m.material_request_type,
      custom_forwarded_to_procurement: m.custom_forwarded_to_procurement,
    })),
  });

  const byResolved = [...allSubmitted, ...purchaseDrafts].filter(
    isProcurementQueueEligible,
  );

  const eligibleByName = new Map<string, MaterialRequestWorkflowRecord>();
  for (const doc of [...byStoredStatus, ...byForwardFlag, ...byResolved]) {
    if (doc?.name) eligibleByName.set(doc.name, doc);
  }
  // Drop Procurement Required / RFQ Created from stored-status hits.
  const forwardedDocs = [...eligibleByName.values()].filter((doc) => {
    const status = getMaterialRequestWorkflowStatus(doc);
    if (status === "Procurement Required") return false;
    if (status === "RFQ Created" && !linkedRfqFromDoc(doc)) {
      // Keep only if still awaiting RFQ UI (no link) — treat as forwarded.
      return true;
    }
    return isProcurementQueueEligible(doc) || status === "RFQ Created";
  });

  // Candidates: forwarded MRs including ones with a field RFQ link / "RFQ Created".
  // Active vs Cancelled RFQ is resolved after hydrate via batch lookup.
  const activeEligible = forwardedDocs.filter((d) => {
    const status = getMaterialRequestWorkflowStatus(d);
    if (status === "Procurement Required") return false;
    if (status === "Completed" || status === "Cancelled") return false;
    return true;
  });

  console.log("Applied Filters", appliedFilters);
  console.log("Returned Records", activeEligible.length);

  if (activeEligible.length === 0) {
    console.warn("[Procurement] 0 forwarded MRs after filters", {
      appliedFilters,
      submittedScanned: allSubmitted.length,
      statusesSeen: Array.from(
        new Set(
          allSubmitted.map(
            (m) => m.custom_bidsphere_status || getMaterialRequestWorkflowStatus(m),
          ),
        ),
      ),
    });
    return [];
  }

  const toHydrate =
    typeof hydrateLimit === "number" && hydrateLimit >= 0
      ? activeEligible.slice(0, hydrateLimit)
      : activeEligible;
  const remainder =
    typeof hydrateLimit === "number" && hydrateLimit >= 0
      ? activeEligible.slice(hydrateLimit)
      : [];

  const detailedDocs = [
    ...(await Promise.all(
      toHydrate.map(async (doc) => {
        try {
          return await fetchMaterialRequestWorkflow(doc.name, {
            skipItemAttachmentHydration: true,
          });
        } catch {
          return doc;
        }
      }),
    )),
    ...remainder,
  ];

  // Discover *active* RFQs only (Cancelled / Rejected do not remove MR from queue).
  const { batchFindActiveRfqNamesForMaterialRequests } = await import(
    "./mrRfqAction"
  );
  const fieldLinks = new Map<string, string>();
  for (const d of detailedDocs) {
    const link = linkedRfqFromDoc(d);
    if (link) fieldLinks.set(d.name, link);
  }

  // Detect parent <-> shortfall child pairs in detailedDocs
  const detailedByName = new Map<string, MaterialRequestWorkflowRecord>();
  const parentToShortfallChild = new Map<string, string>();
  const childToSourceParent = new Map<string, string>();

  for (const d of detailedDocs) {
    if (!d?.name) continue;
    detailedByName.set(d.name, d);
    const child = extractLinkedShortfallPurchaseMrName(d);
    if (child) {
      parentToShortfallChild.set(d.name, child);
      childToSourceParent.set(child, d.name);
    }
    const parent = extractSourceDepartmentMrName(d);
    if (parent) {
      childToSourceParent.set(d.name, parent);
      parentToShortfallChild.set(parent, d.name);
    }
  }

  // Include any discovered paired names so active RFQs are looked up for both
  const lookupNames = new Set<string>(detailedDocs.map((d) => d.name));
  for (const c of parentToShortfallChild.values()) lookupNames.add(c);
  for (const p of childToSourceParent.values()) lookupNames.add(p);

  const activeRfqByMr = await batchFindActiveRfqNamesForMaterialRequests(
    Array.from(lookupNames),
    fieldLinks,
  );

  // Cross-propagate active RFQs between parent and child shortfall MRs
  for (const [parentName, childName] of parentToShortfallChild.entries()) {
    const rfq = activeRfqByMr.get(parentName) || activeRfqByMr.get(childName);
    if (rfq) {
      activeRfqByMr.set(parentName, rfq);
      activeRfqByMr.set(childName, rfq);
    }
  }

  const rejected: Array<{ name: string; reason: string }> = [];
  const queue = detailedDocs.filter((mr) => {
    // Deduplication / Consolidation:
    // If this MR is a shortfall Purchase MR whose source Department MR is ALSO in detailedDocs,
    // suppress the child shortfall MR so it does not appear as a duplicate procurement requirement row.
    const parentName = childToSourceParent.get(mr.name);
    if (parentName && detailedByName.has(parentName)) {
      const parentDoc = detailedByName.get(parentName)!;
      parentDoc.custom_linked_purchase_mr = mr.name;
      rejected.push({
        name: mr.name,
        reason: `consolidated_with_source=${parentName}`,
      });
      return false;
    }

    // Attach linkage metadata:
    const childName = parentToShortfallChild.get(mr.name);
    if (childName) {
      mr.custom_linked_purchase_mr = childName;
    } else if (parentName) {
      mr.custom_linked_source_mr = parentName;
    }

    const activeRfq = activeRfqByMr.get(mr.name);
    if (activeRfq) {
      // Stamp for UI ActionCell / canCreate guards without a second round-trip.
      mr.custom_linked_rfq = activeRfq;
      if (!includeWithRfq) {
        rejected.push({
          name: mr.name,
          reason: `rfq_exists=${activeRfq}`,
        });
        return false;
      }
    } else if (!activeRfqByMr.has(mr.name) && linkedRfqFromDoc(mr)) {
      // Stale link / remarks pointing at a Cancelled RFQ must not hide Create.
      mr.custom_linked_rfq = "";
    }
    if (!isProcurementQueueEligible(mr)) {
      rejected.push({
        name: mr.name,
        reason: `status=${mr.custom_bidsphere_status || getMaterialRequestWorkflowStatus(mr)}`,
      });
      return false;
    }
    const hasForwardedItems = parseForwardedItemsFromMr(mr).length > 0;
    const hasLineItems = (mr.items ?? []).length > 0;
    if (!hasForwardedItems && !hasLineItems) {
      rejected.push({ name: mr.name, reason: "no items" });
      return false;
    }
    return true;
  });

  queue.sort((a, b) => {
    const at = a.custom_forwarded_on || a.modified || a.creation || "";
    const bt = b.custom_forwarded_on || b.modified || b.creation || "";
    return bt.localeCompare(at);
  });

  console.log("[MR Workflow] Filter table", {
    Page: "Procurement → Forwarded Material Requests",
    API: "fetchProcurementQueue",
    "Filter Used": appliedFilters,
    "Records Returned": queue.length,
    "Reason Records Rejected": rejected.slice(0, 30),
    rows: queue.map((mr) => ({
      name: mr.name,
      bidsphere_status: mr.custom_bidsphere_status,
      purpose: mr.material_request_type,
      forwarded_to_procurement: mr.custom_forwarded_to_procurement,
    })),
  });

  return queue;
}

/* ─── Procurement → Ready to Issue reconciliation ────────────────────────── */

/**
 * Sum live on-hand stock per item via shared warehouseInventoryService
 * (ERPNext Bin). Never throws — an empty map means "no stock found".
 */
async function fetchCompanyStockByItem(
  itemCodes: string[],
): Promise<Map<string, number>> {
  const stock = new Map<string, number>();
  const codes = [...new Set(itemCodes.filter(Boolean))];
  if (codes.length === 0) return stock;

  try {
    await Promise.all(
      codes.map(async (code) => {
        const across = await getItemStockAcrossWarehouses(code, {
          company: COMPANY,
          forIssue: true,
        });
        stock.set(code, across.total_available);
      }),
    );
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR reconcile] shared inventory fetch failed:", err);
    }
  }
  return stock;
}

/**
 * Move procurement-path Material Requests to "Ready to Issue" once the goods
 * they forwarded have been received into the warehouse.
 *
 * Called after every Goods Receipt (Purchase Receipt) submission. For each
 * Material Issue MR still sitting in the procurement queue ("Procurement
 * Required" / "RFQ Created"), it compares the forwarded shortage quantities
 * against live ERPNext `Bin` stock. When on-hand stock now covers every
 * forwarded line, the MR is advanced to "Stock Available" — the status that
 * removes it from Procurement Required and lists it under Ready to Issue for
 * the warehouse team. No hardcoded quantities; stock is read live from `Bin`.
 *
 * Best-effort and non-fatal: any failure is logged and the receipt still
 * succeeds. Returns the names of the MRs that were advanced.
 */
export async function reconcileProcurementReadyToIssue(): Promise<string[]> {
  let queue: MaterialRequestWorkflowRecord[];
  try {
    queue = await fetchProcurementQueue();
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR reconcile] procurement queue fetch failed:", err);
    }
    return [];
  }
  if (queue.length === 0) return [];

  interface ForwardedNeed {
    item_code: string;
    qty: number;
  }

  // Build the "received quantity required" per MR from the forwarded-items
  // snapshot (falling back to the raw MR items when no snapshot exists). Only
  // Material Issue requests can return to the warehouse issue queue.
  const mrNeeds = new Map<string, ForwardedNeed[]>();
  const allItemCodes: string[] = [];

  for (const mr of queue) {
    if (mr.material_request_type !== "Material Issue") continue;

    const forwarded = parseForwardedItemsFromMr(mr);
    const shortage = forwarded.filter((fi) => (Number(fi.forward_qty) || 0) > 0);
    const needs: ForwardedNeed[] =
      shortage.length > 0
        ? shortage.map((fi) => ({
          item_code: fi.item_code,
          qty: Number(fi.forward_qty) || 0,
        }))
        : (mr.items ?? [])
          .map((i) => ({ item_code: i.item_code, qty: Number(i.qty) || 0 }))
          .filter((n) => n.item_code && n.qty > 0);

    if (needs.length === 0) continue;
    mrNeeds.set(mr.name, needs);
    for (const need of needs) allItemCodes.push(need.item_code);
  }

  if (mrNeeds.size === 0) return [];

  const stockByItem = await fetchCompanyStockByItem(allItemCodes);

  const advanced: string[] = [];
  for (const mr of queue) {
    const needs = mrNeeds.get(mr.name);
    if (!needs) continue;

    const fullyReceived = needs.every(
      (need) => (stockByItem.get(need.item_code) ?? 0) >= need.qty,
    );
    if (!fullyReceived) continue;

    try {
      // Advance to "Stock Available" (ERPNext "Under Warehouse Review") — the
      // warehouse pending status that surfaces the request under Ready to
      // Issue. Existing custom_warehouse_remarks (forwarded-items history) is
      // preserved by not overwriting it.
      await updateMaterialRequestWorkflowStatus(mr.name, "Stock Available");
      advanced.push(mr.name);

      console.log(
        "[MR reconcile] Forwarded quantity received in full — moved to Ready to Issue",
        {
          mr: mr.name,
          needs,
          onHand: needs.map((n) => ({
            item_code: n.item_code,
            available: stockByItem.get(n.item_code) ?? 0,
          })),
        },
      );
    } catch (err) {
      if (import.meta.env.DEV) {
        console.warn(`[MR reconcile] failed to advance ${mr.name}:`, err);
      }
    }
  }

  return advanced;
}

/* ─── Live procurement progress (PO → GRN → Stock Entry) ─────────────────── */

/**
 * The furthest procurement milestone a Material Request has reached, derived
 * purely from linked ERPNext documents (never from `custom_bidsphere_status`,
 * which stops advancing at "RFQ Created"). Drives the Track Request timeline
 * so the progress bar moves the moment a PO / GRN / Stock Entry is submitted.
 */
export interface MaterialRequestProcurementProgress {
  rfqName: string | null;
  supplierQuotations: string[];
  /** Submitted Purchase Orders that fulfil this MR. */
  purchaseOrders: string[];
  /** Submitted Purchase Receipts (GRNs) against those POs. */
  goodsReceipts: string[];
  /** Submitted Stock Entries (Material Issue) for this MR. */
  stockEntries: string[];
  /** Qty ordered on submitted POs. */
  orderedQty: number;
  /** Qty received via submitted GRNs. */
  receivedQty: number;
  /** Qty issued via submitted Stock Entries. */
  issuedQty: number;
  /** Furthest milestone reached from live documents, or null when none. */
  stage:
  | "Purchase Ordered"
  | "Goods Received"
  | "Material Issued"
  | null;
}

async function safeChildQuery<T>(
  promise: Promise<T[]>,
): Promise<T[]> {
  try {
    return (await promise) ?? [];
  } catch (err) {
    if (import.meta.env.DEV) {
      console.warn("[MR progress] linked-document query failed:", err);
    }
    return [];
  }
}

/**
 * Resolve the live procurement progress for a Material Request from its linked
 * ERPNext documents. Every step is a `docstatus = 1` (submitted) check:
 *   • Purchase Order Item.material_request === MR  → Purchase Ordered
 *   • Purchase Receipt Item.purchase_order ∈ POs   → Goods Received
 *   • Stock Entry Detail.material_request === MR   → Material Issued
 *
 * Never throws — each sub-query degrades to empty so a permission/field quirk
 * on one doctype can't blank the whole timeline. No hardcoded quantities.
 */
export async function getMaterialRequestProcurementProgress(
  mrName: string,
  linkedRfq?: string | null,
): Promise<MaterialRequestProcurementProgress> {
  // 1. Submitted Purchase Order lines that fulfil this MR.
  const poItems = await safeChildQuery(
    apiGet<Array<{ parent?: string; qty?: number; received_qty?: number }>>(
      buildResourceUrl("Purchase Order Item"),
      withSilent(
        buildListConfig({
          fields: ["parent", "qty", "received_qty"],
          filters: [
            ["material_request", "=", mrName],
            ["docstatus", "=", 1],
          ],
          limit_page_length: 200,
        }),
      ),
    ),
  );
  const purchaseOrders = [
    ...new Set(poItems.map((r) => r.parent).filter((p): p is string => Boolean(p))),
  ];
  const orderedQty = poItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);
  let receivedQty = poItems.reduce(
    (sum, r) => sum + (Number(r.received_qty) || 0),
    0,
  );

  // 2. Submitted Purchase Receipt (GRN) lines against those POs.
  let goodsReceipts: string[] = [];
  if (purchaseOrders.length > 0) {
    const prItems = await safeChildQuery(
      apiGet<Array<{ parent?: string; qty?: number; received_qty?: number }>>(
        buildResourceUrl("Purchase Receipt Item"),
        withSilent(
          buildListConfig({
            fields: ["parent", "qty", "received_qty"],
            filters: [
              ["purchase_order", "in", purchaseOrders],
              ["docstatus", "=", 1],
            ],
            limit_page_length: 500,
          }),
        ),
      ),
    );
    goodsReceipts = [
      ...new Set(
        prItems.map((r) => r.parent).filter((p): p is string => Boolean(p)),
      ),
    ];
    const prReceived = prItems.reduce(
      (sum, r) => sum + (Number(r.received_qty ?? r.qty) || 0),
      0,
    );
    if (prReceived > 0) receivedQty = prReceived;
  }

  // 3. Submitted Stock Entry (Material Issue) lines for this MR.
  const seItems = await safeChildQuery(
    apiGet<Array<{ parent?: string; qty?: number }>>(
      buildResourceUrl("Stock Entry Detail"),
      withSilent(
        buildListConfig({
          fields: ["parent", "qty"],
          filters: [
            ["material_request", "=", mrName],
            ["docstatus", "=", 1],
          ],
          limit_page_length: 200,
        }),
      ),
    ),
  );
  const stockEntries = [
    ...new Set(seItems.map((r) => r.parent).filter((p): p is string => Boolean(p))),
  ];
  const issuedQty = seItems.reduce((sum, r) => sum + (Number(r.qty) || 0), 0);

  // 4. Supplier Quotations that quoted this MR (display only, best-effort).
  const sqItems = await safeChildQuery(
    apiGet<Array<{ parent?: string }>>(
      buildResourceUrl("Supplier Quotation Item"),
      withSilent(
        buildListConfig({
          fields: ["parent"],
          filters: [["material_request", "=", mrName]],
          limit_page_length: 100,
        }),
      ),
    ),
  );
  const supplierQuotations = [
    ...new Set(sqItems.map((r) => r.parent).filter((p): p is string => Boolean(p))),
  ];

  let stage: MaterialRequestProcurementProgress["stage"] = null;
  if (purchaseOrders.length > 0) stage = "Purchase Ordered";
  if (goodsReceipts.length > 0) stage = "Goods Received";
  if (stockEntries.length > 0) stage = "Material Issued";

  return {
    rfqName: linkedRfq ?? null,
    supplierQuotations,
    purchaseOrders,
    goodsReceipts,
    stockEntries,
    orderedQty,
    receivedQty,
    issuedQty,
    stage,
  };
}

/* ─── Dashboard aggregates ───────────────────────────────────────────────── */

export async function fetchMaterialRequestDashboardCounts(role: {
  email?: string;
  name?: string;
  fullName?: string;
  isDepartmentUser?: boolean;
  isWarehouse?: boolean;
  isProcurement?: boolean;
}) {
  const today = todayERPNextDate();
  const identity = {
    email: role.email,
    name: role.name,
    fullName: role.fullName,
  };

  // Submitted docs only — drafts are not actionable on warehouse/procurement dashboards.
  const all = await listMaterialRequestsWorkflow({ limit: 500, docstatus: 1 });
  const draftRows = role.isDepartmentUser
    ? await listMaterialRequestsWorkflow({ docstatus: 0, limit: 200 })
    : [];

  const statusOf = (m: MaterialRequestWorkflowRecord) =>
    getMaterialRequestWorkflowStatus(m);

  const byStatus = (s: MaterialRequestWorkflowStatus) =>
    all.filter((m) => statusOf(m) === s);

  const isIssued = (m: MaterialRequestWorkflowRecord) => {
    const st = statusOf(m);
    return st === "Material Issued" || st === "Completed";
  };

  const isWarehousePending = (m: MaterialRequestWorkflowRecord) =>
    WAREHOUSE_PENDING_STATUSES.includes(statusOf(m));

  const mine = all.filter((m) => isMaterialRequestOwnedByUser(m, identity));
  const myDrafts = draftRows.filter(
    (m) => statusOf(m) === "Draft" && isMaterialRequestOwnedByUser(m, identity),
  );

  if (import.meta.env.DEV) {
    console.log("[MR Dashboard] ERPNext dashboard source rows", {
      identity,
      submittedCount: all.length,
      draftCount: draftRows.length,
      matchedSubmitted: mine.length,
      matchedDrafts: myDrafts.length,
      submittedSample: all.slice(0, 5).map((m) => ({
        name: m.name,
        owner: m.owner,
        custom_requested_by: m.custom_requested_by,
        requested_by: m.requested_by,
        workflowStatus: statusOf(m),
      })),
    });
  }

  const counts = {
    myRequests: mine.length,
    myDrafts: myDrafts.length,
    mySubmitted: mine.filter((m) =>
      WAREHOUSE_PENDING_STATUSES.includes(statusOf(m)),
    ).length,
    myCompleted: mine.filter(isIssued).length,
    pendingWarehouseReview: all.filter(isWarehousePending).length,
    materialIssuedToday: all.filter((m) => {
      return isIssued(m) && (m.modified ?? "").startsWith(today);
    }).length,
    forwardedToProcurement: byStatus("Forwarded to Procurement").length,
    forwardedToday: all.filter((m) => {
      const st = statusOf(m);
      return (
        st === "Forwarded to Procurement" &&
        (m.modified ?? "").startsWith(today)
      );
    }).length,
    pendingProcurement: byStatus("Forwarded to Procurement").length,
    readyForRfq: byStatus("Forwarded to Procurement").length,
    rfqCreated: byStatus("RFQ Created").length,
  };

  if (import.meta.env.DEV) {
    console.log("[MR Dashboard] mapped dashboard counts", {
      identity,
      counts,
    });
  }

  logMrApi("processed", {
    context: role.isWarehouse
      ? "warehouse-dashboard"
      : role.isProcurement
        ? "procurement-dashboard"
        : role.isDepartmentUser
          ? "department-dashboard"
          : "dashboard",
    submittedMrCount: all.length,
    counts,
    warehouseQueue: all
      .filter(isWarehousePending)
      .map((m) => ({ name: m.name, status: statusOf(m) })),
  });

  return counts;
}

/* ─── Direct vs Indirect procurement KPIs (Reports) ──────────────────────── */

export interface ProcurementTypeKpis {
  directCount: number;
  indirectCount: number;
  existingCount: number;
  newCount: number;
  directSpend: number;
  indirectSpend: number;
  directPurchaseOrders: number;
  indirectPurchaseOrders: number;
}

/**
 * Aggregate Direct vs Indirect KPIs entirely from live ERPNext data:
 *   • Counts   — submitted Material Requests grouped by `custom_procurement_type`.
 *   • Spend/POs — submitted Purchase Order lines joined to their originating MR
 *                 (`Purchase Order Item.material_request`) and resolved to the
 *                 MR's procurement type. No mock/hardcoded figures.
 */
export async function fetchProcurementTypeKpis(): Promise<ProcurementTypeKpis> {
  const mrs = await listMaterialRequestsWorkflow({ docstatus: 1, limit: 1000 });

  const typeByMr = new Map<string, MaterialRequestProcurementType>();
  let directCount = 0;
  let indirectCount = 0;
  let existingCount = 0;
  let newCount = 0;
  for (const mr of mrs) {
    const type = getMaterialRequestProcurementType(mr);
    typeByMr.set(mr.name, type);
    if (type === "Indirect") indirectCount += 1;
    else directCount += 1;
    if (getMaterialRequestMode(mr) === "New") newCount += 1;
    else existingCount += 1;
  }

  const poItems = await safeChildQuery(
    apiGet<
      Array<{
        parent?: string;
        material_request?: string;
        amount?: number;
        base_amount?: number;
      }>
    >(
      buildResourceUrl("Purchase Order Item"),
      withSilent(
        buildListConfig({
          fields: ["parent", "material_request", "amount", "base_amount"],
          filters: [
            ["docstatus", "=", 1],
            ["material_request", "is", "set"],
          ],
          limit_page_length: 2000,
        }),
      ),
    ),
  );

  let directSpend = 0;
  let indirectSpend = 0;
  const directPOs = new Set<string>();
  const indirectPOs = new Set<string>();

  for (const item of poItems) {
    const mrName = item.material_request;
    if (!mrName) continue;
    const type = typeByMr.get(mrName) ?? "Direct";
    const amount = Number(item.base_amount ?? item.amount) || 0;
    if (type === "Indirect") {
      indirectSpend += amount;
      if (item.parent) indirectPOs.add(item.parent);
    } else {
      directSpend += amount;
      if (item.parent) directPOs.add(item.parent);
    }
  }

  return {
    directCount,
    indirectCount,
    existingCount,
    newCount,
    directSpend,
    indirectSpend,
    directPurchaseOrders: directPOs.size,
    indirectPurchaseOrders: indirectPOs.size,
  };
}
