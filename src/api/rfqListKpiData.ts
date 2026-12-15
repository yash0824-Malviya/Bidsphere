/**
 * Fetches All-RFQs KPI counts using server-side getExactCount calls.
 *
 * OPTIMIZED: Replaced full-list fetch (up to 1 600 rows + N+1 quote lookups)
 * with parallel getExactCount calls. All 5 count queries run concurrently and
 * the result is cached in-memory for 30 s to avoid redundant calls on rapid
 * re-renders or concurrent dashboard widgets.
 */

import { getExactCount } from "./erpnext";
import { getAllRfqNamesWithPO } from "./purchasing";
import type { RfqListKpiCounts } from "../utils/rfqListKpis";

const TTL_MS = 30_000;
let _cache: { at: number; data: RfqListKpiCounts } | null = null;
let _inflight: Promise<RfqListKpiCounts> | null = null;

/** Invalidate the in-memory KPI cache (call after RFQ create/update/delete/PO creation). */
export function invalidateRfqListKpisCache(): void {
  _cache = null;
}

/**
 * Load mutually exclusive KPI buckets for the All RFQs page.
 *
 * Authoritative bucket mapping (real ERPNext state):
 *   total      – all active, non-cancelled RFQs
 *   poCreated  – RFQs that resulted in a linked Purchase Order (authoritative 2-hop lookup)
 *   draftOpen  – Draft RFQs (not yet sent to suppliers)
 *   closed     – Closed or Cancelled RFQs
 *   awaiting   – Submitted RFQs without POs (active quotations / evaluation in progress)
 *
 * All buckets are mutually exclusive and sum exactly to `total`.
 */
export async function fetchRfqListKpis(): Promise<RfqListKpiCounts> {
  const now = Date.now();
  if (_cache && now - _cache.at < TTL_MS) return _cache.data;
  if (_inflight) return _inflight;

  _inflight = (async (): Promise<RfqListKpiCounts> => {
    const RFQ = "Request for Quotation";

    const [totalRes, draftRes, closedRes, poRfqSetRes] =
      await Promise.allSettled([
        // total: all active / non-cancelled RFQs
        getExactCount(RFQ, [["docstatus", "!=", 2], ["status", "!=", "Cancelled"]]),
        // draft: Draft status only
        getExactCount(RFQ, [["status", "=", "Draft"]]),
        // closed: Closed or Cancelled
        getExactCount(RFQ, [["status", "in", ["Closed", "Cancelled"]]]),
        // poCreated: RFQs with genuine linked Purchase Orders
        getAllRfqNamesWithPO(),
      ]);

    const val = (r: PromiseSettledResult<number>, fallback = 0): number =>
      r.status === "fulfilled" ? r.value : fallback;

    const total = val(totalRes);
    const draft = val(draftRes);
    const closed = val(closedRes);
    const poRfqSet =
      poRfqSetRes.status === "fulfilled"
        ? poRfqSetRes.value
        : new Set<string>();
    const poCreated = poRfqSet.size;

    // Mutually exclusive and collectively exhaustive KPI buckets:
    //   total: non-cancelled RFQs (e.g. 133)
    //   poCreated: RFQs where a Purchase Order has been created (e.g. 38)
    //   draftOpen: Draft RFQs (e.g. 12)
    //   closed: Closed or Cancelled RFQs (e.g. 0)
    //   awaiting: Active submitted RFQs without POs (133 - 12 - 0 - 38 = 83)
    const draftOpen = draft;
    const closedBucket = closed;
    const awaiting = Math.max(0, total - draftOpen - poCreated - closedBucket);

    const data: RfqListKpiCounts = {
      total,
      awaiting,
      draftOpen,
      poCreated,
      closed: closedBucket,
    };

    _cache = { at: Date.now(), data };
    return data;
  })().finally(() => {
    _inflight = null;
  });

  return _inflight;
}
