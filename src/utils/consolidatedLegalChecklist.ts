import type {
  CheckpointItem,
  ChecklistStatus,
  CheckpointExceptionDetails,
  CheckpointClarificationDetails,
} from "../pages/legal/LegalReviewDetailPage";
import {
  ENFORCE_LEGAL_DOCUMENT_EXPIRY,
  REQUIRE_ALL_DOCS_VERIFIED_BEFORE_SIGN,
  LEGAL_CHECKPOINT_IDS,
  hasLegalSignature,
  type LegalEsignEnvelope,
} from "../types/legalEsign";

export { ENFORCE_LEGAL_DOCUMENT_EXPIRY, REQUIRE_ALL_DOCS_VERIFIED_BEFORE_SIGN };

export type ConsolidatedCheckpointId =
  | "contract_commercial"
  | "supplier_legal_docs"
  | "regulatory_compliance"
  | "risk_governance";

export interface ConsolidatedCheckpointConfig {
  id: ConsolidatedCheckpointId;
  number: number;
  name: string;
  shortTitle: string;
  description: string;
  subCheckpointIds: string[];
  scope: string[];
}

export const CONSOLIDATED_CHECKPOINT_DEFS: ConsolidatedCheckpointConfig[] = [
  {
    id: "contract_commercial",
    number: 1,
    name: "Contract & Commercial Terms",
    shortTitle: "Contract & Commercial",
    description: "Statutory covenants, payment terms, and supplier quotation stipulations",
    subCheckpointIds: ["rfq_terms", "sq_terms"],
    scope: [
      "RFQ Terms & Conditions (statutory covenants, payment milestones)",
      "Supplier Quotation Terms (delivery stipulations, commercial clauses)",
      "Payment Terms & Commercial Obligations",
    ],
  },
  {
    id: "supplier_legal_docs",
    number: 2,
    name: "Supplier Legal Documentation",
    shortTitle: "Legal Documentation",
    description: "Executed Master Agreement (MSA), Compliance Warranties, Liability Insurance, and NDAs",
    subCheckpointIds: ["supplier_docs", "nda_confidentiality"],
    scope: [
      "Supplier Legal Documentation (corporate standing, MSA verification)",
      "NDA / Confidentiality Requirements (data security covenants)",
      "Validity and Completeness of Signed Legal Instruments",
    ],
  },
  {
    id: "regulatory_compliance",
    number: 3,
    name: "Regulatory & Compliance",
    shortTitle: "Regulatory Integrity",
    description: "Statutory integrity covenants, anti-bribery declarations, and trade compliance",
    subCheckpointIds: ["compliance_declarations", "regulatory_requirements"],
    scope: [
      "Compliance Declarations (anti-bribery, ethics, AML)",
      "Regulatory Requirements (statutory trade compliance, environmental permits)",
      "Statutory Obligations and Applicable Integrity Standards",
    ],
  },
  {
    id: "risk_governance",
    number: 4,
    name: "Risk & Governance",
    shortTitle: "Risk & Governance",
    description: "Commercial deviations, legal exceptions, liability limits, and special contractual requirements",
    subCheckpointIds: ["commercial_exceptions", "contractual_requirements"],
    scope: [
      "Commercial / Legal Exceptions (liability limits, indemnification caps)",
      "Contractual Requirements (special clauses, governing law, jurisdiction)",
      "Contractual Risks & Governance Threshold Compliance",
    ],
  },
];

export interface ConsolidatedCheckpointItem {
  id: ConsolidatedCheckpointId;
  number: number;
  name: string;
  shortTitle: string;
  description: string;
  status: ChecklistStatus;
  remarks: string;
  reviewedBy?: string;
  reviewedAt?: string;
  subCheckpointIds: string[];
  scope: string[];
  exception?: CheckpointExceptionDetails;
  clarification?: CheckpointClarificationDetails;
}

/**
 * Derives the 4 consolidated checkpoints from the 8 original sub-checkpoints.
 * Preserves individual sub-check status and attributes.
 */
export function deriveConsolidatedCheckpoints(
  subCheckpoints: CheckpointItem[]
): ConsolidatedCheckpointItem[] {
  return CONSOLIDATED_CHECKPOINT_DEFS.map((def) => {
    const subItems = subCheckpoints.filter((item) =>
      def.subCheckpointIds.includes(item.id)
    );

    const exceptionItem = subItems.find(
      (i) => i.status === "Non-Compliant" || i.status === "Exception"
    );
    const clarifyItem = subItems.find(
      (i) => i.status === "Requires Clarification"
    );
    const allCompliant =
      subItems.length > 0 && subItems.every((i) => i.status === "Compliant");
    const allNA =
      subItems.length > 0 && subItems.every((i) => i.status === "Not Applicable");
    const allCompleted =
      subItems.length > 0 &&
      subItems.every((i) => i.status === "Compliant" || i.status === "Not Applicable");

    let status: ChecklistStatus = "Pending";
    if (exceptionItem) {
      status = exceptionItem.status;
    } else if (clarifyItem) {
      status = "Requires Clarification";
    } else if (allCompliant) {
      status = "Compliant";
    } else if (allNA) {
      status = "Not Applicable";
    } else if (allCompleted) {
      status = "Compliant";
    } else {
      status = "Pending";
    }

    const exception = exceptionItem?.exception;
    const clarification = clarifyItem?.clarification;
    const remarks = subItems
      .map((i) => i.remarks)
      .filter(Boolean)
      .join(" · ");
    const reviewedBy = subItems.find((i) => i.reviewedBy)?.reviewedBy;
    const reviewedAt = subItems.find((i) => i.reviewedAt)?.reviewedAt;

    return {
      id: def.id,
      number: def.number,
      name: def.name,
      shortTitle: def.shortTitle,
      description: def.description,
      status,
      remarks,
      reviewedBy,
      reviewedAt,
      subCheckpointIds: def.subCheckpointIds,
      scope: def.scope,
      exception,
      clarification,
    };
  });
}

/**
 * Synchronizes an update to a consolidated checkpoint down to its underlying sub-checkpoints.
 */
export function syncSubCheckpointsFromConsolidated(
  subCheckpoints: CheckpointItem[],
  consolidatedId: ConsolidatedCheckpointId,
  updates: Partial<ConsolidatedCheckpointItem>
): CheckpointItem[] {
  const def = CONSOLIDATED_CHECKPOINT_DEFS.find((d) => d.id === consolidatedId);
  if (!def) return subCheckpoints;

  return subCheckpoints.map((sub) => {
    if (!def.subCheckpointIds.includes(sub.id)) return sub;
    return {
      ...sub,
      status: updates.status !== undefined ? updates.status : sub.status,
      remarks: updates.remarks !== undefined ? updates.remarks : sub.remarks,
      reviewedBy: updates.reviewedBy !== undefined ? updates.reviewedBy : sub.reviewedBy,
      reviewedAt: updates.reviewedAt !== undefined ? updates.reviewedAt : sub.reviewedAt,
      exception: updates.exception !== undefined ? updates.exception : sub.exception,
      clarification: updates.clarification !== undefined ? updates.clarification : sub.clarification,
    };
  });
}

/**
 * Validates that all 8 sub-checkpoints are mapped without any omission.
 */
export function validateControlIntegrity(): boolean {
  const allSubIds = CONSOLIDATED_CHECKPOINT_DEFS.flatMap((c) => c.subCheckpointIds);
  if (allSubIds.length !== LEGAL_CHECKPOINT_IDS.length) return false;
  return LEGAL_CHECKPOINT_IDS.every((id) => allSubIds.includes(id));
}

/* -------------------------------------------------------------------------- */
/*  Document Verification & E-Signature Status Badges                          */
/* -------------------------------------------------------------------------- */

export type DocVerificationBadgeStatus =
  | "Pending Verification"
  | "Verified"
  | "Rejected"
  | "Expired";

export type DocEsignBadgeStatus =
  | "Not Started"
  | "Pending Signature"
  | "Partially Signed"
  | "Fully Signed"
  | "Signature Failed"
  | "Expired";

/**
 * Validates document or quote expiration, accounting for timezone differences
 * and date-only (YYYY-MM-DD) strings expiring at the end of the calendar day.
 * Returns false when ENFORCE_LEGAL_DOCUMENT_EXPIRY is false.
 */
export function isDocExpired(expDate?: string | null): boolean {
  if (!ENFORCE_LEGAL_DOCUMENT_EXPIRY) return false;
  if (!expDate) return false;
  const trimmed = String(expDate).trim();
  if (!trimmed) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const endOfDay = new Date(`${trimmed}T23:59:59.999`);
    return !isNaN(endOfDay.getTime()) && endOfDay.getTime() < Date.now();
  }
  const exp = new Date(trimmed);
  return !isNaN(exp.getTime()) && exp.getTime() < Date.now();
}

export function getDocVerificationBadgeStatus(
  isVerified: boolean,
  expiryDate?: string | null,
  isRejected?: boolean
): DocVerificationBadgeStatus {
  if (isRejected) return "Rejected";
  if (isDocExpired(expiryDate)) {
    return "Expired";
  }
  if (isVerified) return "Verified";
  return "Pending Verification";
}

export function getDocEsignBadgeStatus(
  envelope: LegalEsignEnvelope | null | undefined,
  isSigned: boolean,
  isVerified: boolean,
  isExpired?: boolean
): DocEsignBadgeStatus {
  if (envelope?.status === "rejected" || Boolean(envelope?.signatureRequest?.saveAttempt?.failedAt)) {
    return "Signature Failed";
  }
  if (isSigned || (envelope?.signatureRequest?.completedAt && hasLegalSignature(envelope))) {
    return "Fully Signed";
  }
  if (ENFORCE_LEGAL_DOCUMENT_EXPIRY && isExpired && !isSigned) {
    return "Expired";
  }
  if (envelope?.signatures && envelope.signatures.length > 0) {
    return "Partially Signed";
  }
  if (isVerified || envelope?.signatureRequest || envelope?.viewedAt) {
    return "Pending Signature";
  }
  return "Not Started";
}

export function isEsignStageComplete(
  attachedDocKeys: string[],
  verifiedDocKeys: string[],
  signedDocKeys: string[]
): boolean {
  if (attachedDocKeys.length === 0) return true;
  const allVerified = attachedDocKeys.every((k) => verifiedDocKeys.includes(k));
  const allSigned = attachedDocKeys.every((k) => signedDocKeys.includes(k));
  return allVerified && allSigned;
}

/* -------------------------------------------------------------------------- */
/*  Legal Review Stage & Workflow Validation                                  */
/*  Exact parity with backend `requireLegalStage(record)` in legalReviewCore  */
/* -------------------------------------------------------------------------- */

export interface RecordAwaitingLegalReviewResult {
  awaiting: boolean;
  reason?: string;
  statusCode?: 200 | 409;
  currentStage?: string;
  currentOwner?: string;
  reviewStatus?: string;
}

export const LEGAL_AWAITING_WORKFLOW_STATES = [
  "",
  "Pending Review",
  "Legal Review",
  "Ready for Signature",
  "Pending Signature",
];

export function isRecordAwaitingLegalReview(
  record: {
    name?: string;
    review_status?: string;
    workflow_state?: string;
    current_owner?: string;
  } | null | undefined
): RecordAwaitingLegalReviewResult {
  if (!record || !record.name) {
    return {
      awaiting: false,
      reason: "No active Legal Review record found.",
      statusCode: 409,
      currentStage: "",
      currentOwner: "",
      reviewStatus: "",
    };
  }

  const currentStage = record.workflow_state || "";
  const currentOwner = record.current_owner || "";
  const reviewStatus = record.review_status || "";

  // Exact parity with backend `requireLegalStage(record)` in api/legalReviewCore.ts
  if (record.review_status !== "Pending") {
    return {
      awaiting: false,
      reason: `This record is not awaiting Legal Review. Current review status is "${reviewStatus}" (Workflow State: "${currentStage || "—"}", Current Owner: "${currentOwner || "—"}").`,
      statusCode: 409,
      currentStage,
      currentOwner,
      reviewStatus,
    };
  }

  if (!LEGAL_AWAITING_WORKFLOW_STATES.includes(record.workflow_state || "")) {
    return {
      awaiting: false,
      reason: `This record is not awaiting Legal Review. Current workflow state is "${currentStage}" (Current Owner: "${currentOwner || "—"}").`,
      statusCode: 409,
      currentStage,
      currentOwner,
      reviewStatus,
    };
  }

  if (record.current_owner === "Procurement" || record.current_owner === "Procurement Team") {
    return {
      awaiting: false,
      reason: `This record is currently assigned to Procurement and is not awaiting Legal Review.`,
      statusCode: 409,
      currentStage,
      currentOwner,
      reviewStatus,
    };
  }

  return { awaiting: true, statusCode: 200, currentStage, currentOwner, reviewStatus };
}

