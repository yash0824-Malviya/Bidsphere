import { describe, expect, it } from "vitest";
import { buildAnalysisPrompt, buildCompactAnalysisPromptParts, type AIRequest } from "../api/ai";
import {
  clearAiTokenLogs,
  getAiTokenUsageSummary,
  recordAiTokenUsage,
} from "../api/aiTokenLogger";
import {
  computeQuotationsHash,
  parseQuotationToStructuredFields,
} from "./quotationParser";

function sampleRequest(count = 5): AIRequest {
  return {
    evaluation_run_id: "run-opt-1",
    rfq_name: "PUR-RFQ-2026-00100",
    rfq_title: "Precision Fasteners",
    items_requested: [
      { item: "PRECISION-BOLT-M8", qty: 100, uom: "Nos" },
      { item: "LOCK-NUT-M8", qty: 200, uom: "Nos" },
    ],
    quotations: Array.from({ length: count }, (_, idx) => ({
      quotation_id: `SQ-${idx + 1}`,
      supplier_id: `SUP-${idx + 1}`,
      supplier_name: `Supplier ${idx + 1}`,
      total_value: 1000 + idx * 250,
      payment_terms: "Net 30",
      notes: "18% GST extra. Warranty 12 months.",
      documents: { warranty_certificate: idx % 2 === 0, terms_conditions: true },
      items: [
        { item: "PRECISION-BOLT-M8", requested_qty: 100, unit_price: 5 + idx, total: 500 + idx * 100, delivery_days: 7 + idx },
        { item: "LOCK-NUT-M8", requested_qty: 200, unit_price: 2.5 + idx * 0.75, total: 500 + idx * 150, delivery_days: 7 + idx },
      ],
    })),
  };
}

describe("Quotation token optimization & structured parsing", () => {
  it("parses structured fields including GST, warranty, delivery, and stable hash", () => {
    const req = sampleRequest(3);
    const parsed = parseQuotationToStructuredFields(req.quotations[0]);
    expect(parsed.gst_pct).toBe(18);
    expect(parsed.avg_delivery_days).toBe(7);
    expect(parsed.warranty).toContain("Warranty");

    const h1 = computeQuotationsHash(req.rfq_name, req.quotations);
    const h2 = computeQuotationsHash(req.rfq_name, [...req.quotations].reverse());
    expect(h1).toBe(h2);

    const modified = sampleRequest(3);
    modified.quotations[0].total_value = 9999;
    expect(computeQuotationsHash(modified.rfq_name, modified.quotations)).not.toBe(h1);
  });

  it("scores all quotations in code, sends only top 3 to AI, and reduces prompt size", () => {
    const req = sampleRequest(5);
    const legacyPrompt = buildAnalysisPrompt(req);
    const compact = buildCompactAnalysisPromptParts(req);

    expect(compact.engineResult.suppliers).toHaveLength(5);
    expect(compact.topPayload.quotations).toHaveLength(3);
    expect(compact.prompt).toContain("Evaluate top 3 of 5 quotations");
    expect(compact.prompt).not.toContain("SQ-5");
    expect(compact.prompt.length).toBeLessThan(legacyPrompt.length * 0.5);
  });

  it("logs input_tokens, output_tokens, cache hits, and averages", () => {
    clearAiTokenLogs();
    recordAiTokenUsage({
      rfq_id: "RFQ-1",
      quotation_count: 5,
      top_k_sent: 3,
      cache_hit: false,
      input_tokens: 420,
      output_tokens: 310,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 300,
    });
    recordAiTokenUsage({
      rfq_id: "RFQ-1",
      quotation_count: 5,
      top_k_sent: 0,
      cache_hit: true,
      input_tokens: 0,
      output_tokens: 0,
      cache_read_input_tokens: 0,
      cache_creation_input_tokens: 0,
    });
    const summary = getAiTokenUsageSummary();
    expect(summary.total_runs).toBe(2);
    expect(summary.cache_hits).toBe(1);
    expect(summary.avg_input_tokens).toBe(210);
    expect(summary.avg_output_tokens).toBe(155);
  });
});
