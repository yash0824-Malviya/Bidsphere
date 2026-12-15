/**
 * Backend Idempotency & Deduplication Guard for Material Requests.
 *
 * Prevents duplicate Material Request creation from:
 *   1. Client retries with the same Idempotency-Key (within 15 minutes).
 *   2. Rapid concurrent/double-click submissions with identical payload fingerprint (within 60 seconds).
 *
 * Returns cached responses for idempotent replays (200/201) with 'X-Idempotent-Replay: true'.
 */

import { createHash } from "node:crypto";

export interface CachedMaterialRequestCreation {
  status: number;
  headers?: Record<string, string>;
  data: unknown;
  mrName?: string;
  createdAt: number;
}

const IDEMPOTENCY_KEY_TTL_MS = 15 * 60 * 1000; // 15 minutes
const FINGERPRINT_TTL_MS = 60 * 1000;          // 60 seconds

// Key -> cached response
const keyCache = new Map<string, CachedMaterialRequestCreation>();
// Fingerprint -> cached response
const fingerprintCache = new Map<string, CachedMaterialRequestCreation>();
// In-flight locks to prevent race conditions during simultaneous identical POSTs
const inflightPromises = new Map<string, Promise<CachedMaterialRequestCreation>>();

/** Clean up expired entries periodically. */
function pruneExpiredEntries(): void {
  const now = Date.now();
  for (const [key, entry] of keyCache.entries()) {
    if (now - entry.createdAt > IDEMPOTENCY_KEY_TTL_MS) {
      keyCache.delete(key);
    }
  }
  for (const [fp, entry] of fingerprintCache.entries()) {
    if (now - entry.createdAt > FINGERPRINT_TTL_MS) {
      fingerprintCache.delete(fp);
    }
  }
}

/** Check if the API request is attempting to create a Material Request. */
export function isMaterialRequestCreationRequest(
  apiPath: string,
  method: string,
  body: unknown,
): boolean {
  if (method.toUpperCase() !== "POST") return false;
  const path = apiPath.replace(/^\/?(api\/)?/, "").replace(/^\/+/, "").toLowerCase();

  if (path === "resource/material request") return true;

  if (path === "method/frappe.client.save" || path === "method/frappe.client.insert") {
    if (body && typeof body === "object") {
      const doc = (body as Record<string, unknown>).doc;
      if (doc && typeof doc === "object") {
        const dt = String((doc as Record<string, unknown>).doctype ?? "").toLowerCase();
        if (dt === "material request") return true;
      }
    }
  }

  return false;
}

/** Extract client-provided idempotency key from headers or request body. */
export function extractIdempotencyKey(
  headers: Record<string, unknown>,
  body: unknown,
): string | null {
  const headerKeys = ["idempotency-key", "x-idempotency-key", "submission-key", "x-submission-key"];
  for (const [name, val] of Object.entries(headers)) {
    if (headerKeys.includes(name.toLowerCase()) && typeof val === "string" && val.trim()) {
      return val.trim();
    }
  }

  if (body && typeof body === "object") {
    const rec = body as Record<string, unknown>;
    const bodyKey = rec.idempotency_key || rec.custom_idempotency_key || rec.submission_key;
    if (typeof bodyKey === "string" && bodyKey.trim()) {
      return bodyKey.trim();
    }
    const doc = rec.doc;
    if (doc && typeof doc === "object") {
      const docKey = (doc as Record<string, unknown>).custom_idempotency_key;
      if (typeof docKey === "string" && docKey.trim()) {
        return docKey.trim();
      }
    }
  }

  return null;
}

/** Extract document payload from raw request body. */
function extractDocPayload(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== "object") return {};
  const rec = body as Record<string, unknown>;
  if (rec.doc && typeof rec.doc === "object") {
    return rec.doc as Record<string, unknown>;
  }
  return rec;
}

/**
 * Compute deterministic fingerprint for a Material Request create payload:
 * company + department + transaction_date + schedule_date + sorted items (code:qty:uom).
 */
export function buildMaterialRequestFingerprint(body: unknown): string {
  const doc = extractDocPayload(body);
  const company = String(doc.company ?? "").trim().toLowerCase();
  const department = String(doc.custom_department ?? doc.department ?? "").trim().toLowerCase();
  const requester = String(doc.custom_requested_by ?? doc.owner ?? "").trim().toLowerCase();
  const txDate = String(doc.transaction_date ?? "").trim();
  const schDate = String(doc.schedule_date ?? "").trim();

  const rawItems = Array.isArray(doc.items) ? doc.items : [];
  const itemsKey = rawItems
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const i = item as Record<string, unknown>;
      const code = String(i.item_code ?? "").trim();
      const qty = String(Number(i.qty) || 0);
      const uom = String(i.uom ?? "").trim().toLowerCase();
      return `${code}:${qty}:${uom}`;
    })
    .filter(Boolean)
    .sort()
    .join("|");

  const raw = `${company}::${department}::${requester}::${txDate}::${schDate}::${itemsKey}`;
  return createHash("sha256").update(raw).digest("hex");
}

/** Look up an existing unexpired cached response. */
export function getCachedMaterialRequestCreation(
  idempotencyKey: string | null,
  fingerprint: string | null,
): CachedMaterialRequestCreation | null {
  pruneExpiredEntries();
  const now = Date.now();

  if (idempotencyKey && keyCache.has(idempotencyKey)) {
    const entry = keyCache.get(idempotencyKey)!;
    if (now - entry.createdAt <= IDEMPOTENCY_KEY_TTL_MS) {
      return entry;
    }
    keyCache.delete(idempotencyKey);
  }

  if (fingerprint && fingerprintCache.has(fingerprint)) {
    const entry = fingerprintCache.get(fingerprint)!;
    if (now - entry.createdAt <= FINGERPRINT_TTL_MS) {
      return entry;
    }
    fingerprintCache.delete(fingerprint);
  }

  return null;
}

/** Record successful Material Request creation into idempotency and fingerprint caches. */
export function recordMaterialRequestCreation(
  idempotencyKey: string | null,
  fingerprint: string | null,
  status: number,
  data: unknown,
): void {
  pruneExpiredEntries();
  const now = Date.now();

  let mrName: string | undefined;
  if (data && typeof data === "object") {
    const d = (data as Record<string, unknown>).data ?? data;
    if (d && typeof d === "object") {
      mrName = String((d as Record<string, unknown>).name ?? "") || undefined;
    }
  }

  const entry: CachedMaterialRequestCreation = {
    status,
    data,
    mrName,
    createdAt: now,
  };

  if (idempotencyKey) {
    keyCache.set(idempotencyKey, entry);
  }
  if (fingerprint) {
    fingerprintCache.set(fingerprint, entry);
  }
}

/** Check if there is an in-flight creation promise for the given key/fingerprint. */
export function getInflightMaterialRequestPromise(
  lockKey: string,
): Promise<CachedMaterialRequestCreation> | undefined {
  return inflightPromises.get(lockKey);
}

/** Register an in-flight creation promise. */
export function setInflightMaterialRequestPromise(
  lockKey: string,
  promise: Promise<CachedMaterialRequestCreation>,
): void {
  inflightPromises.set(lockKey, promise);
  promise.finally(() => {
    inflightPromises.delete(lockKey);
  });
}

/** Test utility: reset all caches (for unit testing). */
export function __resetIdempotencyCachesForTests(): void {
  keyCache.clear();
  fingerprintCache.clear();
  inflightPromises.clear();
}
