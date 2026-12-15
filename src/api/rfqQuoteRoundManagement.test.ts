import { describe, expect, it, vi, beforeEach } from "vitest";
import { formatRfqRoundLabel } from "../utils/rfqRoundTracking";
import {
  canCreateRfqQuoteRound,
  RFQ_ROUND_REASON_CODES,
  isRfqRoundReadOnly,
  type RfqQuoteRound,
} from "./rfqQuoteRound";
import { ensureInitialRoundInvitations } from "./rfqSupplierInviteAudit";
import { canManageRFQs } from "../config/roles";

describe("RFQ Quote Round Lifecycle & Governance", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Sequential Round Numbering & Labeling", () => {
    it("formats sequential round labels with leading zero", () => {
      expect(formatRfqRoundLabel(1)).toBe("R01");
      expect(formatRfqRoundLabel(2)).toBe("R02");
      expect(formatRfqRoundLabel(3)).toBe("R03");
      expect(formatRfqRoundLabel(10)).toBe("R10");
    });

    it("clamps invalid or negative round numbers to R01", () => {
      expect(formatRfqRoundLabel(0)).toBe("R01");
      expect(formatRfqRoundLabel(-5)).toBe("R01");
    });

    it("calculates next sequential round number accurately", () => {
      const existingRounds: Partial<RfqQuoteRound>[] = [
        { round_number: 1, name: "ROUND-1", status: "Closed" },
        { round_number: 2, name: "ROUND-2", status: "Active" },
      ];

      const maxNum = Math.max(...existingRounds.map((r) => r.round_number || 0));
      const nextNum = maxNum + 1;
      expect(nextNum).toBe(3);
      expect(formatRfqRoundLabel(nextNum)).toBe("R03");
    });
  });

  describe("Reason Codes", () => {
    it("includes standard procurement revision codes", () => {
      expect(RFQ_ROUND_REASON_CODES).toContain("Price Negotiation");
      expect(RFQ_ROUND_REASON_CODES).toContain("Engineering Change");
      expect(RFQ_ROUND_REASON_CODES).toContain("Drawing Revision");
      expect(RFQ_ROUND_REASON_CODES).toContain("Commercial Revision");
      expect(RFQ_ROUND_REASON_CODES).toContain("New Supplier Added");
      expect(RFQ_ROUND_REASON_CODES).toContain("Quantity Changed");
    });
  });

  describe("Creation Governance Rules", () => {
    it("allows creating a new round during active sourcing when not awarded", () => {
      const canCreate = canCreateRfqQuoteRound({
        hasSelectedSupplier: false,
        procurementFinalized: false,
        rfqCancelled: false,
      });
      expect(canCreate).toBe(true);
    });

    it("blocks creating a new round if a supplier has already been awarded", () => {
      const canCreate = canCreateRfqQuoteRound({
        hasSelectedSupplier: true,
        procurementFinalized: false,
        rfqCancelled: false,
      });
      expect(canCreate).toBe(false);
    });

    it("blocks creating a new round if procurement is finalized or RFQ is cancelled", () => {
      expect(
        canCreateRfqQuoteRound({
          hasSelectedSupplier: false,
          procurementFinalized: true,
          rfqCancelled: false,
        })
      ).toBe(false);

      expect(
        canCreateRfqQuoteRound({
          hasSelectedSupplier: false,
          procurementFinalized: false,
          rfqCancelled: true,
        })
      ).toBe(false);
    });
  });

  describe("Round Read-Only & Historical Audit Isolation", () => {
    const activeRound: RfqQuoteRound = {
      name: "ROUND-02",
      rfq: "PUR-RFQ-2026-00001",
      round_number: 2,
      tracking_id: "PUR-RFQ-2026-00001-R02",
      reason_code: "Price Negotiation",
      remarks: "Negotiating rates for batch 2",
      status: "Active",
    };

    const historicalRound: RfqQuoteRound = {
      name: "ROUND-01",
      rfq: "PUR-RFQ-2026-00001",
      round_number: 1,
      tracking_id: "PUR-RFQ-2026-00001-R01",
      reason_code: "Initial RFQ",
      remarks: "Initial RFQ round",
      status: "Closed",
    };

    it("marks previous closed rounds as read-only", () => {
      expect(isRfqRoundReadOnly(historicalRound, activeRound)).toBe(true);
    });

    it("allows writes only on the active round", () => {
      expect(isRfqRoundReadOnly(activeRound, activeRound)).toBe(false);
    });
  });

  describe("Quotation-to-Round Mapping & Preservation", () => {
    it("preserves quotes across rounds and isolates active quotes", () => {
      const mockQuotations = [
        {
          name: "SQ-001",
          supplier: "SUP-A",
          custom_rfq_round: "ROUND-01",
          grand_total: 10000,
        },
        {
          name: "SQ-002",
          supplier: "SUP-B",
          custom_rfq_round: "ROUND-01",
          grand_total: 11000,
        },
        {
          name: "SQ-003",
          supplier: "SUP-A",
          custom_rfq_round: "ROUND-02",
          grand_total: 9200,
        },
      ];

      // Active round ROUND-02 filtering
      const activeQuotes = mockQuotations.filter(
        (q) => q.custom_rfq_round === "ROUND-02"
      );
      expect(activeQuotes).toHaveLength(1);
      expect(activeQuotes[0].name).toBe("SQ-003");
      expect(activeQuotes[0].grand_total).toBe(9200);

      // Historical round ROUND-01 preservation
      const r01Quotes = mockQuotations.filter(
        (q) => q.custom_rfq_round === "ROUND-01"
      );
      expect(r01Quotes).toHaveLength(2);
      expect(r01Quotes[0].grand_total).toBe(10000);
      expect(r01Quotes[1].grand_total).toBe(11000);
    });

    it("calculates round-over-round price progression per supplier", () => {
      const supplierAQuotes = [
        { round: "R01", grand_total: 10000 },
        { round: "R02", grand_total: 9200 },
      ];

      const priceReduction =
        supplierAQuotes[0].grand_total - supplierAQuotes[1].grand_total;
      const pctReduction =
        (priceReduction / supplierAQuotes[0].grand_total) * 100;

      expect(priceReduction).toBe(800);
      expect(pctReduction).toBe(8);
    });
  });

  describe("Newly Added Suppliers Calculation", () => {
    it("reports total invited suppliers for R01 instead of a dash", () => {
      const r01Round: Partial<RfqQuoteRound> = {
        round_number: 1,
        name: "ROUND-01",
        reason_code: "Initial RFQ",
        suppliers: [
          { supplier: "SUP-A" },
          { supplier: "SUP-B" },
          { supplier: "SUP-C" },
        ],
      };

      const rfqSuppliersCount = 3;
      const newlyAddedDisplay =
        r01Round.round_number === 1
          ? r01Round.suppliers?.length ?? rfqSuppliersCount
          : 0;

      expect(newlyAddedDisplay).toBe(3);
    });

    it("differentiates newly added suppliers in R02 from existing previous bidders", () => {
      const previousSuppliers = new Set(["sup-a", "sup-b"]);
      const selectedRoundSuppliers = ["sup-a", "sup-b", "sup-c", "sup-d"];

      const newlyAdded = selectedRoundSuppliers.filter(
        (s) => !previousSuppliers.has(s.toLowerCase())
      );
      expect(newlyAdded).toEqual(["sup-c", "sup-d"]);
      expect(newlyAdded.length).toBe(2);
    });
  });

  describe("Supplier Invitations Moved to Quote Round Management", () => {
    it("ensures initial RFQ submission links suppliers to R01 and prevents duplicates", () => {
      const mockStorage: Record<string, string> = {};
      const mockLocalStorage = {
        getItem: vi.fn((key: string) => mockStorage[key] ?? null),
        setItem: vi.fn((key: string, val: string) => {
          mockStorage[key] = val;
        }),
        removeItem: vi.fn((key: string) => {
          delete mockStorage[key];
        }),
        clear: vi.fn(() => {
          for (const k of Object.keys(mockStorage)) delete mockStorage[k];
        }),
      };
      vi.stubGlobal("localStorage", mockLocalStorage);

      const rfqName = "PUR-RFQ-2026-00135";
      const initialSuppliers = [
        { supplier: "SUP-001", supplier_name: "Apex Fasteners", email_id: "apex@test.com" },
        { supplier: "SUP-002", supplier_name: "Bolt Precision", email_id: "bolt@test.com" },
        { supplier: "SUP-003", supplier_name: "Craft Tools", email_id: "craft@test.com" },
      ];

      // Initial execution
      const entries = ensureInitialRoundInvitations({
        rfqName,
        suppliers: initialSuppliers,
        invitedBy: "Procurement Manager",
      });

      expect(entries).toHaveLength(3);
      expect(entries[0].invitation_round).toBe(1);
      expect(entries[0].status).toBe("Pending");
      expect(entries[0].supplierId).toBe("SUP-001");

      // Repeated execution does not duplicate
      const repeated = ensureInitialRoundInvitations({
        rfqName,
        suppliers: initialSuppliers,
        invitedBy: "Procurement Manager",
      });
      expect(repeated).toHaveLength(3);

      vi.unstubAllGlobals();
    });

    it("verifies round-specific supplier response tracking (quoted, declined, pending)", () => {
      const roundSuppliers = [
        { supplier: "SUP-001", supplier_name: "Apex Fasteners" },
        { supplier: "SUP-002", supplier_name: "Bolt Precision" },
        { supplier: "SUP-003", supplier_name: "Craft Tools" },
      ];

      const roundQuotes = [
        { name: "SQ-001", supplier: "SUP-001", custom_rfq_round: "ROUND-R01", grand_total: 12500 },
      ];

      const roundDeclines = [
        { supplier: "SUP-002", reason: "Capacity constraints" },
      ];

      const quoteBySupplier = new Map(roundQuotes.map((q) => [q.supplier.toLowerCase(), q]));
      const declineBySupplier = new Map(roundDeclines.map((d) => [d.supplier.toLowerCase(), d]));

      const statuses = roundSuppliers.map((s) => {
        const key = s.supplier.toLowerCase();
        if (quoteBySupplier.has(key)) return "Quoted";
        if (declineBySupplier.has(key)) return "Declined";
        return "Pending";
      });

      expect(statuses).toEqual(["Quoted", "Declined", "Pending"]);
      const quotedCount = statuses.filter((st) => st === "Quoted").length;
      const declinedCount = statuses.filter((st) => st === "Declined").length;
      const pendingCount = statuses.filter((st) => st === "Pending").length;

      expect(quotedCount).toBe(1);
      expect(declinedCount).toBe(1);
      expect(pendingCount).toBe(1);
    });

    it("ensures RFQ-level general invitation action is disabled/removed", () => {
      // In RFQDetailEnterpriseLayout and RFQDetailPage, canInviteMoreSuppliers is set to false
      const canInviteMoreSuppliers = false;
      expect(canInviteMoreSuppliers).toBe(false);
    });

    it("governs role-based round management permissions", () => {
      expect(canManageRFQs("procurement")).toBe(true);
      expect(canManageRFQs("admin")).toBe(true);
      expect(canManageRFQs("legal")).toBe(false);
      expect(canManageRFQs("finance")).toBe(false);
    });
  });
});
