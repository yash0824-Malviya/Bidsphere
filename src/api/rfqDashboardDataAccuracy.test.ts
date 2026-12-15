import { describe, expect, it, vi, beforeEach } from "vitest";
import { fetchRfqListKpis, invalidateRfqListKpisCache } from "./rfqListKpiData";
import { getQuoteCountsForRFQs } from "./sourcing";
import {
  getAllRfqNamesWithPO,
  getRFQNamesWithPO,
  invalidateAllRfqNamesWithPOCache,
} from "./purchasing";
import {
  buildRfqListFilters,
  EMPTY_RFQ_FILTERS,
} from "../utils/rfqListFilters";
import { checkRfqKpiConsistency } from "../utils/rfqListKpis";
import * as erpnextApi from "./erpnext";

describe("All RFQs Dashboard Data Accuracy & Filtering Fixes", () => {
  beforeEach(() => {
    invalidateRfqListKpisCache();
    invalidateAllRfqNamesWithPOCache();
    vi.restoreAllMocks();
  });

  describe("KPI Calculations (fetchRfqListKpis)", () => {
    it("computes mutually exclusive and collectively exhaustive KPI counts matching authoritative database truth", async () => {
      // Mock ERP counts: Total=133, Draft=12, Closed=0
      vi.spyOn(erpnextApi, "getExactCount").mockImplementation(
        async (_doctype, filters) => {
          const filterStr = JSON.stringify(filters);
          if (filterStr.includes("Cancelled")) {
            if (filterStr.includes("docstatus")) return 133; // total active non-cancelled
            return 0; // closed/cancelled
          }
          if (filterStr.includes("Draft")) return 12;
          return 0;
        }
      );

      // Mock 38 RFQs with POs
      const mockPoRfqs = new Set<string>();
      for (let i = 1; i <= 38; i++) {
        mockPoRfqs.add(`PUR-RFQ-2026-${String(i).padStart(5, "0")}`);
      }
      vi.spyOn(erpnextApi, "apiGet").mockImplementation(async (url) => {
        if (url.includes("Purchase%20Order")) {
          return [
            { name: "PO-1", supplier_quotation: "SQ-1" },
            { name: "PO-2", supplier_quotation: "SQ-2" },
          ];
        }
        if (url.includes("Supplier%20Quotation")) {
          return Array.from(mockPoRfqs).map((rfq, idx) => ({
            name: `SQ-${idx + 1}`,
            request_for_quotation: rfq,
          }));
        }
        return [];
      });

      const kpis = await fetchRfqListKpis();

      expect(kpis.total).toBe(133);
      expect(kpis.poCreated).toBe(38);
      expect(kpis.draftOpen).toBe(12);
      expect(kpis.closed).toBe(0);
      expect(kpis.awaiting).toBe(83); // 133 - 12 - 0 - 38 = 83

      // Strict consistency verification: sum must equal total
      const consistency = checkRfqKpiConsistency(kpis);
      expect(consistency.ok).toBe(true);
      expect(consistency.bucketSum).toBe(133);
      expect(consistency.delta).toBe(0);
    });
  });

  describe("Quote Counts Batch Retrieval (getQuoteCountsForRFQs)", () => {
    it("retrieves accurate quote counts via Supplier Quotation items.request_for_quotation", async () => {
      const rfqNames = [
        "PUR-RFQ-2026-00133",
        "PUR-RFQ-2026-00129",
        "PUR-RFQ-2026-00135",
        "PUR-RFQ-2026-00100",
      ];

      vi.spyOn(erpnextApi, "apiGet").mockResolvedValueOnce([
        // 4 quotes for 00133
        { name: "PUR-SQTN-2026-00368", request_for_quotation: "PUR-RFQ-2026-00133" },
        { name: "PUR-SQTN-2026-00369", request_for_quotation: "PUR-RFQ-2026-00133" },
        { name: "PUR-SQTN-2026-00370", request_for_quotation: "PUR-RFQ-2026-00133" },
        { name: "PUR-SQTN-2026-00371", request_for_quotation: "PUR-RFQ-2026-00133" },
        // 3 quotes for 00129
        { name: "PUR-SQTN-2026-00351", request_for_quotation: "PUR-RFQ-2026-00129" },
        { name: "PUR-SQTN-2026-00352", request_for_quotation: "PUR-RFQ-2026-00129" },
        { name: "PUR-SQTN-2026-00353", request_for_quotation: "PUR-RFQ-2026-00129" },
        // 5 quotes for 00135
        { name: "PUR-SQTN-2026-00380", request_for_quotation: "PUR-RFQ-2026-00135" },
        { name: "PUR-SQTN-2026-00381", request_for_quotation: "PUR-RFQ-2026-00135" },
        { name: "PUR-SQTN-2026-00382", request_for_quotation: "PUR-RFQ-2026-00135" },
        { name: "PUR-SQTN-2026-00383", request_for_quotation: "PUR-RFQ-2026-00135" },
        { name: "PUR-SQTN-2026-00384", request_for_quotation: "PUR-RFQ-2026-00135" },
      ]);

      const counts = await getQuoteCountsForRFQs(rfqNames);

      expect(counts.get("PUR-RFQ-2026-00133")).toBe(4);
      expect(counts.get("PUR-RFQ-2026-00129")).toBe(3);
      expect(counts.get("PUR-RFQ-2026-00135")).toBe(5);
      expect(counts.get("PUR-RFQ-2026-00100")).toBe(0);
    });

    it("falls back to per-RFQ queries if batch does not populate request_for_quotation", async () => {
      const rfqNames = ["PUR-RFQ-2026-00133"];

      // First call (batch) returns rows without request_for_quotation
      // Second call (fallback) returns per-RFQ quotes
      vi.spyOn(erpnextApi, "apiGet")
        .mockResolvedValueOnce([{ name: "PUR-SQTN-2026-00368" }]) // missing request_for_quotation
        .mockResolvedValueOnce([
          { name: "PUR-SQTN-2026-00368" },
          { name: "PUR-SQTN-2026-00369" },
        ]);

      const counts = await getQuoteCountsForRFQs(rfqNames);
      expect(counts.get("PUR-RFQ-2026-00133")).toBe(2);
    });
  });

  describe("Server-Side Filter Generation (buildRfqListFilters)", () => {
    const samplePoRfqs = [
      "PUR-RFQ-2026-00133",
      "PUR-RFQ-2026-00129",
      "PUR-RFQ-2026-00125",
    ];

    it("filters exactly by poRfqNames when Status is Purchase Order", () => {
      const built = buildRfqListFilters(
        { ...EMPTY_RFQ_FILTERS, status: "Purchase Order" },
        { poRfqNames: samplePoRfqs }
      );

      expect(built.filters).toContainEqual(["name", "in", samplePoRfqs]);
    });

    it("excludes poRfqNames from Submitted RFQs when openPreset is active", () => {
      const built = buildRfqListFilters(
        { ...EMPTY_RFQ_FILTERS },
        { openPreset: true, poRfqNames: samplePoRfqs }
      );

      expect(built.filters).toContainEqual([
        "status",
        "in",
        ["Submitted", "Open"],
      ]);
      expect(built.filters).toContainEqual(["name", "not in", samplePoRfqs]);
    });

    it("handles zero PO RFQs safely without generating invalid SQL", () => {
      const built = buildRfqListFilters(
        { ...EMPTY_RFQ_FILTERS, status: "Purchase Order" },
        { poRfqNames: [] }
      );

      expect(built.filters).toContainEqual([
        "name",
        "in",
        ["__NO_RFQS_WITH_PO__"],
      ]);
    });
  });

  describe("PO RFQ Lookup (getAllRfqNamesWithPO & getRFQNamesWithPO)", () => {
    it("maps Purchase Order Items through Supplier Quotation to RFQs and caches result", async () => {
      const apiGetSpy = vi.spyOn(erpnextApi, "apiGet").mockImplementation(async (url) => {
        if (url.includes("Purchase%20Order")) {
          return [
            { name: "PUR-ORD-1", supplier_quotation: "PUR-SQTN-1" },
            { name: "PUR-ORD-2", supplier_quotation: "PUR-SQTN-2" },
          ];
        }
        if (url.includes("Supplier%20Quotation")) {
          return [
            { name: "PUR-SQTN-1", request_for_quotation: "PUR-RFQ-100" },
            { name: "PUR-SQTN-2", request_for_quotation: "PUR-RFQ-200" },
          ];
        }
        return [];
      });

      const set1 = await getAllRfqNamesWithPO();
      expect(set1.has("PUR-RFQ-100")).toBe(true);
      expect(set1.has("PUR-RFQ-200")).toBe(true);
      expect(set1.has("PUR-RFQ-300")).toBe(false);
      expect(set1.size).toBe(2);

      // Verify caching: second call within TTL does not re-issue apiGet
      const callCountBefore = apiGetSpy.mock.calls.length;
      const set2 = await getAllRfqNamesWithPO();
      expect(apiGetSpy.mock.calls.length).toBe(callCountBefore);
      expect(set2.size).toBe(2);

      // Test page-level subset lookup
      const subset = await getRFQNamesWithPO(["PUR-RFQ-100", "PUR-RFQ-999"]);
      expect(subset.has("PUR-RFQ-100")).toBe(true);
      expect(subset.has("PUR-RFQ-999")).toBe(false);
    });
  });
});

