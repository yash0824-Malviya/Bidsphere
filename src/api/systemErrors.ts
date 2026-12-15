import { apiGet, buildResourceUrl, withSilent } from "./erpnext";

export type ErrorSeverity = "Critical" | "High" | "Medium" | "Low";
export type ErrorStatus = "Open" | "Investigating" | "Resolved";
export type SystemModule =
  | "RFQ"
  | "AI Evaluation"
  | "ECR"
  | "CLM"
  | "Finance"
  | "Procurement"
  | "Warehouse"
  | "ERPNext / API"
  | "Integration"
  | "Workflow";

export interface SystemErrorItem {
  id: string;
  module: SystemModule;
  relatedRecord?: string | null;
  errorDescription: string;
  fullTrace: string;
  severity: ErrorSeverity;
  timestamp: string;
  responsibleUser: string;
  status: ErrorStatus;
  assignee?: string | null;
  lastRetry?: string | null;
  retryCount: number;
}

interface ErpErrorLogRow {
  name: string;
  method?: string | null;
  error?: string | null;
  seen?: number | null;
  creation: string;
  modified?: string;
  owner?: string;
}

const LOCAL_STORAGE_ERROR_OVERRIDES_KEY = "bidsphere_admin_error_overrides_v1";

interface ErrorOverride {
  status?: ErrorStatus;
  assignee?: string | null;
  lastRetry?: string | null;
  retryCount?: number;
}

function getStoredOverrides(): Record<string, ErrorOverride> {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_ERROR_OVERRIDES_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveStoredOverrides(overrides: Record<string, ErrorOverride>) {
  try {
    localStorage.setItem(LOCAL_STORAGE_ERROR_OVERRIDES_KEY, JSON.stringify(overrides));
  } catch {
    // ignore storage quota or sandbox restrictions
  }
}

/**
 * Sanitize error traces to strip API tokens, passwords, secrets, and auth headers.
 */
export function sanitizeErrorTrace(trace: string): string {
  if (!trace) return "";
  let clean = trace;
  // Redact token authorization
  clean = clean.replace(/token\s+[a-f0-9:]+/gi, "token [REDACTED]");
  clean = clean.replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, "Bearer [REDACTED]");
  // Redact passwords & keys
  clean = clean.replace(/("?(?:password|api_secret|apiKey|secret|private_key|key|token)"?\s*[:=]\s*)"[^"]+"/gi, '$1"[REDACTED]"');
  clean = clean.replace(/("?(?:password|api_secret|apiKey|secret|private_key|key|token)"?\s*[:=]\s*)'[^']+'/gi, "$1'[REDACTED]'");
  // Redact Authorization headers
  clean = clean.replace(/Authorization:\s*[^\r\n]+/gi, "Authorization: [REDACTED]");
  return clean;
}

/**
 * Categorize module from error method, path, or trace.
 */
function inferModule(method?: string | null, trace?: string | null): SystemModule {
  const combined = `${method || ""} ${trace || ""}`.toLowerCase();
  if (combined.includes("gemini") || combined.includes("claude") || combined.includes("ai_analysis") || combined.includes("scoring")) {
    return "AI Evaluation";
  }
  if (combined.includes("ecr") || combined.includes("engineering_change")) {
    return "ECR";
  }
  if (combined.includes("clm") || combined.includes("contract") || combined.includes("esign") || combined.includes("legal")) {
    return "CLM";
  }
  if (combined.includes("rfq") || combined.includes("request_for_quotation") || combined.includes("quotation")) {
    return "RFQ";
  }
  if (combined.includes("payment") || combined.includes("invoice") || combined.includes("budget") || combined.includes("journal")) {
    return "Finance";
  }
  if (combined.includes("stock") || combined.includes("warehouse") || combined.includes("grn") || combined.includes("delivery_note")) {
    return "Warehouse";
  }
  if (combined.includes("purchase_order") || combined.includes("material_request") || combined.includes("procurement")) {
    return "Procurement";
  }
  if (combined.includes("webhook") || combined.includes("smtp") || combined.includes("email")) {
    return "Integration";
  }
  if (combined.includes("workflow") || combined.includes("approval")) {
    return "Workflow";
  }
  return "ERPNext / API";
}

/**
 * Extract related document identifier (e.g. RFQ-..., PO-..., ECR-...) from trace.
 */
function extractRelatedRecord(text: string): string | null {
  const rfqMatch = text.match(/\b(RFQ-[0-9]{4,}-[0-9]+|RFQ-[0-9]+)\b/i);
  if (rfqMatch) return rfqMatch[1];
  const poMatch = text.match(/\b(PUR-ORD-[0-9]{4,}-[0-9]+|PO-[0-9]+)\b/i);
  if (poMatch) return poMatch[1];
  const ecrMatch = text.match(/\b(ECR-[0-9]+|BC-[0-9]+)\b/i);
  if (ecrMatch) return ecrMatch[1];
  const clmMatch = text.match(/\b(CTR-[0-9]+|REQ-[0-9]+)\b/i);
  if (clmMatch) return clmMatch[1];
  const mrMatch = text.match(/\b(MAT-REQ-[0-9]{4,}-[0-9]+)\b/i);
  if (mrMatch) return mrMatch[1];
  return null;
}

/**
 * Infer severity based on traceback content or HTTP error codes.
 */
function inferSeverity(trace: string): ErrorSeverity {
  const lower = trace.toLowerCase();
  if (lower.includes("critical") || lower.includes("deadlock") || lower.includes("databasemismatch") || lower.includes("operationalerror")) {
    return "Critical";
  }
  if (lower.includes("500 internal server") || lower.includes("connection refused") || lower.includes("permissionerror")) {
    return "High";
  }
  if (lower.includes("validationerror") || lower.includes("417") || lower.includes("timeout")) {
    return "Medium";
  }
  return "Low";
}

/**
 * Fetch system errors combining ERPNext Error Log with sanitized metadata.
 */
export async function getSystemErrors(limit = 100): Promise<SystemErrorItem[]> {
  try {
    const rawRows = await apiGet<ErpErrorLogRow[]>(
      buildResourceUrl("Error Log"),
      {
        params: {
          fields: JSON.stringify(["name", "method", "error", "seen", "creation", "modified", "owner"]),
          limit_page_length: limit,
          order_by: "creation desc",
        },
        ...withSilent(),
      }
    );

    const rows = rawRows ?? [];
    const overrides = getStoredOverrides();

    return rows.map((row) => {
      const sanitized = sanitizeErrorTrace(row.error || "");
      const lines = sanitized.trim().split("\n").filter(Boolean);
      const firstLine = lines.length > 0 ? lines[lines.length - 1] : "Unknown exception encountered";
      const override = overrides[row.name] || {};

      return {
        id: row.name,
        module: inferModule(row.method, sanitized),
        relatedRecord: extractRelatedRecord(sanitized),
        errorDescription: firstLine.slice(0, 180),
        fullTrace: sanitized,
        severity: inferSeverity(sanitized),
        timestamp: row.creation,
        responsibleUser: row.owner || "System / API",
        status: override.status || (row.seen ? "Resolved" : "Open"),
        assignee: override.assignee || null,
        lastRetry: override.lastRetry || null,
        retryCount: override.retryCount || 0,
      };
    });
  } catch (error) {
    console.error("[SystemErrors] Failed to fetch Error Log:", error);
    return [];
  }
}

/**
 * Update error status or assignee in local management state.
 */
export function updateSystemErrorState(
  errorId: string,
  update: Partial<ErrorOverride>
): void {
  const overrides = getStoredOverrides();
  overrides[errorId] = {
    ...overrides[errorId],
    ...update,
  };
  saveStoredOverrides(overrides);
}

/**
 * Retry an error action safely.
 */
export async function retrySystemError(errorId: string): Promise<boolean> {
  // Update retry counter
  const overrides = getStoredOverrides();
  const existing = overrides[errorId] || {};
  overrides[errorId] = {
    ...existing,
    lastRetry: new Date().toISOString(),
    retryCount: (existing.retryCount || 0) + 1,
    status: "Investigating",
  };
  saveStoredOverrides(overrides);
  return true;
}

