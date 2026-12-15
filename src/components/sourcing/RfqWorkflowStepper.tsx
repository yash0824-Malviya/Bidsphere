import { memo, useMemo } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  FilePlus,
  Loader2,
  RefreshCw,
  ShoppingCart,
  Sparkles,
  Wallet,
} from "lucide-react";
import type {
  RfqBusinessActionGuidance,
  RfqBusinessStepperStage,
} from "../../api/rfqProcurementWorkflow";
import { formatCurrency } from "../../utils/format";

export interface RfqWorkflowStepperProps {
  stages: RfqBusinessStepperStage[];
  guidance: RfqBusinessActionGuidance;
  onPrimaryAction: (actionType: string) => void;
  onSecondaryAction?: (action: string) => void;
  isLoading?: boolean;
  disabled?: boolean;

  // Optional contextual data to enrich next-action banner messages
  budgetValidation?: {
    status: "Validated" | "Insufficient" | "Pending";
    rfqAmount: number;
    availableBudget: number;
    shortfall: number;
  };
  supplierCount?: number;
  quotedCount?: number;
  deadlineDisplay?: string;
  selectedSupplierName?: string | null;
  poName?: string | null;
  canCreatePO?: boolean;
}

export type FiveStageVisualState = "completed" | "current" | "blocked" | "upcoming";

export interface FiveStageItem {
  id: "draft" | "budget" | "invitations" | "quotations" | "award";
  number: number;
  label: string;
  statusLabel: string;
  state: FiveStageVisualState;
}

export const RfqWorkflowStepper = memo(function RfqWorkflowStepper({
  stages,
  guidance,
  onPrimaryAction,
  onSecondaryAction,
  isLoading = false,
  disabled = false,
  budgetValidation,
  supplierCount = 0,
  quotedCount = 0,
  deadlineDisplay,
  selectedSupplierName,
  poName,
  canCreatePO = false,
}: RfqWorkflowStepperProps) {
  // ── Map the 7 internal stages to the 5 canonical business stages ──────────
  const fiveStages: FiveStageItem[] = useMemo(() => {
    // 1. RFQ Draft (Stage 1 & 3 of 7)
    // Completed once RFQ is submitted (stage 3 completed) or when created
    const rfqDraftStage = stages.find((s) => s.id === "rfq_draft");
    const rfqSubStage = stages.find((s) => s.id === "rfq_submission");
    const isSubmitted = rfqSubStage?.state === "completed";

    // 2. Budget Check (Stage 2 of 7)
    const budgetStage = stages.find((s) => s.id === "budget_validation");
    const isBudgetValidated =
      budgetValidation?.status === "Validated" ||
      budgetStage?.state === "completed";
    const isBudgetShortfall =
      budgetValidation?.status === "Insufficient" ||
      budgetStage?.state === "blocked";
    const isBudgetPending =
      budgetValidation?.status === "Pending" ||
      budgetStage?.state === "current";

    // 3. Supplier Invitations (Stage 4 of 7)
    const invStage = stages.find((s) => s.id === "supplier_invitations");
    const hasInvitedSuppliers = (supplierCount > 0) || invStage?.state === "completed";

    // 4. Supplier Quotations (Stage 5 of 7)
    const quoteStage = stages.find((s) => s.id === "supplier_quotations");
    const hasQuotes = (quotedCount > 0) || quoteStage?.state === "completed";

    // 5. Evaluation & Award (Stage 6 & 7 of 7)
    const aiStage = stages.find((s) => s.id === "ai_evaluation");
    const awardStage = stages.find((s) => s.id === "award_po");
    const isPoCreated = awardStage?.state === "completed" || Boolean(poName && poName !== "—");

    // Stage 1: RFQ Draft
    const s1State: FiveStageVisualState = isSubmitted
      ? "completed"
      : rfqDraftStage?.state === "completed" && isBudgetPending
        ? "completed"
        : "completed";
    const s1Status = isSubmitted ? "Submitted" : "Draft Created";

    // Stage 2: Budget Check
    let s2State: FiveStageVisualState = "upcoming";
    let s2Status = "Pending";
    if (isBudgetValidated) {
      s2State = "completed";
      s2Status = "Validated";
    } else if (isBudgetShortfall) {
      s2State = "blocked";
      s2Status = "Shortfall";
    } else if (isBudgetPending) {
      s2State = "current";
      s2Status = "Pending";
    }

    // Stage 3: Supplier Invitations
    let s3State: FiveStageVisualState = "upcoming";
    let s3Status = "Upcoming";
    if (!isSubmitted) {
      s3State = "upcoming";
      s3Status = "Upcoming";
    } else if (hasInvitedSuppliers) {
      s3State = "completed";
      s3Status = supplierCount > 0 ? `${supplierCount} Invited` : "Invited";
    } else {
      s3State = "current";
      s3Status = "Pending Invites";
    }

    // Stage 4: Supplier Quotations
    let s4State: FiveStageVisualState = "upcoming";
    let s4Status = "Upcoming";
    if (!isSubmitted || !hasInvitedSuppliers) {
      s4State = "upcoming";
      s4Status = "Upcoming";
    } else if (hasQuotes) {
      s4State = "completed";
      s4Status = quotedCount > 0 ? `${quotedCount} Received` : "Received";
    } else {
      s4State = "current";
      s4Status = "Awaiting Quotes";
    }

    // Stage 5: Evaluation & Award
    let s5State: FiveStageVisualState = "upcoming";
    let s5Status = "Upcoming";
    if (isPoCreated) {
      s5State = "completed";
      s5Status = "Awarded";
    } else if (awardStage?.state === "current" || selectedSupplierName) {
      s5State = "current";
      s5Status = "Supplier Selected";
    } else if (aiStage?.state === "completed") {
      s5State = "current";
      s5Status = "Evaluated";
    } else if (hasQuotes) {
      s5State = "current";
      s5Status = "Ready for AI";
    } else {
      s5State = "upcoming";
      s5Status = "Upcoming";
    }

    return [
      { id: "draft", number: 1, label: "RFQ Draft", statusLabel: s1Status, state: s1State },
      { id: "budget", number: 2, label: "Budget Check", statusLabel: s2Status, state: s2State },
      { id: "invitations", number: 3, label: "Supplier Invitations", statusLabel: s3Status, state: s3State },
      { id: "quotations", number: 4, label: "Supplier Quotations", statusLabel: s4Status, state: s4State },
      { id: "award", number: 5, label: "Evaluation & Award", statusLabel: s5Status, state: s5State },
    ];
  }, [stages, budgetValidation, supplierCount, quotedCount, selectedSupplierName, poName]);

  // ── Compute clean next-action banner details ──────────────────────────────
  const banner = useMemo(() => {
    const isBudgetShortfall =
      budgetValidation?.status === "Insufficient" ||
      stages.some((s) => s.id === "budget_validation" && s.state === "blocked");
    const isBudgetValidated =
      budgetValidation?.status === "Validated" ||
      stages.some((s) => s.id === "budget_validation" && s.state === "completed");
    const rfqSubStage = stages.find((s) => s.id === "rfq_submission");
    const isSubmitted = rfqSubStage?.state === "completed";

    // 1. Budget Shortfall
    if (isBudgetShortfall && !isSubmitted) {
      const shortfallAmt = budgetValidation?.shortfall ?? 0;
      return {
        tone: "amber" as const,
        icon: AlertTriangle,
        message: shortfallAmt > 0
          ? `Budget shortfall detected (${formatCurrency(shortfallAmt)}) — requires additional budget approval before submission.`
          : "Budget shortfall detected — requires additional budget approval before submission.",
        primaryAction: "check_budget",
        primaryLabel: "Request Additional Budget",
        primaryIcon: FilePlus,
        secondaryAction: onSecondaryAction ? "recheck_budget" : undefined,
      };
    }

    // 2. Budget Validated & Draft -> Ready to Submit
    // Informational success message only: "Submit RFQ" is owned exclusively by the main RFQ Header.
    if (isBudgetValidated && !isSubmitted) {
      return {
        tone: "emerald" as const,
        icon: CheckCircle2,
        message: "Budget verified — ready for RFQ submission to suppliers.",
        primaryAction: null,
        primaryLabel: null,
        primaryIcon: null,
      };
    }

    // 3. Draft & Budget Check Pending
    if (!isSubmitted) {
      return {
        tone: "blue" as const,
        icon: Wallet,
        message: "Budget validation pending — verify available approved budget before submitting the RFQ.",
        primaryAction: "check_budget",
        primaryLabel: "Check Budget",
        primaryIcon: Wallet,
      };
    }

    // 4. RFQ Submitted, Awaiting Quotations (0 quotes) — Informational only
    if (quotedCount === 0) {
      const deadlinePart = deadlineDisplay ? ` (Deadline: ${deadlineDisplay})` : "";
      return {
        tone: "sky" as const,
        icon: Clock,
        message: `RFQ published to ${supplierCount} supplier${supplierCount === 1 ? "" : "s"}. Waiting for supplier submissions${deadlinePart}.`,
      };
    }

    // 5. Quotations Received -> Ready for AI Analysis
    const aiStage = stages.find((s) => s.id === "ai_evaluation");
    if (aiStage?.state !== "completed" && !selectedSupplierName) {
      return {
        tone: "purple" as const,
        icon: Sparkles,
        message: `${quotedCount} quotation${quotedCount === 1 ? "" : "s"} received — ready for AI comparative analysis and recommendation.`,
        primaryAction: "run_ai",
        primaryLabel: "Run AI Analysis",
        primaryIcon: Sparkles,
      };
    }

    // 6. Supplier Selected -> Ready for PO
    if (selectedSupplierName && !poName) {
      if (!canCreatePO) {
        return {
          tone: "teal" as const,
          icon: ShoppingCart,
          message: `Supplier selected: ${selectedSupplierName} — Purchase Order will be created by Procurement Team.`,
        };
      }
      return {
        tone: "teal" as const,
        icon: ShoppingCart,
        message: `Supplier selected: ${selectedSupplierName} — ready to generate Purchase Order.`,
        primaryAction: "create_po",
        primaryLabel: "Generate Purchase Order",
        primaryIcon: ShoppingCart,
      };
    }

    // 7. Completed
    if (poName && poName !== "—") {
      return {
        tone: "emerald" as const,
        icon: CheckCircle2,
        message: `Procurement finalized. Purchase Order ${poName} generated.`,
        primaryAction: "completed",
        primaryLabel: "View Purchase Order",
        primaryIcon: ArrowRight,
      };
    }

    // Fallback to guidance prop
    return {
      tone: "neutral" as const,
      icon: Clock,
      message: guidance.guidanceText || guidance.heading,
      primaryAction: guidance.actionType,
      primaryLabel: guidance.primaryButtonLabel,
      primaryIcon: ArrowRight,
    };
  }, [
    budgetValidation,
    stages,
    quotedCount,
    deadlineDisplay,
    supplierCount,
    selectedSupplierName,
    poName,
    canCreatePO,
    guidance,
    onSecondaryAction,
  ]);

  const BannerIcon = banner.icon;
  const PrimaryBtnIcon = banner.primaryIcon;

  // Banner color tokens
  const bannerStyles = {
    amber: "border-amber-200 bg-amber-50/70 text-amber-950",
    emerald: "border-emerald-200 bg-emerald-50/70 text-emerald-950",
    blue: "border-blue-200 bg-blue-50/70 text-blue-950",
    sky: "border-sky-200 bg-sky-50/70 text-sky-950",
    purple: "border-purple-200 bg-purple-50/70 text-purple-950",
    teal: "border-teal-200 bg-teal-50/70 text-teal-950",
    neutral: "border-neutral-200 bg-neutral-50/80 text-neutral-900",
  }[banner.tone];

  const bannerIconStyles = {
    amber: "text-amber-600 bg-amber-100/70",
    emerald: "text-emerald-600 bg-emerald-100/70",
    blue: "text-blue-600 bg-blue-100/70",
    sky: "text-sky-600 bg-sky-100/70",
    purple: "text-purple-600 bg-purple-100/70",
    teal: "text-teal-600 bg-teal-100/70",
    neutral: "text-neutral-500 bg-neutral-100",
  }[banner.tone];

  const primaryBtnStyles = {
    amber: "bg-amber-600 hover:bg-amber-700 text-white shadow-xs focus:ring-amber-300",
    emerald: "bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs focus:ring-emerald-300",
    blue: "bg-primary-600 hover:bg-primary-700 text-white shadow-xs focus:ring-primary-300",
    sky: "bg-sky-600 hover:bg-sky-700 text-white shadow-xs focus:ring-sky-300",
    purple: "bg-purple-600 hover:bg-purple-700 text-white shadow-xs focus:ring-purple-300",
    teal: "bg-teal-600 hover:bg-teal-700 text-white shadow-xs focus:ring-teal-300",
    neutral: "bg-neutral-800 hover:bg-neutral-900 text-white shadow-xs focus:ring-neutral-400",
  }[banner.tone];

  return (
    <div className="space-y-2.5">
      {/* ── Compact 5-Stage Progress Indicator (~48px vertical) ── */}
      <div className="rounded-xl border border-neutral-200/80 bg-white px-3 py-2.5 shadow-2xs sm:px-5 sm:py-3">
        <ol className="flex w-full items-center justify-between">
          {fiveStages.map((stage, idx) => {
            const isCompleted = stage.state === "completed";
            const isCurrent = stage.state === "current";
            const isBlocked = stage.state === "blocked";

            return (
              <li
                key={stage.id}
                className="relative flex flex-1 items-center last:flex-none"
              >
                <div className="flex items-center gap-2 pr-2">
                  {/* Indicator Dot */}
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold transition-all ${
                      isCompleted
                        ? "bg-emerald-600 text-white shadow-2xs"
                        : isCurrent
                          ? "bg-primary-600 text-white ring-3 ring-primary-100 shadow-2xs"
                          : isBlocked
                            ? "bg-amber-500 text-white ring-3 ring-amber-100"
                            : "border border-neutral-300 bg-neutral-100 text-neutral-400"
                    }`}
                  >
                    {isCompleted ? (
                      <Check className="h-3 w-3 stroke-[3]" />
                    ) : isBlocked ? (
                      <AlertTriangle className="h-3 w-3" />
                    ) : isCurrent ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-white" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-neutral-300" />
                    )}
                  </span>

                  {/* Label */}
                  <div className="hidden min-w-0 flex-col sm:flex">
                    <span
                      className={`truncate text-xs font-semibold leading-tight ${
                        isCurrent
                          ? "text-primary-700 font-bold"
                          : isCompleted
                            ? "text-neutral-800"
                            : isBlocked
                              ? "text-amber-800"
                              : "text-neutral-400"
                      }`}
                    >
                      {stage.label}
                    </span>
                    <span
                      className={`truncate text-[10px] leading-tight ${
                        isCurrent
                          ? "text-primary-600 font-medium"
                          : isCompleted
                            ? "text-emerald-700"
                            : isBlocked
                              ? "text-amber-700 font-medium"
                              : "text-neutral-400"
                      }`}
                    >
                      {stage.statusLabel}
                    </span>
                  </div>
                </div>

                {/* Connecting track line to next step */}
                {idx < fiveStages.length - 1 && (
                  <div
                    aria-hidden
                    className={`mx-1.5 h-0.5 min-w-[12px] flex-1 rounded-full transition-colors ${
                      isCompleted
                        ? "bg-emerald-500"
                        : isCurrent
                          ? "bg-neutral-200"
                          : "bg-neutral-200"
                    }`}
                  />
                )}
              </li>
            );
          })}
        </ol>

        {/* Mobile-only active stage label */}
        <div className="mt-2 flex items-center justify-between border-t border-neutral-100 pt-1.5 sm:hidden text-xs">
          <span className="text-neutral-500">Current Stage:</span>
          <span className="font-semibold text-primary-700">
            {fiveStages.find((s) => s.state === "current")?.label || fiveStages[0].label}
          </span>
        </div>
      </div>

      {/* ── Compact Next Action / Guidance Banner ── */}
      <div
        className={`flex flex-col gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:px-4 sm:py-2.5 ${bannerStyles}`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${bannerIconStyles}`}
          >
            <BannerIcon className="h-3.5 w-3.5" />
          </span>
          <p className="truncate text-xs font-medium sm:text-[13px] leading-snug">
            {banner.message}
          </p>
        </div>

        {(Boolean(banner.primaryAction) || (banner.primaryAction === "check_budget" && banner.tone === "amber")) && (
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            {banner.primaryAction === "check_budget" && banner.tone === "amber" && (
              <button
                type="button"
                onClick={() => onPrimaryAction("check_budget")}
                disabled={disabled || isLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition shadow-2xs"
              >
                <RefreshCw className="h-3 w-3 text-neutral-500" />
                Re-check
              </button>
            )}

            {banner.primaryAction && banner.primaryLabel && (
              <button
                type="button"
                onClick={() => onPrimaryAction(banner.primaryAction!)}
                disabled={disabled || isLoading}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 disabled:opacity-50 disabled:cursor-not-allowed ${primaryBtnStyles}`}
              >
                {isLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : PrimaryBtnIcon ? (
                  <PrimaryBtnIcon className="h-3.5 w-3.5" />
                ) : null}
                <span>{banner.primaryLabel}</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
});

export default RfqWorkflowStepper;
