/**
 * Secure Diagnostic Logging Service for AI Supplier Evaluations.
 *
 * Records evaluation lifecycle attempts without logging API keys, credentials,
 * or confidential supplier data.
 */

import type { AIEvaluationErrorCategory } from "../types/aiEvaluationErrors";

export type AIEvaluationValidationStage =
  | "pre_validation"
  | "provider_request"
  | "response_parsing"
  | "schema_validation"
  | "scoring_projection"
  | "persistence"
  | "complete";

export type AIEvaluationPersistenceStatus =
  | "pending"
  | "persisted"
  | "failed"
  | "skipped";

export interface AIEvaluationDiagnosticRecord {
  evaluation_id: string;
  rfq_id: string;
  active_round_id: string | null;
  quotation_ids: string[];
  provider_name: string;
  model_name: string;
  request_timestamp: string;
  response_timestamp?: string;
  execution_duration_ms?: number;
  http_status?: number | null;
  validation_stage: AIEvaluationValidationStage;
  failure_category?: AIEvaluationErrorCategory | null;
  persistence_status: AIEvaluationPersistenceStatus;
  error_message?: string | null;
  timestamp: string;
}

const MAX_STORED_DIAGNOSTICS = 50;
const DIAGNOSTIC_STORAGE_KEY = "bidsphere_ai_eval_diagnostics";

// In-memory ring buffer for diagnostics
const diagnosticBuffer: AIEvaluationDiagnosticRecord[] = [];

function safeSanitizeString(val: unknown): string {
  if (typeof val !== "string") return "";
  // Strip any API keys or Authorization headers
  return val
    .replace(/sk-ant-[a-zA-Z0-9_-]+/g, "sk-ant-[REDACTED]")
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/token\s+[a-zA-Z0-9:]+/gi, "token [REDACTED]");
}

export function recordAIEvaluationDiagnostic(
  record: AIEvaluationDiagnosticRecord
): AIEvaluationDiagnosticRecord {
  const sanitized: AIEvaluationDiagnosticRecord = {
    ...record,
    error_message: record.error_message ? safeSanitizeString(record.error_message) : null,
    timestamp: record.timestamp || new Date().toISOString(),
  };

  // Update existing record if same evaluation_id, or push new
  const existingIdx = diagnosticBuffer.findIndex(
    (d) => d.evaluation_id === sanitized.evaluation_id
  );
  if (existingIdx >= 0) {
    diagnosticBuffer[existingIdx] = {
      ...diagnosticBuffer[existingIdx],
      ...sanitized,
    };
  } else {
    diagnosticBuffer.unshift(sanitized);
    if (diagnosticBuffer.length > MAX_STORED_DIAGNOSTICS) {
      diagnosticBuffer.pop();
    }
  }

  // Persist to session/local storage if in browser environment
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.setItem(
        DIAGNOSTIC_STORAGE_KEY,
        JSON.stringify(diagnosticBuffer.slice(0, 20))
      );
    }
  } catch {
    /* ignore storage errors */
  }

  // Safe console diagnostic for administrators in dev
  if (typeof process !== "undefined" && process.env?.NODE_ENV === "development") {
    // eslint-disable-next-line no-console
    console.debug("[AI Evaluation Diagnostic]", {
      evaluation_id: sanitized.evaluation_id,
      rfq_id: sanitized.rfq_id,
      stage: sanitized.validation_stage,
      status: sanitized.failure_category ? "FAILED" : "OK",
      category: sanitized.failure_category,
      duration_ms: sanitized.execution_duration_ms,
    });
  }

  return sanitized;
}

export function getAIEvaluationDiagnostics(rfqId?: string): AIEvaluationDiagnosticRecord[] {
  let records = [...diagnosticBuffer];
  if (records.length === 0 && typeof window !== "undefined" && window.sessionStorage) {
    try {
      const stored = window.sessionStorage.getItem(DIAGNOSTIC_STORAGE_KEY);
      if (stored) {
        records = JSON.parse(stored) as AIEvaluationDiagnosticRecord[];
      }
    } catch {
      records = [];
    }
  }
  if (rfqId) {
    return records.filter((r) => r.rfq_id === rfqId);
  }
  return records;
}

export function clearAIEvaluationDiagnostics(): void {
  diagnosticBuffer.length = 0;
  try {
    if (typeof window !== "undefined" && window.sessionStorage) {
      window.sessionStorage.removeItem(DIAGNOSTIC_STORAGE_KEY);
    }
  } catch {
    /* ignore */
  }
}

