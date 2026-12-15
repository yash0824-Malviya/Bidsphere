import { beforeEach, describe, expect, it, vi } from "vitest";

const store = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => store.set(key, String(val)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  writable: true,
});

import {
  checkProcurementBudgetAvailability,
  consolidateRequirementsToOfficialBudget,
  createAdditionalBudgetRequest,
  createDepartmentBudgetRequirement,
  createProcurementBudgetRequirement,
  createConsolidatedBudgetProposal,
  fetchConsolidatedBudgetProposals,
  fetchDepartmentBudgetRequirements,
  financeExecutiveReviewAdditionalBudget,
  financeExecutiveReviewDepartmentRequirement,
  financeExecutiveReviewProcurementRequirement,
  financeManagerApproveAdditionalBudget,
  financeManagerRejectAdditionalBudget,
  financeManagerReturnAdditionalBudget,
  financeManagerApproveBudgetProposal,
  financeManagerRejectBudgetProposal,
  financeManagerReturnBudgetProposal,
  retryErpNextProposalSync,
  retryErpNextAdditionalBudgetSync,
} from "./budgetRequirementsService";
import * as erpBudget from "./erpBudget";

vi.mock("./erpnext", () => ({
  apiGet: vi.fn(),
  apiPost: vi.fn(),
  apiPut: vi.fn().mockResolvedValue({ name: "BDG-2025-001", budget_amount: 150000 }),
  buildListConfig: vi.fn((c) => c),
  buildResourceUrl: vi.fn((doctype, name) =>
    name ? `/api/resource/${doctype}/${name}` : `/api/resource/${doctype}`,
  ),
  isDuplicateNameError: vi.fn(() => false),
  withSilent: vi.fn((fn) => fn()),
}));

vi.mock("./erpBudget", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./erpBudget")>();
  return {
    ...actual,
    getActiveBudgetPool: vi.fn(),
    createBudget: vi.fn().mockResolvedValue({ name: "BDG-CONSOLIDATED-001" }),
    getRfqBudgetSummary: vi.fn().mockResolvedValue({
      allocated: 100000,
      consumed: 40000,
      reserved: 20000,
      available: 40000,
      utilizationPct: 60,
      matchedBudgetNames: ["BDG-2025-001"],
      scope: "cost-center",
      budgetAvailable: true,
      costCenter: "Main - N",
      fiscalYear: "2024-2025",
    }),
    fetchBudgetByName: vi.fn().mockResolvedValue({ name: "BDG-2025-001", budget_amount: 100000 }),
    invalidateBudgetViews: vi.fn(),
  };
});

describe("Master Business Workflow - Budget Requirements & Governance Engine", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
  });

  describe("Step 1: Department Annual Budget Requirement Lifecycle", () => {
    it("creates, submits, and tracks a department annual requirement", async () => {
      const deptReq = await createDepartmentBudgetRequirement({
        company: "Netlink",
        fiscal_year: "2024-2025",
        department: "Engineering",
        cost_center: "Eng - NL",
        budget_account: "5111 - Direct Production Materials - N",
        requirement_description: "Annual prototyping components and engineering tooling",
        estimated_amount: 75000,
        allocation_frequency: "Yearly",
        business_justification: "Annual prototyping components and engineering tooling",
        submitted_by: "department.head@netlink.com",
        submission_date: "2026-04-01",
        status: "Submitted",
      });

      expect(deptReq.id).toMatch(/^DBR-2026-/);
      expect(deptReq.status).toBe("Submitted");
      expect(deptReq.estimated_amount).toBe(75000);
      expect(deptReq.submitted_by).toBe("department.head@netlink.com");

      const all = await fetchDepartmentBudgetRequirements();
      expect(all.some((r) => r.id === deptReq.id)).toBe(true);
    });

    it("allows Finance Executive to review and validate department requirement", async () => {
      const deptReq = await createDepartmentBudgetRequirement({
        company: "Netlink",
        fiscal_year: "2024-2025",
        department: "Operations",
        cost_center: "Ops - NL",
        budget_account: "5111 - Direct Production Materials - N",
        requirement_description: "Warehouse maintenance items",
        estimated_amount: 40000,
        allocation_frequency: "Monthly",
        business_justification: "Warehouse maintenance items",
        submitted_by: "dept.user@netlink.com",
        submission_date: "2026-04-02",
        status: "Submitted",
      });

      const reviewed = await financeExecutiveReviewDepartmentRequirement(
        deptReq.id,
        "Reviewed",
        "Validated against operational projections.",
        "finance.executive@netlink.com",
      );

      expect(reviewed.status).toBe("Reviewed");
      expect(reviewed.reviewed_by).toBe("finance.executive@netlink.com");
      expect(reviewed.reviewer_comments).toBe("Validated against operational projections.");
    });
  });

  describe("Step 2 & 3: Procurement Requirements & Finance Executive Consolidation", () => {
    it("creates procurement requirements and consolidates into Draft ERPNext Budget", async () => {
      const procReq = await createProcurementBudgetRequirement({
        company: "Netlink",
        fiscal_year: "2024-2025",
        cost_center: "Main - N",
        procurement_category: "Direct Materials",
        budget_account: "5111 - Direct Production Materials - N",
        estimated_spend: 120000,
        planned_purchasing_requirements: "Bulk alloys and parts",
        justification: "Market price inflation buffer and strategic vendor contracts",
        submitted_by: "procurement@netlink.com",
        submission_date: "2026-04-02",
        status: "Submitted",
      });

      expect(procReq.id).toMatch(/^PBR-2026-/);
      expect(procReq.status).toBe("Submitted");

      await financeExecutiveReviewProcurementRequirement(
        procReq.id,
        "Reviewed",
        "Approved strategic sourcing spend.",
        "finance.executive@netlink.com",
      );

      const consolidatedBudget = await consolidateRequirementsToOfficialBudget({
        company: "Netlink",
        fiscalYear: "2024-2025",
        costCenter: "Main - NL",
        account: "5111 - Direct Materials",
        departmentRequirementIds: [],
        procurementRequirementIds: [procReq.id],
        createdBy: "finance.executive@netlink.com",
      });

      expect(consolidatedBudget.budgetName).toBe("BDG-CONSOLIDATED-001");
      expect(consolidatedBudget.totalAllocated).toBe(120000);
      expect(erpBudget.createBudget).toHaveBeenCalledWith(
        expect.objectContaining({
          company: "Netlink",
          fiscal_year: "2024-2025",
          budget_amount: 120000,
        }),
      );
    });
  });

  describe("Section 4: Budget Calculation Formula & Availability Engine", () => {
    it("calculates available budget = Approved - Actual - Open Commitments", async () => {
      // Mock summary: Approved: 100,000, Actual Spend: 40,000, Open Commitments: 20,000
      // Available = 100,000 - 40,000 - 20,000 = 40,000
      vi.mocked(erpBudget.getRfqBudgetSummary).mockResolvedValueOnce({
        allocated: 100000,
        consumed: 40000,
        reserved: 20000,
        available: 40000,
        utilizationPct: 60,
        matchedBudgetNames: ["BDG-2025-001"],
        scope: "cost-center",
        budgetAvailable: true,
        costCenter: "Main - N",
        fiscalYear: "2024-2025",
      });

      // Requirement is 35,000 <= 40,000 -> Sufficient!
      const resultSufficient = await checkProcurementBudgetAvailability({
        requirementAmount: 35000,
        company: "Netlink",
      });

      expect(resultSufficient.approvedBudget).toBe(100000);
      expect(resultSufficient.actualSpend).toBe(40000);
      expect(resultSufficient.openCommitments).toBe(20000);
      expect(resultSufficient.availableBudget).toBe(40000);
      expect(resultSufficient.isSufficient).toBe(true);
      expect(resultSufficient.shortfall).toBe(0);
    });

    it("detects shortfall when requirement exceeds Available Balance", async () => {
      // Approved: 100,000, Actual: 50,000, Open Commitments: 30,000 -> Available: 20,000
      vi.mocked(erpBudget.getRfqBudgetSummary).mockResolvedValueOnce({
        allocated: 100000,
        consumed: 50000,
        reserved: 30000,
        available: 20000,
        utilizationPct: 80,
        matchedBudgetNames: ["BDG-2025-001"],
        scope: "cost-center",
        budgetAvailable: true,
        costCenter: "Main - N",
        fiscalYear: "2024-2025",
      });

      // Requirement is 50,000 > 20,000 -> Insufficient! Shortfall = 30,000
      const resultInsufficient = await checkProcurementBudgetAvailability({
        requirementAmount: 50000,
        company: "Netlink",
      });

      expect(resultInsufficient.availableBudget).toBe(20000);
      expect(resultInsufficient.isSufficient).toBe(false);
      expect(resultInsufficient.shortfall).toBe(30000);
    });
  });

  describe("Conditional Shortfall Workflow: Additional Budget Request & ERPNext Sync", () => {
    it("handles complete Additional Budget Request lifecycle up to Finance Manager approval", async () => {
      // 1. Procurement Manager raises Additional Budget Request
      const addReq = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        company: "Netlink",
        fiscal_year: "2024-2025",
        cost_center: "Operations - NL",
        budget_account: "5111 - Direct Production Materials - N",
        related_reference: "RFQ-2025-0099",
        new_requirement_amount: 60000,
        available_balance: 20000,
        calculated_shortfall: 40000,
        requested_additional_amount: 40000,
        urgency: "High",
        business_justification: "Strategic capital procurement for plant expansion",
        requested_by: "procurement@netlink.com",
        original_approved_budget: 100000,
        actual_spend: 50000,
        open_commitments: 30000,
        status: "Pending Finance Executive Review",
        erpnext_posting_status: "Pending",
      });

      expect(addReq.id).toMatch(/^ABR-2026-/);
      expect(addReq.status).toBe("Pending Finance Executive Review");
      expect(addReq.calculated_shortfall).toBe(40000);
      expect(addReq.erpnext_posting_status).toBe("Pending");

      // 2. Finance Executive reviews and forwards to Finance Manager
      const reviewed = await financeExecutiveReviewAdditionalBudget(
        addReq.id,
        "Recommended",
        "Cost center expansion verified. Forwarded for allocation approval.",
        "finance.executive@netlink.com",
      );

      expect(reviewed.status).toBe("Pending Finance Manager Approval");
      expect(reviewed.finance_executive_reviewed_by).toBe("finance.executive@netlink.com");

      // 3. Finance Manager approves additional budget -> Synchronizes with ERPNext
      const approved = await financeManagerApproveAdditionalBudget(
        addReq.id,
        "Approved",
        "Approved capital allocation increase.",
        "finance.manager@netlink.com",
      );

      expect(approved.status).toBe("Approved");
      expect(approved.finance_manager_decided_by).toBe("finance.manager@netlink.com");
      expect(approved.erpnext_posting_status).toBe("Posted");
      expect(erpBudget.invalidateBudgetViews).toHaveBeenCalled();
    });

    it("marks request as Rejected when Finance Manager rejects, without increasing budget", async () => {
      const addReq = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        company: "Netlink",
        fiscal_year: "2024-2025",
        cost_center: "Ops - NL",
        budget_account: "5111 - Direct Materials",
        new_requirement_amount: 50000,
        available_balance: 10000,
        calculated_shortfall: 40000,
        requested_additional_amount: 40000,
        urgency: "Medium",
        business_justification: "Discretionary tools",
        requested_by: "procurement@netlink.com",
        original_approved_budget: 100000,
        actual_spend: 60000,
        open_commitments: 30000,
        status: "Pending Finance Executive Review",
        erpnext_posting_status: "Pending",
      });

      const rejected = await financeManagerRejectAdditionalBudget(
        addReq.id,
        "Discretionary expenditure postponed to next fiscal quarter.",
        "finance.manager@netlink.com",
      );

      expect(rejected.status).toBe("Rejected");
      expect(rejected.finance_manager_decided_by).toBe("finance.manager@netlink.com");
      expect(rejected.erpnext_posting_status).toBe("Pending");
    });

    it("marks request as Returned when Finance Manager returns for revision", async () => {
      const addReq = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        company: "Netlink",
        fiscal_year: "2024-2025",
        cost_center: "Ops - NL",
        budget_account: "5111 - Direct Materials",
        new_requirement_amount: 30000,
        available_balance: 10000,
        calculated_shortfall: 20000,
        requested_additional_amount: 20000,
        urgency: "Low",
        business_justification: "Initial estimate",
        requested_by: "procurement@netlink.com",
        original_approved_budget: 100000,
        actual_spend: 70000,
        open_commitments: 20000,
        status: "Pending Finance Executive Review",
        erpnext_posting_status: "Pending",
      });

      const returned = await financeManagerReturnAdditionalBudget(
        addReq.id,
        "Please provide vendor quotations and volume discounts breakdown.",
        "finance.manager@netlink.com",
      );

      expect(returned.status).toBe("Returned");
      expect(returned.finance_manager_comments).toBe(
        "Please provide vendor quotations and volume discounts breakdown.",
      );
    });

    it("allows retrying failed ERPNext posting for additional budget requests", async () => {
      const addReq = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        company: "Netlink",
        fiscal_year: "2024-2025",
        cost_center: "Ops - NL",
        budget_account: "5111 - Direct Materials",
        new_requirement_amount: 30000,
        available_balance: 10000,
        calculated_shortfall: 20000,
        requested_additional_amount: 20000,
        urgency: "High",
        business_justification: "Critical line item shortfall",
        requested_by: "procurement@netlink.com",
        original_approved_budget: 100000,
        actual_spend: 70000,
        open_commitments: 20000,
        status: "Pending ERPNext Posting",
        erpnext_posting_status: "Pending",
      });

      const retried = await retryErpNextAdditionalBudgetSync(addReq.id);
      expect(retried.erpnext_posting_status).toBe("Posted");
      expect(retried.status).toBe("Posted");
    });
  });

  describe("Step 4 & 5: Consolidated Budget Proposals & Official ERPNext Synchronization", () => {
    it("creates, submits, and allows Finance Manager to approve budget proposal with ERPNext writeback", async () => {
      const proposal = await createConsolidatedBudgetProposal({
        fiscal_year: "2026-2027",
        company: "Netlink",
        cost_center: "Main - N",
        budget_account: "5111 - Direct Production Materials - N",
        total_requested_amount: 500000,
        total_recommended_amount: 480000,
        status: "Submitted for Approval",
        prepared_by: "finance.executive@netlink.com",
        submission_date: "2026-04-10",
        remarks: "Consolidated prototype and tooling requirements",
        department_requirement_ids: ["DBR-2026-0001"],
        procurement_requirement_ids: [],
        erpnext_posting_status: "Pending",
      });

      expect(proposal.id).toMatch(/^CBP-2026-/);
      expect(proposal.status).toBe("Submitted for Approval");
      expect(proposal.total_recommended_amount).toBe(480000);

      const allProposals = await fetchConsolidatedBudgetProposals();
      expect(allProposals.some((p) => p.id === proposal.id)).toBe(true);

      // Finance Manager approves proposal
      const approvedProposal = await financeManagerApproveBudgetProposal(
        proposal.id,
        "Approved",
        "Recommended budget allocation approved.",
        "finance.manager@netlink.com"
      );

      expect(approvedProposal.status).toBe("Approved");
      expect(approvedProposal.finance_manager_decided_by).toBe("finance.manager@netlink.com");
      expect(approvedProposal.erpnext_posting_status).toBe("Posted");
      expect(approvedProposal.erpnext_budget_id).toBe("BDG-CONSOLIDATED-001");
      expect(erpBudget.createBudget).toHaveBeenCalledWith(
        expect.objectContaining({
          company: "Netlink",
          fiscal_year: "2026-2027",
          cost_center: "Main - N",
          budget_amount: 480000,
        })
      );
    });

    it("allows Finance Manager to reject or return budget proposals", async () => {
      const proposal = await createConsolidatedBudgetProposal({
        fiscal_year: "2026-2027",
        company: "Netlink",
        cost_center: "Logistics - N",
        budget_account: "5112 - Transport",
        total_requested_amount: 200000,
        total_recommended_amount: 200000,
        status: "Submitted for Approval",
        prepared_by: "finance.executive@netlink.com",
        submission_date: "2026-04-11",
        department_requirement_ids: [],
        procurement_requirement_ids: [],
        erpnext_posting_status: "Pending",
      });

      const rejected = await financeManagerRejectBudgetProposal(
        proposal.id,
        "Over-allocation for transport head.",
        "finance.manager@netlink.com"
      );
      expect(rejected.status).toBe("Rejected");
      expect(rejected.erpnext_posting_status).toBe("Pending");

      const proposal2 = await createConsolidatedBudgetProposal({
        fiscal_year: "2026-2027",
        company: "Netlink",
        cost_center: "Admin - N",
        budget_account: "5113 - Admin",
        total_requested_amount: 150000,
        total_recommended_amount: 150000,
        status: "Submitted for Approval",
        prepared_by: "finance.executive@netlink.com",
        submission_date: "2026-04-12",
        department_requirement_ids: [],
        procurement_requirement_ids: [],
        erpnext_posting_status: "Pending",
      });

      const returned = await financeManagerReturnBudgetProposal(
        proposal2.id,
        "Please split travel from office supplies.",
        "finance.manager@netlink.com"
      );
      expect(returned.status).toBe("Returned");
      expect(returned.finance_manager_comments).toBe("Please split travel from office supplies.");
    });

    it("allows retrying ERPNext sync if initial submission failed", async () => {
      const proposal = await createConsolidatedBudgetProposal({
        fiscal_year: "2026-2027",
        company: "Netlink",
        cost_center: "Ops - N",
        budget_account: "5111 - Direct Production Materials - N",
        total_requested_amount: 300000,
        total_recommended_amount: 300000,
        status: "Approved",
        prepared_by: "finance.executive@netlink.com",
        submission_date: "2026-04-12",
        department_requirement_ids: [],
        procurement_requirement_ids: [],
        erpnext_posting_status: "Failed",
      });

      const retried = await retryErpNextProposalSync(proposal.id);
      expect(retried.erpnext_posting_status).toBe("Posted");
      expect(retried.erpnext_budget_id).toBe("BDG-CONSOLIDATED-001");
    });
  });
});
