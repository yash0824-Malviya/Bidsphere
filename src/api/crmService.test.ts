import { describe, expect, it, vi, beforeEach } from "vitest";
import * as crmService from "./crmService";
import * as erpnext from "./erpnext";

vi.mock("./erpnext", () => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn(),
  apiDelete: vi.fn(),
  buildResourceUrl: (doctype: string, name?: string) =>
    name ? `/api/resource/${doctype}/${name}` : `/api/resource/${doctype}`,
  withSilent: () => ({ _silent: true }),
}));

describe("CRM Service Unit Tests", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Leads management", () => {
    it("fetches leads and filters by search query", async () => {
      const mockLeads = [
        {
          name: "LEAD-001",
          lead_name: "Alice Smith",
          company_name: "Acme Corp",
          email_id: "alice@acme.com",
          status: "Lead",
        },
        {
          name: "LEAD-002",
          lead_name: "Bob Jones",
          company_name: "Beta Ltd",
          email_id: "bob@beta.com",
          status: "Converted",
        },
      ];

      vi.mocked(erpnext.apiGet).mockResolvedValueOnce({ data: mockLeads } as any);

      const result = await crmService.fetchLeads({ search: "Alice" });
      expect(result).toHaveLength(1);
      expect(result[0].lead_name).toBe("Alice Smith");
    });

    it("creates a new lead and updates cache", async () => {
      const newLead = {
        name: "LEAD-003",
        lead_name: "Carol Danvers",
        status: "Open" as const,
      };

      vi.mocked(erpnext.apiPost).mockResolvedValueOnce({ data: newLead } as any);

      const created = await crmService.createLead({
        lead_name: "Carol Danvers",
        status: "Open",
      });

      expect(created.lead_name).toBe("Carol Danvers");
      expect(erpnext.apiPost).toHaveBeenCalledWith(
        "/api/resource/Lead",
        expect.objectContaining({ lead_name: "Carol Danvers", status: "Open" })
      );
    });

    it("converts a lead to an opportunity and updates lead status", async () => {
      const mockOpp = {
        name: "OPP-001",
        title: "Test Deal",
        opportunity_from: "Lead",
        party_name: "LEAD-001",
        sales_stage: "Prospecting",
        status: "Open",
      };

      vi.mocked(erpnext.apiPost).mockResolvedValueOnce({ data: mockOpp } as any);
      vi.mocked(erpnext.apiPut).mockResolvedValueOnce({
        data: { name: "LEAD-001", status: "Converted" },
      } as any);

      const opp = await crmService.convertLeadToOpportunity("LEAD-001", {
        title: "Test Deal",
        opportunity_amount: 50000,
      });

      expect(opp.name).toBe("OPP-001");
      expect(erpnext.apiPost).toHaveBeenCalledWith(
        "/api/resource/Opportunity",
        expect.objectContaining({
          opportunity_from: "Lead",
          party_name: "LEAD-001",
        })
      );
      expect(erpnext.apiPut).toHaveBeenCalledWith(
        "/api/resource/Lead/LEAD-001",
        expect.objectContaining({ status: "Converted" })
      );
    });
  });

  describe("Opportunities management", () => {
    it("fetches opportunities and filters by stage", async () => {
      const mockOpps = [
        {
          name: "OPP-001",
          title: "Deal 1",
          party_name: "Customer A",
          status: "Open",
          sales_stage: "Prospecting",
          opportunity_amount: 100000,
        },
        {
          name: "OPP-002",
          title: "Deal 2",
          party_name: "Customer B",
          status: "Open",
          sales_stage: "Negotiation / Review",
          opportunity_amount: 250000,
        },
      ];

      vi.mocked(erpnext.apiGet).mockResolvedValueOnce({ data: mockOpps } as any);

      const res = await crmService.fetchOpportunities({
        sales_stage: "Negotiation / Review",
      });
      expect(res).toHaveLength(1);
      expect(res[0].name).toBe("OPP-002");
    });

    it("updates opportunity stage", async () => {
      vi.mocked(erpnext.apiPut).mockResolvedValueOnce({
        data: {
          name: "OPP-001",
          sales_stage: "Proposal / Price Quote",
          status: "Open",
        },
      } as any);

      const updated = await crmService.updateOpportunityStage(
        "OPP-001",
        "Proposal / Price Quote"
      );
      expect(updated.sales_stage).toBe("Proposal / Price Quote");
      expect(erpnext.apiPut).toHaveBeenCalledWith(
        "/api/resource/Opportunity/OPP-001",
        expect.objectContaining({ sales_stage: "Proposal / Price Quote" })
      );
    });
  });

  describe("Dashboard Metrics aggregation", () => {
    it("computes conversion rates, pipeline values, and stage counts accurately", async () => {
      const mockLeads = [
        { name: "L1", lead_name: "L1", status: "Lead", utm_source: "Exhibition" },
        { name: "L2", lead_name: "L2", status: "Open", utm_source: "Exhibition" },
        { name: "L3", lead_name: "L3", status: "Converted", utm_source: "Advertisement" },
        { name: "L4", lead_name: "L4", status: "Converted", utm_source: "Reference" },
      ];

      const mockOpps = [
        {
          name: "O1",
          title: "Opp 1",
          party_name: "Cust 1",
          status: "Open",
          sales_stage: "Prospecting",
          opportunity_amount: 100000,
        },
        {
          name: "O2",
          title: "Opp 2",
          party_name: "Cust 2",
          status: "Converted",
          sales_stage: "Negotiation / Review",
          opportunity_amount: 200000,
        },
      ];

      const mockCusts = [
        { name: "C1", customer_name: "Cust 1", customer_group: "Commercial" },
      ];

      vi.mocked(erpnext.apiGet)
        .mockResolvedValueOnce({ data: mockLeads } as any)
        .mockResolvedValueOnce({ data: mockOpps } as any)
        .mockResolvedValueOnce({ data: mockCusts } as any);

      const metrics = await crmService.fetchCrmDashboardMetrics();

      expect(metrics.newLeadsCount).toBe(2); // L1 and L2
      expect(metrics.openOpportunitiesCount).toBe(1); // O1
      expect(metrics.wonOpportunitiesCount).toBe(1); // O2
      expect(metrics.totalPipelineValue).toBe(100000); // only open
      expect(metrics.leadConversionRate).toBe(50); // 2 of 4 converted
      expect(metrics.leadsBySource.find((s) => s.source === "Exhibition")?.count).toBe(2);
    });
  });
});

