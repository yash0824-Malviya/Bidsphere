/**
 * Single source of truth for the 4-stage Supplier Onboarding approval pipeline.
 * Shared by backend (`api/supplierOnboardingCore.ts`) and frontend (`SupplierOnboardingDetailPage`, widgets).
 */

export const STAGE_ORDER = ["procurement", "legal", "finance", "final"] as const;
export type OnboardingStageKey = (typeof STAGE_ORDER)[number];

export const STAGE_OWNER_ROLE: Record<OnboardingStageKey, "procurement" | "legal" | "finance" | "admin"> = {
  procurement: "procurement",
  legal: "legal",
  finance: "finance",
  final: "admin",
};

export interface OnboardingStageDefinition {
  id: OnboardingStageKey;
  order: number;
  label: string;
  ownerRole: "procurement" | "legal" | "finance" | "admin";
  ownerLabel: string;
  desc: string;
}

export const ONBOARDING_STAGE_DEFINITIONS: readonly OnboardingStageDefinition[] = [
  {
    id: "procurement",
    order: 1,
    label: "Procurement Review",
    ownerRole: "procurement",
    ownerLabel: "Procurement Manager",
    desc: "Commercial & operational review",
  },
  {
    id: "legal",
    order: 2,
    label: "Legal Review",
    ownerRole: "legal",
    ownerLabel: "Legal Manager",
    desc: "Terms, NDA & compliance check",
  },
  {
    id: "finance",
    order: 3,
    label: "Finance Verification",
    ownerRole: "finance",
    ownerLabel: "Finance Manager",
    desc: "Tax ID & banking validation",
  },
  {
    id: "final",
    order: 4,
    label: "Final Approval & Activation",
    ownerRole: "admin",
    ownerLabel: "Admin",
    desc: "Master activation & ERP creation",
  },
] as const;

export function isValidOnboardingStageKey(value: string): value is OnboardingStageKey {
  return (STAGE_ORDER as readonly string[]).includes(value);
}

export function canRoleActOnStage(
  role: string | undefined,
  stageKey: OnboardingStageKey,
): boolean {
  const norm = String(role ?? "").trim().toLowerCase();
  if (!norm) return false;
  if (norm === "admin") return true;
  return STAGE_OWNER_ROLE[stageKey] === norm;
}

export function getStageLabel(stageKey: string): string {
  const def = ONBOARDING_STAGE_DEFINITIONS.find((s) => s.id === stageKey);
  return def ? def.label : stageKey;
}

export function getStageOwnerLabel(stageKey: string): string {
  const def = ONBOARDING_STAGE_DEFINITIONS.find((s) => s.id === stageKey);
  return def ? def.ownerLabel : stageKey;
}

/**
 * Single source of truth for Supplier Portal module unlocking.
 * Modules unlock ONLY when onboarding status is "Approved" (stage 4 complete, supplier activated)
 * or for legacy PIN-authenticated accounts.
 */
export function isModuleUnlocked(
  onboarding: {
    status?: string | null;
    displayStatus?: string | null;
    authMode?: string | null;
  } | null | undefined,
): boolean {
  if (!onboarding) return false;
  if (onboarding.authMode === "pin") return true;
  const status = String(onboarding.status ?? onboarding.displayStatus ?? "").trim();
  return status === "Approved";
}

export function getSupplierOnboardingBanner(
  record: {
    status?: string | null;
    currentStage?: string | null;
    approval_stage?: string | null;
    approvals?: Array<{ stage?: string; status?: string }>;
    stages?: Array<{ stage?: string; key?: string; status?: string }>;
  } | null | undefined,
): string {
  const status = String(record?.status ?? "").trim();
  if (status === "Rejected") {
    return "Your onboarding application was rejected. Please contact Procurement for details.";
  }
  if (status === "Changes Requested") {
    return "Changes requested. Please update the highlighted sections and resubmit.";
  }
  if (status === "Approved") {
    return "Onboarding approved and account activated.";
  }
  const stage = getCurrentStage(record);
  switch (stage) {
    case "legal":
      return "Under Legal review";
    case "finance":
      return "Under Finance verification";
    case "final":
      return "Awaiting final approval";
    case "procurement":
    default:
      return "Under Procurement review";
  }
}

const NON_REVIEW_STATUSES = new Set([
  "Approved",
  "Rejected",
  "Changes Requested",
  "Draft",
  "Link Generated",
  "Expired",
]);

/**
 * Single source of truth for deriving the active IN_PROGRESS stage from a record.
 * Works with both `approvals[]` (ERPNext) and `stages[]` shapes.
 */
export function getCurrentStage(record: {
  status?: string;
  currentStage?: string | null;
  approval_stage?: string | null;
  approvals?: Array<{ stage?: string; status?: string }>;
  stages?: Array<{ stage?: string; key?: string; status?: string }>;
} | null | undefined): OnboardingStageKey | null {
  if (!record) return null;
  const docStatus = String(record.status ?? "").trim();
  if (docStatus && NON_REVIEW_STATUSES.has(docStatus)) {
    return null;
  }

  const rows = (record.approvals ?? record.stages ?? []).map((r) => ({
    stage: String((r as { stage?: string; key?: string }).stage ?? (r as { key?: string }).key ?? ""),
    status: String(r.status ?? ""),
  }));

  if (rows.some((r) => r.status === "Rejected")) return null;

  const explicit = rows.find(
    (r) =>
      (r.status === "In Progress" || r.status === "IN_PROGRESS") &&
      isValidOnboardingStageKey(r.stage),
  );
  if (explicit && isValidOnboardingStageKey(explicit.stage)) {
    return explicit.stage;
  }

  if (rows.length > 0) {
    for (const key of STAGE_ORDER) {
      const row = rows.find((r) => r.stage === key);
      if (!row || row.status === "Pending" || row.status === "PENDING") {
        return key;
      }
    }
    // All 4 stages approved → no stage in progress
    return null;
  }

  const fallback = String(record.currentStage || record.approval_stage || "").trim();
  if (fallback && isValidOnboardingStageKey(fallback)) {
    return fallback;
  }
  return "procurement";
}

export function resolveCurrentInProgressStage(
  approvals: Array<{ stage?: string; status?: string }> | undefined,
  fallbackStage?: string,
  docStatus?: string,
): OnboardingStageKey | null {
  return getCurrentStage({
    status: docStatus,
    approval_stage: fallbackStage,
    approvals,
  });
}
