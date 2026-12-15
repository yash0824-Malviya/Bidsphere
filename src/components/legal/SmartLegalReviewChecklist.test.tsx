import { renderToString } from "react-dom/server";
import { describe, it, expect, vi } from "vitest";

import SmartLegalReviewChecklist from "./SmartLegalReviewChecklist";
import { LEGAL_CHECKPOINT_IDS } from "../../types/legalEsign";
import type { CheckpointItem } from "../../pages/legal/LegalReviewDetailPage";
import type { LegalDocumentSet } from "../../api/legalDocs";
import {
  deriveConsolidatedCheckpoints,
  validateControlIntegrity,
  CONSOLIDATED_CHECKPOINT_DEFS,
  getDocVerificationBadgeStatus,
  getDocEsignBadgeStatus,
  isEsignStageComplete,
} from "../../utils/consolidatedLegalChecklist";

const MOCK_CHECKPOINTS: CheckpointItem[] = [
  {
    id: "rfq_terms",
    point: "RFQ Terms & Conditions",
    category: "Commercial & Statutory Covenants",
    status: "Pending",
    remarks: "",
  },
  {
    id: "sq_terms",
    point: "Supplier Quotation Terms",
    category: "Commercial & Statutory Covenants",
    status: "Pending",
    remarks: "",
  },
  {
    id: "supplier_docs",
    point: "Supplier Legal Documentation",
    category: "Instruments & Verification",
    status: "Pending",
    remarks: "",
  },
  {
    id: "nda_confidentiality",
    point: "NDA / Confidentiality Requirements",
    category: "Instruments & Verification",
    status: "Pending",
    remarks: "",
  },
  {
    id: "compliance_declarations",
    point: "Compliance Declarations",
    category: "Regulatory & Integrity Covenants",
    status: "Pending",
    remarks: "",
  },
  {
    id: "regulatory_requirements",
    point: "Regulatory Requirements",
    category: "Regulatory & Integrity Covenants",
    status: "Pending",
    remarks: "",
  },
  {
    id: "commercial_exceptions",
    point: "Commercial / Legal Exceptions",
    category: "Risk & Governance",
    status: "Pending",
    remarks: "",
  },
  {
    id: "contractual_requirements",
    point: "Contractual Requirements",
    category: "Risk & Governance",
    status: "Pending",
    remarks: "",
  },
];

const MOCK_LEGAL_DOCS: LegalDocumentSet = {
  name: "LDR-2026-0001",
  rfq_name: "PUR-RFQ-2026-00135",
  sq_name: "SQ-2026-001",
  supplier: "Acme Industrial Supplies",
  review_status: "Pending",
  finance_status: "Pending",
  terms_file_url: "/files/master-terms.pdf",
  warranty_file_url: "/files/warranty.pdf",
  insurance_file_url: "",
  valid_till: "2027-12-31",
  workflow_state: "Legal Review",
  current_owner: "Legal",
  modified: "2026-11-01 10:00:00",
};

describe("SmartLegalReviewChecklist Architecture & 4 Consolidated Checkpoints", () => {
  it("preserves exactly eight traceable legal checkpoints", () => {
    expect(MOCK_CHECKPOINTS.length).toBe(8);
    const checkpointIds = MOCK_CHECKPOINTS.map((c) => c.id);
    expect(checkpointIds).toEqual(LEGAL_CHECKPOINT_IDS);
  });

  it("maps all eight controls into the four consolidated checkpoints without gaps or overlap", () => {
    expect(CONSOLIDATED_CHECKPOINT_DEFS.length).toBe(4);
    expect(validateControlIntegrity()).toBe(true);

    const mappedSubIds = CONSOLIDATED_CHECKPOINT_DEFS.flatMap((c) => c.subCheckpointIds);
    expect(mappedSubIds.length).toBe(8);
    expect(new Set(mappedSubIds).size).toBe(8);
    expect(mappedSubIds.sort()).toEqual([...LEGAL_CHECKPOINT_IDS].sort());

    // Checkpoint 1: Contract & Commercial Terms
    expect(CONSOLIDATED_CHECKPOINT_DEFS[0].id).toBe("contract_commercial");
    expect(CONSOLIDATED_CHECKPOINT_DEFS[0].subCheckpointIds).toEqual(["rfq_terms", "sq_terms"]);

    // Checkpoint 2: Supplier Legal Documentation
    expect(CONSOLIDATED_CHECKPOINT_DEFS[1].id).toBe("supplier_legal_docs");
    expect(CONSOLIDATED_CHECKPOINT_DEFS[1].subCheckpointIds).toEqual(["supplier_docs", "nda_confidentiality"]);

    // Checkpoint 3: Regulatory & Compliance
    expect(CONSOLIDATED_CHECKPOINT_DEFS[2].id).toBe("regulatory_compliance");
    expect(CONSOLIDATED_CHECKPOINT_DEFS[2].subCheckpointIds).toEqual(["compliance_declarations", "regulatory_requirements"]);

    // Checkpoint 4: Risk & Governance
    expect(CONSOLIDATED_CHECKPOINT_DEFS[3].id).toBe("risk_governance");
    expect(CONSOLIDATED_CHECKPOINT_DEFS[3].subCheckpointIds).toEqual(["commercial_exceptions", "contractual_requirements"]);
  });

  it("renders locked state with informative prerequisite banner when isLocked is true", () => {
    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={MOCK_CHECKPOINTS}
        savedCheckpoints={MOCK_CHECKPOINTS}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms"]}
        isLocked={true}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel" }}
      />
    );

    expect(html).toContain("Complete the required supplier document verification and e-signatures to continue with Legal Compliance Review.");
    expect(html).toContain("Documents Verified:");
    expect(html).toContain("1<!-- --> / <!-- -->2");
    expect(html).toContain("Signatures Completed:");
    expect(html).toContain("0<!-- --> / <!-- -->2");
  });

  it("renders unlocked state with 4 consolidated checkpoints and progress overview when isLocked is false", () => {
    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={MOCK_CHECKPOINTS}
        savedCheckpoints={MOCK_CHECKPOINTS}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms", "warranty"]}
        isLocked={false}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel" }}
      />
    );

    expect(html).toContain("Legal Review Progress:");
    expect(html).toContain("checkpoints reviewed");
    expect(html).toContain("Contract &amp; Commercial Terms");
    expect(html).toContain("Supplier Legal Documentation");
    expect(html).toContain("Regulatory &amp; Compliance");
    expect(html).toContain("Risk &amp; Governance");
    expect(html).toContain("Underlying Controls &amp; Scope");
  });

  it("calculates progress correctly across 4 consolidated checkpoints", () => {
    // Make first two sub-checkpoints compliant (which completes Checkpoint 1: Contract & Commercial)
    const partiallyApproved: CheckpointItem[] = MOCK_CHECKPOINTS.map((c) => {
      if (c.id === "rfq_terms" || c.id === "sq_terms") {
        return { ...c, status: "Compliant" };
      }
      return c;
    });

    const consolidated = deriveConsolidatedCheckpoints(partiallyApproved);
    expect(consolidated[0].status).toBe("Compliant");
    expect(consolidated[1].status).toBe("Pending");
    expect(consolidated[2].status).toBe("Pending");
    expect(consolidated[3].status).toBe("Pending");

    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={partiallyApproved}
        savedCheckpoints={partiallyApproved}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms", "warranty"]}
        isLocked={false}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel" }}
      />
    );

    expect(html).toContain("Legal Review Progress:");
    expect(html).toContain("1</strong> <!-- -->of 4 checkpoints reviewed");
    expect(html).toContain("1</strong> <!-- -->compliant");
    expect(html).toContain("3</strong> <!-- -->pending");
  });

  it("renders contextual inputs for clarification inquiries and exceptions in consolidated checkpoints", () => {
    const itemsWithIssues: CheckpointItem[] = MOCK_CHECKPOINTS.map((c) => {
      if (c.id === "commercial_exceptions") {
        return {
          ...c,
          status: "Exception",
          exception: {
            description: "Supplier capped indemnification liability at 50%",
            severity: "High",
            requiredResolution: "Require 100% liability cap or parent guarantee",
          },
        };
      }
      if (c.id === "rfq_terms") {
        return {
          ...c,
          status: "Requires Clarification",
          clarification: { inquiry: "Clarify net 45 payment clause", owner: "Procurement", dueDate: "2026-11-25" },
        };
      }
      return c;
    });

    const consolidated = deriveConsolidatedCheckpoints(itemsWithIssues);
    expect(consolidated[0].status).toBe("Requires Clarification"); // rfq_terms
    expect(consolidated[3].status).toBe("Exception"); // commercial_exceptions

    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={itemsWithIssues}
        savedCheckpoints={itemsWithIssues}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms", "warranty"]}
        isLocked={false}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel" }}
      />
    );

    expect(html).toContain("Clarification Inquiry");
    expect(html).toContain("Clarify net 45 payment clause");
    expect(html).toContain("Legal Non-Compliance / Exception Details");
    expect(html).toContain("Supplier capped indemnification liability at 50%");
    expect(html).toContain("Require 100% liability cap or parent guarantee");
  });

  it("displays prominent Legal Review Completed banner with next approver when all 4 checkpoints are compliant", () => {
    const allCompliant = MOCK_CHECKPOINTS.map((c) => ({ ...c, status: "Compliant" as const }));
    const onSubmitMock = vi.fn();

    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={allCompliant}
        savedCheckpoints={allCompliant}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms", "warranty"]}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel" }}
        nextApprover="Finance Review"
        onSubmitLegalReview={onSubmitMock}
        isLocked={false}
      />
    );

    expect(html).toContain("Legal Review Completed");
    expect(html).toContain("4/4 Checkpoints Compliant");
    expect(html).toContain("Next Step:");
    expect(html).toContain("Submit Legal Review to Finance Review");
    expect(html).toContain("Finance Review");
    expect(html).toContain("Submit Legal Review");
  });
});

describe("Document Verification & E-Signature Status Independence", () => {
  it("distinguishes Verification status from E-Signature status", () => {
    // 1. Verified instrument without signature
    const verStatus = getDocVerificationBadgeStatus(true, "2027-12-31", false);
    const esignStatus = getDocEsignBadgeStatus(undefined, false, true);

    expect(verStatus).toBe("Verified");
    expect(esignStatus).toBe("Pending Signature"); // NOT Signed automatically

    // 2. Unverified instrument
    const unverifiedStatus = getDocVerificationBadgeStatus(false, "2027-12-31", false);
    expect(unverifiedStatus).toBe("Pending Verification");

    // 3. Expired instrument
    const expiredStatus = getDocVerificationBadgeStatus(true, "2020-01-01", false);
    expect(expiredStatus).toBe("Expired");

    // 4. Fully signed instrument
    const signedStatus = getDocEsignBadgeStatus(
      {
        schemaVersion: 1,
        documentKey: "terms",
        documentName: "Terms",
        documentNumber: "DOC-1",
        documentVersion: "V1",
        documentHash: "a".repeat(64),
        status: "signed",
        locked: true,
        signatures: [
          {
            id: "sig-1",
            sequence: 1,
            role: "legal",
            reviewerName: "Legal Manager",
            reviewerId: "legal@netlink.com",
            typedName: "Legal Manager",
            fontId: "great-vibes",
            signedAt: "2026-11-01 10:00:00",
            placement: { page: 1, xNorm: 0.5, yNorm: 0.5, widthNorm: 0.3, heightNorm: 0.1 },
            status: "signed",
          },
        ],
        auditTrail: [],
        signatureRequest: {
          id: "req-1",
          sourceHash: "a".repeat(64),
          sourceFileId: "file-1",
          signerId: "legal@netlink.com",
          startedAt: "2026-11-01 10:00:00",
          completedAt: "2026-11-01 10:01:00",
        },
      },
      true,
      true
    );
    expect(signedStatus).toBe("Fully Signed");
  });

  it("evaluates isEsignStageComplete correctly", () => {
    const attached = ["terms", "warranty"];

    // None verified or signed
    expect(isEsignStageComplete(attached, [], [])).toBe(false);

    // Verified but not signed
    expect(isEsignStageComplete(attached, ["terms", "warranty"], [])).toBe(false);

    // Partially signed
    expect(isEsignStageComplete(attached, ["terms", "warranty"], ["terms"])).toBe(false);

    // All verified and all signed
    expect(isEsignStageComplete(attached, ["terms", "warranty"], ["terms", "warranty"])).toBe(true);

    // Zero required docs
    expect(isEsignStageComplete([], [], [])).toBe(true);
  });

  it("renders Mark All Compliant bulk review action when checklist has pending controls", () => {
    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={MOCK_CHECKPOINTS}
        savedCheckpoints={MOCK_CHECKPOINTS}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms", "warranty"]}
        isLocked={false}
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel", role: "legal" }}
      />
    );

    expect(html).toContain("Mark All Compliant");
  });

  it("renders lock screen with clear notice when Section A document verification / e-signatures are incomplete", () => {
    const html = renderToString(
      <SmartLegalReviewChecklist
        checkpoints={MOCK_CHECKPOINTS}
        savedCheckpoints={MOCK_CHECKPOINTS}
        onChangeCheckpoints={vi.fn()}
        onPersistCheckpoints={vi.fn().mockResolvedValue(undefined)}
        legalDocs={MOCK_LEGAL_DOCS}
        attachedDocKeys={["terms", "warranty"]}
        verifiedDocKeys={["terms"]}
        isLocked={true}
        lockReason="Document verification and e-signatures in Section A must be completed first."
        currentUser={{ name: "legal@netlink.com", full_name: "Legal Counsel", role: "legal" }}
        onNavigateToDocuments={vi.fn()}
      />
    );

    expect(html).toContain("Complete Documents &amp; E-Signatures in Section A");
    expect(html).toContain("Locked");
  });
});
