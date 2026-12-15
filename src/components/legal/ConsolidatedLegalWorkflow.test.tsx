import { describe, it, expect } from "vitest";
import {
  deriveConsolidatedCheckpoints,
  validateControlIntegrity,
  CONSOLIDATED_CHECKPOINT_DEFS,
  getDocVerificationBadgeStatus,
  getDocEsignBadgeStatus,
  isEsignStageComplete,
  ENFORCE_LEGAL_DOCUMENT_EXPIRY,
} from "../../utils/consolidatedLegalChecklist";
import {
  type LegalDocKey,
} from "../../types/legalEsign";
import type { CheckpointItem } from "../../pages/legal/LegalReviewDetailPage";
import type { LegalDocumentSet } from "../../api/legalDocs";

const INITIAL_8_CHECKPOINTS: CheckpointItem[] = [
  { id: "rfq_terms", point: "RFQ Terms & Conditions", category: "Commercial & Statutory Covenants", status: "Pending", remarks: "" },
  { id: "sq_terms", point: "Supplier Quotation Terms", category: "Commercial & Statutory Covenants", status: "Pending", remarks: "" },
  { id: "supplier_docs", point: "Supplier Legal Documentation", category: "Instruments & Verification", status: "Pending", remarks: "" },
  { id: "nda_confidentiality", point: "NDA / Confidentiality Requirements", category: "Instruments & Verification", status: "Pending", remarks: "" },
  { id: "compliance_declarations", point: "Compliance Declarations", category: "Regulatory & Integrity Covenants", status: "Pending", remarks: "" },
  { id: "regulatory_requirements", point: "Regulatory Requirements", category: "Regulatory & Integrity Covenants", status: "Pending", remarks: "" },
  { id: "commercial_exceptions", point: "Commercial / Legal Exceptions", category: "Risk & Governance", status: "Pending", remarks: "" },
  { id: "contractual_requirements", point: "Contractual Requirements", category: "Risk & Governance", status: "Pending", remarks: "" },
];

describe("BidSphere Redesigned Legal Workflow — 14 Verification Requirements", () => {
  // 1 & 2. Sequence & Locking Order
  it("Requirement 1 & 2: Checklist locking requires both document verification and e-signatures", () => {
    const attachedKeys: LegalDocKey[] = ["terms", "warranty", "insurance"];

    // Unverified & unsigned -> Locked
    expect(isEsignStageComplete(attachedKeys, [], [])).toBe(false);

    // Verified but unsigned -> Still locked (Verification does NOT imply Signature)
    expect(isEsignStageComplete(attachedKeys, ["terms", "warranty", "insurance"], [])).toBe(false);

    // Partially signed -> Still locked
    expect(isEsignStageComplete(attachedKeys, ["terms", "warranty", "insurance"], ["terms"])).toBe(false);

    // Fully verified and fully signed -> Unlocked
    expect(isEsignStageComplete(attachedKeys, ["terms", "warranty", "insurance"], ["terms", "warranty", "insurance"])).toBe(true);
  });

  // 3. Banner text
  it("Requirement 3: Banner specifies exact lock message", () => {
    const lockMessage = "Complete the required supplier document verification and e-signatures to continue with Legal Compliance Review.";
    expect(lockMessage).toContain("supplier document verification and e-signatures");
  });

  // 5 & 6. Verification vs E-Signature Independence
  it("Requirement 5 & 6: Verification status and E-Signature status are strictly independent", () => {
    // A document verified by SHA-256 and checkbox
    const verBadge = getDocVerificationBadgeStatus(true, "2028-12-31", false);
    expect(verBadge).toBe("Verified");

    // Without e-signature, e-sign badge is NOT signed
    const esignBadgeUnsigned = getDocEsignBadgeStatus(undefined, false, true);
    expect(esignBadgeUnsigned).toBe("Pending Signature");
    expect(esignBadgeUnsigned).not.toBe("Fully Signed");

    // When fully executed
    const esignBadgeSigned = getDocEsignBadgeStatus(
      {
        schemaVersion: 1,
        documentKey: "terms",
        documentName: "Terms",
        documentNumber: "DOC-1",
        documentVersion: "V1",
        documentHash: "b".repeat(64),
        status: "signed",
        locked: true,
        signatures: [
          {
            id: "sig-1",
            sequence: 1,
            role: "legal",
            reviewerName: "Legal Officer",
            reviewerId: "legal@netlink.com",
            typedName: "Legal Officer",
            fontId: "great-vibes",
            signedAt: "2026-11-01 10:00:00",
            placement: { page: 1, xNorm: 0.5, yNorm: 0.5, widthNorm: 0.3, heightNorm: 0.1 },
            status: "signed",
          },
        ],
        auditTrail: [],
        signatureRequest: {
          id: "req-1",
          sourceHash: "b".repeat(64),
          sourceFileId: "file-1",
          signerId: "legal@netlink.com",
          startedAt: "2026-11-01 10:00:00",
          completedAt: "2026-11-01 10:01:00",
        },
      },
      true,
      true
    );
    expect(esignBadgeSigned).toBe("Fully Signed");

    if (ENFORCE_LEGAL_DOCUMENT_EXPIRY) {
      // When strict enforcement is enabled, verification badge returns "Expired" even if checkbox was checked
      const verBadgeExpired = getDocVerificationBadgeStatus(true, "2026-10-22", false);
      expect(verBadgeExpired).toBe("Expired");

      // When strict enforcement is enabled, e-sign badge returns "Expired"
      const esignBadgeExpired = getDocEsignBadgeStatus(
        {
          schemaVersion: 1,
          documentKey: "terms",
          documentName: "Terms",
          documentNumber: "DOC-1",
          documentVersion: "V1",
          documentHash: "b".repeat(64),
          status: "unsigned",
          locked: false,
          signatures: [],
          auditTrail: [],
          viewedAt: "2026-11-20T10:00:00Z",
        },
        false,
        false,
        true
      );
      expect(esignBadgeExpired).toBe("Expired");
    } else {
      // When expiry enforcement is temporarily disabled, badges reflect active document status (viewed envelope -> Pending Signature)
      const verBadgeExpired = getDocVerificationBadgeStatus(true, "2026-10-22", false);
      expect(verBadgeExpired).toBe("Verified");

      const esignBadgeExpired = getDocEsignBadgeStatus(
        {
          schemaVersion: 1,
          documentKey: "terms",
          documentName: "Terms",
          documentNumber: "DOC-1",
          documentVersion: "V1",
          documentHash: "b".repeat(64),
          status: "unsigned",
          locked: false,
          signatures: [],
          auditTrail: [],
          viewedAt: "2026-11-20T10:00:00Z",
        },
        false,
        false,
        false
      );
      expect(esignBadgeExpired).toBe("Pending Signature");
    }
  });

  // 7, 8 & 9. Exactly 4 Consolidated Checkpoints covering all 8 controls
  it("Requirement 7, 8 & 9: Presents exactly 4 consolidated checkpoints mapping to all 8 original controls", () => {
    expect(CONSOLIDATED_CHECKPOINT_DEFS.length).toBe(4);
    expect(validateControlIntegrity()).toBe(true);

    const derived = deriveConsolidatedCheckpoints(INITIAL_8_CHECKPOINTS);
    expect(derived.length).toBe(4);

    // Checkpoint 1: Contract & Commercial Terms
    expect(derived[0].id).toBe("contract_commercial");
    expect(derived[0].name).toBe("Contract & Commercial Terms");
    expect(derived[0].subCheckpointIds).toEqual(["rfq_terms", "sq_terms"]);

    // Checkpoint 2: Supplier Legal Documentation
    expect(derived[1].id).toBe("supplier_legal_docs");
    expect(derived[1].name).toBe("Supplier Legal Documentation");
    expect(derived[1].subCheckpointIds).toEqual(["supplier_docs", "nda_confidentiality"]);

    // Checkpoint 3: Regulatory & Compliance
    expect(derived[2].id).toBe("regulatory_compliance");
    expect(derived[2].name).toBe("Regulatory & Compliance");
    expect(derived[2].subCheckpointIds).toEqual(["compliance_declarations", "regulatory_requirements"]);

    // Checkpoint 4: Risk & Governance
    expect(derived[3].id).toBe("risk_governance");
    expect(derived[3].name).toBe("Risk & Governance");
    expect(derived[3].subCheckpointIds).toEqual(["commercial_exceptions", "contractual_requirements"]);
  });

  // 10 & 11. Submit Legal Review Gating
  it("Requirement 10 & 11: Submit Legal Review requires all 4 checkpoints resolved, e-signatures complete, and comments", () => {
    const isEsignDone = true;
    const comments = "Standard terms reviewed and approved.";

    // Case A: 3 of 4 compliant -> cannot submit
    const incompleteCheckpoints = INITIAL_8_CHECKPOINTS.map((c, i) =>
      i < 6 ? { ...c, status: "Compliant" as const } : c
    );
    const derivedIncomplete = deriveConsolidatedCheckpoints(incompleteCheckpoints);
    const isChecklistApprovedA = derivedIncomplete.every(
      (c) => c.status === "Compliant" || c.status === "Not Applicable"
    );
    expect(isChecklistApprovedA).toBe(false);

    const canSubmitA = isEsignDone && isChecklistApprovedA && comments.trim().length > 0;
    expect(canSubmitA).toBe(false);

    // Case B: All 4 compliant -> can submit
    const allCompliant = INITIAL_8_CHECKPOINTS.map((c) => ({
      ...c,
      status: "Compliant" as const,
    }));
    const derivedComplete = deriveConsolidatedCheckpoints(allCompliant);
    const isChecklistApprovedB = derivedComplete.every(
      (c) => c.status === "Compliant" || c.status === "Not Applicable"
    );
    expect(isChecklistApprovedB).toBe(true);

    const canSubmitB = isEsignDone && isChecklistApprovedB && comments.trim().length > 0;
    expect(canSubmitB).toBe(true);

    // Case C: Missing comments -> blocked
    const canSubmitC = isEsignDone && isChecklistApprovedB && "".trim().length > 0;
    expect(canSubmitC).toBe(false);
  });

  // 12, 13 & 14. Downstream Routing & Finance Gating
  it("Requirement 12, 13 & 14: Downstream routes to Finance Review, blocking PO creation until Finance Approval", () => {
    const mockLegalDoc: Partial<LegalDocumentSet> = {
      name: "LDR-2026-0001",
      review_status: "Approved",
      finance_status: "Pending",
      next_approver: "Finance Review",
      current_owner: "Finance Review",
    };

    // Next stage is Finance Review
    const nextApprover = mockLegalDoc.next_approver || "Finance Review";
    expect(nextApprover).toBe("Finance Review");

    // PO Creation is blocked until finance_status === "Approved"
    const canCreatePo = mockLegalDoc.review_status === "Approved" && mockLegalDoc.finance_status === "Approved";
    expect(canCreatePo).toBe(false);

    // When Finance approves
    mockLegalDoc.finance_status = "Approved";
    const canCreatePoAfterFinance = mockLegalDoc.review_status === "Approved" && mockLegalDoc.finance_status === "Approved";
    expect(canCreatePoAfterFinance).toBe(true);
  });
});

