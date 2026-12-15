import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  ensureInitialRfqRoundCore,
  createNextRfqRoundCore,
  activateRfqRoundCore,
  closeRfqRoundCore,
  RfqQuoteRoundError,
} from "./rfqQuoteRoundCore";

describe("RFQ Quote Round Core - ERPNext Lifecycle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.ERPNEXT_URL = "https://erp.test";
    process.env.ERP_API_KEY = "test_key";
    process.env.ERP_API_SECRET = "test_secret";
  });

  describe("ensureInitialRfqRoundCore", () => {
    it("auto-activates an existing draft initial round when the RFQ is submitted (docstatus: 1)", async () => {
      const mockRounds = [
        {
          name: "ROUND-001",
          rfq: "PUR-RFQ-2026-0001",
          round_number: 1,
          tracking_id: "PUR-RFQ-2026-0001-R01",
          reason_code: "Initial RFQ",
          remarks: "Initial RFQ round.",
          status: "Draft",
        },
      ];

      const mockRfq = {
        name: "PUR-RFQ-2026-0001",
        docstatus: 1,
        status: "Submitted",
        suppliers: [{ supplier: "SUP-A" }],
      };

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        const urlStr = String(url);
        const method = init?.method || "GET";

        if (urlStr.includes("DocType/RFQ%20Round")) {
          return new Response(JSON.stringify({ data: { fields: [{ fieldname: "status" }, { fieldname: "is_latest" }] } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round?") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRounds }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round/ROUND-001") && method === "PUT") {
          const body = JSON.parse(String(init?.body || "{}"));
          return new Response(
            JSON.stringify({
              data: {
                ...mockRounds[0],
                status: body.status || "Active",
              },
            }),
            { status: 200 }
          );
        }
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001") && method === "PUT") {
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: {} }), { status: 200 });
      });

      const result = await ensureInitialRfqRoundCore({
        rfqName: "PUR-RFQ-2026-0001",
      });

      expect(result.round.status).toBe("Active");
      expect(result.created).toBe(false);
      fetchSpy.mockRestore();
    });
  });

  describe("createNextRfqRoundCore - Draft vs Launch", () => {
    it("creates a draft round without closing the previous active round when launchNow is false", async () => {
      const mockRounds = [
        {
          name: "ROUND-001",
          rfq: "PUR-RFQ-2026-0001",
          round_number: 1,
          tracking_id: "PUR-RFQ-2026-0001-R01",
          reason_code: "Initial RFQ",
          remarks: "Initial",
          status: "Active",
        },
      ];

      const mockRfq = {
        name: "PUR-RFQ-2026-0001",
        docstatus: 1,
        status: "Submitted",
        suppliers: [{ supplier: "SUP-A" }],
      };

      let round1Closed = false;

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        const urlStr = String(url);
        const method = init?.method || "GET";

        if (urlStr.includes("DocType/RFQ%20Round")) {
          return new Response(JSON.stringify({ data: { fields: [{ fieldname: "status" }, { fieldname: "is_latest" }] } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round?") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRounds }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/Supplier/")) {
          return new Response(JSON.stringify({ data: { name: "SUP-A" } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round/ROUND-001") && method === "PUT") {
          round1Closed = true;
          return new Response(JSON.stringify({ data: { ...mockRounds[0], status: "Closed" } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round") && method === "POST") {
          const body = JSON.parse(String(init?.body || "{}"));
          return new Response(
            JSON.stringify({
              data: {
                name: "ROUND-002",
                rfq: "PUR-RFQ-2026-0001",
                round_number: 2,
                tracking_id: "PUR-RFQ-2026-0001-R02",
                reason_code: body.reason_code,
                remarks: body.remark || body.remarks,
                status: body.status,
              },
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ data: {} }), { status: 200 });
      });

      const result = await createNextRfqRoundCore({
        rfqName: "PUR-RFQ-2026-0001",
        reasonCode: "Price Negotiation",
        remarks: "Negotiating for round 2 savings",
        createdBy: "buyer@netlink.com",
        launchNow: false,
        status: "Draft",
        associateSuppliers: [{ supplier: "SUP-A" }],
      });

      expect(result.round.status).toBe("Draft");
      expect(result.round.round_number).toBe(2);
      expect(round1Closed).toBe(false); // Previous round was NOT closed!
      fetchSpy.mockRestore();
    });

    it("closes the previous active round and activates the new round when launchNow is true", async () => {
      const mockRounds = [
        {
          name: "ROUND-001",
          rfq: "PUR-RFQ-2026-0001",
          round_number: 1,
          tracking_id: "PUR-RFQ-2026-0001-R01",
          reason_code: "Initial RFQ",
          remarks: "Initial",
          status: "Active",
        },
      ];

      const mockRfq = {
        name: "PUR-RFQ-2026-0001",
        docstatus: 1,
        status: "Submitted",
        suppliers: [{ supplier: "SUP-A" }],
      };

      let round1Closed = false;
      let rfqSynced = false;

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
        const urlStr = String(url);
        const method = init?.method || "GET";

        if (urlStr.includes("DocType/RFQ%20Round")) {
          return new Response(JSON.stringify({ data: { fields: [{ fieldname: "status" }, { fieldname: "is_latest" }] } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round?") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRounds }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001") && method === "GET") {
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/Supplier/")) {
          return new Response(JSON.stringify({ data: { name: "SUP-A" } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round/ROUND-001") && method === "PUT") {
          round1Closed = true;
          return new Response(JSON.stringify({ data: { ...mockRounds[0], status: "Closed" } }), { status: 200 });
        }
        if (urlStr.includes("/api/resource/RFQ%20Round") && method === "POST") {
          const body = JSON.parse(String(init?.body || "{}"));
          return new Response(
            JSON.stringify({
              data: {
                name: "ROUND-002",
                rfq: "PUR-RFQ-2026-0001",
                round_number: 2,
                tracking_id: "PUR-RFQ-2026-0001-R02",
                reason_code: body.reason_code,
                remarks: body.remark || body.remarks,
                status: body.status,
              },
            }),
            { status: 200 }
          );
        }
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001") && method === "PUT") {
          rfqSynced = true;
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: {} }), { status: 200 });
      });

      const result = await createNextRfqRoundCore({
        rfqName: "PUR-RFQ-2026-0001",
        reasonCode: "Engineering Change",
        remarks: "Design specification update",
        createdBy: "buyer@netlink.com",
        launchNow: true,
        status: "Active",
        associateSuppliers: [{ supplier: "SUP-A" }],
      });

      expect(result.round.status).toBe("Active");
      expect(result.round.round_number).toBe(2);
      expect(round1Closed).toBe(true); // Previous round closed
      expect(rfqSynced).toBe(true); // RFQ linked to new round
      fetchSpy.mockRestore();
    });
  });

  describe("Validation & Award Blocking", () => {
    it("blocks creating a new round if the RFQ is already awarded to a supplier", async () => {
      const mockRfq = {
        name: "PUR-RFQ-2026-0001",
        docstatus: 1,
        status: "Submitted",
        custom_selected_supplier: "SUP-AWARDED",
      };

      const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
        const urlStr = String(url);
        if (urlStr.includes("/api/resource/Request%20for%20Quotation/PUR-RFQ-2026-0001")) {
          return new Response(JSON.stringify({ data: mockRfq }), { status: 200 });
        }
        return new Response(JSON.stringify({ data: {} }), { status: 200 });
      });

      await expect(
        createNextRfqRoundCore({
          rfqName: "PUR-RFQ-2026-0001",
          reasonCode: "Price Negotiation",
          remarks: "Attempt after award",
          createdBy: "buyer@netlink.com",
        })
      ).rejects.toThrow("Cannot create a new quote round after a supplier has been awarded");

      fetchSpy.mockRestore();
    });

    it("rejects invalid reason codes or empty remarks", async () => {
      await expect(
        createNextRfqRoundCore({
          rfqName: "PUR-RFQ-2026-0001",
          reasonCode: "NonExistentReason" as never,
          remarks: "Some remarks",
          createdBy: "buyer@netlink.com",
        })
      ).rejects.toThrow("Invalid reason code");

      await expect(
        createNextRfqRoundCore({
          rfqName: "PUR-RFQ-2026-0001",
          reasonCode: "Price Negotiation",
          remarks: "   ",
          createdBy: "buyer@netlink.com",
        })
      ).rejects.toThrow("Remarks are required");
    });
  });
});

