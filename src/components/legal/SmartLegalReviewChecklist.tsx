import React, { useState, useMemo, useCallback } from "react";
import {
  AlertTriangle,
  ArrowUp,
  CheckCircle2,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  FileCheck2,
  FileSpreadsheet,
  HelpCircle,
  Loader2,
  Lock,
  Save,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import toast from "react-hot-toast";

import type {
  ChecklistStatus,
  CheckpointExceptionDetails,
  CheckpointClarificationDetails,
  CheckpointItem,
} from "../../pages/legal/LegalReviewDetailPage";
import { hasDocSignature, type LegalDocKey, type LegalEsignBundle } from "../../types/legalEsign";
import type { LegalDocumentSet } from "../../api/legalDocs";
import {
  deriveConsolidatedCheckpoints,
  syncSubCheckpointsFromConsolidated,
  isRecordAwaitingLegalReview,
  type ConsolidatedCheckpointId,
  type ConsolidatedCheckpointItem,
} from "../../utils/consolidatedLegalChecklist";

/* -------------------------------------------------------------------------- */
/*  Exported Section Config for Compatibility                                  */
/* -------------------------------------------------------------------------- */

export interface ChecklistSectionConfig {
  id: "commercial" | "documentation" | "compliance" | "governance";
  title: string;
  shortTitle: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  checkpointIds: string[];
}

export const CHECKLIST_SECTIONS: ChecklistSectionConfig[] = [
  {
    id: "commercial",
    title: "Checkpoint 1 — Contract & Commercial Terms",
    shortTitle: "Contract & Commercial",
    description: "Statutory covenants, payment terms, and supplier quotation stipulations",
    icon: FileSpreadsheet,
    checkpointIds: ["rfq_terms", "sq_terms"],
  },
  {
    id: "documentation",
    title: "Checkpoint 2 — Supplier Legal Documentation",
    shortTitle: "Legal Documentation",
    description: "Executed agreements, NDAs, and corporate statutory legal instruments",
    icon: FileCheck2,
    checkpointIds: ["supplier_docs", "nda_confidentiality"],
  },
  {
    id: "compliance",
    title: "Checkpoint 3 — Regulatory & Compliance",
    shortTitle: "Regulatory & Compliance",
    description: "Statutory integrity covenants, anti-bribery declarations, and trade compliance",
    icon: ShieldCheck,
    checkpointIds: ["compliance_declarations", "regulatory_requirements"],
  },
  {
    id: "governance",
    title: "Checkpoint 4 — Risk & Governance",
    shortTitle: "Risk & Governance",
    description: "Commercial deviations, legal exceptions, and special contractual requirements",
    icon: Scale,
    checkpointIds: ["commercial_exceptions", "contractual_requirements"],
  },
];

/* -------------------------------------------------------------------------- */
/*  Props                                                                     */
/* -------------------------------------------------------------------------- */

export interface SmartLegalReviewChecklistProps {
  checkpoints: CheckpointItem[];
  savedCheckpoints?: CheckpointItem[];
  onChangeCheckpoints: (items: CheckpointItem[]) => void;
  onPersistCheckpoints: (items: CheckpointItem[]) => Promise<void>;
  legalDocs?: LegalDocumentSet | null;
  attachedDocKeys?: LegalDocKey[];
  verifiedDocKeys?: LegalDocKey[];
  esignBundle?: LegalEsignBundle;
  onViewPdf?: (key: LegalDocKey) => void;
  readOnly?: boolean;
  currentUser?: { name?: string; email?: string; full_name?: string; role?: string } | null;
  onOpenLegacyModal?: (item: CheckpointItem) => void;
  nextApprover?: string;
  onSubmitLegalReview?: () => void;
  isSubmitting?: boolean;
  isLocked?: boolean;
  lockReason?: string;
  verificationMetrics?: {
    verifiedCount: number;
    requiredCount: number;
    signedCount: number;
  };
  pendingActions?: string[];
  onNavigateToDocuments?: () => void;
}

/* -------------------------------------------------------------------------- */
/*  Main Component                                                            */
/* -------------------------------------------------------------------------- */

export default function SmartLegalReviewChecklist({
  checkpoints,
  savedCheckpoints,
  onChangeCheckpoints,
  onPersistCheckpoints,
  legalDocs,
  attachedDocKeys = [],
  verifiedDocKeys = [],
  esignBundle,
  onViewPdf: _onViewPdf,
  readOnly = false,
  currentUser,
  onOpenLegacyModal,
  nextApprover = "Finance Review",
  onSubmitLegalReview,
  isSubmitting = false,
  isLocked = false,
  lockReason: _lockReason,
  verificationMetrics,
  pendingActions,
  onNavigateToDocuments,
}: SmartLegalReviewChecklistProps) {
  // Expandable sub-control drawers
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});

  // Active saving state per checkpoint
  const [savingCheckpointId, setSavingCheckpointId] = useState<string | null>(null);

  // Expanded optional notes editors for compliant rows
  const [expandedNotes, setExpandedNotes] = useState<Record<string, boolean>>({});

  const reviewerName = useMemo(() => {
    return currentUser?.full_name || currentUser?.name || currentUser?.email || "Legal Manager";
  }, [currentUser]);

  const stageStatus = useMemo(() => isRecordAwaitingLegalReview(legalDocs), [legalDocs]);
  const isAwaitingLegal = stageStatus.awaiting;

  const nowFormatted = useCallback(() => {
    return new Date().toLocaleString("en-US", {
      month: "short",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }, []);

  /* ── 4 Consolidated Checkpoints ── */
  const consolidatedItems = useMemo(() => {
    return deriveConsolidatedCheckpoints(checkpoints);
  }, [checkpoints]);

  /* ── Overall Metrics across 4 Checkpoints ── */
  const globalMetrics = useMemo(() => {
    const total = consolidatedItems.length;
    const compliant = consolidatedItems.filter((c) => c.status === "Compliant").length;
    const pending = consolidatedItems.filter((c) => c.status === "Pending").length;
    const clarification = consolidatedItems.filter((c) => c.status === "Requires Clarification").length;
    const nonCompliant = consolidatedItems.filter(
      (c) => c.status === "Non-Compliant" || c.status === "Exception"
    ).length;
    const notApplicable = consolidatedItems.filter((c) => c.status === "Not Applicable").length;
    const completed = compliant + notApplicable;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;
    const hasUnresolvedIssues = clarification > 0 || nonCompliant > 0;
    const isAllReviewed = pending === 0;
    const isReadyForApproval = isAllReviewed && !hasUnresolvedIssues;

    return {
      total,
      compliant,
      pending,
      clarification,
      nonCompliant,
      notApplicable,
      completed,
      progressPercent,
      hasUnresolvedIssues,
      isAllReviewed,
      isReadyForApproval,
    };
  }, [consolidatedItems]);

  /* ── Checkpoint Dirty Checking against saved backend state ── */
  const isCheckpointDirty = useCallback(
    (checkpoint: ConsolidatedCheckpointItem): boolean => {
      if (!savedCheckpoints || savedCheckpoints.length === 0) return false;
      return checkpoint.subCheckpointIds.some((id) => {
        const current = checkpoints.find((c) => c.id === id);
        const saved = savedCheckpoints.find((c) => c.id === id);
        if (!current && !saved) return false;
        if (!current || !saved) return true;
        return (
          current.status !== saved.status ||
          (current.remarks || "") !== (saved.remarks || "") ||
          JSON.stringify(current.exception || null) !== JSON.stringify(saved.exception || null) ||
          JSON.stringify(current.clarification || null) !== JSON.stringify(saved.clarification || null)
        );
      });
    },
    [checkpoints, savedCheckpoints]
  );

  /* ── Consolidated Outcome Selection ── */
  const handleSelectOutcome = useCallback(
    async (checkpointId: ConsolidatedCheckpointId, newStatus: ChecklistStatus) => {
      if (savingCheckpointId !== null) return;
      if (!isAwaitingLegal) {
        toast.error(stageStatus.reason || "This record is not awaiting Legal Review.", {
          id: "legal-checklist-save",
        });
        return;
      }
      if (readOnly) {
        toast.error("This legal review is read-only and cannot be modified.", {
          id: "legal-checklist-save",
        });
        return;
      }
      if (isLocked) {
        toast.error(
          "Complete Supplier Document Verification and E-Signature in Section A before completing the Legal Compliance Checklist.",
          { id: "legal-checklist-save" }
        );
        return;
      }
      if (currentUser?.role && currentUser.role !== "legal" && currentUser.role !== "admin") {
        toast.error("Only Legal Managers and Administrators have permission to review checkpoints.", {
          id: "legal-checklist-save",
        });
        return;
      }
      if (!legalDocs?.name) {
        toast.error("No active Legal Review record found.", { id: "legal-checklist-save" });
        return;
      }

      const verifiedCount = verificationMetrics?.verifiedCount ?? verifiedDocKeys.length;
      const requiredCount = verificationMetrics?.requiredCount ?? (attachedDocKeys.length || 3);
      const signedCount =
        verificationMetrics?.signedCount ??
        attachedDocKeys.filter((k) => hasDocSignature(esignBundle, k)).length;

      if (verifiedCount < requiredCount) {
        toast.error(
          "All required supplier documents in Section A must be verified before completing checklist checkpoints.",
          { id: "legal-checklist-save" }
        );
        return;
      }
      if (signedCount < requiredCount) {
        toast.error(
          "All required supplier documents in Section A must be electronically signed before completing checklist checkpoints.",
          { id: "legal-checklist-save" }
        );
        return;
      }

      const target = consolidatedItems.find((c) => c.id === checkpointId);
      if (!target) return;

      const nowStr = nowFormatted();
      const baseUpdates: Partial<ConsolidatedCheckpointItem> = {
        status: newStatus,
        reviewedBy: reviewerName,
        reviewedAt: nowStr,
      };

      if (newStatus === "Compliant") {
        baseUpdates.exception = undefined;
        baseUpdates.clarification = undefined;
      } else if (newStatus === "Requires Clarification") {
        baseUpdates.exception = undefined;
        baseUpdates.clarification = target.clarification || {
          inquiry: target.remarks || "",
          owner: "Procurement / Supplier",
          dueDate: "",
        };
      } else if (newStatus === "Non-Compliant" || newStatus === "Exception") {
        baseUpdates.clarification = undefined;
        baseUpdates.exception = target.exception || {
          description: target.remarks || "",
          businessImpact: "",
          requiredResolution: "",
          severity: "Medium",
        };
      } else if (newStatus === "Not Applicable") {
        baseUpdates.exception = undefined;
        baseUpdates.clarification = undefined;
      }

      const updatedSub = syncSubCheckpointsFromConsolidated(
        checkpoints,
        checkpointId,
        baseUpdates
      );

      // Immediately reflect outcome locally
      onChangeCheckpoints(updatedSub);

      // Immediately persist Compliant and Not Applicable actions to backend ERPNext
      if (newStatus === "Compliant" || newStatus === "Not Applicable") {
        setSavingCheckpointId(checkpointId);
        try {
          await onPersistCheckpoints(updatedSub);
          toast.success(
            newStatus === "Compliant"
              ? `Marked "${target.name}" as Compliant`
              : `Marked "${target.name}" as Not Applicable`,
            { id: "legal-checklist-save" }
          );
        } catch (err) {
          toast.error(
            err instanceof Error ? err.message : "Failed to persist checkpoint status to ERPNext.",
            { id: "legal-checklist-save" }
          );
        } finally {
          setSavingCheckpointId(null);
        }
      } else {
        // Expand structured input drawer for Exception or Clarification details
        setExpandedDetails((prev) => ({ ...prev, [checkpointId]: true }));
        toast(
          newStatus === "Requires Clarification"
            ? `Please specify clarification inquiry details and click Save Changes.`
            : `Please provide exception details and click Save Changes.`,
          { id: "legal-checklist-save", icon: "📝" }
        );
      }
    },
    [
      savingCheckpointId,
      isAwaitingLegal,
      stageStatus.reason,
      readOnly,
      isLocked,
      currentUser,
      legalDocs,
      verificationMetrics,
      verifiedDocKeys.length,
      attachedDocKeys,
      esignBundle,
      consolidatedItems,
      nowFormatted,
      reviewerName,
      checkpoints,
      onChangeCheckpoints,
      onPersistCheckpoints,
    ]
  );

  /* ── Save Checkpoint Review ── */
  const handleSaveCheckpoint = async (checkpoint: ConsolidatedCheckpointItem) => {
    if (savingCheckpointId !== null) return;
    if (!isAwaitingLegal) {
      toast.error(stageStatus.reason || "This record is not awaiting Legal Review.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (readOnly) {
      toast.error("This legal review is read-only and cannot be modified.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (isLocked) {
      toast.error("Complete Supplier Document Verification and E-Signature in Section A first.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (checkpoint.status === "Non-Compliant" || checkpoint.status === "Exception") {
      if (!checkpoint.exception?.description?.trim() && !checkpoint.remarks?.trim()) {
        toast.error("Please provide an Exception Description before saving.", {
          id: "legal-checklist-save",
        });
        return;
      }
    }
    if (checkpoint.status === "Requires Clarification") {
      if (!checkpoint.clarification?.inquiry?.trim() && !checkpoint.remarks?.trim()) {
        toast.error("Please specify the Clarification Inquiry before saving.", {
          id: "legal-checklist-save",
        });
        return;
      }
    }
    setSavingCheckpointId(checkpoint.id);
    try {
      await onPersistCheckpoints(checkpoints);
      toast.success(`${checkpoint.name} saved successfully`, {
        id: "legal-checklist-save",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save checkpoint review.", {
        id: "legal-checklist-save",
      });
    } finally {
      setSavingCheckpointId(null);
    }
  };

  /* ── Mark All Remaining Checkpoints Compliant (Fast Bulk Review) ── */
  const handleMarkAllCompliant = useCallback(async () => {
    if (savingCheckpointId !== null) return;
    if (!isAwaitingLegal) {
      toast.error(stageStatus.reason || "This record is not awaiting Legal Review.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (readOnly) {
      toast.error("This legal review is read-only and cannot be modified.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (isLocked) {
      toast.error(
        "Complete Supplier Document Verification and E-Signature in Section A before completing the Legal Compliance Checklist.",
        { id: "legal-checklist-save" }
      );
      return;
    }
    if (currentUser?.role && currentUser.role !== "legal" && currentUser.role !== "admin") {
      toast.error("Only Legal Managers and Administrators have permission to review checkpoints.", {
        id: "legal-checklist-save",
      });
      return;
    }
    if (!legalDocs?.name) {
      toast.error("No active Legal Review record found.", { id: "legal-checklist-save" });
      return;
    }

    const verifiedCount = verificationMetrics?.verifiedCount ?? verifiedDocKeys.length;
    const requiredCount = verificationMetrics?.requiredCount ?? (attachedDocKeys.length || 3);
    const signedCount =
      verificationMetrics?.signedCount ??
      attachedDocKeys.filter((k) => hasDocSignature(esignBundle, k)).length;

    if (verifiedCount < requiredCount || signedCount < requiredCount) {
      toast.error(
        "All required supplier documents in Section A must be verified and e-signed first.",
        { id: "legal-checklist-save" }
      );
      return;
    }

    const nowStr = nowFormatted();
    let currentSub = [...checkpoints];
    for (const c of consolidatedItems) {
      if (c.status !== "Compliant" && c.status !== "Not Applicable") {
        currentSub = syncSubCheckpointsFromConsolidated(currentSub, c.id, {
          status: "Compliant",
          reviewedBy: reviewerName,
          reviewedAt: nowStr,
          exception: undefined,
          clarification: undefined,
        });
      }
    }

    onChangeCheckpoints(currentSub);
    setSavingCheckpointId("all");
    try {
      await onPersistCheckpoints(currentSub);
      toast.success("All 4 checkpoints marked Compliant and saved.", {
        id: "legal-checklist-save",
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save checklist to ERPNext.", {
        id: "legal-checklist-save",
      });
    } finally {
      setSavingCheckpointId(null);
    }
  }, [
    savingCheckpointId,
    isAwaitingLegal,
    stageStatus.reason,
    readOnly,
    isLocked,
    currentUser,
    legalDocs,
    verificationMetrics,
    verifiedDocKeys.length,
    attachedDocKeys,
    esignBundle,
    checkpoints,
    consolidatedItems,
    nowFormatted,
    reviewerName,
    onChangeCheckpoints,
    onPersistCheckpoints,
  ]);

  /* ── Update remarks on consolidated checkpoint ── */
  const handleUpdateRemarks = useCallback(
    (checkpointId: ConsolidatedCheckpointId, text: string) => {
      if (readOnly) return;
      const updatedSub = syncSubCheckpointsFromConsolidated(checkpoints, checkpointId, {
        remarks: text,
        reviewedBy: reviewerName,
        reviewedAt: nowFormatted(),
      });
      onChangeCheckpoints(updatedSub);
    },
    [readOnly, checkpoints, reviewerName, nowFormatted, onChangeCheckpoints]
  );

  /* ── Update structured exception ── */
  const handleUpdateException = useCallback(
    (checkpointId: ConsolidatedCheckpointId, exception: Partial<CheckpointExceptionDetails>) => {
      if (readOnly) return;
      const target = consolidatedItems.find((c) => c.id === checkpointId);
      const currentEx = target?.exception || {
        description: "",
        businessImpact: "",
        requiredResolution: "",
        severity: "Medium",
      };
      const updatedEx = { ...currentEx, ...exception };
      const updatedSub = syncSubCheckpointsFromConsolidated(checkpoints, checkpointId, {
        exception: updatedEx,
        remarks: updatedEx.description,
        reviewedBy: reviewerName,
        reviewedAt: nowFormatted(),
      });
      onChangeCheckpoints(updatedSub);
    },
    [readOnly, consolidatedItems, checkpoints, reviewerName, nowFormatted, onChangeCheckpoints]
  );

  /* ── Update structured clarification ── */
  const handleUpdateClarification = useCallback(
    (checkpointId: ConsolidatedCheckpointId, clarification: Partial<CheckpointClarificationDetails>) => {
      if (readOnly) return;
      const target = consolidatedItems.find((c) => c.id === checkpointId);
      const currentCl = target?.clarification || {
        inquiry: "",
        owner: "Procurement / Supplier",
        dueDate: "",
      };
      const updatedCl = { ...currentCl, ...clarification };
      const updatedSub = syncSubCheckpointsFromConsolidated(checkpoints, checkpointId, {
        clarification: updatedCl,
        remarks: updatedCl.inquiry,
        reviewedBy: reviewerName,
        reviewedAt: nowFormatted(),
      });
      onChangeCheckpoints(updatedSub);
    },
    [readOnly, consolidatedItems, checkpoints, reviewerName, nowFormatted, onChangeCheckpoints]
  );

  /* ───────────────────────────────────────────────────────────────────────── */
  /*  1. LOCKED STATE (If Document Verification or E-Signatures are Incomplete) */
  /* ───────────────────────────────────────────────────────────────────────── */
  if (isLocked) {
    const verifiedCount = verificationMetrics?.verifiedCount ?? verifiedDocKeys.length;
    const requiredCount = verificationMetrics?.requiredCount ?? (attachedDocKeys.length || 3);
    const signedCount = verificationMetrics?.signedCount ?? attachedDocKeys.filter(k => hasDocSignature(esignBundle, k)).length;

    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 sm:p-8 text-center space-y-4 shadow-xs">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 ring-1 ring-amber-200">
          <Lock className="h-7 w-7" />
        </div>
        <div>
          <h4 className="text-base sm:text-lg font-bold text-amber-950">
            Legal Compliance Review — Locked
          </h4>
          <p className="mt-1 text-xs sm:text-sm text-amber-800 max-w-lg mx-auto leading-relaxed">
            Complete the required supplier document verification and e-signatures to continue with Legal Compliance Review.
          </p>
        </div>

        {/* Verification & E-Signature Metrics */}
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-2xs">
            <FileCheck2 className="h-4 w-4 text-amber-600" />
            Documents Verified: <strong className="tabular-nums font-bold">{verifiedCount} / {requiredCount}</strong>
          </span>
          <span className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-white px-3.5 py-2 text-xs font-semibold text-amber-950 shadow-2xs">
            <ShieldAlert className="h-4 w-4 text-amber-600" />
            Signatures Completed: <strong className="tabular-nums font-bold">{signedCount} / {requiredCount}</strong>
          </span>
        </div>

        {/* Pending Actions List */}
        {pendingActions && pendingActions.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-white p-3.5 max-w-md mx-auto text-left text-xs text-amber-950 shadow-2xs">
            <p className="font-bold text-[11px] uppercase tracking-wider text-amber-900 mb-1.5">
              Remaining Signature Actions:
            </p>
            <ul className="list-disc list-inside space-y-1 text-xs text-amber-800">
              {pendingActions.map((action, i) => (
                <li key={i}>{action}</li>
              ))}
            </ul>
          </div>
        )}

        {onNavigateToDocuments && (
          <div className="pt-2">
            <button
              type="button"
              onClick={onNavigateToDocuments}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-amber-800 transition"
            >
              <ArrowUp className="h-4 w-4" />
              <span>Complete Documents &amp; E-Signatures in Section A</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  /* ───────────────────────────────────────────────────────────────────────── */
  /*  2. UNLOCKED STATE (4 Consolidated Checkpoints)                           */
  /* ───────────────────────────────────────────────────────────────────────── */

  return (
    <div className="space-y-5">
      {/* ── Status Banner when Record is Not Awaiting Legal Review ── */}
      {!isAwaitingLegal && (
        <div
          role="alert"
          className="rounded-2xl border border-blue-200 bg-blue-50/80 p-4 sm:p-5 flex items-start gap-3.5 shadow-2xs"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 ring-1 ring-blue-200">
            <Lock className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h4 className="text-sm font-bold text-blue-950">
                Checklist Read-Only — Not Awaiting Legal Review
              </h4>
              <span className="rounded-full bg-blue-100 px-2.5 py-0.5 text-[10px] font-bold text-blue-800 border border-blue-200">
                Current Stage: {stageStatus.currentStage || stageStatus.reviewStatus || "Advanced"}
              </span>
            </div>
            <p className="mt-1 text-xs text-blue-800 leading-relaxed">
              {stageStatus.reason} Checkpoints cannot be edited or saved because the record is not in an active Legal Review stage.
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-3 text-[11px] text-blue-900 font-medium">
              <span>Current Owner: <strong>{stageStatus.currentOwner || "Unknown"}</strong></span>
              <span>•</span>
              <span>Review Status: <strong>{stageStatus.reviewStatus || "Submitted"}</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* ── Progress Summary ── */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs transition-all">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700 ring-1 ring-blue-200 shrink-0">
              <Sparkles className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                <span>Legal Review Progress:</span>
                <span className="font-normal text-slate-600">
                  <strong className="text-slate-900 font-bold tabular-nums">
                    {globalMetrics.completed}
                  </strong>{" "}
                  of 4 checkpoints reviewed
                  {" · "}
                  <strong className="text-emerald-700 font-bold tabular-nums">
                    {globalMetrics.compliant}
                  </strong>{" "}
                  compliant
                  {globalMetrics.pending > 0 ? (
                    <>
                      {" · "}
                      <strong className="text-amber-700 font-bold tabular-nums">
                        {globalMetrics.pending}
                      </strong>{" "}
                      pending
                    </>
                  ) : (
                    <>
                      {" · "}
                      <span className="text-slate-500">0 pending</span>
                    </>
                  )}
                  {globalMetrics.clarification > 0 && (
                    <>
                      {" · "}
                      <strong className="text-amber-700 font-bold tabular-nums">
                        {globalMetrics.clarification}
                      </strong>{" "}
                      clarification
                    </>
                  )}
                  {globalMetrics.nonCompliant > 0 && (
                    <>
                      {" · "}
                      <strong className="text-rose-700 font-bold tabular-nums">
                        {globalMetrics.nonCompliant}
                      </strong>{" "}
                      non-compliant
                    </>
                  )}
                  {globalMetrics.notApplicable > 0 && (
                    <>
                      {" · "}
                      <strong className="text-slate-700 font-bold tabular-nums">
                        {globalMetrics.notApplicable}
                      </strong>{" "}
                      N/A
                    </>
                  )}
                  {" · "}
                  Completion:{" "}
                  <strong className="text-slate-900 font-bold tabular-nums">
                    {globalMetrics.progressPercent}%
                  </strong>
                </span>
              </h3>
            </div>
          </div>

          {!readOnly && isAwaitingLegal && !isLocked && globalMetrics.pending > 0 && (
            <div className="shrink-0">
              <button
                type="button"
                disabled={savingCheckpointId !== null || readOnly || !isAwaitingLegal}
                onClick={() => void handleMarkAllCompliant()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-1.5 text-xs font-bold text-emerald-800 shadow-2xs hover:bg-emerald-100 hover:border-emerald-400 transition cursor-pointer disabled:opacity-50"
                title="Mark all pending checkpoints as Compliant and save to ERPNext"
              >
                {savingCheckpointId === "all" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-700" />
                ) : (
                  <CheckCheck className="h-3.5 w-3.5 text-emerald-700" />
                )}
                <span>{savingCheckpointId === "all" ? "Saving All..." : "Mark All Compliant"}</span>
              </button>
            </div>
          )}
        </div>

        {/* Global Progress Bar */}
        <div className="mt-3">
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 border border-slate-200">
            <div
              className={`h-full transition-all duration-300 ${
                globalMetrics.isReadyForApproval
                  ? "bg-emerald-500"
                  : globalMetrics.hasUnresolvedIssues
                  ? "bg-amber-500"
                  : "bg-blue-600"
              }`}
              style={{ width: `${globalMetrics.progressPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* ── Prominent Ready for Submission Card ── */}
      {globalMetrics.isReadyForApproval && (
        <div className="rounded-2xl border border-emerald-200 bg-gradient-to-r from-emerald-50/90 via-emerald-50/50 to-white p-4 sm:p-5 shadow-xs transition-all">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3.5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 ring-1 ring-emerald-200">
                <CheckCheck className="h-5 w-5" />
              </span>
              <div>
                <h4 className="text-base font-bold text-emerald-950 flex items-center gap-2 flex-wrap">
                  <span>Legal Review Completed — Ready for Submission</span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                    4/4 Checkpoints Compliant
                  </span>
                </h4>
                <p className="mt-1 text-xs text-emerald-800">
                  All mandatory legal checks have been reviewed. Your review is ready for submission.
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-emerald-950">
                  <span>
                    <strong className="text-emerald-900">Next Step:</strong> Submit Legal Review to Finance Review
                  </span>
                  <span className="text-emerald-300">•</span>
                  <span>
                    <strong className="text-emerald-900">Next Approver:</strong>{" "}
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 font-bold text-emerald-900 border border-emerald-200">
                      {nextApprover}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            {onSubmitLegalReview && (
              <div className="shrink-0 self-end sm:flex sm:self-center">
                <button
                  type="button"
                  onClick={onSubmitLegalReview}
                  disabled={isSubmitting || readOnly}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-xs font-bold text-white shadow-xs hover:bg-emerald-700 transition disabled:cursor-not-allowed disabled:opacity-50"
                  title="Submit Legal Review to Finance Review"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{isSubmitting ? "Submitting..." : "Submit Legal Review"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 4 Consolidated Checkpoint Cards ── */}
      <div className="space-y-4">
        {consolidatedItems.map((chk) => {
          const isCompliant = chk.status === "Compliant";
          const isPending = chk.status === "Pending";
          const isClarify = chk.status === "Requires Clarification";
          const isException = chk.status === "Exception" || chk.status === "Non-Compliant";
          const isNA = chk.status === "Not Applicable";
          const dirty = isCheckpointDirty(chk);
          const isSaving = savingCheckpointId === chk.id;
          const showNotesField = expandedNotes[chk.id] || Boolean(chk.remarks);
          const showSubControls = expandedDetails[chk.id];

          // Underlying sub-items
          const subItems = checkpoints.filter((c) => chk.subCheckpointIds.includes(c.id));

          return (
            <div
              key={chk.id}
              className={`overflow-hidden rounded-2xl border transition-all ${
                isException
                  ? "border-rose-300 bg-rose-50/20 ring-1 ring-rose-200"
                  : isClarify
                  ? "border-amber-300 bg-amber-50/20 ring-1 ring-amber-200"
                  : isCompliant
                  ? "border-emerald-200 bg-emerald-50/10"
                  : isNA
                  ? "border-slate-300 bg-slate-50/40"
                  : "border-slate-200 bg-white shadow-2xs"
              }`}
            >
              {/* Checkpoint Header */}
              <div className="p-4 sm:p-5">
                <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  {/* Left: Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-100 text-blue-800 text-xs font-bold shrink-0">
                        {chk.number}
                      </span>
                      <h4 className="text-sm font-bold text-slate-900">
                        Checkpoint {chk.number} — {chk.name}
                      </h4>
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                        {chk.subCheckpointIds.length} Controls Consolidated
                      </span>
                      {isCompliant && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          <CheckCircle2 className="h-3 w-3" /> Compliant
                        </span>
                      )}
                      {isPending && (
                        <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[9px] font-bold text-amber-700 border border-amber-200 uppercase tracking-wider">
                          Pending Review
                        </span>
                      )}
                      {isClarify && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                          <HelpCircle className="h-3 w-3" /> Clarification Required
                        </span>
                      )}
                      {isException && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                          <AlertTriangle className="h-3 w-3" /> Non-Compliant / Exception
                        </span>
                      )}
                      {isNA && (
                        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[9px] font-bold text-slate-700">
                          Not Applicable
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                      {chk.description}
                    </p>

                    {/* Reviewer Audit Stamp */}
                    {chk.reviewedAt && (
                      <p className="flex items-center gap-1.5 text-[10px] text-slate-400 mt-1.5">
                        <User className="h-3 w-3 text-slate-400" />
                        <span>
                          Reviewed by{" "}
                          <strong className="text-slate-600">
                            {chk.reviewedBy || "Legal Manager"}
                          </strong>{" "}
                          on {chk.reviewedAt}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Right: Outcome Actions & Dirty Save */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 self-start">
                    {/* Outcome Selector Buttons */}
                    <button
                      type="button"
                      disabled={readOnly || !isAwaitingLegal || isSaving || savingCheckpointId !== null}
                      onClick={() => void handleSelectOutcome(chk.id, "Compliant")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                        isCompliant
                          ? "bg-emerald-600 text-white font-bold shadow-xs ring-1 ring-emerald-600"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/70 hover:text-emerald-800"
                      } ${isSaving ? "opacity-75" : ""}`}
                    >
                      {isSaving ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                      ) : (
                        <CheckCircle2
                          className={`h-3.5 w-3.5 ${isCompliant ? "text-white" : "text-emerald-600"}`}
                        />
                      )}
                      <span>{isSaving ? "Saving..." : "Compliant"}</span>
                    </button>

                    <button
                      type="button"
                      disabled={readOnly || !isAwaitingLegal || isSaving || savingCheckpointId !== null}
                      onClick={() => void handleSelectOutcome(chk.id, "Requires Clarification")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                        isClarify
                          ? "bg-amber-600 text-white font-bold shadow-xs ring-1 ring-amber-600"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50/70 hover:text-amber-800"
                      }`}
                    >
                      <HelpCircle
                        className={`h-3.5 w-3.5 ${isClarify ? "text-white" : "text-amber-600"}`}
                      />
                      <span>Needs Clarification</span>
                    </button>

                    <button
                      type="button"
                      disabled={readOnly || !isAwaitingLegal || isSaving || savingCheckpointId !== null}
                      onClick={() => void handleSelectOutcome(chk.id, "Non-Compliant")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer disabled:cursor-not-allowed ${
                        isException
                          ? "bg-rose-600 text-white font-bold shadow-xs ring-1 ring-rose-600"
                          : "border border-slate-200 bg-white text-slate-700 hover:border-rose-300 hover:bg-rose-50/70 hover:text-rose-800"
                      }`}
                    >
                      <AlertTriangle
                        className={`h-3.5 w-3.5 ${isException ? "text-white" : "text-rose-600"}`}
                      />
                      <span>Non-Compliant</span>
                    </button>

                    <button
                      type="button"
                      disabled={readOnly || !isAwaitingLegal || isSaving || savingCheckpointId !== null}
                      onClick={() => void handleSelectOutcome(chk.id, "Not Applicable")}
                      className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition cursor-pointer disabled:cursor-not-allowed ${
                        isNA
                          ? "bg-slate-700 text-white font-semibold shadow-xs"
                          : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                      }`}
                      title="Mark as Not Applicable (requires legal justification)"
                    >
                      <span>N/A</span>
                    </button>

                    {/* Dirty Save Button */}
                    {!readOnly && isAwaitingLegal && dirty && (
                      <div className="flex items-center gap-1.5 ml-1">
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700 ring-1 ring-amber-200">
                          Unsaved
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleSaveCheckpoint(chk)}
                          disabled={isSaving || savingCheckpointId !== null || readOnly || !isAwaitingLegal}
                          className="inline-flex items-center gap-1 rounded-lg border border-blue-500 bg-blue-600 px-2.5 py-1 text-xs font-bold text-white shadow-2xs hover:bg-blue-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                          title="Save changes for this checkpoint"
                        >
                          <Save className={`h-3 w-3 ${isSaving ? "animate-spin" : ""}`} />
                          <span>{isSaving ? "Saving..." : "Save Changes"}</span>
                        </button>
                      </div>
                    )}
                    {!readOnly && !dirty && isCompliant && (
                      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200 ml-1">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        <span>Saved ✓</span>
                      </span>
                    )}
                  </div>
                </div>

                {/* ── Contextual Details / Observations ── */}
                {/* 1. Compliant: Compact Optional Notes */}
                {isCompliant && (
                  <div className="mt-3 pt-2.5 border-t border-slate-100/90 text-xs">
                    {chk.remarks && !showNotesField && (
                      <div className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-1.5 text-xs text-slate-600 mb-1.5">
                        <span className="font-semibold text-slate-700">Observation:</span> {chk.remarks}
                      </div>
                    )}
                    {showNotesField ? (
                      <div className="w-full">
                        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                          Legal Observation / Compliance Covenants Note (Optional):
                        </label>
                        <textarea
                          value={chk.remarks || ""}
                          disabled={readOnly}
                          onChange={(e) => handleUpdateRemarks(chk.id, e.target.value)}
                          rows={1}
                          placeholder="Add any specific clause references or compliance observations..."
                          className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-800 focus:border-blue-500 focus:outline-none"
                        />
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setExpandedNotes((prev) => ({ ...prev, [chk.id]: true }))}
                        className="text-[11px] text-blue-600 hover:text-blue-800 hover:underline"
                      >
                        {chk.remarks ? "Edit legal observation" : "+ Add optional legal observation"}
                      </button>
                    )}
                  </div>
                )}

                {/* 2. Needs Clarification: Mandatory Inquiry */}
                {isClarify && (
                  <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 space-y-2">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                      <HelpCircle className="h-3.5 w-3.5 text-amber-700" />
                      Clarification Inquiry <span className="text-rose-600">* (Mandatory)</span>
                    </label>
                    <textarea
                      value={chk.clarification?.inquiry ?? chk.remarks ?? ""}
                      disabled={readOnly}
                      onChange={(e) => handleUpdateClarification(chk.id, { inquiry: e.target.value })}
                      rows={2}
                      placeholder="Specify what additional documentation, term revisions, or compliance clarifications are required..."
                      className="w-full rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-amber-500 focus:outline-none"
                    />
                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      <div>
                        <label className="text-[10px] font-medium text-slate-600 block mb-0.5">
                          Assigned Action Owner:
                        </label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={chk.clarification?.owner ?? "Procurement / Supplier"}
                          onChange={(e) => handleUpdateClarification(chk.id, { owner: e.target.value })}
                          className="w-full rounded border border-amber-200 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-medium text-slate-600 block mb-0.5">
                          Clarification Due Date:
                        </label>
                        <input
                          type="date"
                          disabled={readOnly}
                          value={chk.clarification?.dueDate ?? ""}
                          onChange={(e) => handleUpdateClarification(chk.id, { dueDate: e.target.value })}
                          className="w-full rounded border border-amber-200 bg-white px-2 py-1 text-xs"
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. Non-Compliant / Exception: Mandatory Corrective Action */}
                {isException && (
                  <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50/70 p-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold uppercase tracking-wider text-rose-900 flex items-center gap-1.5">
                        <AlertTriangle className="h-3.5 w-3.5 text-rose-700" />
                        Legal Non-Compliance / Exception Details <span className="text-rose-600">*</span>
                      </label>
                      <select
                        disabled={readOnly}
                        value={chk.exception?.severity ?? "Medium"}
                        onChange={(e) =>
                          handleUpdateException(chk.id, {
                            severity: e.target.value as CheckpointExceptionDetails["severity"],
                          })
                        }
                        className="rounded border border-rose-300 bg-white px-2 py-0.5 text-xs font-bold text-rose-800"
                      >
                        <option value="Low">Low</option>
                        <option value="Medium">Medium</option>
                        <option value="High">High</option>
                        <option value="Critical">Critical</option>
                      </select>
                    </div>

                    <textarea
                      value={chk.exception?.description ?? chk.remarks ?? ""}
                      disabled={readOnly}
                      onChange={(e) => handleUpdateException(chk.id, { description: e.target.value })}
                      rows={2}
                      placeholder="Describe the legal non-compliance, statutory deviation, or unaccepted covenant..."
                      className="w-full rounded-lg border border-rose-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-rose-500 focus:outline-none"
                    />

                    <div>
                      <label className="text-[10px] font-semibold text-rose-800 block mb-0.5">
                        Required Corrective Action / Resolution <span className="text-rose-600">*</span>:
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={chk.exception?.requiredResolution ?? ""}
                        onChange={(e) => handleUpdateException(chk.id, { requiredResolution: e.target.value })}
                        placeholder="Specify mandatory contract clause adjustment or condition..."
                        className="w-full rounded border border-rose-300 bg-white px-2 py-1 text-xs text-slate-900"
                      />
                    </div>
                  </div>
                )}

                {/* 4. Not Applicable: Mandatory Legal Justification */}
                {isNA && (
                  <div className="mt-3 rounded-lg border border-slate-300 bg-slate-100/70 p-3 space-y-1.5">
                    <label className="text-[11px] font-bold uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                      <Scale className="h-3.5 w-3.5 text-slate-600" />
                      Legal Justification for Non-Applicability <span className="text-rose-600">* (Mandatory)</span>
                    </label>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={chk.remarks || ""}
                      onChange={(e) => handleUpdateRemarks(chk.id, e.target.value)}
                      placeholder="State the statutory reason why this checkpoint does not apply..."
                      className="w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-slate-500 focus:outline-none"
                    />
                  </div>
                )}

                {/* ── Expandable Details: Underlying Controls Audit Trace ── */}
                <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedDetails((prev) => ({ ...prev, [chk.id]: !prev[chk.id] }))
                    }
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                  >
                    {showSubControls ? (
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span>
                      {showSubControls ? "Hide" : "View"} Underlying Controls &amp; Scope ({subItems.length} Controls)
                    </span>
                  </button>

                  {onOpenLegacyModal && (
                    <button
                      type="button"
                      disabled={readOnly || !isAwaitingLegal}
                      onClick={() => {
                        if (!isAwaitingLegal) {
                          toast.error(stageStatus.reason || "This record is not awaiting Legal Review.", {
                            id: "legal-checklist-save",
                          });
                          return;
                        }
                        onOpenLegacyModal(subItems[0]);
                      }}
                      className="text-[11px] text-blue-600 hover:text-blue-800 hover:underline disabled:text-slate-400 disabled:no-underline disabled:cursor-not-allowed"
                    >
                      Detailed Exception Form
                    </button>
                  )}
                </div>

                {showSubControls && (
                  <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 text-xs">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1">
                      Consolidated Control Scope:
                    </div>
                    <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-700 mb-2">
                      {chk.scope.map((item, idx) => (
                        <li key={idx}>{item}</li>
                      ))}
                    </ul>

                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-1 pt-1 border-t border-slate-200">
                      Underlying Control Traceability &amp; Records:
                    </div>
                    <div className="space-y-1.5">
                      {subItems.map((sub) => (
                        <div
                          key={sub.id}
                          className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px]"
                        >
                          <div>
                            <span className="font-bold text-slate-800">{sub.point}</span>
                            <span className="ml-2 font-mono text-[10px] text-slate-400">({sub.id})</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                sub.status === "Compliant"
                                  ? "bg-emerald-50 text-emerald-700"
                                  : sub.status === "Not Applicable"
                                  ? "bg-slate-100 text-slate-700"
                                  : "bg-amber-50 text-amber-700"
                              }`}
                            >
                              {sub.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
