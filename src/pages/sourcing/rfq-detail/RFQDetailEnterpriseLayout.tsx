/**
 * RFQ Detail — clean, minimal enterprise presentation.
 * Business logic, queries, and handlers remain in RFQDetailPage.
 */

import {
  useLayoutEffect,
  useMemo,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  FilePlus,
  FileText,
  Loader2,
  Printer,
  Scale,
  Send,
  ShoppingCart,
  Sparkles,
  Wallet,
} from "lucide-react";

import {
  deriveRfqBusinessStepperStages,
  type RfqProcurementWorkflow,
  type RfqWorkflowStep,
} from "../../../api/rfqProcurementWorkflow";
import { RfqWorkflowStepper } from "../../../components/sourcing/RfqWorkflowStepper";
import { RfqBudgetValidationCard } from "../../../components/sourcing/RfqBudgetValidationCard";
import type { LegalDocumentSet } from "../../../api/legalDocs";
import type {
  QuotePriceStatus,
  RFQ,
  RFQSupplier,
  SupplierAnalysisRow,
} from "../../../types/erpnext";
import type { SupplierRfqResponse } from "../../../api/supplierRfqResponse";
import { useOptionalLayout } from "../../../contexts/LayoutContext";
import ScoreRing from "../../../components/sourcing/ScoreRing";
import { formatCurrency, formatDate } from "../../../utils/format";
import { getEvaluationRisk, projectSupplierDecision } from "../../../utils/aiEvaluationDecision";
import { getSupplierAwardEligibility } from "../../../utils/supplierAwardEligibility";
import {
  formatQuoteTotal,
  isSubmittedQuoteAmount,
} from "../../../utils/quotePrice";

/* ── Design-system class tokens ─────────────────────────────────────────── */

const card = "rfq-card";
const gap = "gap-3 sm:gap-4";
const stack = "space-y-4";
const labelCls = "rfq-label";
const valueCls = "text-[13px] sm:text-[14px] font-medium text-[var(--rfq-text)]";
const sectionTitle = "rfq-section-title";
const mono = "rfq-mono";

/* ── Types (unchanged contract) ─────────────────────────────────────────── */

export interface SupplierQuoteView {
  sqName: string;
  supplier: string;
  supplier_name: string;
  total: number | null;
  priceStatus: QuotePriceStatus;
  notes: string;
  payment_terms?: string;
  byItem: Map<
    string,
    { unit_price: number | null; total: number | null; delivery_days: number }
  >;
}

export interface RFQDetailEnterpriseLayoutProps {
  rfq: RFQ;
  isReadOnly: boolean;
  isCompleted: boolean;
  companyLabel: string;
  departmentLabel: string;
  ownerLabel: string;
  materialRequestLabel: string;
  validTillDisplay: string;
  currencyLabel: string;
  expectedDelivery: string;
  deliveryLocation: string;
  estimatedBudget: number;
  totalQty: number;

  workflow: RfqProcurementWorkflow;
  timeline: RfqWorkflowStep[];

  supplierCount: number;
  quotedCount: number;
  respondedCount: number;
  declinedCount: number;
  awaitingCount: number;
  responseRate: number;
  lowestQuote: number;
  avgQuote: number;
  highestQuote: number;
  allSuppliersResponded: boolean;

  hasSelectedSupplier: boolean;
  resolvedSelectedSupplier: string;
  selectedSupplierTotal: number;
  selectionReason?: string | null;

  legalDoc: LegalDocumentSet | null | undefined;
  poExists: boolean;
  poName: string | null;
  fullyApproved: boolean;
  canCreatePO: boolean;
  procurementFinalized: boolean;

  copilotHasAnalysis: boolean;
  aiConfidence?: number | null;
  copilotRiskLevel: ReturnType<typeof getEvaluationRisk> | null;
  copilotSavings: { pct: number; amount: number } | null;
  recommendedSupplierLabel: string;
  aiReady: boolean;
  aiLoading: boolean;
  aiButtonMode: RfqProcurementWorkflow["aiButtonMode"];
  hasQuotations: boolean;
  hasAnthropicKey: boolean;

  canCompareQuotations: boolean;
  canViewQuotations: boolean;
  canInviteMoreSuppliers: boolean;
  canEditRFQ?: boolean;
  showSubmitRFQ: boolean;
  submittingRFQ: boolean;
  creatingPO: boolean;

  aiNeedsRerun: boolean;
  aiStaleSource?: "invite" | "quotation";
  onRerunAiAnalysis: () => void;

  localQuotes: Map<string, SupplierQuoteView>;
  declineBySupplier: Map<string, SupplierRfqResponse>;
  supplierAnalysisRows: SupplierAnalysisRow[];

  quotesQueryError: boolean;
  quotesQueryErrorMessage?: string | null;
  onRetryQuotes: () => void;

  onCheckBudget: () => void;
  onSubmitRFQ: () => void;
  onCompareQuotations: () => void;
  onViewQuotation: (sqName: string) => void;
  onViewDeclineReason: (decline: SupplierRfqResponse) => void;
  onPerformAnalysis: () => void;
  onViewAnalysis: () => void;
  onReAnalyze: () => void;
  onCreatePO: () => void;
  onPrint: () => void;
  onExportPdf: () => void;
  onInviteMoreSuppliers: () => void;

  pendingInvitationSupplierIds: Set<string>;

  resolveSupplierStatus: (
    s: RFQSupplier,
    hasQuote: boolean,
    validTill: string | undefined,
    hasDecline: boolean,
    pendingInvitation?: boolean,
  ) => string;
  supplierStatusTone: (
    status: string,
  ) => "success" | "warning" | "danger" | "neutral" | "info";
  quoteForSupplier: (
    quotes: Map<string, SupplierQuoteView>,
    supplier: string,
  ) => SupplierQuoteView | undefined;

  rejectionBanners: ReactNode;
  reverseBiddingSlot: ReactNode;
  quoteRoundsSlot?: ReactNode;
  legalRejectedActions: ReactNode;
  financeRejectedActions: ReactNode;
  checkBudgetModal: ReactNode;
  modals: ReactNode;

  budgetValidation?: {
    status: "Validated" | "Insufficient" | "Pending";
    rfqAmount: number;
    availableBudget: number;
    shortfall: number;
    validatedAt?: string | null;
    matchedBudgetsCount?: number;
    scopeLabel?: string;
  };
  onRaiseBudgetRequest?: () => void;
}

type DisplayScore = { score: number; rank: number; evaluation: SupplierAnalysisRow };

function normKey(value?: string | null): string {
  return (value ?? "").trim().toLowerCase();
}

function uniqueKeys(...values: Array<string | undefined | null>): string[] {
  const out: string[] = [];
  for (const v of values) {
    const k = normKey(v);
    if (k && !out.includes(k)) out.push(k);
  }
  return out;
}

/**
 * Resolve AI score + rank for every Submitted supplier (has a quote).
<<<<<<< HEAD
=======
 * Pending suppliers are omitted (UI shows "—").
 * Display the saved evaluation's score and rank for its exact quotation.
 * Missing evaluations remain unavailable; this display does not score suppliers.
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
 */
export function buildSubmittedSupplierScores(opts: {
  suppliers: RFQSupplier[];
  localQuotes: Map<string, SupplierQuoteView>;
  analysisRows: SupplierAnalysisRow[];
  quoteForSupplier: RFQDetailEnterpriseLayoutProps["quoteForSupplier"];
  itemCount: number;
  targetPrices?: Map<string, number>;
  rfqId?: string;
}): Map<string, DisplayScore> {
  const {
    suppliers,
    localQuotes,
    analysisRows,
    quoteForSupplier,
    rfqId,
  } = opts;
  const result = new Map<string, DisplayScore>();

  const runs = new Set(analysisRows.map((row) => row.evaluation_run_id).filter(Boolean));
<<<<<<< HEAD
=======
  // Without an envelope run ID, mixed runs cannot identify a current result.
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  if (runs.size > 1) return result;
  const currentRun = [...runs][0];
  const eligibleRows = analysisRows.filter((row) =>
    (!rfqId || !row.rfq_id || row.rfq_id === rfqId) &&
    (!currentRun || row.evaluation_run_id === currentRun));
  const submitted = suppliers.map((supplier) => {
    const quote = quoteForSupplier(localQuotes, supplier.supplier);
    return { supplier, quote: quote?.supplier === supplier.supplier ? quote : undefined };
  }).filter((entry): entry is { supplier: RFQSupplier; quote: SupplierQuoteView } => !!entry.quote);
  const nameOwners = new Map<string, Set<string>>();
  for (const { supplier, quote } of submitted) {
    for (const name of uniqueKeys(supplier.supplier_name, quote.supplier_name)) {
      const owners = nameOwners.get(name) ?? new Set<string>();
      owners.add(quote.sqName || quote.supplier);
      nameOwners.set(name, owners);
    }
  }

  for (const { supplier, quote } of submitted) {
    const names = uniqueKeys(supplier.supplier_name, quote.supplier_name, supplier.supplier);
    const matches = eligibleRows.filter((row) => {
      const quotationId = row.quotation_id || row.supplier_quotation_id;
      if (row.quotation_id && row.supplier_quotation_id && row.quotation_id !== row.supplier_quotation_id) return false;
      if (quotationId) {
        return quotationId === quote.sqName && (!row.supplier_id || row.supplier_id === quote.supplier);
      }
      if (row.supplier_id) return row.supplier_id === quote.supplier;
      const name = normKey(row.name);
      return names.includes(name) && nameOwners.get(name)?.size === 1;
    });
    if (matches.length !== 1) continue;
    const row = matches[0];
    const overall = row?.score?.overall;
    if (typeof overall !== "number" || !Number.isFinite(overall) || overall < 0 || overall > 100 ||
<<<<<<< HEAD
      !Number.isInteger(row.rank) || row.rank < 1) continue;
    const entry = { score: overall, rank: row.rank, evaluation: row };
=======
        !Number.isInteger(row.rank) || row.rank < 1) continue;
    const entry = { score: overall, rank: row.rank, evaluation: row };
    // Prefix exact document identities so case/punctuation/name aliases cannot
    // collide with a Supplier or Supplier Quotation ID.
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    if (quote.sqName) result.set(`quotation:${quote.sqName}`, entry);
    if (quote.supplier) result.set(`supplier:${quote.supplier}`, entry);
    if (supplier.supplier === quote.supplier) result.set(`supplier:${supplier.supplier}`, entry);
    for (const name of names) {
      if (nameOwners.get(name)?.size === 1) result.set(`name:${name}`, entry);
    }
  }

  return result;
}

/* ── Small primitives ───────────────────────────────────────────────────── */

function Field({
  label: lbl,
  children,
  monoValue = false,
}: {
  label: string;
  children: ReactNode;
  monoValue?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className={labelCls}>{lbl}</div>
      <div
        className={`mt-0.5 truncate ${valueCls} ${monoValue ? mono : ""}`.trim()}
      >
        {children}
      </div>
    </div>
  );
}

function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "blue" | "green" | "amber" | "red" | "teal";
}) {
  const map = {
    neutral: "bg-neutral-100 text-neutral-700 border border-neutral-200",
    blue: "bg-primary-50 text-primary-700 border border-primary-200",
    green: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    teal: "bg-teal-50 text-teal-700 border border-teal-200",
    amber: "bg-amber-50 text-amber-700 border border-amber-200",
    red: "bg-red-50 text-red-700 border border-red-200",
  } as const;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] sm:text-[12px] font-semibold ${map[tone]}`}
    >
      {children}
    </span>
  );
}

function ApprovalPill({
  approved,
  rejected,
  label,
  by,
  on,
}: {
  approved: boolean;
  rejected: boolean;
  label: string;
  by?: string | null;
  on?: string | null;
}) {
  if (rejected) {
    return (
      <div>
        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 border border-red-200">
          <Ban className="h-3 w-3" />
          Rejected
        </span>
        <p className="mt-1 text-[11px] text-[var(--rfq-text-faint)]">
          {label}
        </p>
      </div>
    );
  }
  if (approved) {
    return (
      <div>
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Approved
        </span>
        <p className={`mt-1 text-[11px] text-[var(--rfq-text-faint)] ${mono}`}>
          {[by, on ? formatDate(on) : null].filter(Boolean).join(" · ") || label}
        </p>
      </div>
    );
  }
  return (
    <div>
      <Badge tone="amber">{label}</Badge>
    </div>
  );
}

function Btn({
  children,
  onClick,
  disabled,
  variant = "secondary",
  type = "button",
  className = "",
  href,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "primary" | "secondary" | "ghost";
  type?: "button" | "submit";
  className?: string;
  href?: string;
  title?: string;
}) {
  const styles = {
    primary:
      "bg-primary-600 text-white hover:bg-primary-700 disabled:opacity-50 shadow-2xs",
    secondary:
      "border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 shadow-2xs",
    ghost:
      "text-primary-700 hover:underline disabled:opacity-50",
  } as const;
  const cls = `inline-flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs sm:text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${styles[variant]} ${className}`;
  if (href) {
    return (
      <Link to={href} className={cls}>
        {children}
      </Link>
    );
  }
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls} title={title}>
      {children}
    </button>
  );
}

function GaugeBar({
  label: lbl,
  valueLabel,
  pct,
}: {
  label: string;
  valueLabel: string;
  pct: number;
}) {
  const width = Math.max(0, Math.min(100, pct));
  return (
    <div>
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className={labelCls}>{lbl}</span>
        <span className={`${mono} text-[12px] font-semibold text-[var(--rfq-text)]`}>
          {valueLabel}
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
        <div
          className="h-full rounded-full bg-primary-600"
          style={{ width: `${width}%` }}
        />
      </div>
    </div>
  );
}

/* ── Decision bullets ───────────────────────────────────────────────────── */

function decisionBullets(opts: {
  hasAnalysis: boolean;
  selected: boolean;
  selectedTotal: number;
  lowest: number;
  risk: ReturnType<typeof getEvaluationRisk> | null;
  legalOk: boolean;
  financeOk: boolean;
  rank?: number;
  strengths?: string[];
}): string[] {
  const out: string[] = [];
  if (
    opts.selectedTotal > 0 &&
    opts.lowest > 0 &&
    Math.abs(opts.selectedTotal - opts.lowest) < 0.01
  ) {
    out.push("Lowest commercial price");
  }
  if (opts.rank === 1) out.push("Best overall AI score");
  if (opts.legalOk) out.push("Legal approved");
  if (opts.financeOk) out.push("Finance approved");
  if (opts.risk === "Low") out.push("Low supplier risk");
  if (out.length < 5 && opts.strengths?.[0]) {
    out.push(opts.strengths[0].trim());
  }
  if (!opts.hasAnalysis && !opts.selected) {
    return ["Run AI analysis after quotations are received"];
  }
  return out.slice(0, 5);
}

/* ── Clean RFQ Items Table ───────────────────────────────────────────────── */

<<<<<<< HEAD
=======
const WorkflowBar = memo(function WorkflowBar({
  steps,
}: {
  steps: RfqWorkflowStep[];
}) {
  const visibleSteps = steps.filter((step) => step.id !== "clm");
  return (
    <div className={`${card} p-4`}>
      <h2 className={`${sectionTitle} mb-4`}>Procurement Status</h2>
      <ol className="hidden w-full md:flex md:items-start">
        {visibleSteps.map((step, i) => (
          <li key={step.id} className="flex min-w-0 flex-1 items-start">
            <div
              className="flex w-full flex-col items-center px-0.5 text-center"
              title={step.meta}
            >
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-[11px] font-semibold ${
                  step.rejected
                    ? "border-[var(--rfq-danger)] bg-[var(--rfq-danger)] text-white"
                    : step.done
                      ? "border-[var(--rfq-success)] bg-[var(--rfq-success)] text-white"
                      : step.active
                        ? "border-[var(--rfq-accent)] bg-[var(--rfq-accent)] text-white"
                        : "border-[var(--rfq-border)] bg-[var(--rfq-surface)] text-[var(--rfq-text-faint)]"
                }`}
              >
                {step.rejected ? (
                  <Ban className="h-3.5 w-3.5" />
                ) : step.done ? (
                  <Check className="h-3.5 w-3.5" strokeWidth={3} />
                ) : (
                  i + 1
                )}
              </span>
              <span
                className={`mt-2 line-clamp-2 text-[11px] font-semibold leading-tight ${
                  step.active
                    ? "text-[var(--rfq-accent)]"
                    : step.done
                      ? "text-[var(--rfq-text)]"
                      : "text-[var(--rfq-text-soft)]"
                }`}
              >
                {step.label}
              </span>
            </div>
            {i < visibleSteps.length - 1 && (
              <span
                aria-hidden
                className={`mt-3.5 h-0.5 min-w-[8px] flex-1 ${
                  step.done
                    ? "bg-[var(--rfq-success)]"
                    : "bg-[var(--rfq-border)]"
                }`}
              />
            )}
          </li>
        ))}
      </ol>
      <ol className="space-y-2 md:hidden">
        {visibleSteps.map((step) => (
          <li key={step.id} className="flex items-start gap-2">
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                step.rejected
                  ? "bg-[var(--rfq-danger)] text-white"
                  : step.done
                    ? "bg-[var(--rfq-success)] text-white"
                    : step.active
                      ? "bg-[var(--rfq-accent)] text-white"
                      : "bg-[var(--rfq-border)] text-[var(--rfq-text-faint)]"
              }`}
            >
              {step.done && !step.rejected ? (
                <Check className="h-3 w-3" strokeWidth={3} />
              ) : null}
            </span>
            <div>
              <div className="text-[13px] font-semibold text-[var(--rfq-text)]">
                {step.label}
              </div>
              <div className="text-[12px] text-[var(--rfq-text-soft)]">
                {step.meta}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
});

/** Read-only Target Pricing + quantity trail — configured at RFQ creation. */
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
function ItemsWithTargetPrice({ rfq }: { rfq: RFQ }) {
  const items = rfq.items ?? [];
  const totalEstimatedAmount = items.reduce((acc, it) => {
    const final =
      it.custom_procurement_final_qty != null &&
        Number.isFinite(Number(it.custom_procurement_final_qty))
        ? Number(it.custom_procurement_final_qty)
        : Number(it.qty) || 0;
    const target = Number(it.custom_target_price);
    return acc + (Number.isFinite(target) && target > 0 ? final * target : 0);
  }, 0);

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] text-left text-xs sm:text-[13px]">
        <thead className="bg-neutral-50/80 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 border-b border-neutral-200/80">
          <tr>
            <th className="px-3.5 py-2.5">Item</th>
            <th className="px-3.5 py-2.5 text-right">Dept Requested</th>
            <th className="px-3.5 py-2.5 text-right">WH Available</th>
            <th className="px-3.5 py-2.5 text-right">Final Qty</th>
            <th className="px-3.5 py-2.5">UOM</th>
            <th className="px-3.5 py-2.5">Qty Reason</th>
            <th className="px-3.5 py-2.5 text-right">Target Price</th>
            <th className="px-3.5 py-2.5 text-center">Show to Supplier</th>
            <th className="px-3.5 py-2.5">Required By</th>
            <th className="px-3.5 py-2.5 text-right">Line Total</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-100">
          {items.map((it) => {
            const key = it.name || it.item_code;
            const displayTarget = Number(it.custom_target_price);
            const hasTarget = Number.isFinite(displayTarget) && displayTarget > 0;
            const showToSupplier = !!(
              it.custom_show_target_price_to_supplier ??
              rfq.custom_show_target_price_to_supplier
            );
            const dept =
              it.custom_department_requested_qty != null &&
                Number.isFinite(Number(it.custom_department_requested_qty))
                ? Number(it.custom_department_requested_qty)
                : Number(it.qty) || 0;
            const wh =
              it.custom_warehouse_available_qty != null &&
                Number.isFinite(Number(it.custom_warehouse_available_qty))
                ? Number(it.custom_warehouse_available_qty)
                : null;
            const final =
              it.custom_procurement_final_qty != null &&
                Number.isFinite(Number(it.custom_procurement_final_qty))
                ? Number(it.custom_procurement_final_qty)
                : Number(it.qty) || 0;
            const lineTotal = hasTarget ? final * displayTarget : null;

            return (
              <tr key={key} className="bg-white hover:bg-neutral-50/50 transition-colors">
                <td className="px-3.5 py-2.5">
                  <div className={`${mono} font-semibold text-neutral-900`}>
                    {it.item_code}
                  </div>
                  <div className="text-[11px] text-neutral-500">
                    {it.item_name || it.description || "—"}
                  </div>
                </td>
                <td className={`px-3.5 py-2.5 text-right ${mono} tabular-nums text-neutral-600`}>
                  {dept}
                </td>
                <td className={`px-3.5 py-2.5 text-right ${mono} tabular-nums text-neutral-500`}>
                  {wh == null ? "—" : wh}
                </td>
                <td
                  className={`px-3.5 py-2.5 text-right font-semibold ${mono} tabular-nums text-neutral-900`}
                >
                  {final}
                </td>
                <td className={`px-3.5 py-2.5 ${mono} text-neutral-600`}>{it.uom || "—"}</td>
                <td className="px-3.5 py-2.5 text-[11px] text-neutral-500 max-w-[180px] truncate" title={it.custom_qty_change_reason || undefined}>
                  {it.custom_qty_change_reason?.trim() || "—"}
                </td>
                <td className={`px-3.5 py-2.5 text-right ${mono} tabular-nums text-neutral-800`}>
                  {hasTarget ? formatCurrency(displayTarget) : "—"}
                </td>
                <td className="px-3.5 py-2.5 text-center">
                  <span
                    className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${showToSupplier
                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                      : "bg-neutral-100 text-neutral-500"
                      }`}
                  >
                    {showToSupplier ? "Yes" : "No"}
                  </span>
                </td>
                <td className={`px-3.5 py-2.5 ${mono} text-neutral-600 text-xs`}>
                  {formatDate(it.schedule_date)}
                </td>
                <td className={`px-3.5 py-2.5 text-right font-semibold ${mono} tabular-nums text-neutral-900`}>
                  {lineTotal != null && lineTotal > 0 ? formatCurrency(lineTotal) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
        {totalEstimatedAmount > 0 && (
          <tfoot className="border-t border-neutral-200/80 bg-neutral-50/50">
            <tr>
              <td colSpan={9} className="px-3.5 py-2 text-right text-xs font-semibold text-neutral-600">
                Total Estimated RFQ Value:
              </td>
              <td className={`px-3.5 py-2 text-right font-bold ${mono} tabular-nums text-neutral-900`}>
                {formatCurrency(totalEstimatedAmount)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

/* ── Main enterprise layout ─────────────────────────────────────────────── */

export default function RFQDetailEnterpriseLayout(
  props: RFQDetailEnterpriseLayoutProps,
) {
  const {
    rfq,
    isReadOnly,
    isCompleted,
    companyLabel,
    departmentLabel,
    ownerLabel,
    materialRequestLabel,
    validTillDisplay,
    currencyLabel,
    expectedDelivery,
    estimatedBudget,
    totalQty,
    workflow,
    supplierCount,
    quotedCount,
    respondedCount,
    declinedCount,
    awaitingCount: propAwaitingCount,
    responseRate,
    lowestQuote,
    avgQuote,
    hasSelectedSupplier,
    resolvedSelectedSupplier,
    selectedSupplierTotal,
    legalDoc,
    poExists,
    poName,
    canCreatePO,
    procurementFinalized,
    copilotHasAnalysis,
    recommendedSupplierLabel,
    aiReady,
    aiLoading,
    aiButtonMode,
    hasQuotations,
    canCompareQuotations,
    canViewQuotations,
    canInviteMoreSuppliers,
    submittingRFQ,
    creatingPO,
    aiNeedsRerun,
    aiStaleSource = "quotation",
    onRerunAiAnalysis,
    localQuotes,
    declineBySupplier,
    supplierAnalysisRows,
    quotesQueryError,
    quotesQueryErrorMessage,
    onRetryQuotes,
    onCheckBudget,
    onSubmitRFQ,
    onCompareQuotations,
    onViewQuotation,
    onViewDeclineReason,
    onPerformAnalysis,
    onViewAnalysis,
    onReAnalyze,
    onCreatePO,
    onPrint,
    onExportPdf,
    onInviteMoreSuppliers,
    pendingInvitationSupplierIds,
    quoteForSupplier,
    rejectionBanners,
    reverseBiddingSlot,
    quoteRoundsSlot,
    checkBudgetModal,
    modals,
    budgetValidation,
    onRaiseBudgetRequest,
  } = props;

<<<<<<< HEAD
  const awaitingCount =
    propAwaitingCount ?? Math.max(0, supplierCount - respondedCount);

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  const hasSubmittedPrices = Array.from(localQuotes.values()).some((quote) =>
    isSubmittedQuoteAmount(quote.total),
  );

  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    const register = layout?.registerPageHeader;
    const unregister = layout?.unregisterPageHeader;
    if (!register || !unregister) return;
    register();
    return () => unregister();
  }, [layout?.registerPageHeader, layout?.unregisterPageHeader]);

  const displayScores = useMemo(
    () =>
      buildSubmittedSupplierScores({
        suppliers: rfq.suppliers ?? [],
        localQuotes,
        analysisRows: supplierAnalysisRows,
        rfqId: rfq.name,
        quoteForSupplier,
        itemCount: rfq.items?.length ?? 0,
        targetPrices: (() => {
          const map = new Map<string, number>();
          for (const it of rfq.items ?? []) {
            const t = Number(it.custom_target_price);
            if (Number.isFinite(t) && t > 0) map.set(it.item_code, t);
          }
          return map;
        })(),
      }),
    [
      rfq.suppliers,
      rfq.name,
      rfq.items,
      localQuotes,
      supplierAnalysisRows,
      quoteForSupplier,
    ],
  );

  const focusKey = hasSelectedSupplier ? resolvedSelectedSupplier : recommendedSupplierLabel;
  const focusScore =
    displayScores.get(`supplier:${focusKey}`) ?? displayScores.get(`name:${normKey(focusKey)}`);
  const focusAnalysis = focusScore?.evaluation;
  const focusEligibility = focusAnalysis ? getSupplierAwardEligibility(focusAnalysis) : null;
  const focusRisk = focusAnalysis ? getEvaluationRisk(focusAnalysis) : null;
  const focusDecision = focusAnalysis ? projectSupplierDecision(focusAnalysis, focusAnalysis.rank === 1) : null;
  const focusReason = focusAnalysis?.why_best_or_worst;
  const quoteTotals = Array.from(localQuotes.values()).map((quote) => quote.total).filter(isSubmittedQuoteAmount);
  const highestSubmittedQuote = quoteTotals.length ? Math.max(...quoteTotals) : 0;
  const focusSavings = isSubmittedQuoteAmount(focusAnalysis?.grand_total)
    ? Math.max(0, highestSubmittedQuote - focusAnalysis.grand_total) : 0;

<<<<<<< HEAD
  const confidence = focusScore ? Math.round(focusScore.score) : 0;
=======
  const confidence =
    focusScore ? Math.round(focusScore.score) : 0;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const bullets = useMemo(
    () =>
      decisionBullets({
        hasAnalysis: copilotHasAnalysis,
        selected: hasSelectedSupplier,
        selectedTotal: selectedSupplierTotal,
        lowest: lowestQuote,
        risk: focusRisk,
        legalOk: workflow.legalApproved,
        financeOk: workflow.financeApproved,
        rank: focusScore?.rank ?? focusAnalysis?.rank,
        strengths: focusDecision?.strengths,
<<<<<<< HEAD
=======
        reason: focusReason,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      }),
    [
      copilotHasAnalysis,
      hasSelectedSupplier,
      selectedSupplierTotal,
      lowestQuote,
      focusRisk,
      workflow.legalApproved,
      workflow.financeApproved,
      focusScore,
      focusAnalysis,
      focusDecision,
<<<<<<< HEAD
=======
      focusReason,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    ],
  );

  const recommendationFooter = useMemo(() => {
    if (focusDecision) return `${focusDecision.recommendation_reason} ${focusReason || ""}`.trim();
    const who = hasSelectedSupplier
      ? resolvedSelectedSupplier
      : recommendedSupplierLabel;
    if (who && who !== "—" && (copilotHasAnalysis || hasSelectedSupplier)) {
      return `Evaluation unavailable for ${who}. Review the quotation before making a selection.`;
    }
    if (!hasQuotations) {
      return "Awaiting supplier quotations before AI evaluation.";
    }
    return "Run AI analysis to compare scores, risk and verdicts.";
  }, [
    focusDecision,
    focusReason,
    hasSelectedSupplier,
    resolvedSelectedSupplier,
    recommendedSupplierLabel,
    copilotHasAnalysis,
    hasQuotations,
  ]);

  const poStatus = poExists
    ? "Created"
    : workflow.purchaseOrderStatus === "Ready"
      ? "Ready"
      : "Pending";

  const displaySupplier = hasSelectedSupplier
    ? resolvedSelectedSupplier
    : recommendedSupplierLabel;

  const coveragePct = supplierCount
    ? (respondedCount / supplierCount) * 100
    : 0;

  const isDraft =
    rfq.docstatus === 0 ||
    (rfq.status ?? "").toLowerCase() === "draft" ||
    rfq.docstatus === undefined;

  // Requirement: Ready to Submit state locks direct editing
  const isReadyToSubmit = isDraft && budgetValidation?.status === "Validated";

  // Requirement 1, 2, 3 & 7: Show Edit only in editable draft before budget validation
  const canEdit =
    (props.canEditRFQ !== undefined
      ? props.canEditRFQ
      : (!isReadOnly && isDraft)) && !isReadyToSubmit;

  // ── Authoritative Status Badge (EXACTLY ONE primary status badge) ─────────
  const authoritativeStatus = useMemo(() => {
    if (poExists || isCompleted) {
      return { label: "Completed", tone: "green" as const };
    }
    if (hasSelectedSupplier) {
      return { label: "Supplier Selected", tone: "teal" as const };
    }
    if (copilotHasAnalysis) {
      return { label: "Evaluated", tone: "blue" as const };
    }
    if (quotedCount > 0) {
      return { label: "Quotations Received", tone: "blue" as const };
    }
    if (!isDraft) {
      return { label: "Awaiting Quotations", tone: "blue" as const };
    }
    if (budgetValidation?.status === "Insufficient") {
      return { label: "Budget Shortfall", tone: "amber" as const };
    }
    if (budgetValidation?.status === "Validated") {
      return { label: "Ready to Submit", tone: "green" as const };
    }
    return { label: "Draft", tone: "neutral" as const };
  }, [
    poExists,
    isCompleted,
    hasSelectedSupplier,
    copilotHasAnalysis,
    quotedCount,
    isDraft,
    rfq.items,
    budgetValidation?.status,
  ]);

  // ── Header Right Primary Action (EXACTLY ONE prominent button) ───────────
  const headerPrimaryAction = useMemo(() => {
    if (isReadOnly) return null;

    if (poExists && poName && poName !== "—") {
      return {
        label: "View Purchase Order",
        onClick: () => {
          window.location.href = `/p2p/purchase-orders/${encodeURIComponent(poName)}`;
        },
        icon: ShoppingCart,
        loading: false,
        disabled: false,
      };
    }

    if (hasSelectedSupplier) {
      if (!canCreatePO) return null;
      return {
        label: "Generate Purchase Order",
        onClick: () => {
          if (focusEligibility?.awardEligible !== false) onCreatePO();
        },
        icon: ShoppingCart,
        loading: creatingPO,
        disabled: creatingPO || focusEligibility?.awardEligible === false,
        title: focusEligibility?.awardIneligibilityReason,
      };
    }

    if (isDraft && budgetValidation?.status === "Insufficient") {
      return {
        label: "Request Additional Budget",
        onClick: onRaiseBudgetRequest || onCheckBudget,
        icon: FilePlus,
        loading: false,
        disabled: false,
      };
    }

    if (isDraft && budgetValidation?.status === "Validated") {
      const hasItems = (rfq.items?.length ?? 0) > 0;
      const isEligible = hasItems && !isReadOnly;
      return {
        label: submittingRFQ ? "Submitting RFQ..." : "Submit RFQ",
        onClick: onSubmitRFQ,
        icon: Send,
        loading: submittingRFQ,
        disabled: submittingRFQ || !isEligible,
        title: !hasItems
          ? "Add at least one item before submitting RFQ."
          : isReadOnly
            ? "Read-only view."
            : undefined,
      };
    }

    if (isDraft) {
      return {
        label: "Check Budget",
        onClick: onCheckBudget,
        icon: Wallet,
        loading: false,
        disabled: false,
      };
    }

    if (quotedCount > 0 && !copilotHasAnalysis) {
      return {
        label: "Run AI Analysis",
        onClick: onPerformAnalysis,
        icon: Sparkles,
        loading: aiLoading,
        disabled: !aiReady || aiLoading,
      };
    }

    if (copilotHasAnalysis && !hasSelectedSupplier) {
      return {
        label: "View AI Report",
        onClick: onViewAnalysis,
        icon: Sparkles,
        loading: false,
        disabled: false,
      };
    }

    return null;
  }, [
    isReadOnly,
    poExists,
    poName,
    hasSelectedSupplier,
    focusEligibility,
    onCreatePO,
    creatingPO,
    canCreatePO,
    isDraft,
    rfq.items,
    budgetValidation?.status,
    onRaiseBudgetRequest,
    onCheckBudget,
    onSubmitRFQ,
    submittingRFQ,
    quotedCount,
    copilotHasAnalysis,
    onPerformAnalysis,
    aiLoading,
    aiReady,
    onViewAnalysis,
    canInviteMoreSuppliers,
    onInviteMoreSuppliers,
  ]);

  // Stepper stages input for backend synchronization
  const stepperStages = useMemo(() => {
    if (workflow.businessStages && workflow.businessStages.length === 7) {
      return workflow.businessStages;
    }
    return deriveRfqBusinessStepperStages({
      documentStatus: isDraft ? "Draft" : "Submitted",
      rfqStatus: rfq.status ?? "Draft",
      transactionDate: formatDate(rfq.transaction_date),
      supplierCount,
      respondedCount: quotedCount,
      hasQuotations,
      hasAnalysis: copilotHasAnalysis,
      recommendedSupplier: recommendedSupplierLabel,
      selectedSupplier: hasSelectedSupplier ? resolvedSelectedSupplier : null,
      poExists,
      poName,
      canCreatePO,
      budgetStatus: budgetValidation?.status ?? (isDraft ? "Pending" : "Validated"),
      budgetValidated: budgetValidation?.status === "Validated",
      budgetValidatedAt: budgetValidation?.validatedAt,
      budgetAvailable: budgetValidation?.availableBudget,
      budgetRequired: budgetValidation?.rfqAmount || estimatedBudget,
      budgetShortfall: budgetValidation?.shortfall,
    }).businessStages;
  }, [
    workflow.businessStages,
    isDraft,
    rfq.status,
    rfq.transaction_date,
    supplierCount,
    quotedCount,
    hasQuotations,
    copilotHasAnalysis,
    recommendedSupplierLabel,
    hasSelectedSupplier,
    resolvedSelectedSupplier,
    poExists,
    poName,
    canCreatePO,
    budgetValidation,
    estimatedBudget,
  ]);

  const actionGuidance = useMemo(() => {
    if (workflow.actionGuidance) return workflow.actionGuidance;
    return deriveRfqBusinessStepperStages({
      documentStatus: isDraft ? "Draft" : "Submitted",
      rfqStatus: rfq.status ?? "Draft",
      transactionDate: formatDate(rfq.transaction_date),
      supplierCount,
      respondedCount: quotedCount,
      hasQuotations,
      hasAnalysis: copilotHasAnalysis,
      recommendedSupplier: recommendedSupplierLabel,
      selectedSupplier: hasSelectedSupplier ? resolvedSelectedSupplier : null,
      poExists,
      poName,
      canCreatePO,
      budgetStatus: budgetValidation?.status ?? (isDraft ? "Pending" : "Validated"),
      budgetValidated: budgetValidation?.status === "Validated",
      budgetValidatedAt: budgetValidation?.validatedAt,
      budgetAvailable: budgetValidation?.availableBudget,
      budgetRequired: budgetValidation?.rfqAmount || estimatedBudget,
      budgetShortfall: budgetValidation?.shortfall,
    }).actionGuidance;
  }, [
    workflow.actionGuidance,
    isDraft,
    rfq.status,
    rfq.transaction_date,
    supplierCount,
    quotedCount,
    hasQuotations,
    copilotHasAnalysis,
    recommendedSupplierLabel,
    hasSelectedSupplier,
    resolvedSelectedSupplier,
    poExists,
    poName,
    canCreatePO,
    budgetValidation,
    estimatedBudget,
  ]);

  const handleStepperPrimaryAction = (actionType: string) => {
    switch (actionType) {
      case "check_budget":
        if (budgetValidation?.status === "Insufficient") {
          (onRaiseBudgetRequest || onCheckBudget)();
        } else {
          onCheckBudget();
        }
        break;
      case "submit_rfq":
        onSubmitRFQ();
        break;
      case "invite_suppliers":
      case "awaiting_quotations": {
        const el = document.getElementById("supplier-quotations-section");
        el?.scrollIntoView({ behavior: "smooth" });
        break;
      }
      case "run_ai":
        onPerformAnalysis();
        break;
      case "select_supplier":
        if (canCompareQuotations) {
          onCompareQuotations();
        } else {
          const el = document.getElementById("supplier-quotations-section");
          el?.scrollIntoView({ behavior: "smooth" });
        }
        break;
      case "create_po":
        onCreatePO();
        break;
      case "completed":
        if (poName && poName !== "—") {
          window.location.href = `/p2p/purchase-orders/${encodeURIComponent(poName)}`;
        }
        break;
      default:
        break;
    }
  };

  const handleStepperSecondaryAction = (action: string) => {
    if (action === "check_budget" || action === "recheck_budget") {
      onCheckBudget();
    } else if (action === "edit" && canEdit) {
      window.location.href = `/sourcing/rfqs/${encodeURIComponent(rfq.name)}/edit`;
    }
  };

  const hasMr = materialRequestLabel && materialRequestLabel !== "—";

  return (
    <div className="rfq-detail-ds -mx-1 rounded-[var(--rfq-radius-card)] px-1 pb-8 pt-1 md:px-0">
      {isReadOnly && (
        <div className="mb-3 rounded-lg border border-primary-200 bg-primary-50 px-3 py-2 text-xs font-medium text-primary-800">
          Read-only view. Use Legal Reviews to approve or reject.
        </div>
      )}

      {rejectionBanners}

      {aiNeedsRerun && !procurementFinalized && !hasSelectedSupplier ? (
        <div className="mb-3 flex flex-col gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-amber-900">
              {aiStaleSource === "invite"
                ? "New supplier(s) invited."
                : "New supplier quotation received."}
            </p>
            <p className="text-[11px] text-amber-800">
              {aiStaleSource === "invite"
                ? "AI recommendation will update after new quotations are received."
                : "AI recommendation needs to be recalculated before award."}
            </p>
          </div>
          <Btn onClick={onRerunAiAnalysis} variant="primary" className="shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
            Re-run AI Analysis
          </Btn>
        </div>
      ) : null}

      <div className={stack}>
        {/* ── Section A: Compact RFQ Header (Primary Identity & Metadata) ── */}
        <header className={`${card} p-4 md:p-5`}>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  className={`${mono} text-2xl font-bold tracking-tight text-neutral-900 md:text-[26px]`}
                >
                  {rfq.name}
                </h1>
                {/* EXACTLY ONE authoritative status badge */}
                <Badge tone={authoritativeStatus.tone}>
                  {authoritativeStatus.label}
                </Badge>
              </div>
            </div>

            {/* Header Right Action Area */}
            <div className="flex flex-wrap items-center gap-2">
              {/* Secondary utility actions */}
              {canEdit && (
                <Btn
                  variant="secondary"
                  href={`/sourcing/rfqs/${encodeURIComponent(rfq.name)}/edit`}
                  title="Edit RFQ"
                >
                  <Edit3 className="h-3.5 w-3.5 text-neutral-500" />
                  Edit
                </Btn>
              )}
              {canCompareQuotations && (
                <Btn onClick={onCompareQuotations} variant="secondary">
                  <Scale className="h-3.5 w-3.5 text-neutral-500" />
                  Compare
                </Btn>
              )}
              <Btn variant="secondary" onClick={onExportPdf}>
                <FileText className="h-3.5 w-3.5 text-neutral-500" />
                PDF
              </Btn>
              <Btn variant="secondary" onClick={onPrint}>
                <Printer className="h-3.5 w-3.5 text-neutral-500" />
                Print
              </Btn>

              {/* EXACTLY ONE prominent primary action */}
              {headerPrimaryAction && (
                <button
                  type="button"
                  onClick={headerPrimaryAction.onClick}
                  disabled={headerPrimaryAction.disabled}
                  title={headerPrimaryAction.title}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-1.5 text-xs sm:text-[13px] font-semibold text-white shadow-2xs hover:bg-primary-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {headerPrimaryAction.loading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <headerPrimaryAction.icon className="h-3.5 w-3.5" />
                  )}
                  <span>{headerPrimaryAction.label}</span>
                </button>
              )}
            </div>
          </div>

          {/* Metadata Grid */}
          <div
            className={`mt-3.5 grid grid-cols-2 border-t border-neutral-100 pt-3.5 ${gap} sm:grid-cols-3 lg:grid-cols-6`}
          >
            <Field label="Company">{companyLabel}</Field>
            <Field label="Department">{departmentLabel}</Field>
            <Field label="Owner">{ownerLabel}</Field>
            <Field label="Created" monoValue>
              {formatDate(rfq.transaction_date)}
            </Field>
            <Field label="Valid till" monoValue>
              {validTillDisplay}
            </Field>
            <Field label="Currency" monoValue>
              {currencyLabel}
            </Field>
            <Field label="Linked MR" monoValue>
              {hasMr ? (
                <Link
                  to={`/procurement/material-requests/${encodeURIComponent(materialRequestLabel)}`}
                  className="text-primary-700 hover:underline font-semibold"
                >
                  {materialRequestLabel}
                </Link>
              ) : (
                "—"
              )}
            </Field>
            <Field label="Required Delivery" monoValue>
              {expectedDelivery}
            </Field>
            <Field label="Selected Supplier">
              {hasSelectedSupplier ? resolvedSelectedSupplier : "—"}
            </Field>
            <Field label="Award Value" monoValue>
              {selectedSupplierTotal > 0
                ? formatCurrency(selectedSupplierTotal)
                : "—"}
            </Field>
            <Field label="PO Status">
              {poExists && poName && poName !== "—" ? (
                <Link
                  to={`/p2p/purchase-orders/${encodeURIComponent(poName)}`}
                  className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline text-xs"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {poName}
                </Link>
              ) : (
                <Badge
                  tone={
                    poExists ? "green" : poStatus === "Ready" ? "blue" : "neutral"
                  }
                >
                  {poStatus}
                </Badge>
              )}
            </Field>
            <Field label="Next Approver">{workflow.nextApprover || "—"}</Field>
          </div>
        </header>

        {/* ── Section B: Compact 5-Stage Progress & Next Action Banner ── */}
        <RfqWorkflowStepper
          stages={stepperStages}
          guidance={actionGuidance}
          onPrimaryAction={handleStepperPrimaryAction}
          onSecondaryAction={handleStepperSecondaryAction}
          isLoading={submittingRFQ || creatingPO || aiLoading}
          disabled={isReadOnly}
          budgetValidation={budgetValidation}
          supplierCount={supplierCount}
          quotedCount={quotedCount}
          deadlineDisplay={validTillDisplay}
          selectedSupplierName={hasSelectedSupplier ? resolvedSelectedSupplier : null}
          poName={poExists ? poName : null}
          canCreatePO={canCreatePO}
        />

        {/* ── Section C: Clean RFQ Items Table ── */}
        <section className={`${card} overflow-hidden`}>
<<<<<<< HEAD
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 bg-neutral-50/50 px-4 py-2.5 sm:px-5">
=======
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rfq-border)] px-4 py-3 md:px-5">
            <h2 className={sectionTitle}>AI evaluation</h2>
            <div className="flex flex-wrap gap-2">
              {aiButtonMode === "finalized" || procurementFinalized
                ? poExists &&
                  poName &&
                  poName !== "—" && (
                    <Btn
                      variant="primary"
                      href={`/p2p/purchase-orders/${encodeURIComponent(poName)}`}
                    >
                      View Purchase Order
                    </Btn>
                  )
                : aiButtonMode === "view_and_rerun" ? (
                    <>
                      <Btn variant="primary" onClick={onViewAnalysis}>
                        <Sparkles className="h-3.5 w-3.5" />
                        View report
                      </Btn>
                      {!isReadOnly && !isCompleted && (
                        <Btn onClick={onReAnalyze} disabled={aiLoading}>
                          Re-run
                        </Btn>
                      )}
                    </>
                  ) : (
                    <Btn
                      variant="primary"
                      onClick={onPerformAnalysis}
                      disabled={!aiReady || aiLoading || isReadOnly}
                    >
                      {aiLoading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {aiLoading ? "Analyzing…" : "Run AI analysis"}
                    </Btn>
                  )}
              {!isReadOnly && hasSelectedSupplier && !poExists && (
                <Btn
                  onClick={() => { if (focusEligibility?.awardEligible !== false) onCreatePO(); }}
                  disabled={creatingPO || !canCreatePO || focusEligibility?.awardEligible === false}
                  title={focusEligibility?.awardIneligibilityReason}
                >
                  {creatingPO ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ShoppingCart className="h-3.5 w-3.5" />
                  )}
                  Generate PO
                </Btn>
              )}
            </div>
          </div>

          <div className={`grid ${gap} p-4 md:grid-cols-3 md:p-5`}>
            {/* (a) gauges */}
            <div className="space-y-4">
              <p className="text-[13px] font-semibold text-[var(--rfq-text)]">
                {hasSelectedSupplier ? "Selected" : focusEligibility?.awardEligible === false ? "Top score" : "AI top-ranked"}
              </p>
              <p className="truncate text-[15px] font-semibold text-[var(--rfq-text)]">
                {displaySupplier || "—"}
              </p>
              <GaugeBar
                label="AI score"
                valueLabel={focusScore ? `${confidence}/100` : "—"}
                pct={focusScore ? confidence : 0}
              />
              <GaugeBar
                label="Coverage"
                valueLabel={`${respondedCount}/${supplierCount}`}
                pct={coveragePct}
              />
              <Field label="Commercial rank" monoValue>
                {focusScore?.rank ? `#${focusScore.rank}` : "—"}
              </Field>
            </div>

            {/* (b) bordered stat list */}
            <div className="rounded-[var(--rfq-radius-card)] border border-[var(--rfq-border)]">
              {(
                [
                  ["Risk", focusRisk ?? "Unavailable", false],
                  ["Verdict", focusAnalysis?.verdict ?? "Unavailable", false],
                  [
                    "Savings",
                    focusSavings > 0
                      ? formatCurrency(focusSavings)
                      : "—",
                    true,
                  ],
                  [
                    "Lowest quote",
                    hasSubmittedPrices ? formatCurrency(lowestQuote) : "—",
                    true,
                  ],
                  [
                    "Average quote",
                    hasSubmittedPrices ? formatCurrency(avgQuote) : "—",
                    true,
                  ],
                  ["Response rate", `${responseRate}%`, true],
                  [
                    "PO",
                    poName && poName !== "—" ? poName : poStatus,
                    Boolean(poName && poName !== "—"),
                  ],
                ] as const
              ).map(([lbl, val, isMono], i, arr) => (
                <div
                  key={lbl}
                  className={`flex items-center justify-between gap-3 px-3 py-2.5 ${
                    i < arr.length - 1
                      ? "border-b border-[var(--rfq-border)]"
                      : ""
                  }`}
                >
                  <span className={labelCls}>{lbl}</span>
                  <span
                    className={`text-right text-[13px] font-semibold text-[var(--rfq-text)] ${
                      isMono ? mono : ""
                    }`}
                  >
                    {val}
                  </span>
                </div>
              ))}
            </div>

            {/* (c) decision checklist */}
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            <div>
              <h2 className={sectionTitle}>RFQ Items</h2>
              <p className="text-[11px] text-neutral-500">
                Procurement Final Qty is sent to suppliers. Department Requested and Warehouse Available are audit history.
              </p>
            </div>
            <span className={`${mono} text-xs font-medium text-neutral-600`}>
              {rfq.items?.length ?? 0} line{(rfq.items?.length ?? 0) === 1 ? "" : "s"} · {Number.isFinite(totalQty) ? totalQty : 0} total units
            </span>
          </div>
          {!rfq.items?.length ? (
            <div className="p-6 text-center text-xs text-neutral-500">
              This RFQ has no line items.
            </div>
          ) : (
            <ItemsWithTargetPrice rfq={rfq} />
          )}
        </section>

        {/* ── Section D: Budget Information (Compact) ── */}
        <RfqBudgetValidationCard
          status={budgetValidation?.status ?? (isDraft ? "Pending" : "Validated")}
          rfqAmount={budgetValidation?.rfqAmount ?? estimatedBudget}
          availableBudget={budgetValidation?.availableBudget ?? 0}
          shortfall={budgetValidation?.shortfall ?? 0}
          validatedAt={budgetValidation?.validatedAt}
          matchedBudgetsCount={budgetValidation?.matchedBudgetsCount}
          scopeLabel={budgetValidation?.scopeLabel}
          isDraft={isDraft}
          onCheckBudget={onCheckBudget}
          onRaiseBudgetRequest={onRaiseBudgetRequest}
        />

        {/* ── Section E: Supplier Invitations & Quotations ── */}
        <section id="supplier-quotations-section" className={`${card} p-4 md:p-5`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className={sectionTitle}>Supplier Invitations & Quotations</h2>
              <p className="text-[11px] text-neutral-500">
                Track supplier responses and quotation submissions. Manage invitations and rounds through Quote Round History below.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {canCompareQuotations && (
                <Btn onClick={onCompareQuotations}>
                  <Scale className="h-3.5 w-3.5" />
                  Compare
                </Btn>
              )}
            </div>
          </div>

          {/* Compact Top Response Summary Pills */}
          <div className="mb-3.5 flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-100 px-3 py-1 text-xs font-semibold text-neutral-700">
              <span className="text-neutral-500 font-normal">Invited:</span> {supplierCount}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-800">
              <span className="text-emerald-600 font-normal">Received:</span> {quotedCount}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
              <span className="text-amber-600 font-normal">Pending:</span> {awaitingCount}
            </span>
            {declinedCount > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs font-semibold text-neutral-600">
                <span className="text-neutral-400 font-normal">Declined:</span> {declinedCount}
              </span>
            )}
          </div>

          {/* Informational notice when 0 quotations received */}
          {quotedCount === 0 && (
            <div className="mb-3.5 flex items-center gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/70 p-3 text-xs text-sky-900">
              <Clock className="h-4 w-4 text-sky-600 shrink-0" />
              <span>
                <strong>Waiting for supplier quotations.</strong> AI evaluation will be available once the configured quotation requirements are met.
              </span>
            </div>
          )}

          {quotesQueryError ? (
            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {quotesQueryErrorMessage ||
                "Could not load supplier quotations."}{" "}
              <button
                type="button"
                onClick={onRetryQuotes}
                className="font-semibold underline"
              >
                Retry
              </button>
            </div>
          ) : null}

          {/* Supplier cards */}
          <div className={`grid ${gap} sm:grid-cols-2 xl:grid-cols-3`}>
            {(rfq.suppliers ?? []).map((s) => {
              const quote = quoteForSupplier(localQuotes, s.supplier);
              const decline = declineBySupplier.get(
                (s.supplier ?? "").toLowerCase(),
              );
              const hasQuote = Boolean(quote);
              const hasDecline = Boolean(decline);
              const isPendingInvite =
                !hasQuote &&
                !hasDecline &&
                (isDraft ||
                  pendingInvitationSupplierIds.has(normKey(s.supplier)) ||
                  pendingInvitationSupplierIds.has(normKey(s.supplier_name)));

              const invitationStatus = hasQuote || hasDecline
                ? "Delivered"
                : isPendingInvite
                  ? "Pending"
                  : "Sent";

              const invitationSentDate = isDraft
                ? "Pending submission"
                : rfq.transaction_date
                  ? formatDate(rfq.transaction_date)
                  : "Sent";

              const responseDeadline = rfq.valid_till
                ? formatDate(rfq.valid_till)
                : "—";

              const isExpired = Boolean(
                rfq.valid_till && new Date(rfq.valid_till).getTime() < Date.now() && !hasQuote,
              );

              const quotationStatus = hasQuote
                ? ((quote as unknown as { docstatus?: number })?.docstatus === 1 && isSubmittedQuoteAmount(quote?.total))
                  ? "Validated"
                  : isSubmittedQuoteAmount(quote?.total)
                    ? "Received"
                    : "Incomplete"
                : hasDecline
                  ? "Rejected"
                  : isExpired
                    ? "Expired"
                    : "Awaited";

              const quotationSubmissionDate = quote?.sqName
                ? (quote as { transaction_date?: string }).transaction_date
                  ? formatDate((quote as { transaction_date?: string }).transaction_date)
                  : "Received"
                : "—";

              const isWinner =
                hasSelectedSupplier &&
                (normKey(s.supplier) === normKey(resolvedSelectedSupplier) ||
                  normKey(s.supplier_name) ===
                  normKey(resolvedSelectedSupplier));

              const scoreEntry =
<<<<<<< HEAD
                (quote?.supplier === s.supplier
                  ? displayScores.get(`quotation:${quote.sqName}`)
                  : undefined) ?? displayScores.get(`supplier:${s.supplier}`);

              const score = hasQuote ? scoreEntry?.score ?? null : null;
              const rank = hasQuote ? scoreEntry?.rank ?? null : null;
=======
                (quote?.supplier === s.supplier ? displayScores.get(`quotation:${quote.sqName}`) : undefined) ??
                displayScores.get(`supplier:${s.supplier}`);
              const hasSubmittedQuote = Boolean(quote);
              const score = hasSubmittedQuote ? scoreEntry?.score ?? null : null;
              const rank = hasSubmittedQuote ? scoreEntry?.rank ?? null : null;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
              const deliveryDays = quote
                ? [...quote.byItem.values()].find((v) => v.delivery_days)
                  ?.delivery_days
                : undefined;
              const showAmounts = canCompareQuotations && !!quote;

              return (
                <article
                  key={s.name}
                  data-supplier={s.supplier}
                  className={`flex h-full flex-col overflow-hidden rounded-xl border ${isWinner
                    ? "border-teal-400 bg-teal-50/20 shadow-xs ring-2 ring-teal-200"
                    : "border-neutral-200/80 bg-white shadow-2xs"
                    }`}
                >
                  <div
                    className={`flex items-start justify-between gap-2 px-3 py-2.5 border-b border-neutral-100 ${isWinner ? "bg-teal-50/60" : "bg-neutral-50/40"
                      }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs sm:text-[13px] font-semibold text-neutral-900">
                        {s.supplier_name || s.supplier}
                      </div>
                      <div
                        className={`truncate text-[11px] text-neutral-500 ${mono}`}
                      >
                        {s.supplier}
                      </div>
                    </div>
                    {isWinner ? (
<<<<<<< HEAD
                      <Badge tone="teal">Selected Winner</Badge>
                    ) : hasQuote ? (
                      <Badge tone={quotationStatus === "Validated" ? "green" : "teal"}>
                        {quotationStatus === "Validated" ? "Quotation Validated" : "Quotation Received"}
                      </Badge>
                    ) : hasDecline ? (
                      <Badge tone="amber">Declined</Badge>
                    ) : isPendingInvite ? (
                      <Badge tone="neutral">Invitation Pending</Badge>
=======
                      <Badge tone="teal">Selected</Badge>
                    ) : quote ? (
                      <Badge tone="green">Submitted ✓</Badge>
                    ) : decline ? (
                      <Badge tone="amber">No quote</Badge>
                    ) : status === "Pending Invitation" ? (
                      <Badge tone="blue">Pending Invitation</Badge>
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                    ) : (
                      <Badge tone="blue">Invitation Sent</Badge>
                    )}
                  </div>

                  <div className="flex flex-1 items-start gap-2.5 px-3 py-2.5">
                    <ScoreRing score={score} rank={rank} />
                    <div className="grid min-w-0 flex-1 grid-cols-2 gap-x-2.5 gap-y-1.5 text-xs">
                      <Field label="Invitation">
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            invitationStatus === "Delivered"
                              ? "bg-emerald-50 text-emerald-700"
                              : invitationStatus === "Sent"
                                ? "bg-sky-50 text-sky-700"
                                : "bg-neutral-100 text-neutral-600"
                          }`}
                        >
                          {invitationStatus}
                        </span>
                      </Field>
                      <Field label="Quotation">
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            quotationStatus === "Validated"
                              ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                              : quotationStatus === "Received"
                                ? "bg-teal-50 text-teal-700"
                                : quotationStatus === "Rejected"
                                  ? "bg-rose-50 text-rose-700"
                                  : quotationStatus === "Incomplete"
                                    ? "bg-amber-50 text-amber-700"
                                    : "bg-neutral-100 text-neutral-600"
                          }`}
                        >
                          {quotationStatus}
                        </span>
                      </Field>
                      <Field label="Sent Date" monoValue>
                        {invitationSentDate}
                      </Field>
                      <Field label="Deadline" monoValue>
                        {responseDeadline}
                      </Field>
                      <Field label="Submitted" monoValue>
                        {quotationSubmissionDate}
                      </Field>
                      <Field label="Quote" monoValue>
                        {showAmounts
                          ? formatQuoteTotal(
<<<<<<< HEAD
                            quote!.total,
                            quote!.priceStatus,
                          )
                          : hasQuote
                            ? "Protected"
                            : "—"}
=======
                              quote!.total,
                              quote!.priceStatus,
                            )
                          : "—"}
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                      </Field>
                      <Field label="Delivery" monoValue>
                        {showAmounts && deliveryDays
                          ? `${deliveryDays} days`
                          : "—"}
                      </Field>
                      <Field label="AI / Rank" monoValue>
                        {score != null ? `${score} (#${rank})` : "—"}
                      </Field>
                    </div>
                  </div>

                  <div className="mt-auto flex flex-wrap gap-2 border-t border-neutral-100 px-3 py-2 bg-neutral-50/30">
                    {quote && canViewQuotations && (
                      <Btn
                        variant="ghost"
                        onClick={() => onViewQuotation(quote.sqName)}
                        disabled={!quote.sqName}
                        className="px-0 text-xs"
                      >
                        <Eye className="h-3 w-3" />
                        View quotation
                      </Btn>
                    )}
                    {decline && (
                      <Btn
                        variant="ghost"
                        onClick={() => onViewDeclineReason(decline)}
                        className="px-0 text-xs"
                      >
                        View reason
                      </Btn>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* ── Section F: AI Evaluation & Recommendations (Only when eligible/quotes exist) ── */}
        {(quotedCount > 0 || copilotHasAnalysis) && (
          <section className={`${card} overflow-hidden`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 bg-neutral-50/50 px-4 py-2.5 sm:px-5">
              <h2 className={sectionTitle}>AI evaluation</h2>
              <div className="flex flex-wrap gap-2">
                {aiButtonMode === "finalized" || procurementFinalized ? (
                  poExists &&
                  poName &&
                  poName !== "—" && (
                    <Btn
                      variant="primary"
                      href={`/p2p/purchase-orders/${encodeURIComponent(poName)}`}
                    >
                      View Purchase Order
                    </Btn>
                  )
                ) : aiButtonMode === "view_and_rerun" ? (
                  <>
                    <Btn variant="primary" onClick={onViewAnalysis}>
                      <Sparkles className="h-3.5 w-3.5" />
                      View report
                    </Btn>
                    {!isReadOnly && !isCompleted && (
                      <Btn onClick={onReAnalyze} disabled={aiLoading}>
                        Re-run
                      </Btn>
                    )}
                  </>
                ) : (
                  <Btn
                    variant="primary"
                    onClick={onPerformAnalysis}
                    disabled={!aiReady || aiLoading || isReadOnly}
                  >
                    {aiLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" />
                    )}
                    {aiLoading ? "Analyzing…" : "Run AI analysis"}
                  </Btn>
                )}
                {!isReadOnly && hasSelectedSupplier && !poExists && canCreatePO && (
                  <Btn
                    onClick={() => {
                      if (focusEligibility?.awardEligible !== false) onCreatePO();
                    }}
                    disabled={creatingPO || focusEligibility?.awardEligible === false}
                    title={focusEligibility?.awardIneligibilityReason}
                  >
                    {creatingPO ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ShoppingCart className="h-3.5 w-3.5" />
                    )}
                    Generate PO
                  </Btn>
                )}
              </div>
            </div>

            <div className={`grid ${gap} p-4 md:grid-cols-3 md:p-5`}>
              {/* (a) gauges */}
              <div className="space-y-3">
                <p className="text-xs font-semibold text-neutral-500 uppercase tracking-wider">
                  {hasSelectedSupplier
                    ? "Selected"
                    : focusEligibility?.awardEligible === false
                      ? "Top score"
                      : "AI top-ranked"}
                </p>
                <p className="truncate text-sm sm:text-base font-bold text-neutral-900">
                  {displaySupplier || "—"}
                </p>
                <GaugeBar
                  label="AI score"
                  valueLabel={focusScore ? `${confidence}/100` : "—"}
                  pct={focusScore ? confidence : 0}
                />
                <GaugeBar
                  label="Coverage"
                  valueLabel={`${respondedCount}/${supplierCount}`}
                  pct={coveragePct}
                />
                <Field label="Commercial rank" monoValue>
                  {focusScore?.rank ? `#${focusScore.rank}` : "—"}
                </Field>
              </div>

              {/* (b) bordered stat list */}
              <div className="rounded-xl border border-neutral-200/80 bg-white">
                {(
                  [
                    ["Risk Level", focusRisk ?? "Unavailable", false],
                    ["Verdict", focusAnalysis?.verdict ?? "Unavailable", false],
                    [
                      "Savings",
                      focusSavings > 0 ? formatCurrency(focusSavings) : "—",
                      true,
                    ],
                    [
                      "Lowest Quote",
                      hasSubmittedPrices ? formatCurrency(lowestQuote) : "—",
                      true,
                    ],
                    [
                      "Average Quote",
                      hasSubmittedPrices ? formatCurrency(avgQuote) : "—",
                      true,
                    ],
                    ["Response Rate", `${responseRate}%`, true],
                    [
                      "Purchase Order",
                      poName && poName !== "—" ? poName : poStatus,
                      Boolean(poName && poName !== "—"),
                    ],
                  ] as const
                ).map(([lbl, val, isMono], i, arr) => (
                  <div
                    key={lbl}
                    className={`flex items-center justify-between gap-3 px-3 py-2 text-xs ${i < arr.length - 1 ? "border-b border-neutral-100" : ""
                      }`}
                  >
                    <span className={labelCls}>{lbl}</span>
                    <span
                      className={`text-right font-semibold text-neutral-900 ${isMono ? mono : ""
                        }`}
                    >
                      {val}
                    </span>
                  </div>
                ))}
              </div>

              {/* (c) decision summary checklist */}
              <div>
                <div className={labelCls}>Decision Summary</div>
                <ul className="mt-2 space-y-1.5">
                  {bullets.map((b) => (
                    <li
                      key={b}
                      className="flex items-start gap-2 text-xs text-neutral-800"
                    >
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                        <Check className="h-2.5 w-2.5" strokeWidth={3} />
                      </span>
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-neutral-100 bg-primary-50/50 px-4 py-2.5 text-xs text-primary-900 md:px-5">
              {recommendationFooter}
            </div>
          </section>
        )}

        {/* ── Section G: Selected Supplier & Award ── */}
        {hasSelectedSupplier && (
          <section className={`${card} p-4 md:p-5`}>
            <h2 className={`${sectionTitle} mb-3`}>Selected Supplier & Award</h2>
            <div
              className={`grid grid-cols-2 ${gap} sm:grid-cols-3 lg:grid-cols-6`}
            >
              <Field label="Supplier">{resolvedSelectedSupplier}</Field>
              <Field label="Award Amount" monoValue>
                {selectedSupplierTotal > 0
                  ? formatCurrency(selectedSupplierTotal)
                  : "—"}
              </Field>
              <Field label="Savings" monoValue>
                {focusSavings > 0
                  ? formatCurrency(focusSavings)
                  : "—"}
              </Field>
              <Field label="Legal Review">
                <ApprovalPill
                  approved={workflow.legalApproved}
                  rejected={workflow.legalRejected}
                  label={workflow.legalStatus}
                  by={legalDoc?.approved_by}
                  on={legalDoc?.approved_on}
                />
              </Field>
              <Field label="Finance Review">
                <ApprovalPill
                  approved={workflow.financeApproved}
                  rejected={workflow.financeRejected}
                  label={workflow.financeStatus}
                  by={legalDoc?.finance_approved_by}
                  on={legalDoc?.finance_approved_on}
                />
              </Field>
              <Field label="Purchase Order" monoValue>
                {poExists ? poName || "Created" : "Not created"}
              </Field>
            </div>
          </section>
        )}

        {quoteRoundsSlot}
        {reverseBiddingSlot}
      </div>

      {checkBudgetModal}
      {modals}
    </div>
  );
}
