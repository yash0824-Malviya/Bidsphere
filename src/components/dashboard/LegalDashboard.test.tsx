import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import LegalDashboard from "./LegalDashboard";
import type { LegalDocumentSet } from "../../api/legalDocs";
import type { BusinessCase } from "../../types/businessIntake";

// Mock data fixtures
const mockLegalDocs: LegalDocumentSet[] = [
  {
    name: "LDR-001",
    sq_name: "PUR-SQTN-2026-00334",
    rfq_name: "RFQ-2026-00334",
    supplier: "Acme Industrial Tools",
    company: "Bidsphere",
    submission_date: "2026-11-20",
    review_status: "Pending",
    workflow_state: "Pending Review",
    current_owner: "Legal Reviewer",
    grand_total: 45000,
    valid_till: "2026-12-31",
    terms_file_url: "/files/terms.pdf",
    terms_approved: 1,
    warranty_file_url: "/files/warranty.pdf",
    warranty_approved: 0,
    insurance_file_url: "/files/insurance.pdf",
    insurance_approved: 0,
  },
  {
    name: "LDR-002",
    sq_name: "PUR-SQTN-2026-00335",
    rfq_name: "RFQ-2026-00335",
    supplier: "Global Fasteners Ltd",
    company: "Bidsphere",
    submission_date: "2026-11-19",
    review_status: "Pending",
    workflow_state: "Pending Review",
    current_owner: "Legal Reviewer",
    grand_total: 12000,
    valid_till: "2026-12-15",
    terms_file_url: "/files/terms2.pdf",
    terms_approved: 0,
    warranty_file_url: "/files/warranty2.pdf",
    warranty_approved: 0,
  },
  {
    name: "LDR-003",
    sq_name: "PUR-SQTN-2026-00330",
    rfq_name: "RFQ-2026-00330",
    supplier: "Apex Precision",
    company: "Bidsphere",
    submission_date: "2026-11-15",
    review_status: "Approved",
    workflow_state: "Finance Review",
    current_owner: "Finance Reviewer",
    grand_total: 85000,
  },
  {
    name: "LDR-004",
    sq_name: "PUR-SQTN-2026-00325",
    rfq_name: "RFQ-2026-00325",
    supplier: "Zenith Components",
    company: "Bidsphere",
    submission_date: "2026-11-10",
    review_status: "Rejected",
    workflow_state: "Rejected",
    current_owner: "Procurement",
    rejection_reason: "Indemnity clause uncapped",
  },
];

let mockDocsData: LegalDocumentSet[] = mockLegalDocs;
let mockBusinessCasesData: BusinessCase[] = [];

vi.mock("../../api/legalDocs", () => ({
  getAllLegalDocs: () => Promise.resolve(mockDocsData),
}));

vi.mock("../../api/businessIntake", () => ({
  fetchBusinessCases: () => Promise.resolve(mockBusinessCasesData),
}));

function renderDashboard() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  queryClient.setQueryData(["legal-docs-all"], mockDocsData);
  queryClient.setQueryData(["business-cases"], mockBusinessCasesData);

  return renderToStaticMarkup(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <LegalDashboard greetingName="Legal Manager" />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("LegalDashboard Redesign (UI Only, Zero Workflow Change)", () => {
  it("renders page title, subtitle, and Last updated header", () => {
    mockDocsData = mockLegalDocs;
    mockBusinessCasesData = [];
    const html = renderDashboard();

    expect(html).toContain("Legal Manager Dashboard");
    expect(html).toContain("Legal &amp; Compliance Control Center");
    expect(html).toContain("Last updated:");
    expect(html).toContain("Refresh");
  });

  it("highlights 'RFQs Awaiting Legal Review' as the primary card with clear visual hierarchy", () => {
    mockDocsData = mockLegalDocs;
    const html = renderDashboard();

    // Primary card elements
    expect(html).toContain("Primary Action Required");
    expect(html).toContain("RFQs Awaiting Legal Review");
    expect(html).toContain("Immediate Sourcing Blocker");
    expect(html).toContain("Open 2 RFQs");
    expect(html).toContain('href="/legal/reviews"');

    // Secondary cards
    expect(html).toContain("Documents Pending Verification");
    expect(html).toContain("Legal Exceptions");
    expect(html).toContain("RFQs Approved");
    expect(html).toContain("Needs Clarification");
  });

  it("collapses the Business Case section to a slim single line when count is 0", () => {
    mockDocsData = mockLegalDocs;
    mockBusinessCasesData = [];
    const html = renderDashboard();

    expect(html).toContain("Business Case Intake Gate:");
    expect(html).toContain("No business cases awaiting legal review");
    expect(html).toContain("0 pending");
    expect(html).toContain("View All Business Cases");
    // Should NOT have the large table when 0 pending
    expect(html).not.toContain("Actionable");
  });

  it("expands the Business Case section when business cases are pending", () => {
    mockDocsData = mockLegalDocs;
    mockBusinessCasesData = [
      {
        name: "BC-2026-0001",
        business_case_id: "BC-2026-0001",
        title: "New Facility Expansion",
        department: "Operations",
        requester: "John Doe",
        workflow_status: "Pending Legal Review",
        current_stage: "Legal Review",
        priority: "High",
        total_budget: 150000,
      } as unknown as BusinessCase,
    ];
    const html = renderDashboard();

    expect(html).toContain("Business Case Intake Gate — Legal Review Required");
    expect(html).toContain("1 Actionable");
    expect(html).toContain("BC-2026-0001");
    expect(html).toContain("New Facility Expansion");
  });

  it("renders 'My Work Queue' table directly on the dashboard with top RFQs, document status, and 'Open Review' action", () => {
    mockDocsData = mockLegalDocs;
    mockBusinessCasesData = [];
    const html = renderDashboard();

    expect(html).toContain("My Work Queue — RFQs Awaiting Legal Review");
    expect(html).toContain("2 Pending");
    expect(html).toContain("RFQ-2026-00334");
    expect(html).toContain("PUR-SQTN-2026-00334");
    expect(html).toContain("Acme Industrial Tools");
    expect(html).toContain("1/3 Verified");
    expect(html).toContain("0/3 Signed");
    expect(html).toContain("Open Review");
    expect(html).toContain('href="/legal/review/PUR-SQTN-2026-00334"');
  });

  it("renders clean empty state when no RFQs are awaiting legal review", () => {
    mockDocsData = [];
    mockBusinessCasesData = [];
    const html = renderDashboard();

    expect(html).toContain("No RFQs currently awaiting legal review");
    expect(html).toContain("All supplier proposals have passed legal review");
  });

  it("preserves supporting analytical sections below work queue", () => {
    mockDocsData = mockLegalDocs;
    const html = renderDashboard();

    expect(html).toContain("Supplier Documentation Review");
    expect(html).toContain("Contract Register Overview");
    expect(html).toContain("Upcoming Legal Deadlines");
    expect(html).toContain("Recent Legal Activity");
    expect(html).toContain("Legal Risk Overview &amp; Compliance Health");
  });
});

