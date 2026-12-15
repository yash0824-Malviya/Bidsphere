import { describe, expect, it } from "vitest";

import {
  ROLE_LABELS,
  canAccessPath,
  getNavGroupsForRole,
  getRoleHome,
  type AppRole,
} from "./roles";

const NON_ADMIN_INTERNAL_ROLES = (Object.keys(ROLE_LABELS) as AppRole[]).filter(
  (r) => r !== "admin",
);

const SPECIALIZED_PRIMARY_LINK: Record<
  Exclude<AppRole, "admin">,
  { label: string; to: string }
> = {
  procurement: { label: "Engineering Changes", to: "/ecr" },
  procurement_team: { label: "Engineering Changes", to: "/ecr" },
  finance: { label: "Business Intake", to: "/intake/business-cases" },
  finance_executive: { label: "Budget", to: "/budget" },
  warehouse: {
    label: "Goods Receipt",
    to: "/warehouse/inventory/create-grn",
  },
  legal: { label: "Legal", to: "/legal/reviews" },
  department: { label: "Department", to: "/material-requests/new" },
  department_head: { label: "Department", to: "/material-requests/new" },
  executive: { label: "Business Intake", to: "/intake/dashboard" },
  manufacturing: { label: "Manufacturing", to: "/manufacturing/boms" },
  engineer: { label: "Engineering Changes", to: "/ecr" },
  engineering: { label: "Engineering Changes", to: "/ecr" },
  operations: { label: "Engineering Changes", to: "/ecr" },
  quality: { label: "Engineering Changes", to: "/ecr" },
  program_manager: { label: "Engineering Changes", to: "/ecr" },
  crm_manager: { label: "Leads", to: "/crm/leads" },
};

describe("internal role dashboard navigation", () => {
  it("omits Contract navigation only from engineering workspaces without changing route access", () => {
    for (const role of ["engineer", "engineering", "Engineering Manager"]) {
<<<<<<< HEAD
      expect(getNavGroupsForRole(role).some((group) => group.items.some((i) => i.to === "/contracts")), role).toBe(false);
      expect(canAccessPath(role, "/contracts"), role).toBe(true);
    }
    for (const role of ["procurement", "procurement_team", "legal", "finance"]) {
      expect(getNavGroupsForRole(role).some((group) => group.items.some((i) => i.to === "/contracts")), role).toBe(true);
    }
  });

  it("lands admin on /admin/dashboard and all other internal roles on /dashboard", () => {
    expect(getRoleHome("admin")).toBe("/admin/dashboard");
    expect(canAccessPath("admin", "/admin/dashboard")).toBe(true);
    expect(canAccessPath("admin", "/dashboard")).toBe(true);

    for (const role of NON_ADMIN_INTERNAL_ROLES) {
      if (role === "crm_manager") {
        expect(getRoleHome(role)).toBe("/crm");
      } else {
        expect(getRoleHome(role), role).toBe("/dashboard");
      }
=======
      expect(getNavGroupsForRole(role).some((group) => group.label === "CONTRACTS"), role).toBe(false);
      expect(canAccessPath(role, "/contracts"), role).toBe(true);
    }
    for (const role of ["procurement", "procurement_team", "legal", "finance"]) {
      expect(getNavGroupsForRole(role).some((group) => group.label === "CONTRACTS"), role).toBe(true);
    }
  });

  it("lands every valid internal role directly on /dashboard", () => {
    for (const role of INTERNAL_ROLES) {
      expect(getRoleHome(role), role).toBe("/dashboard");
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      expect(canAccessPath(role, "/dashboard"), role).toBe(true);
    }
  });

  it("generates one canonical Dashboard as the first primary item", () => {
    // Admin canonical dashboard
    const adminGroups = getNavGroupsForRole("admin");
    const adminOverview = adminGroups.find((g) => g.label === "OVERVIEW");
    expect(adminOverview?.items[0]?.label).toBe("Dashboard");
    expect(adminOverview?.items[0]?.to).toBe("/admin/dashboard");
    const allAdminItems = adminGroups.flatMap((g) => g.items);
    expect(allAdminItems.filter((i) => i.label === "Dashboard")).toHaveLength(1);
    expect(allAdminItems.filter((i) => i.to === "/admin/dashboard")).toHaveLength(1);

    // Non-admin canonical dashboard
    for (const role of NON_ADMIN_INTERNAL_ROLES) {
      const primaryItems = getNavGroupsForRole(role)[0]?.items ?? [];

      expect(primaryItems[0]?.label, role).toBe("Dashboard");
      expect(primaryItems[0]?.to, role).toBe("/dashboard");
      expect(
        primaryItems.filter((item) => item.label === "Dashboard"),
        role,
      ).toHaveLength(1);
      expect(
        primaryItems.filter((item) => item.to === "/dashboard"),
        role,
      ).toHaveLength(1);
    }
  });

<<<<<<< HEAD
  it("renders the exact enterprise navigation structure for admin", () => {
    const adminGroups = getNavGroupsForRole("admin");
    const groupLabels = adminGroups.map((g) => g.label);
    expect(groupLabels).toEqual([
      "OVERVIEW",
      "USER & ACCESS MANAGEMENT",
      "ORGANIZATION MANAGEMENT",
      "SYSTEM ADMINISTRATION",
      "BUSINESS OVERSIGHT",
      "MONITORING & GOVERNANCE",
      "Support",
    ]);

    const overview = adminGroups.find((g) => g.label === "OVERVIEW")!;
    expect(overview.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "Dashboard", to: "/admin/dashboard" },
    ]);

    const userAccess = adminGroups.find((g) => g.label === "USER & ACCESS MANAGEMENT")!;
    expect(userAccess.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "User Management", to: "/admin/users" },
      { label: "Role Management", to: "/admin/roles" },
      { label: "Permissions", to: "/admin/security-settings" },
      { label: "Access Logs", to: "/admin/access-logs" },
    ]);

    const org = adminGroups.find((g) => g.label === "ORGANIZATION MANAGEMENT")!;
    expect(org.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "Organization Settings", to: "/admin/settings" },
      { label: "Department Management", to: "/admin/departments" },
      { label: "Category Management", to: "/admin/categories" },
      { label: "Supplier Administration", to: "/admin/suppliers" },
    ]);

    const sysAdmin = adminGroups.find((g) => g.label === "SYSTEM ADMINISTRATION")!;
    expect(sysAdmin.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "System Configuration", to: "/admin/settings" },
      { label: "Workflow Configuration", to: "/admin/workflows" },
      { label: "Workflow Monitoring", to: "/admin/workflow-monitoring" },
      { label: "Integration Settings", to: "/admin/integrations" },
      { label: "System Errors & Exceptions", to: "/admin/system-errors" },
      { label: "System Health", to: "/admin/sla-dashboard" },
    ]);

    const biz = adminGroups.find((g) => g.label === "BUSINESS OVERSIGHT")!;
    expect(biz.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "RFQ Monitoring", to: "/admin/rfq-monitoring" },
      { label: "ECR & CLM Monitoring", to: "/admin/ecr-clm-monitoring" },
      { label: "CRM Management", to: "/crm" },
      { label: "Procurement Overview", to: "/admin/procurement" },
      { label: "Finance Overview", to: "/admin/budget" },
      { label: "Contract Overview", to: "/contracts" },
      { label: "Warehouse Overview", to: "/admin/inventory" },
    ]);

    const gov = adminGroups.find((g) => g.label === "MONITORING & GOVERNANCE")!;
    expect(gov.items.map((i) => ({ label: i.label, to: i.to }))).toEqual([
      { label: "Audit Trail", to: "/admin/audit-trail" },
      { label: "System Activity", to: "/admin/procurement-audit" },
      { label: "Reports & Analytics", to: "/admin/reports" },
    ]);
  });

  it("preserves each role's specialized module entry after Dashboard or within dedicated groups", () => {
    for (const role of NON_ADMIN_INTERNAL_ROLES) {
=======
  it("preserves each role's specialized module entry after Dashboard or within dedicated groups", () => {
    for (const role of INTERNAL_ROLES) {
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      if (role === "procurement") {
        const allItems = getNavGroupsForRole(role).flatMap((g) => g.items);
        expect(allItems).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ label: "Material Requests", to: "/material-requests/procurement" }),
            expect.objectContaining({ label: "All RFQs", to: "/sourcing/rfq" }),
            expect.objectContaining({ label: "All RFI", to: "/sourcing/rfi" }),
            expect.objectContaining({ label: "All RFP", to: "/sourcing/rfp" }),
            expect.objectContaining({ label: "Reverse Bidding", to: "/sourcing/reverse-bidding" }),
            expect.objectContaining({ label: "RFQ Template", to: "/sourcing/rfq-templates" }),
            expect.objectContaining({ label: "Business Intake", to: "/intake/business-cases" }),
            expect.objectContaining({ label: "ECR Reference", to: "/ecr" }),
          ]),
        );
        const intakeItem = allItems.find((i) => i.label === "Business Intake");
        expect(intakeItem?.children?.map((c) => c.label)).toEqual([
          "Procurement Reviews",
        ]);
        continue;
      }
      const primaryItems = getNavGroupsForRole(role)[0]?.items ?? [];
      expect(primaryItems, role).toEqual(
        expect.arrayContaining([
          expect.objectContaining(SPECIALIZED_PRIMARY_LINK[role]),
        ]),
      );
    }
  });
});

describe("Procurement Manager exact sidebar structure", () => {
  it("renders exact required sidebar structure with PROCUREMENT INTAKE and BUSINESS INTAKE", () => {
    const groups = getNavGroupsForRole("procurement");

    expect(groups.map((g) => ({ label: g.label, items: g.items.map((i) => ({ label: i.label, to: i.to })) }))).toEqual([
      {
        label: "",
        items: [{ label: "Dashboard", to: "/dashboard" }],
      },
      {
        label: "PROCUREMENT INTAKE",
        items: [{ label: "Material Requests", to: "/material-requests/procurement" }],
      },
      {
        label: "RFQ MANAGEMENT",
        items: [
          { label: "All RFQs", to: "/sourcing/rfq" },
          { label: "All RFI", to: "/sourcing/rfi" },
          { label: "All RFP", to: "/sourcing/rfp" },
          { label: "Reverse Bidding", to: "/sourcing/reverse-bidding" },
          { label: "RFQ Template", to: "/sourcing/rfq-templates" },
        ],
      },
      {
        label: "BUSINESS INTAKE",
        items: [{ label: "Business Intake", to: "/intake/business-cases" }],
      },
      {
        label: "ENGINEERING",
        items: [{ label: "ECR Reference", to: "/ecr" }],
      },
      {
        label: "SUPPLIERS",
        items: [
          { label: "Supplier Onboarding", to: "/suppliers/onboarding" },
          { label: "Suppliers", to: "/suppliers" },
        ],
      },
      {
        label: "FINANCE",
        items: [
          { label: "Budget", to: "/budget" },
          { label: "Spend", to: "/p2p/total-spend" },
        ],
      },
      {
        label: "REPORTS",
        items: [
          { label: "Reports", to: "/reports/operations" },
        ],
      },
      {
<<<<<<< HEAD
        label: "",
        items: [{ label: "Contracts", to: "/contracts" }],
=======
        label: "CONTRACTS",
        items: [{ label: "Contract Lifecycle", to: "/contracts" }],
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      },
      {
        label: "Support",
        items: [
          { label: "Help & Support", to: "/support/help-desk" },
        ],
      },
    ]);
  });

  it("permits route access for all Procurement Manager navigation destinations", () => {
    const role = "procurement";
    const allowedRoutes = [
      "/dashboard",
      "/material-requests/procurement",
      "/material-requests/history",
      "/material-requests/MAT-MR-2026-00001",
      "/sourcing/rfq",
      "/sourcing/rfi",
      "/sourcing/rfp",
      "/sourcing/reverse-bidding",
      "/sourcing/rfq-templates",
      "/intake/business-cases",
      "/intake/business-cases/CASE-001",
      "/intake/pending-business-cases",
      "/ecr",
      "/suppliers/onboarding",
      "/suppliers/onboarding/new",
      "/suppliers/onboarding/ONB-001",
      "/suppliers",
      "/suppliers/new",
      "/budget",
      "/p2p/total-spend",
      "/reports/operations",
      "/support/help-desk",
    ];

    for (const route of allowedRoutes) {
      expect(canAccessPath(role, route), `procurement should access ${route}`).toBe(true);
    }
  });
});

describe("Finance Executive exact sidebar structure", () => {
  it("renders exact required sidebar structure with one Dashboard and no duplicate Budget Dashboard", () => {
    const groups = getNavGroupsForRole("finance_executive");
    const allItems = groups.flatMap((g) => g.items);

    // Only one Dashboard entry across the entire sidebar
    const dashboardItems = allItems.filter((i) => i.label === "Dashboard" || i.to === "/dashboard");
    expect(dashboardItems).toHaveLength(1);

    const budgetItem = allItems.find((i) => i.label === "Budget");
    expect(budgetItem).toBeDefined();
    expect(budgetItem?.children?.map((c) => c.label)).toEqual([
      "Create Budget",
      "My Budgets",
      "Budget Requests",
    ]);
  });
});

describe("Finance Manager exact sidebar structure", () => {
  it("renders exact required sidebar structure with distinct operational Dashboard and Budget module", () => {
    const groups = getNavGroupsForRole("finance");
    const allItems = groups.flatMap((g) => g.items);

    expect(allItems.map((i) => i.label)).toEqual([
      "Dashboard",
      "Business Intake",
      "RFQ Financial Review",
      "Engineering Changes",
      "Budget",
      "P2P Core",
<<<<<<< HEAD
      "Contracts",
=======
      "Contract Lifecycle",
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      "Help",
    ]);

    const budgetItem = allItems.find((i) => i.label === "Budget");
    expect(budgetItem).toBeDefined();
    expect(budgetItem?.children?.map((c) => c.label)).toEqual([
      "Budget Dashboard",
      "Budget Approval",
      "Budget Monitoring",
      "Budget History",
    ]);

    const p2pItem = allItems.find((i) => i.label === "P2P Core");
    expect(p2pItem).toBeDefined();
    expect(p2pItem?.children?.map((c) => c.label)).toEqual([
      "Vouchers",
      "Invoices",
      "Payments",
      "GRN",
    ]);

    const intakeItem = allItems.find((i) => i.label === "Business Intake");
    expect(intakeItem).toBeDefined();
    expect(intakeItem?.children?.map((c) => c.label)).toEqual([
      "Finance Approvals",
    ]);
  });
});

describe("Legal Manager exact sidebar structure", () => {
  it("renders exact required sidebar structure containing Dashboard, Business Intake, Legal, and Help", () => {
    const groups = getNavGroupsForRole("legal");
    const allItems = groups.flatMap((g) => g.items);

    expect(allItems.map((i) => i.label)).toEqual([
      "Dashboard",
      "Business Intake",
      "Legal",
<<<<<<< HEAD
      "Contracts",
=======
      "Contract Lifecycle",
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      "Help",
    ]);

    const intakeItem = allItems.find((i) => i.label === "Business Intake");
    expect(intakeItem).toBeDefined();
    expect(intakeItem?.children?.map((c) => c.label)).toEqual([
      "Legal Business Case Reviews",
    ]);

    const legalItem = allItems.find((i) => i.label === "Legal");
    expect(legalItem).toBeDefined();
    expect(legalItem?.children?.map((c) => c.label)).toEqual([
      "Legal Reviews",
    ]);
  });
});
<<<<<<< HEAD

describe("Budget dedicated route access governance", () => {
  it("allows Department users to access dedicated department requirement pages", () => {
    expect(canAccessPath("department", "/budget/department-requirements/new")).toBe(true);
    expect(canAccessPath("department", "/budget/department-requirements/edit/DBR-2026-0001")).toBe(true);
    expect(canAccessPath("department_head", "/budget/department-requirements/new")).toBe(true);
    expect(canAccessPath("department_head", "/budget/department-requirements/edit/DBR-2026-0001")).toBe(true);

    // Department users cannot access procurement or finance approval routes
    expect(canAccessPath("department", "/budget/procurement-requirements/new")).toBe(false);
    expect(canAccessPath("department", "/budget/additional-requests/new")).toBe(false);
    expect(canAccessPath("department", "/budget/approvals")).toBe(false);
  });

  it("allows Procurement Manager to access dedicated procurement and additional budget request pages", () => {
    expect(canAccessPath("procurement", "/budget/procurement-requirements/new")).toBe(true);
    expect(canAccessPath("procurement", "/budget/procurement-requirements/edit/PBR-2026-0001")).toBe(true);
    expect(canAccessPath("procurement", "/budget/additional-requests/new")).toBe(true);

    // Procurement cannot access department requirement forms or finance manager approvals
    expect(canAccessPath("procurement", "/budget/department-requirements/new")).toBe(false);
    expect(canAccessPath("procurement", "/budget/approvals")).toBe(false);
  });

  it("allows Finance Executive, Finance Manager, and Admin full workflow route access", () => {
    for (const role of ["finance_executive", "finance", "admin"] as const) {
      expect(canAccessPath(role, "/budget/department-requirements/new"), role).toBe(true);
      expect(canAccessPath(role, "/budget/procurement-requirements/new"), role).toBe(true);
      expect(canAccessPath(role, "/budget/additional-requests/new"), role).toBe(true);
    }
  });
});

describe("CRM Manager navigation and access control", () => {
  it("lands CRM Manager on /crm and generates complete CRM navigation", () => {
    expect(getRoleHome("crm_manager")).toBe("/crm");
    expect(getRoleHome("CRM Manager")).toBe("/crm");

    const groups = getNavGroupsForRole("crm_manager");
    const primaryItems = groups[0]?.items ?? [];
    const itemLabels = primaryItems.map((i) => i.label);

    expect(itemLabels).toContain("Dashboard");
    expect(itemLabels).not.toContain("CRM Home");
    expect(itemLabels.filter((l) => l === "Dashboard")).toHaveLength(1);
    expect(itemLabels).toContain("Leads");
    expect(itemLabels).toContain("Opportunities");
    expect(itemLabels).toContain("Customers");
    expect(itemLabels).toContain("Sales Pipeline");
    expect(itemLabels).toContain("Campaigns");
    expect(itemLabels).toContain("Reports");
    expect(itemLabels).toContain("Setup");

    const setupItem = primaryItems.find((i) => i.label === "Setup");
    expect(setupItem?.children?.map((c) => c.label)).toEqual([
      "Territory",
      "Customer Group",
      "Contact",
      "Prospect",
      "Sales Person",
      "Sales Stage",
      "Lead Source",
    ]);
  });

  it("enforces strict access control for CRM Manager", () => {
    // Permitted routes
    expect(canAccessPath("crm_manager", "/crm")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/leads")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/opportunities")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/customers")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/pipeline")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/campaigns")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/reports")).toBe(true);
    expect(canAccessPath("crm_manager", "/crm/setup")).toBe(true);
    expect(canAccessPath("crm_manager", "/dashboard")).toBe(true);
    expect(canAccessPath("crm_manager", "/notifications")).toBe(true);
    expect(canAccessPath("crm_manager", "/support/help-desk")).toBe(true);
    expect(canAccessPath("crm_manager", "/account/profile")).toBe(true);

    // Denied internal modules
    expect(canAccessPath("crm_manager", "/admin")).toBe(false);
    expect(canAccessPath("crm_manager", "/admin/dashboard")).toBe(false);
    expect(canAccessPath("crm_manager", "/p2p/purchase-orders")).toBe(false);
    expect(canAccessPath("crm_manager", "/sourcing/rfq")).toBe(false);
    expect(canAccessPath("crm_manager", "/warehouse/dashboard")).toBe(false);
    expect(canAccessPath("crm_manager", "/contracts")).toBe(false);
    expect(canAccessPath("crm_manager", "/finance")).toBe(false);
  });

  it("allows Admin to access CRM module while blocking other non-CRM roles", () => {
    // Admin has access
    expect(canAccessPath("admin", "/crm")).toBe(true);
    expect(canAccessPath("admin", "/crm/leads")).toBe(true);

    // Other roles are blocked from /crm
    expect(canAccessPath("procurement", "/crm")).toBe(false);
    expect(canAccessPath("procurement_team", "/crm")).toBe(false);
    expect(canAccessPath("finance", "/crm")).toBe(false);
    expect(canAccessPath("warehouse", "/crm")).toBe(false);
    expect(canAccessPath("legal", "/crm")).toBe(false);
    expect(canAccessPath("department", "/crm")).toBe(false);
    expect(canAccessPath("engineer", "/crm")).toBe(false);
  });
});


=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
