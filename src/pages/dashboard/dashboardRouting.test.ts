import { describe, expect, it } from "vitest";
import { getRoleHome, normalizeAppRole, canAccessPath, type AppRole } from "../../config/roles";
import { restoreAuthenticatedUserProfile, type AuthUserProfile } from "../../api/auth";

describe("BIDSPHERE — Role-Based Routing & Admin Dashboard Access Control", () => {
  it("Requirement 6.1: Admin opens /admin/dashboard -> allowed", () => {
    const adminRole = normalizeAppRole("admin");
    expect(adminRole).toBe("admin");
    expect(canAccessPath("admin", "/admin/dashboard")).toBe(true);
    expect(getRoleHome("admin")).toBe("/admin/dashboard");
  });

  it("Requirement 6.2: Procurement Manager opens / -> lands on /dashboard (Procurement Overview)", () => {
    const role = normalizeAppRole("procurement");
    expect(role).toBe("procurement");
    expect(getRoleHome("procurement")).toBe("/dashboard");
    expect(canAccessPath("procurement", "/dashboard")).toBe(true);
  });

  it("Requirement 6.3: Department User opens / -> lands on /dashboard (Department Dashboard)", () => {
    const role = normalizeAppRole("department");
    expect(role).toBe("department");
    expect(getRoleHome("department")).toBe("/dashboard");
    expect(canAccessPath("department", "/dashboard")).toBe(true);
  });

  it("Requirement 6.4: Finance Executive opens / -> lands on /dashboard (Finance Executive Dashboard)", () => {
    const role = normalizeAppRole("finance_executive");
    expect(role).toBe("finance_executive");
    expect(getRoleHome("finance_executive")).toBe("/dashboard");
    expect(canAccessPath("finance_executive", "/dashboard")).toBe(true);
  });

  it("Requirement 6.5: Finance Manager opens / -> lands on /dashboard (Finance Manager Dashboard)", () => {
    const role = normalizeAppRole("finance");
    expect(role).toBe("finance");
    expect(getRoleHome("finance")).toBe("/dashboard");
    expect(canAccessPath("finance", "/dashboard")).toBe(true);
  });

  it("Requirement 6.6: Warehouse User opens / -> lands on /dashboard (Warehouse Dashboard)", () => {
    const role = normalizeAppRole("warehouse");
    expect(role).toBe("warehouse");
    expect(getRoleHome("warehouse")).toBe("/dashboard");
    expect(canAccessPath("warehouse", "/dashboard")).toBe(true);
  });

  it("Requirement 6.7: Procurement Manager manually visits /admin/dashboard -> denied", () => {
    expect(canAccessPath("procurement", "/admin/dashboard")).toBe(false);
    expect(canAccessPath("procurement", "/admin")).toBe(false);
    expect(canAccessPath("procurement", "/admin/users")).toBe(false);
    expect(canAccessPath("procurement", "/admin/settings")).toBe(false);
  });

  it("Requirement 6.8: Unauthorized users visiting other protected routes -> strictly denied", () => {
    // Procurement cannot access warehouse portal routes
    expect(canAccessPath("procurement", "/warehouse")).toBe(false);
    expect(canAccessPath("procurement", "/warehouse/dashboard")).toBe(false);

    // Department User cannot access admin routes
    expect(canAccessPath("department", "/admin/dashboard")).toBe(false);

    // Finance cannot access admin routes
    expect(canAccessPath("finance", "/admin/dashboard")).toBe(false);

    // Warehouse cannot access admin routes
    expect(canAccessPath("warehouse", "/admin/dashboard")).toBe(false);
  });

  it("Requirement 6.9: Fresh login and page refresh / session restore normalizes roles cleanly", () => {
    const rawSessions: Array<{ input: AuthUserProfile; expectedRole: AppRole }> = [
      {
        input: { name: "admin@netlink.com", email: "admin@netlink.com", full_name: "Admin", role: "admin" as AppRole },
        expectedRole: "admin",
      },
      {
        input: { name: "admin@netlink.com", email: "admin@netlink.com", full_name: "Admin", role: "System Manager" as unknown as AppRole },
        expectedRole: "admin",
      },
      {
        input: { name: "procurement@netlink.com", email: "procurement@netlink.com", full_name: "Procurement", role: "Purchase Manager" as unknown as AppRole },
        expectedRole: "procurement",
      },
      {
        input: { name: "department@netlink.com", email: "department@netlink.com", full_name: "Department", role: "Department User" as unknown as AppRole },
        expectedRole: "department",
      },
      {
        input: { name: "finance@netlink.com", email: "finance@netlink.com", full_name: "Finance", role: "Accounts Manager" as unknown as AppRole },
        expectedRole: "finance",
      },
      {
        input: { name: "warehouse@netlink.com", email: "warehouse@netlink.com", full_name: "Warehouse", role: "Stock Manager" as unknown as AppRole },
        expectedRole: "warehouse",
      },
    ];

    for (const { input, expectedRole } of rawSessions) {
      const restored = restoreAuthenticatedUserProfile(input);
      expect(restored.role, `${input.role} -> ${expectedRole}`).toBe(expectedRole);
      expect(getRoleHome(restored.role)).toBe(expectedRole === "admin" ? "/admin/dashboard" : "/dashboard");
    }
  });

  it("Requirement 6.10: Direct URL navigation respects role authorization", () => {
    // Admin can access all internal routes directly
    expect(canAccessPath("admin", "/admin/dashboard")).toBe(true);
    expect(canAccessPath("admin", "/dashboard")).toBe(true);
    expect(canAccessPath("admin", "/warehouse/dashboard")).toBe(true);
    expect(canAccessPath("admin", "/sourcing/rfq")).toBe(true);
    expect(canAccessPath("admin", "/budget")).toBe(true);

    // Non-admins attempting direct navigation to /admin/dashboard are denied
    const nonAdminRoles: AppRole[] = [
      "procurement",
      "procurement_team",
      "department",
      "department_head",
      "finance",
      "finance_executive",
      "warehouse",
      "legal",
      "crm_manager",
      "manufacturing",
      "engineer",
      "engineering",
    ];

    for (const r of nonAdminRoles) {
      expect(canAccessPath(r, "/admin/dashboard"), `Direct navigation for ${r}`).toBe(false);
    }
  });

  it("CRITICAL: legal@netlink.com and crm@netlink.com maintain strict role isolation and NEVER resolve to Admin", () => {
    // legal@netlink.com restore profile
    const legalSession = restoreAuthenticatedUserProfile({
      name: "legal@netlink.com",
      email: "legal@netlink.com",
      full_name: "Legal Manager",
      role: "legal",
      erpnext_roles: ["Legal Reviewer", "Legal User"],
    });
    expect(legalSession.role).toBe("legal");
    expect(legalSession.full_name).toBe("Legal Manager");
    expect(getRoleHome(legalSession.role)).toBe("/dashboard");
    expect(canAccessPath(legalSession.role, "/admin/dashboard")).toBe(false);

    // crm@netlink.com restore profile
    const crmSession = restoreAuthenticatedUserProfile({
      name: "crm@netlink.com",
      email: "crm@netlink.com",
      full_name: "CRM Manager",
      role: "crm_manager",
      erpnext_roles: ["Sales Manager", "Sales User"],
    });
    expect(crmSession.role).toBe("crm_manager");
    expect(crmSession.full_name).toBe("CRM Manager");
    expect(getRoleHome(crmSession.role)).toBe("/crm");
    expect(canAccessPath(crmSession.role, "/admin/dashboard")).toBe(false);
  });
});

