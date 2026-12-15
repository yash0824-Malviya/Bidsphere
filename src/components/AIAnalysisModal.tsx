import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Gavel,
  GitCompare,
  Loader2,
  Lock,
  ServerOff,
  Shield,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingDown,
  Truck,
  X,
} from "lucide-react";

import { useOptionalLayout } from "../contexts/LayoutContext";
import { toast } from "react-hot-toast";
import type {
  AIRecommendation,
  SupplierAnalysisRow,
  SupplierVerdict,
} from "../types/erpnext";
import { formatCurrency } from "../utils/format";
import {
  formatQuoteTotal,
  isSubmittedQuoteAmount,
} from "../utils/quotePrice";
import { ANALYSIS_STEPS } from "./aiAnalysisSteps";
import { findRecommendationWinner } from "../utils/aiRecommendationNormalization";
import { buildEvaluationSummary, getEvaluationRisk, projectSupplierDecision } from "../utils/aiEvaluationDecision";
import type { ReverseBiddingQuotationSelection } from "../types/reverseBidding";
import { reverseBiddingSelectionForRow, selectedReverseBiddingQuotations } from "../utils/reverseBiddingSelection";
import { getSupplierAwardEligibility } from "../utils/supplierAwardEligibility";
<<<<<<< HEAD
import type { AIEvaluationErrorDetails } from "../types/aiEvaluationErrors";
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

export { ANALYSIS_STEPS };

type TabId = "overview" | "rankings" | "compare";
type ResultsViewMode = "recommendation" | "comparison";
type RiskLevel = "Low" | "Medium" | "High" | "Unavailable";

/** Dynamic helper guidance based on selected supplier count for reverse bidding. */
export function getReverseBiddingHelperText(count: number, maxSuppliers: number = 5): string {
  if (count === 0) {
    return `Select ${maxSuppliers === 2 ? "2" : `2–${maxSuppliers}`} suppliers to start reverse bidding.`;
  }
  if (count === 1) {
    return "Select at least 1 more supplier to start reverse bidding.";
  }
  if (count === 2) {
    return "2 suppliers selected — ready to start reverse bidding.";
  }
  return `${count} suppliers selected — ready to start reverse bidding.`;
}

/**
 * Supplier selection payload returned by the confirmation dialog.
 * The parent page uses this to persist the choice + audit trail.
 */
export interface SupplierSelectionPayload {
  supplierName: string;
  quotation_id: string;
  supplier_id: string;
  rfq_id: string;
  aiRank: number;
  riskLevel: RiskLevel;
  reason: string;
  grandTotal: number;
}

interface Props {
  open: boolean;
  loading: boolean;
  loadingStep: number;
  result: AIRecommendation | null;
  error: string | null;
<<<<<<< HEAD
  errorDetails?: AIEvaluationErrorDetails | null;
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  quoteAmount: number | null;
  quotationCount: number;
  /** Total invited/eligible suppliers count for response rate calculations. */
  totalSuppliersCount?: number;
  /** Persisted evaluation timestamp (ISO string). */
  analysedAt?: string;
  creatingPO: boolean;
  hasApiKey: boolean;
  /** When a PO already exists for this RFQ, the modal is view-only. */
  poAlreadyExists?: boolean;
  /** The supplier already chosen for this RFQ (locks the UI). */
  chosenSupplier?: string | null;
  /** Override the primary CTA label (default: "Create Purchase Order"). */
  ctaLabel?: string;
  /** Override the loading CTA label (default: "Creating Purchase Order…"). */
  ctaLoadingLabel?: string;
  /** Override the "already exists" message shown when poAlreadyExists is true. */
  ctaDoneMessage?: string;
  onClose: () => void;
  onRetry: () => void;
  onCreatePO: () => void;
  /** Called when the user confirms supplier selection via the new dialog. */
  onSelectSupplier?: (payload: SupplierSelectionPayload) => void | Promise<void>;
  /**
   * When provided, enables the multi-select ranking checkboxes and the
   * "Start Reverse Bidding" action. Receives the exact selected quotation,
   * supplier and RFQ identities (2–5). Omit to hide reverse bidding entirely.
   */
  onStartReverseBidding?: (quotations: ReverseBiddingQuotationSelection[]) => void;
  /** Loading flag for the reverse-bidding action button. */
  startingReverseBidding?: boolean;
}

/** Reverse Bidding requires between 2 and 5 selected suppliers. */
export const REVERSE_BIDDING_MIN_SUPPLIERS = 2;
export const REVERSE_BIDDING_MAX_SUPPLIERS = 5;

const TABS: { id: TabId; label: string; icon: typeof BarChart3 }[] = [
  { id: "overview", label: "Overview", icon: Sparkles },
  { id: "rankings", label: "Rankings", icon: BarChart3 },
  { id: "compare", label: "Compare Top 3", icon: GitCompare },
];

const VERDICT_STYLES: Record<SupplierVerdict, { bg: string; text: string }> = {
  "BEST VALUE": { bg: "bg-success-100", text: "text-success-600" },
  "GOOD OPTION": { bg: "bg-primary-100", text: "text-primary-700" },
  EXPENSIVE: { bg: "bg-warning-100", text: "text-warning-600" },
  AVOID: { bg: "bg-danger-100", text: "text-danger-600" },
  "QUOTE INCOMPLETE": { bg: "bg-amber-100", text: "text-amber-700" },
<<<<<<< HEAD
=======
  "HIGH RISK / REVIEW": { bg: "bg-rose-100", text: "text-rose-700" },
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  "NOT EVALUATED": { bg: "bg-neutral-100", text: "text-neutral-600" },
};

function clampScore(n: number): number {
  return Math.max(0, Math.min(100, Math.round(n)));
}

function hasScore(score: unknown): score is number {
  return typeof score === "number" && Number.isFinite(score) && score >= 0 && score <= 100;
}

function scoreLabel(score: unknown, suffix = "/100"): string {
  return hasScore(score) ? `${clampScore(score)}${suffix}` : "AI evaluation unavailable";
}

const supplierRowKey = (row: SupplierAnalysisRow): string =>
  row.quotation_id || row.supplier_quotation_id || row.supplier_id || row.name;

/** Muted gold / silver / bronze tones for the top three, neutral beyond. */
function rankBadgeStyle(rank: number): string {
  switch (rank) {
    case 1:
      return "bg-amber-50 text-amber-700 ring-amber-200";
    case 2:
      return "bg-slate-100 text-slate-600 ring-slate-300";
    case 3:
      return "bg-orange-50 text-orange-700 ring-orange-200";
    default:
      return "bg-neutral-100 text-neutral-500 ring-neutral-200";
  }
}

/** Subtle numbered rank chip that replaces the medal emojis. */
function RankBadge({
  rank,
  size = "sm",
}: {
  rank: number;
  size?: "sm" | "md";
}) {
  const dims = size === "md" ? "h-7 w-7 text-xs" : "h-5 w-5 text-[11px]";
  return (
    <span
      className={`inline-flex flex-shrink-0 items-center justify-center rounded-full font-bold tabular-nums ring-1 ring-inset ${dims} ${rankBadgeStyle(
        rank
      )}`}
    >
      {rank}
    </span>
  );
}

function qualityScore(s: SupplierAnalysisRow): number {
  const quality = (s.score as typeof s.score & { quality?: number })?.quality;
  if (quality !== undefined) return hasScore(quality) ? quality : -1;
  // Legacy snapshots recorded their own quality dimension in score_sources.
  const row = s as unknown as Record<string, unknown>;
  const sources = row.score_sources as Array<{ dimension: string; value: number }> | undefined;
  if (sources) {
    const qs = sources.find((src) => src.dimension === "Quality");
    if (qs && hasScore(qs.value)) return qs.value;
  }
  return -1;
}

function formatConfidenceLevel(
  score: number,
  supplier?: SupplierAnalysisRow
): string {
  if (!hasScore(score)) return "Unavailable";
  const level = supplier
    ? getConfidenceLevel(supplier)
    : score >= 80
      ? "high"
      : score >= 60
        ? "medium"
        : "low";
  const label = level.charAt(0).toUpperCase() + level.slice(1);
  return `${label} · ${clampScore(score)}%`;
}

function getExpectedSavings(
  result: AIRecommendation,
  recommended: SupplierAnalysisRow
) {
  const totals = result.supplier_analysis
    .map((s) => s.grand_total)
    .filter(isSubmittedQuoteAmount);
  if (totals.length < 2 || !isSubmittedQuoteAmount(recommended.grand_total)) {
    return { amount: 0, pct: 0 };
  }
  const highest = Math.max(...totals);
  const amount = highest > recommended.grand_total ? highest - recommended.grand_total : 0;
  const pct = highest > 0 ? Math.round((amount / highest) * 100) : 0;
  return { amount, pct };
}

function hasInsufficientData(s: SupplierAnalysisRow): boolean {
  const row = s as unknown as Record<string, unknown>;
  return row.has_sufficient_data === false;
}

function getConfidenceLevel(s: SupplierAnalysisRow): "high" | "medium" | "low" {
  const row = s as unknown as Record<string, unknown>;
  return (row.confidence_level as "high" | "medium" | "low") ?? "medium";
}

interface ScoreSourceInfo {
  dimension: string;
  value: number;
  source: string;
  has_data: boolean;
}

function getScoreSources(s: SupplierAnalysisRow): ScoreSourceInfo[] {
  const row = s as unknown as Record<string, unknown>;
  return (row.score_sources as ScoreSourceInfo[]) ?? [];
}

function quoteTotalLabel(
  supplier: SupplierAnalysisRow,
  fallback?: number | null,
): string {
  if (isSubmittedQuoteAmount(supplier.grand_total)) {
    return formatQuoteTotal(supplier.grand_total, "submitted");
  }
  if (isSubmittedQuoteAmount(fallback)) {
    return formatQuoteTotal(fallback, "submitted");
  }
  return formatQuoteTotal(supplier.grand_total, supplier.quote_price_status);
}

function supplierRiskLevel(s: SupplierAnalysisRow): RiskLevel {
  return getEvaluationRisk(s);
}

function riskStyles(level: RiskLevel) {
  switch (level) {
    case "Unavailable":
      return { label: "Risk unavailable", tone: "bg-neutral-100 text-neutral-600 ring-neutral-200", bar: "bg-neutral-300" };
    case "High":
      return {
        label: "High Risk",
        tone: "bg-danger-50 text-danger-700 ring-danger-200",
        bar: "bg-danger-500",
      };
    case "Medium":
      return {
        label: "Medium Risk",
        tone: "bg-warning-50 text-warning-700 ring-warning-200",
        bar: "bg-warning-500",
      };
    default:
      return {
        label: "Low Risk",
        tone: "bg-success-50 text-success-700 ring-success-200",
        bar: "bg-success-500",
      };
  }
}

function normalizeSupplierModalKey(name: string): string {
  return (name || "")
    .trim()
    .toLowerCase()
    .replace(/^["'\\]+|["'\\]+$/g, "")
    .replace(/[.,/#!$%^&*;:{}=\-_`~()]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function sortRankedSuppliers(
  analysis: SupplierAnalysisRow[]
): SupplierAnalysisRow[] {
  // Sort descending by overall AI score first (not by insertion order rank)
  const sorted = [...analysis].sort((a, b) => {
    const aScore = hasScore(a.score?.overall) ? a.score.overall : -1;
    const bScore = hasScore(b.score?.overall) ? b.score.overall : -1;
    if (bScore !== aScore) return bScore - aScore;
    if (a.rank !== b.rank) return a.rank - b.rank;
    const idA = a.quotation_id || a.name || "";
    const idB = b.quotation_id || b.name || "";
    return idA.localeCompare(idB);
  });

  const seen = new Set<string>();
  const deduplicated: SupplierAnalysisRow[] = [];
  for (const row of sorted) {
    const key =
      row.quotation_id ||
      row.supplier_quotation_id ||
      row.supplier_id ||
      normalizeSupplierModalKey(row.name);
    if (key && !seen.has(key)) {
      seen.add(key);
      deduplicated.push(row);
    }
  }

  return deduplicated.map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}

function ScoreBar({
  label,
  value,
  color = "bg-primary-500",
  source,
  hasData = true,
}: {
  label: string;
  value: number;
  color?: string;
  source?: string;
  hasData?: boolean;
}) {
  const v = hasScore(value) ? clampScore(value) : 0;
  const isInsufficient = !hasScore(value) || !hasData;
  return (
    <div>
      <div className="mb-1 flex justify-between text-[11px] font-medium text-neutral-600">
        <span className="flex items-center gap-1">
          {label}
          {isInsufficient && (
            <span className="rounded bg-warning-100 px-1 py-0.5 text-[9px] font-semibold text-warning-700">
              Limited Data
            </span>
          )}
        </span>
        <span className="tabular-nums">{isInsufficient ? "—" : `${v}%`}</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-neutral-100">
        <div
          className={`h-full rounded-full transition-all duration-700 ${isInsufficient ? "bg-neutral-300" : color}`}
          style={{ width: `${isInsufficient ? 0 : v}%` }}
        />
      </div>
      {source && (
        <p className="mt-0.5 text-[9px] text-neutral-400 leading-tight">{source}</p>
      )}
    </div>
  );
}

function RiskBadge({ level }: { level: RiskLevel }) {
  const s = riskStyles(level);
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold ring-1 ring-inset ${s.tone}`}
    >
      {level === "High" ? (
        <AlertTriangle className="h-3 w-3" />
      ) : (
        <Shield className="h-3 w-3" />
      )}
      {s.label}
    </span>
  );
}

function ObservationBlock({
  title,
  children,
  tone = "neutral",
}: {
  title: string;
  children: React.ReactNode;
  tone?: "neutral" | "pricing" | "delivery" | "risk";
}) {
  const tones = {
    neutral: "border-neutral-200 bg-neutral-50/80",
    pricing: "border-emerald-200 bg-emerald-50/50",
    delivery: "border-primary-200 bg-primary-50/50",
    risk: "border-amber-200 bg-amber-50/50",
  };
  return (
    <div className={`rounded-xl border p-4 ${tones[tone]}`}>
      <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
        {title}
      </p>
      <div className="text-sm leading-relaxed text-neutral-700">{children}</div>
    </div>
  );
}

function BulletList({ items, empty }: { items: string[]; empty: string }) {
  const list = items.length ? items : [empty];
  return (
    <ul className="space-y-1.5">
      {list.map((item, i) => (
        <li key={i} className="flex gap-2 text-sm text-neutral-700">
          <span className="mt-2 h-1 w-1 flex-shrink-0 rounded-full bg-primary-500" />
          {item}
        </li>
      ))}
    </ul>
  );
}

function buildObservations(
  supplier: SupplierAnalysisRow,
  rank1: SupplierAnalysisRow | undefined,
) {
  const costDiff =
    rank1 &&
    supplier.rank !== 1 &&
    isSubmittedQuoteAmount(supplier.grand_total) &&
    isSubmittedQuoteAmount(rank1.grand_total)
      ? supplier.grand_total - rank1.grand_total
      : null;
  const scoreDiff =
    rank1 && supplier.rank !== 1 && hasScore(rank1.score?.overall) && hasScore(supplier.score?.overall)
      ? rank1.score.overall - supplier.score.overall
      : null;

  const pricing = !isSubmittedQuoteAmount(supplier.grand_total)
    ? "Quotation pricing was not provided. Price score is unavailable and the missing amount was not treated as zero."
    : isSubmittedQuoteAmount(rank1?.grand_total) && supplier.rank === 1
      ? `Benchmark quote at ${formatCurrency(supplier.grand_total)}. Price evaluation: ${scoreLabel(supplier.score?.cost, "%")}.`
      : costDiff !== null && costDiff > 0
      ? `${formatCurrency(costDiff)} above Rank #1 (${rank1?.name}). Price score ${scoreLabel(supplier.score?.cost, "%")} vs ${scoreLabel(rank1?.score?.cost, "%")} for the leader.`
      : costDiff === 0
        ? "Quote total is equal to Rank #1."
      : costDiff !== null
        ? `Quote ${formatCurrency(Math.abs(costDiff))} below Rank #1 on total — validate line-item coverage before selecting.`
        : "Valid price comparison is not available for this quote.";

  const deliverySource = getScoreSources(supplier).find((source) => source.dimension === "Delivery");
  const delivery = !hasScore(supplier.score?.delivery) ? "Delivery evaluation is unavailable."
    : `Delivery performance score ${clampScore(supplier.score.delivery)}%. ${deliverySource?.source || "Confirm the current quotation's delivery commitment separately from historical performance."}`;

  const risk = `${riskStyles(supplierRiskLevel(supplier)).label}. ${supplier.why_best_or_worst ||
    "A risk explanation was not provided in this evaluation."}`;

  return { pricing, delivery, risk, costDiff, scoreDiff };
}

export function SupplierRankCard({
  supplier,
  rankIndex,
  isRecommended,
  compact,
  selected,
  chosenSupplier,
  onSelect,
  onChooseSupplier,
}: {
  supplier: SupplierAnalysisRow;
  rankIndex: number;
  isRecommended?: boolean;
  compact?: boolean;
  selected?: boolean;
  chosenSupplier?: string | null;
  onSelect: () => void;
  onChooseSupplier?: (supplier: SupplierAnalysisRow) => void;
}) {
  const hasPrice = isSubmittedQuoteAmount(supplier.grand_total);
  const score = hasScore(supplier.score?.overall) ? clampScore(supplier.score.overall) : 0;
  const risk = supplierRiskLevel(supplier);
  const verdictStyle =
    VERDICT_STYLES[supplier.verdict] ?? VERDICT_STYLES["GOOD OPTION"];

  const isChosen = chosenSupplier === supplier.name;
  const isLocked = !!chosenSupplier && !isChosen;
  const eligibility = getSupplierAwardEligibility(supplier);

  return (
    <div
      className={`w-full rounded-xl border bg-white p-4 text-left shadow-sm transition ${
        isChosen
          ? "border-success-400 ring-2 ring-success-200"
          : isLocked
          ? "border-neutral-200 opacity-60"
          : selected
          ? "border-primary-400 ring-2 ring-primary-200"
          : "border-neutral-200 hover:border-primary-300 hover:shadow-md"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <RankBadge rank={rankIndex + 1} />
            <h4 className="text-sm font-bold text-neutral-900">{supplier.name}</h4>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${verdictStyle.bg} ${verdictStyle.text}`}
            >
              {supplier.verdict}
            </span>
            {isRecommended && hasPrice && (
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${eligibility.awardEligible ? "bg-primary-100 text-primary-700" : "bg-neutral-100 text-neutral-700"}`}>
                {eligibility.awardEligible ? "AI top-ranked" : "TOP SCORE"}
              </span>
            )}
            {projectSupplierDecision(supplier, !!isRecommended).recommendation_status === "REQUIRES_REVIEW" && (
              <span className="rounded-full bg-danger-50 px-2 py-0.5 text-[10px] font-bold text-danger-700">Requires review</span>
            )}
            {isChosen && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2 py-0.5 text-[10px] font-bold text-success-700">
                <CheckCircle2 className="h-3 w-3" />
                Chosen Supplier
              </span>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-neutral-500 font-medium">Quote Total:</span>
            <span className="font-bold text-neutral-900 tabular-nums">{quoteTotalLabel(supplier)}</span>
          </div>
          {!compact && (
            <p className="mt-1 line-clamp-2 text-xs text-neutral-500">
              {supplier.why_best_or_worst}
            </p>
          )}
          <div className="mt-3 flex items-center gap-3">
            <div className="flex-1">
              <div className="mb-1 flex justify-between text-xs text-neutral-500">
                <span>AI Score</span>
                <span className="font-bold text-primary-700">
                  {scoreLabel(supplier.score?.overall)}
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-primary-100">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${score}%` }}
                />
              </div>
            </div>
            <RiskBadge level={risk} />
          </div>
        </div>
        <ChevronRight className="mt-1 h-5 w-5 flex-shrink-0 text-neutral-400" />
      </div>
      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={onSelect}
          className="inline-flex items-center gap-1 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50"
        >
          View Details
          <ChevronRight className="h-3 w-3" />
        </button>
        {!isLocked && !isChosen && onChooseSupplier && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (eligibility.awardEligible && hasPrice) onChooseSupplier(supplier);
            }}
            disabled={!hasPrice || !eligibility.awardEligible}
            title={
              !eligibility.awardEligible
                ? undefined
                : hasPrice
                ? undefined
                : "Quotation pricing is required before supplier selection"
            }
            className="inline-flex items-center gap-1 rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-neutral-300"
          >
            <ShoppingCart className="h-3 w-3" />
            {hasPrice ? "Select Supplier" : "Price Required"}
          </button>
        )}
      </div>
    </div>
  );
}

function TopThreeComparison({
  suppliers,
  onSelect,
}: {
  suppliers: SupplierAnalysisRow[];
  onSelect: (name: string) => void;
}) {
  const top3 = suppliers.slice(0, 3);
  if (top3.length === 0) return null;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      {top3.map((s, idx) => {
        const hasPrice = isSubmittedQuoteAmount(s.grand_total);
        const risk = supplierRiskLevel(s);
        return (
          <button
            key={supplierRowKey(s)}
            type="button"
            onClick={() => onSelect(supplierRowKey(s))}
            className="flex flex-col rounded-xl border border-neutral-200 bg-white p-4 text-left shadow-sm transition hover:border-primary-300 hover:shadow-md"
          >
            <div className="mb-3 flex items-center justify-between">
              <RankBadge rank={idx + 1} size="md" />
              <RiskBadge level={risk} />
            </div>
            <p className="font-bold text-neutral-900">{s.name}</p>
            <p className="mt-1 text-2xl font-bold text-primary-700">
              {scoreLabel(s.score?.overall)}
            </p>
            <p className="mt-2 text-sm font-semibold text-neutral-800">
              {quoteTotalLabel(s)}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[10px] text-neutral-500">
              <span>Price {!hasPrice || (s.score?.cost ?? -1) < 0 ? "N/A" : `${clampScore(s.score?.cost ?? 0)}%`}</span>
              <span>Delivery {(s.score?.delivery ?? -1) < 0 ? "—" : `${clampScore(s.score?.delivery ?? 0)}%`}</span>
              <span>Quality {qualityScore(s) < 0 ? "—" : `${qualityScore(s)}%`}</span>
              <span>Reliability {(s.score?.reliability ?? -1) < 0 ? "—" : `${clampScore(s.score?.reliability ?? 0)}%`}</span>
            </div>
            <p className="mt-3 text-xs text-primary-600 font-medium">
              View full analysis →
            </p>
          </button>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Re-Analysis Comparison Banner (supplier already locked)                    */
/* -------------------------------------------------------------------------- */

function ReAnalysisComparisonBanner({
  previousSupplier,
  result,
}: {
  previousSupplier: string;
  result: AIRecommendation;
}) {
  const ranked = sortRankedSuppliers(result.supplier_analysis ?? []);
  const currentBest = result.recommended_supplier;
  const previousCandidates = ranked.filter((s) => s.supplier_id === previousSupplier ||
    s.name.toLowerCase() === previousSupplier.toLowerCase());
  const previousRow = previousCandidates.length === 1 ? previousCandidates[0] : undefined;
  const bestRow = findRecommendationWinner(result, ranked);
  const bestIsEligible = getSupplierAwardEligibility(bestRow).awardEligible;
  const isSame = !!previousRow && !!bestRow && supplierRowKey(previousRow) === supplierRowKey(bestRow);

  const savingsAmount =
    previousRow &&
    bestRow &&
    isSubmittedQuoteAmount(previousRow.grand_total) &&
    isSubmittedQuoteAmount(bestRow.grand_total) &&
    previousRow.grand_total > bestRow.grand_total
      ? previousRow.grand_total - bestRow.grand_total
      : 0;

  const deliveryDiff =
    previousRow && bestRow
      ? (previousRow.score?.delivery ?? 0) - (bestRow.score?.delivery ?? 0)
      : 0;

  return (
    <div className="space-y-4">
      {/* Lock notice */}
      <div className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800">
        <Lock className="h-4 w-4 shrink-0" />
        <span>
          Supplier selection is locked. This re-analysis is for market comparison only.
        </span>
      </div>

      {/* Side-by-side comparison */}
      <div className="grid gap-3 sm:grid-cols-2">
        {/* Previous selection */}
        <div className="rounded-xl border border-success-200 bg-success-50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-success-600">
            Selected Supplier
          </p>
          <p className="mt-1 text-lg font-bold text-neutral-900">
            {previousSupplier}
          </p>
          {previousRow && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
              <span>Rank #{previousRow.rank}</span>
              <span>Score {scoreLabel(previousRow.score?.overall)}</span>
              <span>{quoteTotalLabel(previousRow)}</span>
            </div>
          )}
        </div>

        {/* Current AI recommendation */}
        <div className="rounded-xl border border-primary-200 bg-primary-50 p-4">
          <p className="text-[10px] font-bold uppercase tracking-wider text-primary-600">
            {bestIsEligible ? "Current AI top-ranked supplier" : "Current top score"}
          </p>
          <p className="mt-1 text-lg font-bold text-neutral-900">
            {currentBest}
          </p>
          {bestRow && (
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-600">
              <span>Rank #{bestRow.rank}</span>
              <span>Score {scoreLabel(bestRow.score?.overall)}</span>
              <span>{quoteTotalLabel(bestRow)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Status */}
      {isSame ? (
        <div className="flex items-center gap-2 rounded-xl border border-success-200 bg-success-50 px-5 py-3.5 text-sm font-semibold text-success-700">
          <CheckCircle2 className="h-5 w-5" />
          Top score unchanged — the selected supplier still has the highest numerical score. Review its risk and verdict separately.
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-800">
            <AlertTriangle className="h-5 w-5" />
            A different supplier has the highest numerical score. Review its risk and verdict before any selection decision.
          </div>
          {(savingsAmount > 0 || deliveryDiff < 0) && (
            <div className="mt-3 flex flex-wrap gap-4 text-sm text-neutral-700">
              {savingsAmount > 0 && (
                <span className="inline-flex items-center gap-1">
                  <ArrowRight className="h-3.5 w-3.5 text-success-600" />
                  Savings Opportunity: <strong>{formatCurrency(savingsAmount)}</strong>
                </span>
              )}
              {deliveryDiff < 0 && (
                <span className="inline-flex items-center gap-1">
                  <ArrowRight className="h-3.5 w-3.5 text-success-600" />
                  Delivery Improvement: <strong>{Math.abs(deliveryDiff)} pts</strong>
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Recommendation Results — enterprise decision center                          */
/* -------------------------------------------------------------------------- */

function KpiTile({
  label,
  value,
  sub,
  valueClassName = "text-neutral-900",
}: {
  label: string;
  value: ReactNode;
  sub?: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex h-full flex-col justify-between rounded-xl border border-neutral-200/80 bg-white p-4 shadow-xs">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
          {label}
        </p>
        <div className={`mt-1.5 text-2xl font-bold tabular-nums ${valueClassName}`}>
          {value}
        </div>
      </div>
      {sub && <p className="mt-1 text-xs text-neutral-500">{sub}</p>}
    </div>
  );
}

function DimensionScoreCard({
  label,
  value,
  weight,
  icon: Icon,
  barClass,
}: {
  label: string;
  value: number;
  weight?: string;
  icon: typeof BarChart3;
  barClass: string;
}) {
  const v = hasScore(value) ? clampScore(value) : 0;
  const missing = !hasScore(value);
  return (
    <div className="rounded-xl border border-neutral-200/80 bg-white p-3.5 shadow-xs">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-50 ring-1 ring-neutral-200/70">
            <Icon className="h-3.5 w-3.5 text-neutral-600" />
          </span>
          <div>
            <span className="text-xs font-semibold text-neutral-700">{label}</span>
            {weight && (
              <span className="ml-1 text-[10px] font-normal text-neutral-400">
                ({weight})
              </span>
            )}
          </div>
        </div>
        <span className="text-sm font-bold tabular-nums text-neutral-900">
          {missing ? "—" : `${v}%`}
        </span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
        <div
          className={`h-full rounded-full transition-all duration-500 ${missing ? "bg-neutral-200" : barClass}`}
          style={{ width: `${missing ? 0 : v}%` }}
        />
      </div>
    </div>
  );
}

export function SupplierLeaderboard({
  suppliers,
  recommendedName,
  onSelect,
  selectable = false,
  selected,
  onToggle,
  maxSelectableSuppliers = REVERSE_BIDDING_MAX_SUPPLIERS,
}: {
  suppliers: SupplierAnalysisRow[];
  recommendedName: string;
  onSelect: (name: string) => void;
  /** Show the multi-select checkbox column (Reverse Bidding). */
  selectable?: boolean;
  selected?: Set<string>;
  onToggle?: (name: string) => void;
  maxSelectableSuppliers?: number;
}) {
  const selectedCount = suppliers.filter((supplier) => {
    const identity = reverseBiddingSelectionForRow(supplier);
    return identity && selected?.has(identity.quotation_id) &&
      isSubmittedQuoteAmount(supplier.grand_total) && getSupplierAwardEligibility(supplier).awardEligible;
  }).length;
  const isReady =
    selectedCount >= REVERSE_BIDDING_MIN_SUPPLIERS &&
    selectedCount <= maxSelectableSuppliers;

  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
      <p className="border-b border-neutral-200 px-4 py-3 text-xs text-neutral-600">
        Highest numerical score does not automatically mean award eligibility.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[700px] text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-bold uppercase tracking-wider text-neutral-500">
              {selectable && <th className="w-12 px-4 py-3 text-center">Select</th>}
              <th className="w-14 px-4 py-3 text-center">Rank</th>
              <th className="min-w-[200px] px-4 py-3">Supplier</th>
              <th className="w-28 px-4 py-3">AI Score</th>
              <th className="w-36 px-4 py-3">Quote Total</th>
              <th className="w-32 px-4 py-3">Risk</th>
              <th className="w-32 px-4 py-3">Verdict</th>
              <th className="w-24 px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {suppliers.map((s, idx) => {
              const hasPrice = isSubmittedQuoteAmount(s.grand_total);
              const isTopRanked = supplierRowKey(s) === recommendedName;
              const risk = supplierRiskLevel(s);
              const verdictStyle =
                VERDICT_STYLES[s.verdict] ?? VERDICT_STYLES["GOOD OPTION"];
              const selection = reverseBiddingSelectionForRow(s);
              const eligibility = getSupplierAwardEligibility(s);
              const isRecommended = isTopRanked && hasPrice && eligibility.awardEligible;
              const rowId = selection?.quotation_id;
              const isChecked = eligibility.awardEligible && hasPrice && !!rowId && !!selected?.has(rowId);
              return (
                <tr
                  key={s.quotation_id || s.supplier_id || s.name}
                  className={`transition-colors duration-150 ${
                    isChecked
                      ? "bg-primary-50/70 font-medium"
                      : isRecommended
                        ? "bg-emerald-50/30 hover:bg-emerald-50/50"
                        : "hover:bg-neutral-50/80"
                  }`}
                >
                  {selectable && (
                    <td className="px-4 py-3.5 text-center">
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!eligibility.awardEligible || !hasPrice || !rowId}
                        onChange={() => { if (rowId && eligibility.awardEligible && hasPrice) onToggle?.(rowId); }}
                        aria-label={`Select ${s.name} for reverse bidding`}
                        title={
                          !eligibility.awardEligible
                            ? undefined
                            : !rowId
                            ? "Current Supplier Quotation identity required for reverse bidding"
                            : hasPrice
                            ? isChecked
                              ? `Deselect ${s.name}`
                              : `Select ${s.name}`
                            : "Quotation pricing required for reverse bidding"
                        }
                        className="h-4 w-4 cursor-pointer rounded border-neutral-300 text-primary-600 focus:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-40"
                      />
                    </td>
                  )}
                  <td className="px-4 py-3.5 text-center">
                    <div className="flex justify-center">
                      <RankBadge rank={idx + 1} />
                    </div>
                  </td>
                  <td className="px-4 py-3.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-neutral-900">{s.name}</span>
                      {isTopRanked && hasPrice && (
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${eligibility.awardEligible ? "bg-emerald-100 text-emerald-700" : "bg-neutral-100 text-neutral-700"}`}>
                          {eligibility.awardEligible ? "AI top-ranked" : "TOP SCORE"}
                        </span>
                      )}
                      {projectSupplierDecision(s, isTopRanked).recommendation_status === "REQUIRES_REVIEW" && (
                        <span className="rounded-full bg-danger-50 px-2 py-0.5 text-[10px] font-bold text-danger-700">Requires review</span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-bold tabular-nums text-primary-700">
                    {scoreLabel(s.score?.overall)}
                  </td>
                  <td className="px-4 py-3.5 font-semibold tabular-nums text-neutral-900">
                    {quoteTotalLabel(s)}
                  </td>
                  <td className="px-4 py-3.5">
                    <RiskBadge level={risk} />
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold ${verdictStyle.bg} ${verdictStyle.text}`}
                    >
                      {s.verdict}
                    </span>
                    {s.is_complete === false && s.missing_fields && s.missing_fields.length > 0 && (
                      <span className="block mt-1 text-[10px] font-medium text-amber-700">
                        Missing: {s.missing_fields.join(", ")}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3.5 text-right">
                    <button
                      type="button"
                      onClick={() => onSelect(supplierRowKey(s))}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:text-primary-900 hover:underline"
                    >
                      Details →
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectable && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200 bg-neutral-50/80 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center justify-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isReady
                  ? "bg-emerald-100 text-emerald-800"
                  : selectedCount === 1
                    ? "bg-amber-100 text-amber-800"
                    : "bg-neutral-200 text-neutral-700"
              }`}
            >
              {selectedCount} of {maxSelectableSuppliers} selected
            </span>
            <span className={isReady ? "font-semibold text-emerald-900" : "text-neutral-600"}>
              {getReverseBiddingHelperText(selectedCount, maxSelectableSuppliers)}
            </span>
          </div>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                suppliers.forEach((s) => {
                  const id = reverseBiddingSelectionForRow(s)?.quotation_id;
                  if (id && selected?.has(id)) onToggle?.(id);
                });
              }}
              className="text-xs font-semibold text-neutral-500 hover:text-neutral-800 hover:underline"
            >
              Clear selection
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function RecommendationResultsScreen({
  result,
  ranked,
  recommendedRow,
  quoteAmount,
  chosenSupplier,
  onSelectSupplier,
  onViewComparison,
  bidSelectable = false,
  bidSelected,
  onToggleBid,
  maxSelectableSuppliers,
<<<<<<< HEAD
  totalSuppliersCount,
  analysedAt,
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}: {
  result: AIRecommendation;
  ranked: SupplierAnalysisRow[];
  recommendedRow: SupplierAnalysisRow;
  quoteAmount: number | null;
  chosenSupplier?: string | null;
  onSelectSupplier: (name: string) => void;
  onViewComparison: () => void;
  bidSelectable?: boolean;
  bidSelected?: Set<string>;
  onToggleBid?: (name: string) => void;
  maxSelectableSuppliers?: number;
<<<<<<< HEAD
  totalSuppliersCount?: number;
  analysedAt?: string;
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}) {
  const hasValidPrice = isSubmittedQuoteAmount(recommendedRow.grand_total);
  const overallScore = hasScore(recommendedRow.score?.overall) ? clampScore(recommendedRow.score.overall) : null;
  const overallLabel = scoreLabel(recommendedRow.score?.overall);
  const risk = supplierRiskLevel(recommendedRow);
  const savings = getExpectedSavings(result, recommendedRow);
  const priceScore = hasValidPrice ? (recommendedRow.score?.cost ?? -1) : -1;
  const deliveryScore = recommendedRow.score?.delivery ?? -1;
  const reliabilityScore = recommendedRow.score?.reliability ?? -1;
  const decision = projectSupplierDecision(recommendedRow, true);
  const eligibility = getSupplierAwardEligibility(recommendedRow);
  const weights = (result as AIRecommendation & { evaluation_weights?: Record<string, number> }).evaluation_weights;
  const weightLabel = (key: string) => typeof weights?.[key] === "number" ? `${weights[key]}%` : undefined;
  const executiveSummary = buildEvaluationSummary(ranked);
<<<<<<< HEAD

  const submittedTotals = result.supplier_analysis
    .map((s) => s.grand_total)
    .filter(isSubmittedQuoteAmount);
  const lowestQuote = submittedTotals.length > 0 ? Math.min(...submittedTotals) : null;
  const averageQuote =
    submittedTotals.length > 0
      ? Math.round(submittedTotals.reduce((a, b) => a + b, 0) / submittedTotals.length)
      : null;
  const totalInvited = totalSuppliersCount ?? ranked.length;
  const responseRate = totalInvited > 0 ? Math.round((ranked.length / totalInvited) * 100) : 100;
  const formattedAnalysedAt = analysedAt
    ? new Date(analysedAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : null;
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  return (
    <div className="space-y-6">
      {chosenSupplier && (
        <ReAnalysisComparisonBanner
          previousSupplier={chosenSupplier}
          result={result}
        />
      )}

      {/* Numerical score leader */}
      <div
        className={`relative overflow-hidden rounded-2xl border ${
          eligibility.awardEligible && hasValidPrice
            ? "border-emerald-200/90 bg-gradient-to-br from-emerald-50/70 via-white to-emerald-50/20 ring-1 ring-emerald-100/80"
            : "border-neutral-200 bg-gradient-to-br from-neutral-50/70 via-white to-neutral-50/20 ring-1 ring-neutral-100/80"
        } p-5 sm:p-6 shadow-xs`}
      >
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md ${
                  eligibility.awardEligible && hasValidPrice ? "bg-emerald-600 text-white" : "bg-neutral-100 text-neutral-700"
                } px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider`}
              >
                {eligibility.awardEligible && hasValidPrice ? <Award className="h-3 w-3" /> : <BarChart3 className="h-3 w-3" />}
                {eligibility.awardEligible && hasValidPrice ? "AI TOP-RANKED" : overallScore !== null ? "TOP SCORE" : "EVALUATION UNAVAILABLE"}
              </span>
<<<<<<< HEAD
              {formattedAnalysedAt && (
                <span className="text-[11px] text-neutral-500 font-medium ml-auto">
                  Evaluated {formattedAnalysedAt}
                </span>
              )}
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            </div>
            <h3 className="mt-2 text-xl font-bold tracking-tight text-neutral-900 sm:text-2xl">
              {recommendedRow.name}
            </h3>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-neutral-600">
              {decision.recommendation_reason}
            </p>
            <div className="mt-3.5 flex flex-wrap items-center gap-2.5 text-sm">
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary-50 px-2.5 py-1 text-xs font-bold text-primary-700 ring-1 ring-primary-200/60">
                AI SCORE {overallLabel}
              </span>
              <RiskBadge level={risk} />
              <span className="rounded-lg bg-neutral-100 px-2.5 py-1 text-xs font-bold text-neutral-700">{recommendedRow.verdict}</span>
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1 text-xs text-neutral-700 ring-1 ring-neutral-200/80">
                <ShoppingCart className="h-3.5 w-3.5 text-neutral-400" />
                Quote:{" "}
                <strong className="font-bold text-neutral-900">
                  {quoteTotalLabel(recommendedRow, quoteAmount)}
                </strong>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-neutral-200/80 bg-white px-6 py-4 shadow-xs">
            <div className="relative flex h-20 w-20 items-center justify-center">
              <svg className="absolute inset-0 h-20 w-20 -rotate-90" viewBox="0 0 100 100">
                <circle cx="50" cy="50" r="40" fill="none" stroke="#E2E8F0" strokeWidth="8" />
                <circle
                  cx="50"
                  cy="50"
                  r="40"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  className={hasValidPrice ? "text-primary-600" : "text-amber-500"}
                  strokeDasharray={`${(overallScore ?? 0) * 2.51} 251`}
                />
              </svg>
              <div className="text-center">
                <p className="text-2xl font-bold tabular-nums text-neutral-900">
                  {overallScore ?? "—"}
                </p>
                <p className="text-[9px] font-bold uppercase tracking-wider text-neutral-400">
                  AI Score
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
      {eligibility.awardEligible && decision.recommendation_status === "REQUIRES_REVIEW" && (
        <div className="rounded-lg border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
          Requires review — the highest weighted score is not an endorsement. Review this supplier’s risk and verdict before making a selection.
        </div>
      )}

      {/* KPI row - 4 columns desktop, 2 cols tablet, 1 col mobile */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <KpiTile
          label="Overall AI Score"
          value={hasValidPrice ? overallLabel : `${overallLabel} (Incomplete)`}
          valueClassName={hasValidPrice ? "text-primary-700" : "text-amber-700"}
        />
        <KpiTile
          label="Confidence Level"
          value={formatConfidenceLevel(result.confidence_score, recommendedRow)}
          valueClassName="text-neutral-900"
        />
        <KpiTile
          label="Risk Level"
          value={<RiskBadge level={risk} />}
        />
        <KpiTile
          label="Expected Savings"
          value={savings.amount > 0 ? formatCurrency(savings.amount) : "—"}
          sub={
            savings.pct > 0
              ? `${savings.pct}% vs highest bid`
              : "No price spread available"
          }
          valueClassName={savings.amount > 0 ? "text-emerald-700" : "text-neutral-500"}
        />
      </div>

<<<<<<< HEAD
      {/* Commercial & Quotation Intelligence benchmark banner */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 shadow-2xs">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Quotation Coverage</div>
          <div className="mt-1 text-sm font-bold text-neutral-900">
            {ranked.length} / {totalInvited}
          </div>
          <div className="text-[11px] text-emerald-600 font-medium">{responseRate}% response rate</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Lowest Quote</div>
          <div className="mt-1 text-sm font-bold text-neutral-900">
            {lowestQuote !== null ? formatCurrency(lowestQuote) : "—"}
          </div>
          <div className="text-[11px] text-neutral-500">{submittedTotals.length} bids evaluated</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Average Quote</div>
          <div className="mt-1 text-sm font-bold text-neutral-900">
            {averageQuote !== null ? formatCurrency(averageQuote) : "—"}
          </div>
          <div className="text-[11px] text-neutral-500">Market benchmark</div>
        </div>
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">Commercial Spread</div>
          <div className="mt-1 text-sm font-bold text-neutral-900">
            {savings.amount > 0 ? formatCurrency(savings.amount) : "$0.00"}
          </div>
          <div className="text-[11px] text-neutral-500">
            {savings.pct > 0 ? `${savings.pct}% vs highest` : "Uniform pricing"}
          </div>
        </div>
      </div>

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      {/* Evaluation Breakdown */}
      <div>
        <p className="mb-2.5 text-xs font-bold uppercase tracking-wider text-neutral-500">
          Evaluation Breakdown — {recommendedRow.name}
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <DimensionScoreCard
            label="Price"
            weight={weightLabel("price_weight")}
            value={priceScore}
            icon={TrendingDown}
            barClass="bg-emerald-500"
          />
          <DimensionScoreCard
            label="Delivery"
            weight={weightLabel("delivery_weight")}
            value={deliveryScore}
            icon={Truck}
            barClass="bg-primary-500"
          />
          <DimensionScoreCard
            label="Quality"
            weight={weightLabel("quality_weight")}
            value={qualityScore(recommendedRow)}
            icon={Shield}
            barClass="bg-indigo-500"
          />
          <DimensionScoreCard
            label="Reliability"
            weight={weightLabel("reliability_weight")}
            value={reliabilityScore}
            icon={ShieldCheck}
            barClass="bg-violet-500"
          />
        </div>
      </div>

      {/* Supplier Ranking Leaderboard */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-neutral-500">
              Supplier Ranking Leaderboard
            </p>
            <p className="mt-0.5 text-xs text-neutral-600">
              {bidSelectable
                ? `Select ${maxSelectableSuppliers === REVERSE_BIDDING_MIN_SUPPLIERS ? REVERSE_BIDDING_MIN_SUPPLIERS : `${REVERSE_BIDDING_MIN_SUPPLIERS}–${maxSelectableSuppliers ?? REVERSE_BIDDING_MAX_SUPPLIERS}`} suppliers to run a reverse auction. AI ranking reflects weighted scores; review risk and verdict separately.`
                : "Ranked by composite AI score across all evaluation criteria"}
            </p>
          </div>
          <button
            type="button"
            onClick={onViewComparison}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-xs hover:bg-neutral-50"
          >
            <GitCompare className="h-3.5 w-3.5 text-neutral-500" />
            Comparison Table
          </button>
        </div>
        <SupplierLeaderboard
          suppliers={ranked}
          recommendedName={supplierRowKey(recommendedRow)}
          onSelect={onSelectSupplier}
          selectable={bidSelectable}
          selected={bidSelected}
          onToggle={onToggleBid}
          maxSelectableSuppliers={maxSelectableSuppliers}
        />
      </div>

      {/* AI Executive Summary */}
      <div className="rounded-xl border border-slate-800 bg-slate-900 p-5 text-white shadow-xs sm:p-6">
        <div className="mb-2.5 flex items-center gap-2">
          <ClipboardList className="h-4 w-4 text-primary-400" />
          <p className="text-xs font-bold uppercase tracking-wider text-slate-300">
            AI Executive Summary
          </p>
        </div>
        <p className="max-w-3xl text-sm leading-relaxed text-slate-200">
          {executiveSummary}
        </p>
        {(decision.strengths ?? []).length > 0 && (
          <ul className="mt-4 space-y-1.5 border-t border-white/10 pt-4">
            {(decision.strengths ?? []).slice(0, 3).map((item) => (
              <li key={item} className="flex items-start gap-2 text-sm text-slate-300">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*  Supplier Selection Confirmation Dialog                                     */
/* -------------------------------------------------------------------------- */

export function SelectionConfirmDialog({
  supplier,
  isTopPick,
  onConfirm,
  onCancel,
  busy,
}: {
  supplier: SupplierAnalysisRow;
  isTopPick: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
  busy: boolean;
}) {
  const [reason, setReason] = useState("");
  const risk = supplierRiskLevel(supplier);
  const eligibility = getSupplierAwardEligibility(supplier);
  const layout = useOptionalLayout();
  const isDrawer = layout?.sidebarMode === "drawer";
  const sidebarOffset = isDrawer ? 0 : (layout?.sidebarOffset ?? 240);

  if (typeof document === "undefined") return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[10001] overflow-hidden"
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 10001,
      }}
    >
      <div
        className="fixed inset-0 bg-slate-950/65 backdrop-blur-xs transition-opacity"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
        }}
        onClick={busy ? undefined : onCancel}
      />
      <div
        className="fixed top-0 right-0 bottom-0 z-10 flex items-center justify-center p-4 pointer-events-none"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: isDrawer ? "0px" : `var(--sidebar-width, ${sidebarOffset}px)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <div className="relative w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-neutral-200 pointer-events-auto">
          <h3 className="text-lg font-bold text-neutral-900">Confirm Supplier Award</h3>

          {!isTopPick && (
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-warning-200 bg-warning-50 p-3">
              <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-warning-600" />
              <p className="text-sm text-warning-800">
                You are selecting a supplier other than the numerical score leader. Ranking describes the weighted score, not an approval decision.
              </p>
            </div>
          )}
          {projectSupplierDecision(supplier, isTopPick).recommendation_status === "REQUIRES_REVIEW" && (
            <p className="mt-3 rounded-lg border border-danger-200 bg-danger-50 p-3 text-sm text-danger-700">
              {projectSupplierDecision(supplier, isTopPick).recommendation_reason}
            </p>
          )}

          <div className="mt-4 space-y-3 rounded-lg border border-neutral-200 bg-neutral-50 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-neutral-500">Selected Supplier</span>
              <span className="font-semibold text-neutral-900">{supplier.name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">AI Rank</span>
              <span className="font-semibold text-neutral-900">#{supplier.rank}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Risk Level</span>
              <RiskBadge level={risk} />
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">Quote Total</span>
              <span className="font-semibold text-neutral-900">{quoteTotalLabel(supplier)}</span>
            </div>
          </div>

          <div className="mt-4">
            <label className="mb-1.5 block text-sm font-medium text-neutral-700">
              Reason for Selection<span className="text-danger-500">*</span>
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide a business justification for selecting this supplier…"
              className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
            />
          </div>

          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={onCancel}
              disabled={busy}
              className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => { if (eligibility.awardEligible && reason.trim()) onConfirm(reason); }}
              disabled={!reason.trim() || busy || !eligibility.awardEligible}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Confirm Award
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

/* -------------------------------------------------------------------------- */
/*  Supplier Detail Panel                                                      */
/* -------------------------------------------------------------------------- */

export function SupplierDetailPanel({
  supplier,
  rank1,
  result,
  quoteAmount: _quoteAmount,
  creatingPO,
  canSelect,
  chosenSupplier,
  onBack,
  onSelectSupplier,
  onCreatePO: _onCreatePO,
  ctaLabel: _ctaLabel = "Create Purchase Order",
  ctaLoadingLabel = "Creating Purchase Order…",
  ctaDoneMessage = "A purchase order has already been created for this RFQ.",
}: {
  supplier: SupplierAnalysisRow;
  rank1: SupplierAnalysisRow | undefined;
  result: AIRecommendation;
  quoteAmount: number | null;
  creatingPO: boolean;
  canSelect: boolean;
  chosenSupplier: string | null;
  onBack: () => void;
  onSelectSupplier: (supplier: SupplierAnalysisRow) => void;
  onCreatePO: () => void;
  ctaLabel?: string;
  ctaLoadingLabel?: string;
  ctaDoneMessage?: string;
}) {
  const [expandedWhy, setExpandedWhy] = useState(false);
  const risk = supplierRiskLevel(supplier);
  const obs = buildObservations(supplier, rank1);
  const isRank1 = supplier.rank === 1;
  const winner = findRecommendationWinner(result);
  const isRecommended = !!winner && supplierRowKey(winner) === supplierRowKey(supplier);
  const decision = projectSupplierDecision(supplier, isRecommended);
  const eligibility = getSupplierAwardEligibility(supplier);

  const whyBetter =
    supplier.rank === 1
      ? `${supplier.why_best_or_worst} Overall score: ${scoreLabel(supplier.score?.overall)}. Quote total: ${quoteTotalLabel(supplier)}.`
      : rank1
      ? `${supplier.name} ranks #${supplier.rank} with an overall score of ${scoreLabel(supplier.score?.overall)} vs ${scoreLabel(rank1.score?.overall)} for ${rank1.name}. ${supplier.why_best_or_worst} ${
          obs.costDiff !== null && obs.costDiff > 0
            ? `The quote is ${formatCurrency(obs.costDiff)} higher than the top-ranked supplier.`
            : obs.costDiff !== null && obs.costDiff < 0
            ? `Total quote is lower than Rank #1. Compare the individual weighted dimensions and separate risk assessment.`
            : ""
        }`
      : supplier.why_best_or_worst;

  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-primary-700 hover:text-primary-900"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to rankings
      </button>

      {/* Hero */}
      <div className="overflow-hidden rounded-2xl border border-primary-200 bg-primary-50 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-primary-600">
              Supplier Analysis
            </p>
            <div className="mt-1 flex items-center gap-2">
              <RankBadge rank={supplier.rank} size="md" />
              <h3 className="text-xl font-bold text-neutral-900">
                {supplier.name}
              </h3>
            </div>
            <p className="mt-1 text-sm text-neutral-600">
              Rank #{supplier.rank} · {supplier.verdict}
            </p>
          </div>
          <div className="text-right">
            <p className="text-3xl font-bold text-primary-700">
              {scoreLabel(supplier.score?.overall)}
            </p>
            <p className="text-xs text-neutral-500">Overall AI Score</p>
            <div className="mt-2">
              <RiskBadge level={risk} />
            </div>
          </div>
        </div>
        <p className="mt-4 text-lg font-semibold text-neutral-900">
          {quoteTotalLabel(supplier)}
        </p>
      </div>

      {/* Score grid */}
      {hasInsufficientData(supplier) && (
        <div className="rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 text-xs text-warning-800">
          <span className="font-semibold">Insufficient Historical Data</span> — Some scores are based on quotation data only.
          Confidence level: <span className="font-bold capitalize">{getConfidenceLevel(supplier)}</span>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {(() => {
          const sources = getScoreSources(supplier);
          const priceSource = sources.find((s) => s.dimension === "Price");
          const deliverySource = sources.find((s) => s.dimension === "Delivery");
          const qualitySource = sources.find((s) => s.dimension === "Quality");
          const reliabilitySource = sources.find((s) => s.dimension === "Reliability");
          return (<>
            <ScoreBar label="Price Score" value={supplier.score?.cost ?? -1} color="bg-emerald-500" source={priceSource?.source} hasData={priceSource?.has_data ?? true} />
            <ScoreBar label="Delivery Score" value={supplier.score?.delivery ?? -1} color="bg-primary" source={deliverySource?.source} hasData={deliverySource?.has_data} />
            <ScoreBar label="Quality Score" value={qualityScore(supplier)} color="bg-primary" source={qualitySource?.source} hasData={qualitySource?.has_data} />
            <ScoreBar label="Reliability Score" value={supplier.score?.reliability ?? -1} color="bg-primary" source={reliabilitySource?.source} hasData={reliabilitySource?.has_data} />
          </>);
        })()}
      </div>

      {/* vs Rank #1 */}
      {rank1 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4">
          <p className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
            Comparison vs Rank #1 — {rank1.name}
          </p>
          {isRank1 ? (
            <p className="text-sm text-neutral-700 font-medium">
              Highest numerical score for this RFQ.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg bg-neutral-50 px-3 py-2">
                <p className="text-[10px] uppercase text-neutral-500">Cost difference</p>
                <p className={`text-sm font-bold ${obs.costDiff !== null && obs.costDiff > 0 ? "text-danger-600" : "text-success-600"}`}>
                  {obs.costDiff !== null && obs.costDiff > 0 ? "+" : ""}
                  {obs.costDiff === null ? "—" : formatCurrency(obs.costDiff)}
                </p>
              </div>
              <div className="rounded-lg bg-neutral-50 px-3 py-2">
                <p className="text-[10px] uppercase text-neutral-500">Score difference</p>
                <p className="text-sm font-bold text-neutral-800">
                  {obs.scoreDiff === null ? "Score comparison unavailable" : `−${clampScore(obs.scoreDiff)} pts behind leader`}
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      <ObservationBlock title="Ranking and review guidance">
        {decision.recommendation_reason}
      </ObservationBlock>
      <ObservationBlock title="Evaluation reasoning">
        {supplier.why_best_or_worst || "No evaluation reasoning was provided."}
      </ObservationBlock>

      <div className="grid gap-4 sm:grid-cols-2">
        <ObservationBlock title="Strengths">
          <BulletList
            items={decision.strengths}
            empty="No specific strengths identified."
          />
        </ObservationBlock>
        <ObservationBlock title="Weaknesses">
          <BulletList
            items={supplier.weaknesses}
            empty="No separate weakness assessment provided."
          />
        </ObservationBlock>
      </div>

      <ObservationBlock title="Pricing observations" tone="pricing">
        {obs.pricing}
      </ObservationBlock>
      <ObservationBlock title="Delivery observations" tone="delivery">
        {obs.delivery}
      </ObservationBlock>
      <ObservationBlock title="Risk observations" tone="risk">
        {obs.risk}
      </ObservationBlock>

      {/* Expandable why better */}
      <div className="overflow-hidden rounded-xl border border-primary-200 bg-primary-50/40">
        <button
          type="button"
          onClick={() => setExpandedWhy((v) => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <span className="text-sm font-semibold text-primary-800">
            Why this supplier has this ranking
          </span>
          <ChevronDown
            className={`h-5 w-5 text-primary-600 transition ${expandedWhy ? "rotate-180" : ""}`}
          />
        </button>
        {expandedWhy && (
          <div className="border-t border-primary-200 px-4 py-3 text-sm leading-relaxed text-neutral-700">
            {whyBetter}
          </div>
        )}
      </div>

      {/* Selection / status actions */}
      {chosenSupplier === supplier.name ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-success-200 bg-success-50 px-6 py-3.5 text-sm font-bold text-success-700">
          <CheckCircle2 className="h-5 w-5" />
          Chosen Supplier
        </div>
      ) : chosenSupplier ? (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-6 py-3.5 text-sm font-medium text-neutral-500">
          <CheckCircle2 className="h-4 w-4" />
          {chosenSupplier} has been selected for this RFQ.
        </div>
      ) : canSelect ? (
        <button
          type="button"
          onClick={() => { if (eligibility.awardEligible) onSelectSupplier(supplier); }}
          disabled={creatingPO || !eligibility.awardEligible || !isSubmittedQuoteAmount(supplier.grand_total)}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-6 py-4 text-base font-bold text-white shadow-lg shadow-primary-500/25 transition hover:bg-primary-600 disabled:opacity-70"
        >
          {creatingPO ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              {ctaLoadingLabel}
            </>
          ) : (
            <>
              <ShoppingCart className="h-5 w-5" />
              {isSubmittedQuoteAmount(supplier.grand_total)
                ? "Select Supplier"
                : "Price Required Before Selection"}
            </>
          )}
        </button>
      ) : (
        <div className="flex items-center justify-center gap-2 rounded-xl border border-success-200 bg-success-50 px-6 py-3.5 text-sm font-medium text-success-700">
          <CheckCircle2 className="h-4 w-4" />
          {ctaDoneMessage}
        </div>
      )}
    </div>
  );
}

export default function AIAnalysisModal({
  open,
  loading,
  loadingStep,
  result,
  error,
  errorDetails,
  quoteAmount,
  quotationCount = 0,
  totalSuppliersCount,
  analysedAt,
  creatingPO,
  hasApiKey: _hasApiKey,
  poAlreadyExists = false,
  chosenSupplier = null,
  ctaLabel,
  ctaLoadingLabel,
  ctaDoneMessage,
  onClose,
  onRetry,
  onCreatePO,
  onSelectSupplier,
  onStartReverseBidding,
  startingReverseBidding = false,
}: Props) {
  const [activeTab, setActiveTab] = useState<TabId>("compare");
  const [viewMode, setViewMode] = useState<ResultsViewMode>("recommendation");
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);
  const [confirmingSupplier, setConfirmingSupplier] = useState<SupplierAnalysisRow | null>(null);
  const [bidSelection, setBidSelection] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !creatingPO) {
        if (confirmingSupplier) setConfirmingSupplier(null);
        else if (selectedSupplier) setSelectedSupplier(null);
        else onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open, creatingPO, onClose, selectedSupplier, confirmingSupplier]);

  useEffect(() => {
    if (result && !loading) {
      setViewMode("recommendation");
      setActiveTab("compare");
      setSelectedSupplier(null);
      setConfirmingSupplier(null);
      setBidSelection(new Set());
    }
  }, [result, loading]);

  useEffect(() => {
    if (!open) {
      setViewMode("recommendation");
      setSelectedSupplier(null);
      setConfirmingSupplier(null);
      setBidSelection(new Set());
    }
  }, [open]);

  const ranked = useMemo(
    () => sortRankedSuppliers(result?.supplier_analysis ?? []),
    [result]
  );
  const eligibleBidRows = ranked.filter((row) => getSupplierAwardEligibility(row).awardEligible &&
    isSubmittedQuoteAmount(row.grand_total) && reverseBiddingSelectionForRow(row));
  const eligibleBidSelection = new Set(eligibleBidRows
    .map((row) => reverseBiddingSelectionForRow(row)!.quotation_id)
    .filter((quotationId) => bidSelection.has(quotationId)));

  const maxSelectableSuppliers = Math.min(
    REVERSE_BIDDING_MAX_SUPPLIERS,
    Math.max(REVERSE_BIDDING_MIN_SUPPLIERS, eligibleBidRows.length)
  );

  const rank1 = ranked[0];
  const recommendedRow = result ? findRecommendationWinner(result, ranked) : undefined;
  const recommendedEligibility = getSupplierAwardEligibility(recommendedRow);
  const selectedRow = ranked.find((s) => supplierRowKey(s) === selectedSupplier);

  const primaryActionLabel = ctaLabel ?? "Create Purchase Order";
  const primaryLoadingLabel = ctaLoadingLabel ?? "Creating Purchase Order…";

  function handlePrimaryAction() {
    if (!recommendedRow) return;
    if (!recommendedEligibility.awardEligible) {
      toast.error(recommendedEligibility.awardIneligibilityReason || "Supplier is not eligible for selection.");
      return;
    }
    if (onSelectSupplier && !poAlreadyExists && !chosenSupplier) {
      handleSelectSupplierClick(recommendedRow);
      return;
    }
    onCreatePO();
  }

  function openComparisonView() {
    setViewMode("comparison");
    setActiveTab("compare");
  }

  function handleSelectSupplierClick(supplier: SupplierAnalysisRow) {
    if (!isSubmittedQuoteAmount(supplier.grand_total) || !getSupplierAwardEligibility(supplier).awardEligible) return;
    setConfirmingSupplier(supplier);
  }

  async function handleConfirmSelection(reason: string) {
    if (
      !confirmingSupplier ||
      !onSelectSupplier ||
      !isSubmittedQuoteAmount(confirmingSupplier.grand_total) ||
      !getSupplierAwardEligibility(confirmingSupplier).awardEligible
    ) return;
    const identity = reverseBiddingSelectionForRow(confirmingSupplier);
    if (!identity) {
      toast.error("Current Supplier Quotation identity is required. Refresh Recommendation Results and try again.");
      return;
    }
    const risk = supplierRiskLevel(confirmingSupplier);
    try { await onSelectSupplier({
      ...identity,
      supplierName: confirmingSupplier.name,
      aiRank: confirmingSupplier.rank,
      riskLevel: risk,
      reason,
      grandTotal: confirmingSupplier.grand_total,
    });
    setConfirmingSupplier(null); } catch { /* The parent displays the real error; preserve the selection reason for retry. */ }
  }

  const reverseBiddingEnabled =
    !!onStartReverseBidding && !poAlreadyExists && !chosenSupplier;

  function toggleBidSupplier(quotationId: string) {
    if (bidSelection.has(quotationId)) {
      setBidSelection((previous) => new Set([...previous].filter((id) => id !== quotationId)));
      return;
    }
    const row = ranked.find((r) => reverseBiddingSelectionForRow(r)?.quotation_id === quotationId);
    const eligibility = getSupplierAwardEligibility(row);
    if (!eligibility.awardEligible) {
      toast.error(eligibility.awardIneligibilityReason || "Supplier is not eligible for reverse bidding.");
      return;
    }
    if (!row || !isSubmittedQuoteAmount(row.grand_total)) {
      toast.error(
        "Cannot start reverse bidding because this supplier has an invalid or missing quotation amount.",
        { id: "rb-missing-amount" },
      );
      return;
    }

    setBidSelection((prev) => {
      const next = new Set([...prev].filter((id) => eligibleBidSelection.has(id)));
      if (next.has(quotationId)) {
        next.delete(quotationId);
      } else {
        if (next.size >= maxSelectableSuppliers) {
          toast.error(`You can select a maximum of ${maxSelectableSuppliers} suppliers.`, {
            id: "rb-max-suppliers",
          });
          return prev;
        }
        next.add(quotationId);
      }
      return next;
    });
  }

  const bidCount = eligibleBidSelection.size;
  const canStartReverseBidding =
    reverseBiddingEnabled &&
    eligibleBidRows.length >= REVERSE_BIDDING_MIN_SUPPLIERS &&
    bidCount >= REVERSE_BIDDING_MIN_SUPPLIERS &&
    bidCount <= maxSelectableSuppliers &&
    !startingReverseBidding &&
    !creatingPO;

  function handleStartReverseBidding() {
    if (!onStartReverseBidding || !canStartReverseBidding) return;

    for (const quotationId of bidSelection) {
      const row = ranked.find((r) => reverseBiddingSelectionForRow(r)?.quotation_id === quotationId);
      const eligibility = getSupplierAwardEligibility(row);
      if (!eligibility.awardEligible) {
        toast.error(eligibility.awardIneligibilityReason || "Supplier is no longer eligible. Select the suppliers again.");
        return;
      }
      if (!row || !isSubmittedQuoteAmount(row.grand_total)) {
        toast.error(
          "Cannot start reverse bidding because this supplier has an invalid or missing quotation amount.",
          { id: "rb-missing-amount" },
        );
        return;
      }
    }

    try {
      onStartReverseBidding(selectedReverseBiddingQuotations(ranked, eligibleBidSelection));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Selected quotation is no longer available.");
    }
  }

  const layout = useOptionalLayout();
  if (!open || typeof document === "undefined") {
    return null;
  }

  const isDrawer = layout?.sidebarMode === "drawer";
  const sidebarOffset = isDrawer ? 0 : (layout?.sidebarOffset ?? 240);

  const progressPct = loading
    ? Math.min(100, ((loadingStep + 1) / ANALYSIS_STEPS.length) * 100)
    : 0;

  const modalTitle = loading
    ? "AI Procurement Analysis"
    : selectedSupplier
      ? "Supplier Analysis"
      : viewMode === "comparison"
        ? "Detailed Comparison"
        : chosenSupplier
          ? "Market Re-Analysis"
<<<<<<< HEAD
          : result
            ? "Recommendation Results"
            : "AI Procurement Analysis";
=======
          : "Recommendation Results";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const modalSubtitle = loading
    ? "Evaluating supplier quotations and generating recommendations"
    : selectedSupplier
      ? `Detailed analysis — ${selectedRow?.name ?? selectedSupplier}`
      : viewMode === "comparison"
        ? "Side-by-side supplier evaluation and rankings"
        : chosenSupplier
          ? "Comparing current market data against selected supplier"
<<<<<<< HEAD
          : result
            ? "Supplier evaluation report"
            : error
              ? "Analysis notice & diagnostics"
              : "Ready to analyze supplier quotations";
=======
          : "Supplier evaluation report";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const modalNode = (
    <div
      className="fixed inset-0 z-[9999] overflow-hidden"
      style={{
        position: "fixed",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        width: "100vw",
        height: "100vh",
        zIndex: 9999,
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-modal-title"
    >
      {/* 1. Full-screen backdrop (dims background, covers whole screen behind modal) */}
      <div
        className="fixed inset-0 bg-slate-950/55 backdrop-blur-xs transition-opacity"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
          background: "rgba(15, 23, 42, 0.55)",
          zIndex: 9999,
        }}
        onClick={creatingPO ? undefined : onClose}
      />

      {/* 2. Main-content modal positioning layer: positioned from left: var(--sidebar-width) to right: 0 */}
      <div
        className="fixed top-0 right-0 bottom-0 z-[10000] flex items-center justify-center pointer-events-none"
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          left: isDrawer ? "0px" : `var(--sidebar-width, ${sidebarOffset}px)`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: isDrawer ? "8px" : "24px 32px",
          boxSizing: "border-box",
          zIndex: 10000,
        }}
      >
        {/* Centered Modal Card inside Main Content Area */}
        <div
          className="relative flex flex-col bg-white shadow-2xl border border-neutral-200/90 overflow-hidden pointer-events-auto"
          style={{
            width: "min(1100px, 100%)",
            maxWidth: "1100px",
            maxHeight: isDrawer ? "calc(100vh - 16px)" : "calc(100vh - 48px)",
            margin: 0,
            borderRadius: isDrawer ? "14px" : "18px",
          }}
        >
          <div className="relative flex min-h-0 flex-1 flex-col">
            {/* STICKY HEADER */}
            <div className="relative shrink-0 border-b border-neutral-200 bg-sidebar px-6 py-4 flex items-center justify-between text-white">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/20">
                  <Sparkles className="h-5 w-5 text-white" />
                </div>
                <div>
                  <h2 id="ai-modal-title" className="text-lg font-bold text-white leading-tight">
                    {modalTitle}
                  </h2>
                  <p className="text-xs text-white/70 mt-0.5">
                    {modalSubtitle}
                  </p>
                </div>
              </div>
              {!creatingPO && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close modal"
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors focus:outline-none"
                >
                  <X className="h-5 w-5" />
                </button>
              )}
            </div>

            {/* Active Loading Progress Bar (only shown while loading) */}
            {loading && (
              <div className="relative h-1 overflow-hidden bg-white/15">
                <div
                  className="h-full bg-primary-400 transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            )}

            {/* Comparison Mode Sub-Tabs */}
            {result && !loading && !selectedSupplier && viewMode === "comparison" && (
              <div className="shrink-0 border-b border-neutral-200 bg-slate-50 px-6 py-2 flex items-center gap-2 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setViewMode("recommendation")}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-neutral-600 transition-colors hover:bg-white hover:text-primary-700"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  Back to Recommendation
                </button>
                <span className="text-neutral-300">|</span>
                {TABS.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setActiveTab(id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
                      activeTab === id
                        ? "bg-primary-700 text-white shadow-xs"
                        : "text-neutral-600 hover:bg-white hover:text-primary-700"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
            )}

            {/* SCROLLABLE CONTENT */}
            <div className="min-h-0 flex-1 overflow-y-auto px-5 sm:px-6 py-5 sm:py-6 space-y-6">
              {loading && (
                <div className="py-10">
                  <div className="relative mx-auto mb-8 flex h-20 w-20 items-center justify-center">
                    <span className="absolute inset-0 animate-ping rounded-full bg-primary-200/40" />
                    <span className="absolute inset-2 animate-pulse rounded-full bg-primary-100/80" />
                    <div className="relative flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-600 to-primary-800 shadow-md shadow-primary-500/25">
                      <Sparkles className="h-5 w-5 text-white" />
                    </div>
<<<<<<< HEAD
                  </div>
                  <div className="mx-auto max-w-md space-y-2.5">
                    {ANALYSIS_STEPS.map((step, idx) => {
                      const isComplete = idx < loadingStep;
                      const isInProgress = idx === loadingStep;
                      return (
                        <div
                          key={step}
                          className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition-all duration-300 ${
                            isComplete
                              ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200/70"
                              : isInProgress
                              ? "bg-primary-50 text-primary-950 ring-1 ring-primary-300 font-medium"
                              : "text-neutral-400 bg-neutral-50/50"
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors duration-300 ${
                              isComplete
                                ? "bg-emerald-600 text-white"
                                : isInProgress
                                ? "bg-primary-100 text-primary-700 ring-1 ring-primary-400"
                                : "bg-neutral-100 text-neutral-300"
                            }`}
                          >
                            {isComplete ? (
                              "✓"
                            ) : isInProgress ? (
                              <Loader2 className="h-3 w-3 animate-spin text-primary-600" />
                            ) : (
                              ""
                            )}
                          </span>
                          <span>{step}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {error && result && (
                <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold text-amber-900">
                          Analysis Re-evaluation Notice ({errorDetails?.category || "Notice"})
                        </div>
                        <p className="mt-0.5 text-xs text-amber-800 leading-relaxed">{error}</p>
                        <p className="mt-1 text-xs text-amber-700 font-medium">
                          Displaying previously verified analysis results below.
                        </p>
                      </div>
                    </div>
                    {errorDetails?.retryable && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="shrink-0 rounded-lg bg-amber-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-800"
                      >
                        Retry
                      </button>
                    )}
                  </div>
                </div>
              )}

              {error && !loading && !result && (
                <div className="mx-auto max-w-lg py-8">
                  <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm">
                    <div className="flex items-center gap-3 mb-4">
                      <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${
                        errorDetails?.category === "AI_PROVIDER_AUTH_ERROR"
                          ? "bg-red-50 text-red-600"
                          : errorDetails?.category === "QUOTATION_DATA_INCOMPLETE"
                          ? "bg-amber-50 text-amber-600"
                          : errorDetails?.category === "BACKEND_UNAVAILABLE"
                          ? "bg-rose-50 text-rose-600"
                          : "bg-neutral-100 text-neutral-700"
                      }`}>
                        {errorDetails?.category === "AI_PROVIDER_AUTH_ERROR" ? (
                          <Lock className="h-5 w-5" />
                        ) : errorDetails?.category === "QUOTATION_DATA_INCOMPLETE" ? (
                          <ClipboardList className="h-5 w-5" />
                        ) : errorDetails?.category === "BACKEND_UNAVAILABLE" ? (
                          <ServerOff className="h-5 w-5" />
                        ) : (
                          <AlertTriangle className="h-5 w-5" />
                        )}
                      </div>
                      <div>
                        <span className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                          errorDetails?.category === "AI_PROVIDER_AUTH_ERROR"
                            ? "bg-red-100 text-red-800"
                            : errorDetails?.category === "QUOTATION_DATA_INCOMPLETE"
                            ? "bg-amber-100 text-amber-800"
                            : errorDetails?.category === "BACKEND_UNAVAILABLE"
                            ? "bg-rose-100 text-rose-800"
                            : "bg-neutral-100 text-neutral-800"
                        }`}>
                          {errorDetails?.category === "BACKEND_UNAVAILABLE"
                            ? "APPLICATION SERVER UNREACHABLE"
                            : errorDetails?.category
                            ? errorDetails.category.replace(/_/g, " ")
                            : "EVALUATION ERROR"}
                        </span>
                        <h3 className="text-base font-semibold text-neutral-900 mt-0.5">
                          {errorDetails?.category === "AI_PROVIDER_AUTH_ERROR"
                            ? "AI Service Authentication Failed"
                            : errorDetails?.category === "QUOTATION_DATA_INCOMPLETE"
                            ? "Quotation Information Incomplete"
                            : errorDetails?.category === "QUOTATION_ROUND_MISMATCH"
                            ? "Quote Round Mismatch"
                            : errorDetails?.category === "BACKEND_UNAVAILABLE"
                            ? "Application Server Unreachable"
                            : "AI Evaluation Incomplete"}
                        </h3>
=======
                  </div>
                  <div className="mx-auto max-w-md space-y-2.5">
                    {ANALYSIS_STEPS.map((step, idx) => (
                      <div
                        key={step}
                        className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm transition-all duration-500 ${
                          idx <= loadingStep
                            ? "bg-primary-50 text-primary-900 ring-1 ring-primary-100"
                            : "text-neutral-400"
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold transition-colors duration-500 ${
                            idx <= loadingStep
                              ? "bg-primary-600 text-white"
                              : "bg-neutral-100 text-neutral-400"
                          }`}
                        >
                          {idx <= loadingStep ? "✓" : ""}
                        </span>
                        {step}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {error && !loading && !result && (
                <div className="py-10 text-center">
                  <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary-50">
                    <Sparkles className="h-6 w-6 text-primary-600" />
                  </div>
                  <p className="mx-auto max-w-md text-sm text-neutral-700">{error}</p>
                  <button
                    type="button"
                    onClick={onRetry}
                    className="mt-5 inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary-800"
                  >
                    <Sparkles className="h-4 w-4" />
                    Retry Analysis
                  </button>
                </div>
              )}

              {result && !loading && selectedRow && (
                <SupplierDetailPanel
                  supplier={selectedRow}
                  rank1={rank1}
                  result={result}
                  quoteAmount={quoteAmount}
                  creatingPO={creatingPO}
                  canSelect={!poAlreadyExists && !!onSelectSupplier}
                  chosenSupplier={chosenSupplier}
                  onBack={() => setSelectedSupplier(null)}
                  onSelectSupplier={handleSelectSupplierClick}
                  onCreatePO={onCreatePO}
                  ctaLabel={ctaLabel}
                  ctaLoadingLabel={ctaLoadingLabel}
                  ctaDoneMessage={ctaDoneMessage}
                />
              )}

              {result && !loading && !selectedSupplier && !recommendedRow && (
                <div className="py-10 text-center text-sm text-neutral-700">
                  <p>AI evaluation unavailable or incomplete for the current quotations.</p>
                  <button type="button" onClick={onRetry} className="btn-primary mt-4">Retry Analysis</button>
                </div>
              )}

              {result && !loading && !selectedSupplier && viewMode === "recommendation" && recommendedRow && (
                <RecommendationResultsScreen
                  result={result}
                  ranked={ranked}
                  recommendedRow={recommendedRow}
                  quoteAmount={quoteAmount}
                  chosenSupplier={chosenSupplier}
                  onSelectSupplier={setSelectedSupplier}
                  onViewComparison={openComparisonView}
                  bidSelectable={reverseBiddingEnabled}
                  bidSelected={bidSelection}
                  onToggleBid={toggleBidSupplier}
                  maxSelectableSuppliers={maxSelectableSuppliers}
                />
              )}

              {result && !loading && !selectedSupplier && viewMode === "comparison" && (
                <>
                  {activeTab === "overview" && (
                    <div className="space-y-6">
                      {chosenSupplier && (
                        <ReAnalysisComparisonBanner
                          previousSupplier={chosenSupplier}
                          result={result}
                        />
                      )}

                      <div className="rounded-xl border border-primary-200 bg-primary-50 p-5">
                        <p className="text-xs font-bold uppercase tracking-wider text-primary-700">
                          {recommendedEligibility.awardEligible ? (chosenSupplier ? "Current AI top-ranked supplier" : "AI top-ranked supplier") : "Top score"}
                        </p>
                        <p className="mt-1 text-2xl font-bold text-neutral-900">
                          {result.recommended_supplier}
                        </p>
                        <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                          {recommendedRow ? projectSupplierDecision(recommendedRow, true).recommendation_reason : "Evaluation unavailable."}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-4">
                          <div>
                            <p className="text-[10px] uppercase text-neutral-500">Confidence</p>
                            <p className="text-xl font-bold text-primary-700">
                              {scoreLabel(result.confidence_score, "%")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase text-neutral-500">Quote Amount</p>
                            <p className="text-xl font-bold text-neutral-900">
                              {recommendedRow ? quoteTotalLabel(recommendedRow, quoteAmount) : "Unavailable"}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
                          Top 3 Suppliers — click to compare
                        </p>
                        <TopThreeComparison
                          suppliers={ranked}
                          onSelect={setSelectedSupplier}
                        />
                      </div>

                      <div>
                        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
                          All Rankings
                        </p>
                        <div className="space-y-2">
                          {ranked.map((s, idx) => (
                            <SupplierRankCard
                              key={supplierRowKey(s)}
                              supplier={s}
                              rankIndex={idx}
                              isRecommended={!!recommendedRow && supplierRowKey(s) === supplierRowKey(recommendedRow)}
                              compact
                              selected={false}
                              chosenSupplier={chosenSupplier}
                              onSelect={() => setSelectedSupplier(supplierRowKey(s))}
                              onChooseSupplier={!poAlreadyExists && onSelectSupplier ? handleSelectSupplierClick : undefined}
                            />
                          ))}
                        </div>
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                      </div>
                    </div>
                  )}

<<<<<<< HEAD
                    <p className="text-sm text-neutral-700 leading-relaxed">
                      {error}
                    </p>

                    {errorDetails?.incompleteFields && errorDetails.incompleteFields.length > 0 && (
                      <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-3.5 text-xs text-amber-900">
                        <div className="font-semibold text-amber-950 mb-1.5">
                          Suppliers Requiring Data Correction:
                        </div>
                        <ul className="space-y-1.5 pl-1">
                          {errorDetails.incompleteFields.map((f, idx) => (
                            <li key={idx} className="flex items-start gap-1.5">
                              <span className="text-amber-600 font-bold">•</span>
                              <div>
                                <span className="font-semibold">{f.supplier_name || f.supplier_id}</span>
                                {f.quotation_id && (
                                  <span className="text-amber-700 ml-1">({f.quotation_id})</span>
                                )}:
                                <span className="text-amber-800 ml-1">
                                  {f.missing_fields.join(", ")}
                                </span>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {errorDetails?.technicalDetails && (
                      <div className="mt-3 rounded-lg bg-neutral-50 p-2.5 text-[11px] font-mono text-neutral-600 border border-neutral-100 break-all">
                        {errorDetails.technicalDetails}
                      </div>
                    )}

                    <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-neutral-100">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        Close
                      </button>
                      {errorDetails?.retryable !== false && (
                        <button
                          type="button"
                          onClick={onRetry}
                          className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-5 py-2 text-sm font-semibold text-white hover:bg-primary-800"
                        >
                          <Sparkles className="h-4 w-4" />
                          Retry Analysis
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {result && !loading && selectedRow && (
                <SupplierDetailPanel
                  supplier={selectedRow}
                  rank1={rank1}
                  result={result}
                  quoteAmount={quoteAmount}
                  creatingPO={creatingPO}
                  canSelect={!poAlreadyExists && !!onSelectSupplier}
                  chosenSupplier={chosenSupplier}
                  onBack={() => setSelectedSupplier(null)}
                  onSelectSupplier={handleSelectSupplierClick}
                  onCreatePO={onCreatePO}
                  ctaLabel={ctaLabel}
                  ctaLoadingLabel={ctaLoadingLabel}
                  ctaDoneMessage={ctaDoneMessage}
                />
              )}

              {result && !loading && !selectedSupplier && !recommendedRow && (
                <div className="py-10 text-center text-sm text-neutral-700">
                  <p>AI evaluation unavailable or incomplete for the current quotations.</p>
                  <button type="button" onClick={onRetry} className="btn-primary mt-4">Retry Analysis</button>
                </div>
              )}

              {result && !loading && !selectedSupplier && viewMode === "recommendation" && recommendedRow && (
                <RecommendationResultsScreen
                  result={result}
                  ranked={ranked}
                  recommendedRow={recommendedRow}
                  quoteAmount={quoteAmount}
                  chosenSupplier={chosenSupplier}
                  onSelectSupplier={setSelectedSupplier}
                  onViewComparison={openComparisonView}
                  bidSelectable={reverseBiddingEnabled}
                  bidSelected={bidSelection}
                  onToggleBid={toggleBidSupplier}
                  maxSelectableSuppliers={maxSelectableSuppliers}
                  totalSuppliersCount={totalSuppliersCount}
                  analysedAt={analysedAt}
                />
              )}

              {result && !loading && !selectedSupplier && viewMode === "comparison" && (
                <>
                  {activeTab === "overview" && (
                    <div className="space-y-6">
                      {chosenSupplier && (
                        <ReAnalysisComparisonBanner
                          previousSupplier={chosenSupplier}
                          result={result}
                        />
                      )}

                      <div className="rounded-xl border border-primary-200 bg-primary-50 p-5">
                        <p className="text-xs font-bold uppercase tracking-wider text-primary-700">
                          {recommendedEligibility.awardEligible ? (chosenSupplier ? "Current AI top-ranked supplier" : "AI top-ranked supplier") : "Top score"}
                        </p>
                        <p className="mt-1 text-2xl font-bold text-neutral-900">
                          {result.recommended_supplier}
                        </p>
                        <p className="mt-2 text-sm leading-relaxed text-neutral-700">
                          {recommendedRow ? projectSupplierDecision(recommendedRow, true).recommendation_reason : "Evaluation unavailable."}
                        </p>
                        <div className="mt-4 flex flex-wrap gap-4">
                          <div>
                            <p className="text-[10px] uppercase text-neutral-500">Confidence</p>
                            <p className="text-xl font-bold text-primary-700">
                              {scoreLabel(result.confidence_score, "%")}
                            </p>
                          </div>
                          <div>
                            <p className="text-[10px] uppercase text-neutral-500">Quote Amount</p>
                            <p className="text-xl font-bold text-neutral-900">
                              {recommendedRow ? quoteTotalLabel(recommendedRow, quoteAmount) : "Unavailable"}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div>
                        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
                          Top 3 Suppliers — click to compare
                        </p>
                        <TopThreeComparison
                          suppliers={ranked}
                          onSelect={setSelectedSupplier}
                        />
                      </div>

                      <div>
                        <p className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
                          All Rankings
                        </p>
                        <div className="space-y-2">
                          {ranked.map((s, idx) => (
                            <SupplierRankCard
                              key={supplierRowKey(s)}
                              supplier={s}
                              rankIndex={idx}
                              isRecommended={!!recommendedRow && supplierRowKey(s) === supplierRowKey(recommendedRow)}
                              compact
                              selected={false}
                              chosenSupplier={chosenSupplier}
                              onSelect={() => setSelectedSupplier(supplierRowKey(s))}
                              onChooseSupplier={!poAlreadyExists && onSelectSupplier ? handleSelectSupplierClick : undefined}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                  {activeTab === "rankings" && (
                    <div className="space-y-3">
                      <p className="text-sm text-neutral-600">
                        Click any supplier for a full AI breakdown and comparison vs Rank #1.
                      </p>
                      {ranked.map((s, idx) => (
                        <SupplierRankCard
                          key={supplierRowKey(s)}
                          supplier={s}
                          rankIndex={idx}
                          isRecommended={!!recommendedRow && supplierRowKey(s) === supplierRowKey(recommendedRow)}
                          chosenSupplier={chosenSupplier}
                          onSelect={() => setSelectedSupplier(supplierRowKey(s))}
                          onChooseSupplier={!poAlreadyExists && onSelectSupplier ? handleSelectSupplierClick : undefined}
                        />
                      ))}
                    </div>
                  )}

                  {activeTab === "compare" && (
                    <div className="space-y-4">
                      <p className="text-sm text-neutral-600">
                        Side-by-side comparison of the top three ranked suppliers.
                      </p>
                      <TopThreeComparison
                        suppliers={ranked}
                        onSelect={setSelectedSupplier}
                      />
                      {ranked.length > 3 && (
                        <p className="text-center text-xs text-neutral-500">
                          +{ranked.length - 3} additional supplier
                          {ranked.length - 3 === 1 ? "" : "s"} in Rankings tab
                        </p>
                      )}
                    </div>
                  )}
                </>
              )}
<<<<<<< HEAD

              {!loading && !result && !error && (
                <div className="mx-auto max-w-lg py-8">
                  <div className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-sm text-center">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary-700 ring-1 ring-primary-200">
                      <Sparkles className="h-7 w-7 text-primary-700" />
                    </div>
                    <span className="inline-block rounded-md bg-primary-100 px-2.5 py-0.5 text-xs font-semibold text-primary-800 uppercase tracking-wider mb-2">
                      Ready for Analysis
                    </span>
                    <h3 className="text-lg font-bold text-neutral-900 mb-2">
                      AI Procurement Analysis
                    </h3>
                    <p className="text-sm text-neutral-600 max-w-md mx-auto leading-relaxed mb-6">
                      All required supplier quotations have been received. Run AI evaluation to analyze pricing competitiveness, delivery lead times, quality ratings, and supplier reliability to determine the optimal award recommendation.
                    </p>

                    <div className="mb-6 grid grid-cols-2 gap-3 text-left">
                      <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 p-3">
                        <div className="text-[11px] font-medium text-neutral-500 uppercase">Quotations Received</div>
                        <div className="mt-1 text-base font-bold text-neutral-900">
                          {quotationCount} Submitted
                        </div>
                        <div className="text-[11px] text-emerald-600 font-medium mt-0.5">Ready for evaluation</div>
                      </div>
                      <div className="rounded-xl border border-neutral-100 bg-neutral-50/80 p-3">
                        <div className="text-[11px] font-medium text-neutral-500 uppercase">Evaluation Model</div>
                        <div className="mt-1 text-base font-bold text-neutral-900">
                          Multi-Criteria
                        </div>
                        <div className="text-[11px] text-neutral-500 mt-0.5">Price • Delivery • Quality</div>
                      </div>
                    </div>

                    <div className="flex items-center justify-center gap-3 pt-3 border-t border-neutral-100">
                      <button
                        type="button"
                        onClick={onClose}
                        className="rounded-xl border border-neutral-300 bg-white px-5 py-2.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
                      >
                        Close
                      </button>
                      <button
                        type="button"
                        onClick={onRetry}
                        className="inline-flex items-center gap-2 rounded-xl bg-primary-700 px-6 py-2.5 text-sm font-semibold text-white shadow-xs hover:bg-primary-800 transition-colors"
                      >
                        <Sparkles className="h-4 w-4" />
                        Run AI Analysis
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* STICKY FOOTER ACTION BAR */}
            {result &&
              !loading &&
              !selectedSupplier &&
              viewMode === "recommendation" &&
              recommendedRow && (
                <div className="shrink-0 border-t border-neutral-200 bg-neutral-50/95 px-6 py-4">
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={openComparisonView}
                      disabled={creatingPO}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 text-sm font-semibold text-neutral-700 shadow-xs transition hover:bg-neutral-50 hover:text-neutral-900 disabled:opacity-60"
                    >
                      <GitCompare className="h-4 w-4" />
                      View Detailed Comparison
                    </button>

                    {poAlreadyExists || chosenSupplier ? (
                      <div className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-success-200 bg-success-50 px-5 text-sm font-semibold text-success-700">
                        <CheckCircle2 className="h-4 w-4" />
                        {ctaDoneMessage ??
                          (chosenSupplier
                            ? `${chosenSupplier} has been selected for this RFQ.`
                            : "A purchase order has already been created for this RFQ.")}
                      </div>
=======
            </div>

            {/* STICKY FOOTER ACTION BAR */}
            {result &&
              !loading &&
              !selectedSupplier &&
              viewMode === "recommendation" &&
              recommendedRow && (
                <div className="shrink-0 border-t border-neutral-200 bg-neutral-50/95 px-6 py-4">
                  <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <button
                      type="button"
                      onClick={openComparisonView}
                      disabled={creatingPO}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-5 text-sm font-semibold text-neutral-700 shadow-xs transition hover:bg-neutral-50 hover:text-neutral-900 disabled:opacity-60"
                    >
                      <GitCompare className="h-4 w-4" />
                      View Detailed Comparison
                    </button>

                    {poAlreadyExists || chosenSupplier ? (
                      <div className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-success-200 bg-success-50 px-5 text-sm font-semibold text-success-700">
                        <CheckCircle2 className="h-4 w-4" />
                        {ctaDoneMessage ??
                          (chosenSupplier
                            ? `${chosenSupplier} has been selected for this RFQ.`
                            : "A purchase order has already been created for this RFQ.")}
                      </div>
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                    ) : (
                      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
                        {reverseBiddingEnabled && (
                          <button
                            type="button"
                            onClick={handleStartReverseBidding}
                            disabled={!canStartReverseBidding}
                            title={
                              bidCount < REVERSE_BIDDING_MIN_SUPPLIERS
                                ? "Select at least 2 suppliers to start reverse bidding."
                                : undefined
                            }
                            className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-amber-600 px-5 text-sm font-bold text-white shadow-xs transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {startingReverseBidding ? (
                              <>
                                <Loader2 className="h-4 w-4 animate-spin" />
                                Starting Reverse Bidding…
                              </>
                            ) : (
                              <>
                                <Gavel className="h-4 w-4" />
                                Start Reverse Bidding
                                {bidCount > 0 ? ` (${bidCount})` : ""}
                              </>
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handlePrimaryAction}
                          disabled={
                            creatingPO ||
                            startingReverseBidding ||
                            !recommendedEligibility.awardEligible ||
                            !isSubmittedQuoteAmount(recommendedRow.grand_total)
                          }
                          title={
                            !recommendedEligibility.awardEligible
                              ? undefined
                              : isSubmittedQuoteAmount(recommendedRow.grand_total)
                              ? undefined
                            : "Quotation pricing is required before supplier selection"
                          }
                          className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-primary-700 px-7 text-sm font-bold text-white shadow-xs transition hover:bg-primary-800 disabled:opacity-70"
                        >
                          {creatingPO ? (
                            <>
                              <Loader2 className="h-4 w-4 animate-spin" />
                              {primaryLoadingLabel}
                            </>
                          ) : (
                            <>
                              <ShoppingCart className="h-4 w-4" />
                              {isSubmittedQuoteAmount(recommendedRow.grand_total)
                                ? primaryActionLabel
                                : "Price Required Before Selection"}
                            </>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
          </div>
        </div>
      </div>

      {/* Supplier selection confirmation dialog */}
      {confirmingSupplier && (
        <SelectionConfirmDialog
          supplier={confirmingSupplier}
          isTopPick={confirmingSupplier.rank === 1}
          onConfirm={handleConfirmSelection}
          onCancel={() => setConfirmingSupplier(null)}
          busy={creatingPO}
        />
      )}
    </div>
  );

  return createPortal(modalNode, document.body);
}
