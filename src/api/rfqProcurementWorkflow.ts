/**
 * RFQ procurement workflow — single source of truth for the RFQ Detail
 * timeline, Status Center, AI card gates, and Create-PO readiness.
 *
 * Stages unlock strictly left-to-right. Later stages can never appear
 * Completed/Current while an earlier stage is still Pending.
 *
 * Sequence when Contract Required = Yes:
 * Material Request → RFQ Created → Supplier Invitation → Supplier Response →
 * AI Analysis → Supplier Selection → Contract Decision → CLM Request →
 * Procurement Team Review → Contract Created → Legal Review → Finance Review →
 * Purchase Order → Completed
 *
 * Sequence when Contract Required = No:
 * Material Request → RFQ Created → Supplier Invitation → Supplier Response →
 * AI Analysis → Supplier Selection → Contract Decision → Purchase Order → Completed
 */

export type RfqWorkflowStageId =
  | "material_request"
  | "rfq_created"
  | "supplier_invitation"
  | "supplier_response"
  | "ai_analysis"
  | "supplier_selected"
  | "contract_decision"
  | "clm_request"
  | "procurement_review"
  | "contract_created"
  | "clm"
  | "legal_review"
  | "finance_review"
  | "purchase_order"
  | "completed";

export type RfqStepVisualState = "completed" | "current" | "pending" | "rejected" | "blocked";

export type SupplierSelectionStatus = "Pending" | "Recommended" | "Selected";
export type PurchaseOrderStatus = "Pending" | "Ready" | "Created";
export type WorkflowOverallStatus = "In Progress" | "Completed" | "Rejected";

/** 7 Canonical business stages for the RFQ workflow progress stepper */
export type RfqBusinessStageId =
  | "rfq_draft"
  | "budget_validation"
  | "rfq_submission"
  | "supplier_invitations"
  | "supplier_quotations"
  | "ai_evaluation"
  | "award_po";

export interface RfqBusinessStepperStage {
  stepNumber: number; // 1 to 7
  id: RfqBusinessStageId;
  label: string;
  status: string;
  state: "completed" | "current" | "pending" | "blocked";
  timestamp?: string | null;
  description: string;
  blockedReason?: string | null;
  actionLabel?: string | null;
}

export interface RfqBusinessActionGuidance {
  stageNumber: number;
  stageName: string;
  heading: string;
  guidanceText: string;
  actionType:
  | "check_budget"
  | "submit_rfq"
  | "invite_suppliers"
  | "awaiting_quotations"
  | "run_ai"
  | "select_supplier"
  | "create_po"
  | "completed";
  primaryButtonLabel: string;
  isPrimaryDisabled: boolean;
  disabledReason?: string;
  secondaryActions?: Array<{ label: string; action: string }>;
}

export interface RfqWorkflowStep {
  id: RfqWorkflowStageId;
  label: string;
  meta: string;
  state: RfqStepVisualState;
  /** @deprecated use `state === "completed"` — kept for existing TimelineStep props */
  done: boolean;
  /** @deprecated use `state === "current"` */
  active: boolean;
  rejected: boolean;
}

export interface RfqProcurementWorkflowInput {
  transactionDate?: string;
  documentStatus?: string;
  rfqStatus?: string;
  /** Linked Material Request name(s), if any. */
  materialRequestLabel?: string | null;
  hasMaterialRequest?: boolean;
  supplierCount: number;
  respondedCount: number;
  hasQuotations: boolean;
  /** Persisted AI analysis exists for this RFQ. */
  hasAnalysis: boolean;
  analysisConfidence?: number | null;
  recommendedSupplier?: string | null;
  selectedSupplier?: string | null;
  legalStatus?: "Pending" | "Approved" | "Rejected" | "" | null;
  /** Persisted signature/artifact proof from the same Legal Document Review. */
  legalSigned?: boolean;
<<<<<<< HEAD
=======
  /**
   * ERPNext `workflow_state` from the Legal Document Review record.
   * The backend writes "Finance Review" after e-signature completion,
   * and "Completed" after Finance approval. Used to gate Purchase Order
   * "Ready" display so it aligns with `isRfqReadyForPurchaseOrder`.
   */
  legalWorkflowState?: string | null;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  financeStatus?: "Pending" | "Approved" | "Rejected" | "" | null;
  legalApprovedBy?: string | null;
  legalApprovedOn?: string | null;
  financeApprovedBy?: string | null;
  financeApprovedOn?: string | null;
  poExists: boolean;
  poName?: string | null;
  /** Optional live owners from Legal Document Review (overrides stage defaults). */
  currentOwnerOverride?: string | null;
  nextApproverOverride?: string | null;
  /** Live CLM gate. null means verification is pending/unavailable; omitted preserves legacy callers. */
  contract?: {
    decision: "Pending" | "Yes" | "No";
    status: string;
    continuation_ready: boolean;
    blocks_procurement: boolean;
    request?: { name: string; status: string; assigned_role?: string; current_stage?: string } | null;
<<<<<<< HEAD
    contract?: { name: string; status: string } | null;
  } | null;
  /** Budget validation details */
  budgetStatus?: "Validated" | "Insufficient" | "Pending";
  budgetValidated?: boolean;
  budgetValidatedAt?: string | null;
  budgetAvailable?: number | null;
  budgetRequired?: number | null;
  budgetShortfall?: number | null;
  /** Whether user / workflow has authorization/ready state to create PO */
  canCreatePO?: boolean;
=======
    contract?: { name: string; status: string; phase?: string; stage?: string } | null;
  } | null;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}

export interface RfqProcurementWorkflow {
  stages: RfqWorkflowStep[];
  businessStages: RfqBusinessStepperStage[];
  actionGuidance: RfqBusinessActionGuidance;
  currentStageId: RfqWorkflowStageId;
  currentStage: string;
  workflowStatus: WorkflowOverallStatus;
  documentStatus: string;
  currentOwner: string;
  nextApprover: string;
  legalStatus: string;
  financeStatus: string;
  supplierSelectionStatus: SupplierSelectionStatus;
  purchaseOrderStatus: PurchaseOrderStatus;
  legalApproved: boolean;
  financeApproved: boolean;
  legalRejected: boolean;
  financeRejected: boolean;
  hasSelectedSupplier: boolean;
  hasAnalysis: boolean;
  canCreatePO: boolean;
  /** AI card primary actions */
  aiButtonMode: "perform" | "view" | "view_and_rerun" | "finalized";
  lastUpdatedLabel?: string;
  /**
   * Raw ERPNext workflow_state from the Legal Document Review record — forwarded
   * from input for callers that need it (e.g. "Finance Review" → "Completed").
   */
  legalWorkflowState: string;
}

const STAGE_LABELS: Record<RfqWorkflowStageId, string> = {
  material_request: "Material Request",
  rfq_created: "RFQ Created",
  supplier_invitation: "Supplier Invitation",
  supplier_response: "Supplier Response",
  ai_analysis: "AI Analysis",
  supplier_selected: "Supplier Selection",
  contract_decision: "Contract Decision",
  clm_request: "CLM Request",
  procurement_review: "Procurement Team Review",
  contract_created: "Contract Created",
  clm: "CLM",
  legal_review: "Legal Review",
  finance_review: "Finance Review",
  purchase_order: "Purchase Order",
  completed: "Completed",
};

const OWNERS: Record<RfqWorkflowStageId, { current: string; next: string }> = {
  material_request: { current: "Requester", next: "Procurement" },
  rfq_created: { current: "Procurement", next: "Suppliers" },
  supplier_invitation: { current: "Procurement", next: "Suppliers" },
  supplier_response: { current: "Suppliers", next: "Procurement" },
  ai_analysis: { current: "Procurement", next: "Procurement" },
  supplier_selected: { current: "Procurement", next: "Procurement Team" },
  contract_decision: { current: "Procurement", next: "Procurement Team" },
  clm_request: { current: "Procurement", next: "Procurement Team" },
  procurement_review: { current: "Procurement Team", next: "Procurement Team" },
  contract_created: { current: "Procurement Team", next: "Legal Reviewer" },
  clm: { current: "Contract Management", next: "Procurement" },
  legal_review: { current: "Legal Reviewer", next: "Finance Manager" },
  finance_review: { current: "Finance Manager", next: "Procurement Team" },
  purchase_order: { current: "Procurement Team", next: "—" },
  completed: { current: "—", next: "—" },
};

const ORDER: RfqWorkflowStageId[] = [
  "material_request",
  "rfq_created",
  "supplier_invitation",
  "supplier_response",
  "ai_analysis",
  "supplier_selected",
  "legal_review",
  "finance_review",
  "purchase_order",
  "completed",
];

/**
 * Derive a sequentially gated RFQ workflow from live ERPNext signals.
 * Never invents stages or marks later steps done before earlier ones.
 */
export function deriveRfqProcurementWorkflow(
  input: RfqProcurementWorkflowInput,
): RfqProcurementWorkflow {
  const selected = (input.selectedSupplier ?? "").trim();
  const hasSelectedSupplier = selected.length > 0;
  const hasAnalysis = Boolean(input.hasAnalysis);
  const legalRaw = String(input.legalStatus ?? "").trim();
  const financeRaw = String(input.financeStatus ?? "").trim();
<<<<<<< HEAD
=======
  const legalWorkflowStateRaw = String(input.legalWorkflowState ?? "").trim();
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  const hasContractGate = input.contract !== undefined;
  // A server-verified pre-existing PO does not acquire a new decision retroactively.
  const historicalOrder = input.poExists && input.contract?.decision === "Pending" && input.contract.continuation_ready && !input.contract.blocks_procurement;
  const contractReady = !hasContractGate || historicalOrder || !!input.contract && input.contract.decision !== "Pending" && input.contract.continuation_ready && !input.contract.blocks_procurement;

  let order: RfqWorkflowStageId[];
  if (!hasContractGate || historicalOrder || !hasSelectedSupplier) {
    order = [...ORDER];
  } else if (input.contract?.decision === "Yes") {
    order = [
      "material_request",
      "rfq_created",
      "supplier_invitation",
      "supplier_response",
      "ai_analysis",
      "supplier_selected",
      "contract_decision",
      "clm_request",
      "procurement_review",
      "contract_created",
      "legal_review",
      "finance_review",
      "purchase_order",
      "completed",
    ];
  } else if (input.contract?.decision === "No") {
    order = [
      "material_request",
      "rfq_created",
      "supplier_invitation",
      "supplier_response",
      "ai_analysis",
      "supplier_selected",
      "contract_decision",
<<<<<<< HEAD
=======
      "legal_review",
      "finance_review",
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      "purchase_order",
      "completed",
    ];
  } else {
    // contract decision is pending or null
    order = [
      "material_request",
      "rfq_created",
      "supplier_invitation",
      "supplier_response",
      "ai_analysis",
      "supplier_selected",
      "contract_decision",
<<<<<<< HEAD
=======
      "legal_review",
      "finance_review",
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      "purchase_order",
      "completed",
    ];
  }

  const contractDecisionDone = hasSelectedSupplier && !!input.contract && input.contract.decision !== "Pending";
  const clmRequestDone = contractDecisionDone && input.contract?.decision === "Yes" && Boolean(input.contract.request?.name);
  const contractCreatedDone = clmRequestDone && Boolean(input.contract?.contract?.name);
  const procurementReviewDone = contractCreatedDone;

  const isContractYes = hasContractGate && input.contract?.decision === "Yes";
<<<<<<< HEAD
  const legalPrereqDone = !hasContractGate || historicalOrder ? hasSelectedSupplier : isContractYes ? contractCreatedDone : false;

  // Legal/Finance are only relevant when contract is created or in historical/base flow
  const legalApproved = legalPrereqDone && legalRaw === "Approved" && input.legalSigned === true;
  const legalRejected = legalPrereqDone && legalRaw === "Rejected";
  const financeApproved = legalApproved && financeRaw === "Approved";
  const financeRejected = legalApproved && financeRaw === "Rejected";
=======
  const isContractNo = hasContractGate && input.contract?.decision === "No";
  const legalPrereqDone = (!hasContractGate || historicalOrder)
    ? hasSelectedSupplier
    : isContractYes
      ? contractCreatedDone
      : isContractNo
        ? contractDecisionDone
        : false;

  const contractPhase = (input.contract?.contract?.phase || "").trim();
  const contractStatus = (input.contract?.status || input.contract?.contract?.status || "").trim();
  const continuationReady = input.contract?.continuation_ready === true;

  let contractLegalApproved = false;
  let contractFinanceApproved = false;
  let contractLegalRejected = false;
  let contractFinanceRejected = false;

  if (isContractYes && contractCreatedDone && input.contract) {
    if (
      contractPhase === "finance_review" ||
      contractPhase === "procurement" ||
      contractPhase === "completed" ||
      contractStatus === "Pending Finance Approval" ||
      contractStatus === "Finance Approved" ||
      contractStatus === "Completed" ||
      (continuationReady && !contractPhase)
    ) {
      contractLegalApproved = true;
    }

    if (
      contractPhase === "procurement" ||
      contractPhase === "completed" ||
      contractStatus === "Finance Approved" ||
      contractStatus === "Completed" ||
      (continuationReady && !contractPhase && financeRaw !== "Pending")
    ) {
      contractFinanceApproved = true;
    }

    if (contractPhase === "rejected" || contractStatus === "Rejected") {
      contractLegalRejected = true;
      contractFinanceRejected = true;
    }
  }

  // Legal/Finance are evaluated from the linked Contract when Contract Required = Yes,
  // preserving the existing legalDoc evaluation when no linked Contract exists.
  const legalApproved = isContractYes && contractCreatedDone
    ? legalPrereqDone && (contractLegalApproved || (legalRaw === "Approved" && input.legalSigned === true))
    : legalPrereqDone && legalRaw === "Approved" && input.legalSigned === true;
  const legalRejected = isContractYes && contractCreatedDone
    ? legalPrereqDone && (contractLegalRejected || legalRaw === "Rejected")
    : legalPrereqDone && legalRaw === "Rejected";
  const financeApproved = isContractYes && contractCreatedDone
    ? legalApproved && (contractFinanceApproved || financeRaw === "Approved")
    : legalApproved && financeRaw === "Approved";
  const financeRejected = isContractYes && contractCreatedDone
    ? legalApproved && (contractFinanceRejected || financeRaw === "Rejected")
    : legalApproved && financeRaw === "Rejected";

  /**
   * Backend-verified PO readiness: the ERPNext backend writes `workflow_state`
   * to "Completed" only after Finance approval AND all integrity checks pass.
   * This aligns the timeline "Ready" badge with the real `isRfqReadyForPurchaseOrder`
   * gate used at PO creation time, so the display never shows "Ready" prematurely.
   */
  const legalWorkflowStateProvided = input.legalWorkflowState !== undefined && input.legalWorkflowState !== null;
  const legalWorkflowCompleted =
    legalWorkflowStateRaw === "Completed" || legalWorkflowStateRaw === "Procurement";
  const financeVerifiedForPO = historicalOrder || isContractYes
    ? financeApproved
    : legalWorkflowStateProvided
      ? financeApproved && legalWorkflowCompleted
      : financeApproved;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const isDraft =
    (input.documentStatus ?? "").toLowerCase() === "draft" ||
    (input.rfqStatus ?? "").toLowerCase() === "draft";

  // On RFQ Detail, Material Request is a prior stage (linked or N/A) and RFQ exists.
  const mrDone = input.hasMaterialRequest !== false;
  const rfqDone = true;
  // Invitations are formally sent only after RFQ submission; draft rows are pre-selections
  const invitationDone = !isDraft && input.supplierCount > 0;
  const responsesDone = !isDraft && input.hasQuotations;
  const aiDoneRaw = hasAnalysis || hasSelectedSupplier;
  const selectionDone = hasSelectedSupplier;

<<<<<<< HEAD
  const poDone = input.contract?.decision === "No"
    ? Boolean(input.poExists) && contractDecisionDone
    : isContractYes
      ? Boolean(input.poExists) && financeApproved && contractReady
      : Boolean(input.poExists) && (historicalOrder || financeApproved);
=======
  const poDone = Boolean(input.poExists) && (historicalOrder || (financeVerifiedForPO && contractReady));
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  const completedDone = poDone;

  const rawDone: Record<RfqWorkflowStageId, boolean> = {
    material_request: mrDone,
    rfq_created: rfqDone,
    supplier_invitation: invitationDone,
    supplier_response: responsesDone,
    ai_analysis: aiDoneRaw,
    supplier_selected: selectionDone,
    contract_decision: contractDecisionDone,
    clm_request: clmRequestDone,
    procurement_review: procurementReviewDone,
    contract_created: contractCreatedDone,
    clm: contractReady,
    legal_review: legalApproved,
    finance_review: financeApproved,
    purchase_order: poDone,
    completed: completedDone,
  };

  const rawRejected: Partial<Record<RfqWorkflowStageId, boolean>> = {
    legal_review: legalRejected,
    finance_review: financeRejected,
  };

  // Sequential lock: a stage is only completed if every prior stage is completed
  // and the stage itself is raw-done. Rejected stages block the chain.
  const gatedDone: Record<RfqWorkflowStageId, boolean> = {
    material_request: false,
    rfq_created: false,
    supplier_invitation: false,
    supplier_response: false,
    ai_analysis: false,
    supplier_selected: false,
    contract_decision: false,
    clm_request: false,
    procurement_review: false,
    contract_created: false,
    clm: false,
    legal_review: false,
    finance_review: false,
    purchase_order: false,
    completed: false,
  };

  let blocked = false;
  for (let i = 0; i < order.length; i++) {
    const id = order[i];
    if (i === 0) {
      gatedDone[id] = rawDone[id];
      continue;
    }
    const prevId = order[i - 1];
    if (blocked || !gatedDone[prevId]) {
      gatedDone[id] = false;
      continue;
    }
    if (rawRejected[prevId]) {
      blocked = true;
      gatedDone[id] = false;
      continue;
    }
    gatedDone[id] = rawDone[id];
  }

  // Current = first rejected stage with priors complete, else first incomplete.
  let currentId: RfqWorkflowStageId = "material_request";
  if (gatedDone.completed) {
    currentId = "completed";
  } else {
    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      const priorOk = i === 0 || gatedDone[order[i - 1]];
      if (rawRejected[id] && priorOk) {
        currentId = id;
        break;
      }
      if (!gatedDone[id]) {
        currentId = id;
        break;
      }
    }
  }

  const stages: RfqWorkflowStep[] = order.map((id, idx) => {
    const priorOk = idx === 0 || gatedDone[order[idx - 1]];
    const isRejected = Boolean(rawRejected[id] && priorOk);
    const done = gatedDone[id] && !isRejected;
    const isFocus = id === currentId;
    const state: RfqStepVisualState = isRejected
      ? "rejected"
      : done
        ? "completed"
        : isFocus
          ? "current"
          : "pending";

    return {
      id,
      label: STAGE_LABELS[id],
      meta: stageMeta(id, input, {
        hasSelectedSupplier,
        legalApproved,
        financeApproved,
        isRejected,
        done,
        legalPrereqDone,
      }),
      state,
      done,
      active: state === "current" || state === "rejected",
      rejected: isRejected,
    };
  });

  // Guarantee exactly one focus badge (Current or Rejected).
  let focusAssigned = false;
  for (const step of stages) {
    if ((step.state === "current" || step.state === "rejected") && !focusAssigned) {
      focusAssigned = true;
      step.active = true;
    } else {
      step.active = false;
      if (step.state === "current") step.state = "pending";
    }
  }

  const currentStageId = currentId;

  const supplierSelectionStatus: SupplierSelectionStatus = hasSelectedSupplier
    ? "Selected"
    : hasAnalysis && (input.recommendedSupplier ?? "").trim()
      ? "Recommended"
      : "Pending";

<<<<<<< HEAD
  const canCreatePO = input.contract?.decision === "No"
    ? hasSelectedSupplier && contractDecisionDone && !input.poExists
    : isContractYes
      ? hasSelectedSupplier && contractCreatedDone && legalApproved && financeApproved && contractReady && !input.poExists
      : historicalOrder
        ? hasSelectedSupplier && !input.poExists
        : hasSelectedSupplier && legalApproved && financeApproved && !input.poExists;
=======
  const canCreatePO = historicalOrder
    ? hasSelectedSupplier && !input.poExists
    : hasSelectedSupplier && legalApproved && financeVerifiedForPO && contractReady && !input.poExists;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const purchaseOrderStatus: PurchaseOrderStatus = poDone
    ? "Created"
    : canCreatePO
      ? "Ready"
      : "Pending";

  const workflowStatus: WorkflowOverallStatus =
    (legalRejected || financeRejected) && contractReady
      ? "Rejected"
      : completedDone
        ? "Completed"
        : "In Progress";

  const owners = OWNERS[currentStageId] || { current: "Procurement", next: "—" };

  const aiButtonMode: RfqProcurementWorkflow["aiButtonMode"] =
    poDone || input.poExists
      ? "finalized"
      : hasAnalysis
        ? "view_and_rerun"
        : "perform";

<<<<<<< HEAD
  const currentStageLabel =
    isDraft && currentStageId === "rfq_created"
      ? "RFQ Draft"
      : STAGE_LABELS[currentStageId] || currentStageId;
  const isClmPhase =
=======
  const currentStageLabel = STAGE_LABELS[currentStageId] || currentStageId;
  const isClmPhase =
    isContractYes ||
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    currentStageId === "contract_decision" ||
    currentStageId === "clm_request" ||
    currentStageId === "procurement_review" ||
    currentStageId === "contract_created" ||
    currentStageId === "clm";
<<<<<<< HEAD

  const { businessStages, actionGuidance } = deriveRfqBusinessStepperStages(input);
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  return {
    stages,
    businessStages,
    actionGuidance,
    currentStageId,
    currentStage: currentStageLabel,
    workflowStatus,
    documentStatus: input.documentStatus || input.rfqStatus || "—",
    currentOwner:
      (!isClmPhase && (input.currentOwnerOverride ?? "").trim()) ||
      (workflowStatus === "Completed" ? "—" : owners.current),
    nextApprover:
      (!isClmPhase && (input.nextApproverOverride ?? "").trim()) ||
      (workflowStatus === "Completed" ? "—" : owners.next),
    legalStatus: !hasSelectedSupplier || input.contract?.decision === "No"
      ? "—"
      : legalRejected
        ? "Rejected"
        : legalApproved
          ? "Approved"
<<<<<<< HEAD
          : isContractYes && !contractCreatedDone
=======
          : !legalPrereqDone
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            ? "Locked"
            : legalRaw || "Pending",
    financeStatus: !legalApproved
      ? "—"
      : financeRejected
        ? "Rejected"
        : financeApproved
          ? "Approved"
          : financeRaw || "Pending",
    supplierSelectionStatus,
    purchaseOrderStatus,
    legalApproved,
    financeApproved,
    legalRejected,
    financeRejected,
    hasSelectedSupplier,
    hasAnalysis,
    canCreatePO,
    aiButtonMode,
    legalWorkflowState: legalWorkflowStateRaw,
  };
}

function stageMeta(
  id: RfqWorkflowStageId,
  input: RfqProcurementWorkflowInput,
  ctx: {
    hasSelectedSupplier: boolean;
    legalApproved: boolean;
    financeApproved: boolean;
    isRejected: boolean;
    done: boolean;
    legalPrereqDone: boolean;
  },
): string {
  switch (id) {
    case "material_request":
      return input.materialRequestLabel?.trim() || (ctx.done ? "Linked" : "Pending");
    case "rfq_created":
      return input.transactionDate || "Created";
    case "supplier_invitation":
      return input.supplierCount > 0
        ? `${input.supplierCount} invited`
        : "Awaiting invitations";
    case "supplier_response":
      return input.hasQuotations
        ? `${input.respondedCount} of ${input.supplierCount}`
        : "Awaiting responses";
    case "ai_analysis":
      if (!ctx.done) return "Pending";
      return input.analysisConfidence != null
        ? `Confidence ${Math.round(Number(input.analysisConfidence))}%`
        : "Completed";
    case "supplier_selected":
      return ctx.hasSelectedSupplier
        ? (input.selectedSupplier ?? "Selected")
        : input.hasAnalysis && (input.recommendedSupplier ?? "").trim()
          ? `Top score: ${input.recommendedSupplier}`
          : "Pending";
    case "contract_decision":
      if (!ctx.hasSelectedSupplier) return "Locked";
      if (!input.contract) return "Verifying saved decision";
      if (input.contract.decision === "Pending") return "Contract / CLM required?";
      return input.contract.decision === "Yes" ? "Contract required" : "No contract required";
    case "clm_request":
      if (input.contract?.request?.name) return input.contract.request.name;
      return ctx.done ? "Created" : "Pending";
    case "procurement_review":
      if (input.contract?.contract?.name) return "Reviewed";
      if (input.contract?.request?.name) return "Pending Procurement Team";
      return "Locked";
    case "contract_created":
      if (input.contract?.contract?.name) return input.contract.contract.name;
      return "Pending";
    case "clm":
      return input.contract?.status || "Awaiting CLM";
    case "legal_review":
      if (ctx.isRejected) return "Rejected";
      if (ctx.legalApproved) return "Approved";
<<<<<<< HEAD
      if (input.contract?.decision === "Yes" && !input.contract?.contract?.name) return "Locked";
=======
      if (!ctx.legalPrereqDone) return "Locked";
      if (input.contract?.contract?.phase === "signature" || input.contract?.status === "Pending Signatures") {
        return "Pending Signature";
      }
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      return ctx.hasSelectedSupplier ? "Pending" : "Locked";
    case "finance_review":
      if (ctx.isRejected) return "Rejected";
      if (ctx.financeApproved) return "Approved";
      return ctx.legalApproved ? "Pending" : "Locked";
    case "purchase_order":
      if (input.poExists) return input.poName || "Created";
<<<<<<< HEAD
      if (input.contract?.decision === "No" ? ctx.done : ctx.financeApproved && (input.contract === undefined || input.contract?.continuation_ready && !input.contract.blocks_procurement)) return "Ready to create";
=======
      if (ctx.financeApproved && (input.contract === undefined || (input.contract?.continuation_ready && !input.contract.blocks_procurement))) return "Ready to create";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      return "Locked";
    case "completed":
      return ctx.done ? "Workflow complete" : "Pending";
    default:
      return "Pending";
  }
}

/**
 * Derive the 7 authoritative business stages for the RFQ workflow progress stepper
 * and provide single primary action guidance based on current RFQ state.
 */
export function deriveRfqBusinessStepperStages(
  input: RfqProcurementWorkflowInput,
): {
  businessStages: RfqBusinessStepperStage[];
  actionGuidance: RfqBusinessActionGuidance;
} {
  const isDraft =
    (input.documentStatus ?? "").toLowerCase() === "draft" ||
    (input.rfqStatus ?? "").toLowerCase() === "draft";
  const isSubmitted =
    !isDraft &&
    (input.documentStatus === "Submitted" ||
      input.rfqStatus === "Submitted" ||
      Number(input.documentStatus) === 1);

  const budgetStatus = input.budgetStatus ?? (isSubmitted ? "Validated" : "Pending");
  const isBudgetValidated = budgetStatus === "Validated" || input.budgetValidated === true;
  const isBudgetInsufficient = budgetStatus === "Insufficient";

  const supplierCount = Number(input.supplierCount) || 0;
  const quotedCount = Number(input.respondedCount) || (input.hasQuotations ? 1 : 0);
  const hasAnalysis = Boolean(input.hasAnalysis);
  const hasSelectedSupplier = Boolean(input.selectedSupplier?.trim());
  const poExists = Boolean(input.poExists);
  const canCreatePO = Boolean(input.canCreatePO);

  // 1. RFQ Draft
  const step1: RfqBusinessStepperStage = {
    stepNumber: 1,
    id: "rfq_draft",
    label: "RFQ Draft",
    status: "Completed",
    state: "completed",
    timestamp: input.transactionDate || null,
    description: input.transactionDate
      ? `Draft created on ${input.transactionDate}`
      : "RFQ draft initialized",
  };

  // 2. Budget Validation
  let step2: RfqBusinessStepperStage;
  if (isSubmitted || isBudgetValidated) {
    step2 = {
      stepNumber: 2,
      id: "budget_validation",
      label: "Budget Validation",
      status: "Validated",
      state: "completed",
      timestamp: input.budgetValidatedAt || null,
      description: input.budgetAvailable != null && input.budgetAvailable > 0
        ? `Budget verified ($${Math.round(input.budgetAvailable).toLocaleString()} available)`
        : "Budget verified and sufficient",
    };
  } else if (isBudgetInsufficient) {
    step2 = {
      stepNumber: 2,
      id: "budget_validation",
      label: "Budget Validation",
      status: "Insufficient Budget",
      state: "blocked",
      timestamp: input.budgetValidatedAt || null,
      description: input.budgetShortfall != null && input.budgetShortfall > 0
        ? `Shortfall of $${Math.round(input.budgetShortfall).toLocaleString()} detected`
        : "Budget shortfall detected. Additional approval required.",
      blockedReason: "Required amount exceeds approved budget. Raise Additional Budget Request.",
      actionLabel: "Raise Budget Request",
    };
  } else {
    step2 = {
      stepNumber: 2,
      id: "budget_validation",
      label: "Budget Validation",
      status: "Action Required",
      state: "current",
      description: "Verify approved budget availability before RFQ submission.",
      actionLabel: "Check Budget",
    };
  }

  // 3. RFQ Submission
  let step3: RfqBusinessStepperStage;
  if (isSubmitted) {
    step3 = {
      stepNumber: 3,
      id: "rfq_submission",
      label: "RFQ Submission",
      status: "Submitted",
      state: "completed",
      description: "RFQ submitted and published for supplier sourcing.",
    };
  } else if (isBudgetValidated) {
    step3 = {
      stepNumber: 3,
      id: "rfq_submission",
      label: "RFQ Submission",
      status: "Ready to Submit",
      state: "current",
      description: "Budget validated. Ready to submit RFQ to suppliers.",
      actionLabel: "Submit RFQ",
    };
  } else {
    step3 = {
      stepNumber: 3,
      id: "rfq_submission",
      label: "RFQ Submission",
      status: "Blocked",
      state: "blocked",
      description: "Pending budget validation.",
      blockedReason: "Successful budget validation is required to proceed.",
    };
  }

  // 4. Supplier Invitations
  let step4: RfqBusinessStepperStage;
  if (!isSubmitted) {
    step4 = {
      stepNumber: 4,
      id: "supplier_invitations",
      label: "Supplier Invitations",
      status: "Pending Submission",
      state: "pending",
      description: supplierCount > 0
        ? `${supplierCount} supplier(s) pre-selected on draft.`
        : "Awaiting RFQ submission.",
      blockedReason: "RFQ must be submitted before sending supplier invitations.",
    };
  } else if (supplierCount > 0) {
    step4 = {
      stepNumber: 4,
      id: "supplier_invitations",
      label: "Supplier Invitations",
      status: `${supplierCount} Invited`,
      state: "completed",
      description: `${supplierCount} supplier(s) invited to participate.`,
    };
  } else {
    step4 = {
      stepNumber: 4,
      id: "supplier_invitations",
      label: "Supplier Invitations",
      status: "Action Required",
      state: "current",
      description: "No suppliers invited yet. Invite eligible suppliers.",
      actionLabel: "Invite Suppliers",
    };
  }

  // 5. Supplier Quotations
  let step5: RfqBusinessStepperStage;
  if (!isSubmitted || supplierCount === 0) {
    step5 = {
      stepNumber: 5,
      id: "supplier_quotations",
      label: "Supplier Quotations",
      status: "Pending",
      state: "pending",
      description: "Awaiting RFQ submission and supplier invitations.",
      blockedReason: "Supplier invitations must be sent first.",
    };
  } else if (quotedCount > 0) {
    step5 = {
      stepNumber: 5,
      id: "supplier_quotations",
      label: "Supplier Quotations",
      status: `${quotedCount} of ${supplierCount} Received`,
      state: "completed",
      description: `${quotedCount} of ${supplierCount} supplier quotation(s) received.`,
    };
  } else {
    step5 = {
      stepNumber: 5,
      id: "supplier_quotations",
      label: "Supplier Quotations",
      status: "Awaiting Responses",
      state: "current",
      description: `Waiting for supplier quotations (0 of ${supplierCount} received).`,
    };
  }

  // 6. AI & Commercial Evaluation
  let step6: RfqBusinessStepperStage;
  if (quotedCount === 0) {
    step6 = {
      stepNumber: 6,
      id: "ai_evaluation",
      label: "AI & Commercial Evaluation",
      status: "Unavailable",
      state: "blocked",
      description: "Supplier quotations are required before AI evaluation can begin.",
      blockedReason: "Supplier quotations are required before AI evaluation can begin.",
    };
  } else if (hasAnalysis) {
    step6 = {
      stepNumber: 6,
      id: "ai_evaluation",
      label: "AI & Commercial Evaluation",
      status: "Evaluated",
      state: "completed",
      description: input.recommendedSupplier
        ? `Evaluation complete. Top recommendation: ${input.recommendedSupplier}`
        : "Evaluation complete. Commercial scoring and risk ranking ready.",
    };
  } else {
    step6 = {
      stepNumber: 6,
      id: "ai_evaluation",
      label: "AI & Commercial Evaluation",
      status: "Ready for Evaluation",
      state: "current",
      description: `${quotedCount} quotation(s) received. Ready for AI evaluation.`,
      actionLabel: "Run AI Analysis",
    };
  }

  // 7. Award & Purchase Order
  let step7: RfqBusinessStepperStage;
  if (poExists) {
    step7 = {
      stepNumber: 7,
      id: "award_po",
      label: "Award & Purchase Order",
      status: input.poName ? `PO: ${input.poName}` : "PO Created",
      state: "completed",
      description: `Purchase Order ${input.poName || ""} created. Workflow complete.`,
    };
  } else if (hasSelectedSupplier) {
    if (canCreatePO) {
      step7 = {
        stepNumber: 7,
        id: "award_po",
        label: "Award & Purchase Order",
        status: "Ready for PO",
        state: "current",
        description: `Approvals satisfied. Ready to create Purchase Order for ${input.selectedSupplier}.`,
        actionLabel: "Create PO",
      };
    } else {
      step7 = {
        stepNumber: 7,
        id: "award_po",
        label: "Award & Purchase Order",
        status: "Approvals Pending",
        state: "current",
        description: `Supplier ${input.selectedSupplier} selected. Legal & Finance reviews in progress.`,
      };
    }
  } else if (hasAnalysis) {
    step7 = {
      stepNumber: 7,
      id: "award_po",
      label: "Award & Purchase Order",
      status: "Awaiting Selection",
      state: "current",
      description: "Review AI evaluation and select a supplier to award.",
      actionLabel: "Select Supplier",
    };
  } else {
    step7 = {
      stepNumber: 7,
      id: "award_po",
      label: "Award & Purchase Order",
      status: "Pending",
      state: "pending",
      description: "Available after AI evaluation and supplier selection.",
      blockedReason: "Quotations must be evaluated and approved before PO creation.",
    };
  }

  const businessStages = [step1, step2, step3, step4, step5, step6, step7];

  // Derive single prominent action guidance
  let actionGuidance: RfqBusinessActionGuidance;

  if (poExists) {
    actionGuidance = {
      stageNumber: 7,
      stageName: "Award & Purchase Order",
      heading: "Procurement Lifecycle Completed",
      guidanceText: `Purchase order ${input.poName || ""} has been issued. Sourcing and procurement workflow is complete.`,
      actionType: "completed",
      primaryButtonLabel: "View Purchase Order",
      isPrimaryDisabled: false,
    };
  } else if (!isSubmitted) {
    if (isBudgetInsufficient) {
      actionGuidance = {
        stageNumber: 2,
        stageName: "Budget Validation",
        heading: "Budget Shortfall Detected",
        guidanceText: `Required RFQ amount exceeds available budget. A shortfall of $${Math.round(input.budgetShortfall || 0).toLocaleString()} must be resolved via Additional Budget Request before submission.`,
        actionType: "check_budget",
        primaryButtonLabel: "Raise Additional Budget Request",
        isPrimaryDisabled: false,
        secondaryActions: [{ label: "Re-check Budget", action: "check_budget" }],
      };
    } else if (isBudgetValidated) {
      actionGuidance = {
        stageNumber: 3,
        stageName: "RFQ Submission",
        heading: "Budget Validated — Ready for Submission",
        guidanceText: "Submit this RFQ and initiate the configured supplier sourcing process.",
        actionType: "submit_rfq",
        primaryButtonLabel: "Submit RFQ",
        isPrimaryDisabled: false,
        secondaryActions: [{ label: "Re-check Budget", action: "check_budget" }],
      };
    } else {
      actionGuidance = {
        stageNumber: 2,
        stageName: "Budget Validation",
        heading: "Action Required: Verify Budget Availability",
        guidanceText: "Before submitting this RFQ, verify budget availability. Successful budget validation is required to proceed.",
        actionType: "check_budget",
        primaryButtonLabel: "Check Budget",
        isPrimaryDisabled: false,
        secondaryActions: [{ label: "Edit RFQ", action: "edit" }],
      };
    }
  } else if (supplierCount === 0) {
    actionGuidance = {
      stageNumber: 4,
      stageName: "Supplier Invitations",
      heading: "Action Required: Invite Suppliers",
      guidanceText: "This RFQ has been submitted but has no invited suppliers. Invite eligible suppliers to participate.",
      actionType: "invite_suppliers",
      primaryButtonLabel: "Invite Suppliers",
      isPrimaryDisabled: false,
    };
  } else if (quotedCount === 0) {
    actionGuidance = {
      stageNumber: 5,
      stageName: "Supplier Quotations",
      heading: "Waiting for Supplier Responses",
      guidanceText: `Invitations have been sent to ${supplierCount} supplier(s). Quotations are currently awaited before AI evaluation can begin.`,
      actionType: "awaiting_quotations",
      primaryButtonLabel: "Invite More Suppliers",
      isPrimaryDisabled: false,
    };
  } else if (!hasAnalysis) {
    actionGuidance = {
      stageNumber: 6,
      stageName: "AI & Commercial Evaluation",
      heading: "Quotations Received — Ready for AI Analysis",
      guidanceText: `${quotedCount} supplier quotation(s) received. Evaluate received supplier quotations using the configured AI scoring criteria.`,
      actionType: "run_ai",
      primaryButtonLabel: "Run AI Analysis",
      isPrimaryDisabled: false,
    };
  } else if (!hasSelectedSupplier) {
    actionGuidance = {
      stageNumber: 7,
      stageName: "Award & Purchase Order",
      heading: "AI Evaluation Completed — Select Supplier",
      guidanceText: `Commercial and risk evaluation complete. ${input.recommendedSupplier ? `Top ranked: ${input.recommendedSupplier}. ` : ""}Review recommendations and select a supplier to proceed.`,
      actionType: "select_supplier",
      primaryButtonLabel: "Review AI Recommendations",
      isPrimaryDisabled: false,
    };
  } else if (canCreatePO) {
    actionGuidance = {
      stageNumber: 7,
      stageName: "Award & Purchase Order",
      heading: "Ready to Generate Purchase Order",
      guidanceText: `All evaluation and approval conditions are satisfied for ${input.selectedSupplier}. Generate Purchase Order to complete procurement.`,
      actionType: "create_po",
      primaryButtonLabel: "Generate Purchase Order",
      isPrimaryDisabled: false,
    };
  } else {
    actionGuidance = {
      stageNumber: 7,
      stageName: "Award & Purchase Order",
      heading: "Supplier Selected — Approvals In Progress",
      guidanceText: `Supplier ${input.selectedSupplier} has been selected. Legal and Finance reviews must be completed before Purchase Order creation.`,
      actionType: "select_supplier",
      primaryButtonLabel: "View Approvals",
      isPrimaryDisabled: false,
    };
  }

  return { businessStages, actionGuidance };
}

/**
 * Options for evaluating RFQ editability.
 */
export interface IsRfqEditableOptions {
  /** User application role (e.g. 'admin', 'procurement', 'legal', etc.) */
  role?: string;
  /** Whether the user/route is currently in read-only mode */
  isReadOnly?: boolean;
  /** ERPNext docstatus: 0 = Draft, 1 = Submitted, 2 = Cancelled */
  docstatus?: number;
  /** ERPNext / BidSphere status string (e.g. 'Draft', 'Submitted', etc.) */
  status?: string;
  /** Budget validation status */
  budgetStatus?: "Validated" | "Insufficient" | "Pending";
}

/**
 * Determine whether an RFQ can be edited by the user.
 *
 * Lifecycle and Governance Rules:
 * 1. Role: Only authorized roles ('admin' or 'procurement') with write access (`!isReadOnly`) can edit.
 * 2. Lifecycle: Only Draft documents (`docstatus === 0` or status === "Draft") can be edited.
 * 3. Budget Gate: Once budget validation succeeds (`budgetStatus === "Validated"`), the RFQ transitions
 *    to "Ready to Submit" state, locking direct editing to protect the validated financial scope.
 * 4. Submission & Post-Submission: Once submitted (`docstatus === 1`), editing is strictly prohibited.
 */
export function isRfqEditable(opts: IsRfqEditableOptions): boolean {
  if (opts.isReadOnly) return false;
  if (opts.role && opts.role !== "admin" && opts.role !== "procurement") return false;

  const isDraft =
    opts.docstatus === 0 ||
    (opts.status ?? "").toLowerCase() === "draft" ||
    opts.docstatus === undefined;
  if (!isDraft) return false;

  // Once budget is validated, the RFQ reaches "Ready to Submit" state and editing is locked
  if (opts.budgetStatus === "Validated") return false;

  return true;
}

/**
 * Invalidate stored budget validation when budget-relevant fields are modified or when
 * an authorized change requires re-validation before submission.
 */
export function invalidateRfqBudgetValidation(rfqName: string): void {
  try {
    if (typeof localStorage !== "undefined" && rfqName) {
      localStorage.removeItem(`bidsphere:rfq-budget:${rfqName}`);
    }
  } catch {
    // ignore in environments without localStorage
  }
}

