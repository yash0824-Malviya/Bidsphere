import type { AIQuotation } from "../api/ai";
import type { AnalysisWeights } from "../api/ai";
import { isSubmittedQuoteAmount } from "./quotePrice";

export interface ParsedQuotationItem {
  item: string;
  qty: number;
  unit_price: number | null;
  line_total: number | null;
  delivery_days: number | null;
  gst_pct: number;
  notes: string;
}

export interface ParsedQuotationFields {
  quotation_id: string;
  supplier_id: string;
  supplier: string;
  items: ParsedQuotationItem[];
  subtotal: number | null;
  gst_pct: number;
  gst_amount: number | null;
  total_value: number | null;
  avg_delivery_days: number | null;
  payment_terms: string;
  warranty: string;
  notes: string;
  risk_signals: string[];
  parsed_at: string;
}

const PARSED_QUOTE_PREFIX = "bidsphere:parsed-quotation:";

function extractGstPercent(text: string): number {
  const m = text.match(/(?:gst|tax)\s*[:@]?\s*(\d+(?:\.\d+)?)\s*%|(\d+(?:\.\d+)?)\s*%\s*(?:gst|tax)/i);
  const raw = m?.[1] ?? m?.[2];
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) && n >= 0 && n <= 50 ? n : 0;
}

function extractWarrantyText(q: AIQuotation): string {
  if (q.documents?.warranty_certificate) return "Warranty certificate attached";
  const m = (q.notes || "").match(/warranty[^.;\n]*/i);
  return m ? m[0].trim() : "Not specified";
}

function buildRiskSignals(q: AIQuotation, avgDelivery: number | null): string[] {
  const risks: string[] = [];
  if (!isSubmittedQuoteAmount(q.total_value)) risks.push("Price not provided");
  if (avgDelivery === null) risks.push("Delivery timeline missing");
  if (!q.payment_terms) risks.push("Payment terms missing");
  if (!q.documents?.warranty_certificate) risks.push("No warranty certificate");
  if (!q.documents?.terms_conditions) risks.push("No T&C attached");
  return risks;
}

/**
 * Parse a quotation into compact structured fields once and persist in local cache
 * so repeated analyses never re-parse raw text/notes.
 */
export function parseQuotationToStructuredFields(
  q: AIQuotation,
  forceReparse = false,
): ParsedQuotationFields {
  const qKey = q.quotation_id || q.supplier_id || q.supplier_name;
  const storageKey = `${PARSED_QUOTE_PREFIX}${qKey}`;
  if (!forceReparse && typeof localStorage !== "undefined") {
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const cached = JSON.parse(raw) as ParsedQuotationFields;
        if (
          cached &&
          cached.quotation_id === (q.quotation_id ?? "") &&
          cached.total_value === q.total_value &&
          cached.items?.length === q.items.length
        ) {
          return cached;
        }
      }
    } catch {
      /* ignore cache read failure */
    }
  }

  const combinedText = `${q.payment_terms ?? ""} ${q.notes ?? ""}`;
  const gstPct = extractGstPercent(combinedText);

  const items: ParsedQuotationItem[] = q.items.map((it) => {
    const qty = it.requested_qty && it.requested_qty > 0 ? it.requested_qty : 1;
    const unitPrice = isSubmittedQuoteAmount(it.unit_price) ? it.unit_price : null;
    const lineTotal = isSubmittedQuoteAmount(it.total)
      ? it.total
      : unitPrice !== null
        ? Number((unitPrice * qty).toFixed(2))
        : null;
    const deliveryDays =
      it.delivery_days && it.delivery_days > 0 ? it.delivery_days : null;
    return {
      item: it.item,
      qty,
      unit_price: unitPrice,
      line_total: lineTotal,
      delivery_days: deliveryDays,
      gst_pct: gstPct,
      notes: (it.notes || "").slice(0, 120),
    };
  });

  const validTotals = items
    .map((i) => i.line_total)
    .filter((v): v is number => v !== null);
  const subtotal =
    validTotals.length > 0
      ? Number(validTotals.reduce((a, b) => a + b, 0).toFixed(2))
      : isSubmittedQuoteAmount(q.total_value)
        ? q.total_value
        : null;
  const gstAmount =
    subtotal !== null && gstPct > 0
      ? Number(((subtotal * gstPct) / 100).toFixed(2))
      : null;
  const totalValue = isSubmittedQuoteAmount(q.total_value)
    ? q.total_value
    : subtotal !== null
      ? Number((subtotal + (gstAmount ?? 0)).toFixed(2))
      : null;

  const deliveryDaysList = items
    .map((i) => i.delivery_days)
    .filter((d): d is number => d !== null);
  const avgDelivery =
    deliveryDaysList.length > 0
      ? Math.round(
          deliveryDaysList.reduce((a, b) => a + b, 0) / deliveryDaysList.length,
        )
      : null;

  const parsed: ParsedQuotationFields = {
    quotation_id: q.quotation_id ?? "",
    supplier_id: q.supplier_id ?? "",
    supplier: q.supplier_name,
    items,
    subtotal,
    gst_pct: gstPct,
    gst_amount: gstAmount,
    total_value: totalValue,
    avg_delivery_days: avgDelivery,
    payment_terms: q.payment_terms ?? "Not specified",
    warranty: extractWarrantyText(q),
    notes: (q.notes ?? "").trim().slice(0, 180),
    risk_signals: buildRiskSignals(q, avgDelivery),
    parsed_at: new Date().toISOString(),
  };

  if (typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(storageKey, JSON.stringify(parsed));
    } catch {
      /* ignore cache write failure */
    }
  }

  return parsed;
}

/** Deterministic FNV-1a 64-bit hex hash of RFQ id + structured quotations + weights. */
export function computeQuotationsHash(
  rfqId: string,
  quotations: AIQuotation[],
  weights?: AnalysisWeights,
): string {
  const canonical = {
    rfq_id: rfqId,
    weights: weights ?? { price: 40, delivery: 25, quality: 20, reliability: 15 },
    quotations: [...quotations]
      .map((q) => {
        const p = parseQuotationToStructuredFields(q);
        return {
          quotation_id: p.quotation_id,
          supplier_id: p.supplier_id,
          total_value: p.total_value,
          gst_pct: p.gst_pct,
          avg_delivery_days: p.avg_delivery_days,
          payment_terms: p.payment_terms,
          warranty: p.warranty,
          notes: p.notes,
          items: p.items.map((i) => [i.item, i.qty, i.unit_price, i.line_total, i.delivery_days]),
          documents: q.documents ?? {},
        };
      })
      .sort((a, b) => `${a.quotation_id}:${a.supplier_id}`.localeCompare(`${b.quotation_id}:${b.supplier_id}`)),
  };
  const str = JSON.stringify(canonical);
  let h1 = 0x811c9dc5;
  let h2 = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    const c = str.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}
