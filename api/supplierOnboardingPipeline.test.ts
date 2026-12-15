import { describe, expect, it } from "vitest";
import {
  ONBOARDING_APPROVAL_STAGES,
  STAGE_ORDER,
  STAGE_OWNER_ROLE,
  canRoleActOnStage,
  requestChanges,
  resolveCurrentInProgressStage,
  validateFinalStagePrerequisites,
  validateStageAction,
  verifyDocument,
} from "./supplierOnboardingCore";
import {
  getCurrentStage,
  getStageLabel,
  getStageOwnerLabel,
  getSupplierOnboardingBanner,
  isModuleUnlocked,
} from "../src/config/supplierOnboardingStages";
import { rolesForOnboardingAction } from "./rbacAuth";
import { canAccessPath, getNavGroupsForRole } from "../src/config/roles";

describe("Supplier Onboarding Multi-Stage Pipeline & Verification", () => {
  it("defines the 4 required enterprise approval stages in logical sequence", () => {
    expect(STAGE_ORDER).toEqual(["procurement", "legal", "finance", "final"]);
    expect(STAGE_OWNER_ROLE).toEqual({
      procurement: "procurement",
      legal: "legal",
      finance: "finance",
      final: "admin",
    });
    expect(ONBOARDING_APPROVAL_STAGES).toHaveLength(4);
    expect(ONBOARDING_APPROVAL_STAGES[0]).toMatchObject({ id: "procurement", role: "procurement" });
    expect(ONBOARDING_APPROVAL_STAGES[1]).toMatchObject({ id: "legal", role: "legal" });
    expect(ONBOARDING_APPROVAL_STAGES[2]).toMatchObject({ id: "finance", role: "finance" });
    expect(ONBOARDING_APPROVAL_STAGES[3]).toMatchObject({ id: "final", role: "admin" });
  });

  it("enforces stage-owner RBAC, 404/409/403/400 status codes, and Admin override", () => {
    // 404 when onboarding missing
    expect(() =>
      validateStageAction({ doc: null, stageKey: "procurement", actorRole: "procurement" }),
    ).toThrowError(expect.objectContaining({ status: 404 }));

    // 409 when no IN_PROGRESS stage (already Approved)
    expect(() =>
      validateStageAction({
        doc: { name: "SOB-1", status: "Approved", approval_stage: "final" },
        stageKey: "final",
        actorRole: "admin",
      }),
    ).toThrowError(expect.objectContaining({ status: 409 }));

    const legalDoc = {
      name: "SOB-2026-00181",
      status: "Under Review",
      approval_stage: "legal",
      approvals: [
        { stage: "procurement", status: "Approved" },
        { stage: "legal", status: "Pending" },
        { stage: "finance", status: "Pending" },
        { stage: "final", status: "Pending" },
      ],
    };

    expect(
      resolveCurrentInProgressStage(legalDoc.approvals, legalDoc.approval_stage, legalDoc.status),
    ).toBe("legal");

    // 409 when stageKey does not match current IN_PROGRESS stage
    expect(() =>
      validateStageAction({ doc: legalDoc, stageKey: "finance", actorRole: "finance" }),
    ).toThrowError(expect.objectContaining({ status: 409 }));

    // 403 when Procurement calls Legal stage approve directly
    expect(() =>
      validateStageAction({ doc: legalDoc, stageKey: "legal", actorRole: "procurement" }),
    ).toThrowError(expect.objectContaining({ status: 403 }));

    // 400 when Legal rejects without remarks
    expect(() =>
      validateStageAction({
        doc: legalDoc,
        stageKey: "legal",
        actorRole: "legal",
        requireRemarks: true,
        remarks: "   ",
      }),
    ).toThrowError(expect.objectContaining({ status: 400 }));

    // Legal succeeds on legal stage, and Admin can act on any stage
    expect(
      validateStageAction({ doc: legalDoc, stageKey: "legal", actorRole: "legal" }),
    ).toBe("legal");
    expect(
      validateStageAction({ doc: legalDoc, stageKey: "legal", actorRole: "admin" }),
    ).toBe("legal");

    // Stage ownership matrix
    expect(canRoleActOnStage("legal", "legal")).toBe(true);
    expect(canRoleActOnStage("legal", "finance")).toBe(false);
    expect(canRoleActOnStage("finance", "finance")).toBe(true);
    expect(canRoleActOnStage("procurement", "final")).toBe(false);
    expect(canRoleActOnStage("admin", "final")).toBe(true);
  });

  it("grants sidebar, route, and backend review access to Procurement, Legal, Finance, and Admin", () => {
    for (const role of ["procurement", "legal", "finance", "admin"] as const) {
      expect(canAccessPath(role, "/suppliers/onboarding")).toBe(true);
      expect(canAccessPath(role, "/suppliers/onboarding/SOB-2026-00181")).toBe(true);
      const items = getNavGroupsForRole(role).flatMap((s) => s.items);
      expect(items.some((i) => i.to === "/suppliers/onboarding")).toBe(true);
      expect(rolesForOnboardingAction("list")).toContain(role);
      expect(rolesForOnboardingAction("stage-approve")).toContain(role);
      expect(rolesForOnboardingAction("stage-reject")).toContain(role);
    }

    // Legal and Finance cannot access create route or create action
    expect(canAccessPath("legal", "/suppliers/onboarding/new")).toBe(false);
    expect(canAccessPath("finance", "/suppliers/onboarding/new")).toBe(false);
    expect(rolesForOnboardingAction("create")).toEqual(["admin", "procurement"]);
  });

  it("validates mandatory fields for document verification", async () => {
    await expect(
      verifyDocument({
        name: "",
        status: "Verified",
      }),
    ).rejects.toThrow("Onboarding name is required.");

    await expect(
      verifyDocument({
        name: "SO-TEST-001",
        status: "Verified",
      }),
    ).rejects.toThrow("file_url or document_type is required.");
  });

  it("enforces stages 1-3 approved before final activation and mandatory remarks on Admin override / Request Changes", async () => {
    const incompleteApprovals = [
      { stage: "procurement", status: "Approved" },
      { stage: "legal", status: "Approved" },
      { stage: "finance", status: "Pending" },
      { stage: "final", status: "Pending" },
    ];

    expect(() =>
      validateFinalStagePrerequisites({
        approvals: incompleteApprovals,
        actorRole: "admin",
        override: false,
      }),
    ).toThrowError(expect.objectContaining({ status: 409 }));

    expect(() =>
      validateFinalStagePrerequisites({
        approvals: incompleteApprovals,
        actorRole: "admin",
        override: true,
        comments: "   ",
      }),
    ).toThrowError(expect.objectContaining({ status: 400 }));

    expect(() =>
      validateFinalStagePrerequisites({
        approvals: incompleteApprovals,
        actorRole: "admin",
        override: true,
        comments: "Urgent executive approval",
      }),
    ).not.toThrow();

    expect(() =>
      validateFinalStagePrerequisites({
        approvals: [
          { stage: "procurement", status: "Approved" },
          { stage: "legal", status: "Approved" },
          { stage: "finance", status: "Approved" },
          { stage: "final", status: "Pending" },
        ],
        actorRole: "admin",
      }),
    ).not.toThrow();

    await expect(
      requestChanges({
        name: "SOB-2026-00181",
        stage: "legal",
        sections: ["compliance"],
        comments: "",
        actorRole: "legal",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("derives getCurrentStage() from stages/approvals even when top-level approval_stage lags", () => {
    const staleRecord = {
      name: "SOB-2026-00181",
      status: "In Progress",
      approval_stage: "procurement",
      approvals: [
        { stage: "procurement", status: "Approved" },
        { stage: "legal", status: "IN_PROGRESS" },
        { stage: "finance", status: "Pending" },
        { stage: "final", status: "Pending" },
      ],
    };
    const stage = getCurrentStage(staleRecord);
    expect(stage).toBe("legal");
    expect(getStageLabel(stage!)).toBe("Legal Review");
    expect(getStageOwnerLabel(stage!)).toBe("Legal Manager");
  });

  it("keeps supplier modules locked until Approved and renders stage-aware supplier banner", () => {
    const legalStageRecord = {
      status: "Under Review",
      approvals: [
        { stage: "procurement", status: "Approved" },
        { stage: "legal", status: "Pending" },
        { stage: "finance", status: "Pending" },
        { stage: "final", status: "Pending" },
      ],
    };
    expect(isModuleUnlocked(legalStageRecord)).toBe(false);
    expect(getSupplierOnboardingBanner(legalStageRecord)).toBe("Under Legal review");

    expect(
      getSupplierOnboardingBanner({
        status: "Under Review",
        approvals: [
          { stage: "procurement", status: "Approved" },
          { stage: "legal", status: "Approved" },
          { stage: "finance", status: "Pending" },
          { stage: "final", status: "Pending" },
        ],
      }),
    ).toBe("Under Finance verification");

    expect(
      getSupplierOnboardingBanner({
        status: "Under Review",
        approvals: [
          { stage: "procurement", status: "Approved" },
          { stage: "legal", status: "Approved" },
          { stage: "finance", status: "Approved" },
          { stage: "final", status: "Pending" },
        ],
      }),
    ).toBe("Awaiting final approval");

    expect(getSupplierOnboardingBanner({ status: "Rejected" })).toContain("rejected");
    expect(getSupplierOnboardingBanner({ status: "Changes Requested" })).toContain(
      "Changes requested",
    );
    expect(isModuleUnlocked({ status: "Approved" })).toBe(true);
  });
});
