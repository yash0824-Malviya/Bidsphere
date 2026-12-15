import { memo } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FilePlus,
  RefreshCw,
  Wallet,
} from "lucide-react";
import { formatCurrency, formatDate } from "../../utils/format";

export interface RfqBudgetValidationCardProps {
  status: "Validated" | "Insufficient" | "Pending";
  rfqAmount: number;
  availableBudget: number;
  shortfall: number;
  validatedAt?: string | null;
  matchedBudgetsCount?: number;
  scopeLabel?: string;
  isDraft: boolean;
  onCheckBudget: () => void;
  onRaiseBudgetRequest?: () => void;
}

export const RfqBudgetValidationCard = memo(function RfqBudgetValidationCard({
  status,
  rfqAmount,
  availableBudget,
  shortfall,
  validatedAt,
  matchedBudgetsCount = 0,
  scopeLabel,
  isDraft,
  onCheckBudget,
  onRaiseBudgetRequest,
}: RfqBudgetValidationCardProps) {
  const isValidated = status === "Validated";
  const isInsufficient = status === "Insufficient";

  return (
    <section className="overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-2xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 bg-neutral-50/50 px-4 py-2.5 sm:px-5">
        <div className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-primary-50 text-primary-600">
            <Wallet className="h-3.5 w-3.5" />
          </span>
          <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-700">
            Budget Validation & Allocation
          </h2>
        </div>

        <div className="flex items-center gap-2">
          {isValidated ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="h-3 w-3" />
              Validated
            </span>
          ) : isInsufficient ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
              <AlertTriangle className="h-3 w-3 text-amber-600" />
              Insufficient Budget
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600 border border-neutral-200">
              <Clock className="h-3 w-3 text-neutral-400" />
              Not Validated
            </span>
          )}
        </div>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-2 divide-x divide-y divide-neutral-100 border-b border-neutral-100 sm:grid-cols-4 sm:divide-y-0">
        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Required Budget
          </div>
          <div className="mt-0.5 font-mono text-base font-bold text-neutral-900">
            {rfqAmount > 0 ? formatCurrency(rfqAmount) : "—"}
          </div>
          <div className="text-[10px] text-neutral-400">
            Estimated RFQ value
          </div>
        </div>

        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Available Budget
          </div>
          <div className="mt-0.5 font-mono text-base font-bold text-neutral-900">
            {availableBudget > 0 ? formatCurrency(availableBudget) : "$0.00"}
          </div>
          <div className="text-[10px] text-neutral-400">
            Approved balance
          </div>
        </div>

        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Shortfall
          </div>
          <div
            className={`mt-0.5 font-mono text-base font-bold ${
              shortfall > 0 ? "text-amber-600" : "text-emerald-600"
            }`}
          >
            {shortfall > 0 ? formatCurrency(shortfall) : "$0.00"}
          </div>
          <div className="text-[10px] text-neutral-400">
            {shortfall > 0 ? "Exceeds approved limit" : "Fully covered"}
          </div>
        </div>

        <div className="p-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Validation Scope
          </div>
          <div className="mt-0.5 font-mono text-xs font-semibold text-neutral-800 truncate">
            {validatedAt ? formatDate(validatedAt) : isDraft ? "Pending verification" : "At submission"}
          </div>
          <div className="text-[10px] text-neutral-400 truncate">
            {scopeLabel || `${matchedBudgetsCount} active budget(s)`}
          </div>
        </div>
      </div>

      {/* Contextual guidance & actions strip */}
      <div className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <p className="text-xs text-neutral-600">
          {isValidated ? (
            <span className="inline-flex items-center gap-1.5 text-emerald-700 font-medium">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Approved budget is sufficient. This RFQ is validated and ready for submission.
            </span>
          ) : isInsufficient ? (
            <span className="inline-flex items-center gap-1.5 text-amber-800 font-medium">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" />
              Budget shortfall of {formatCurrency(shortfall)} detected. Additional budget approval required.
            </span>
          ) : (
            <span className="text-neutral-500">
              Verify budget availability before submitting this RFQ to suppliers.
            </span>
          )}
        </p>

        {isDraft && (
          <div className="flex shrink-0 items-center gap-2">
            {isInsufficient && onRaiseBudgetRequest && (
              <button
                type="button"
                onClick={onRaiseBudgetRequest}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition shadow-2xs"
              >
                <FilePlus className="h-3 w-3 text-amber-700" />
                Raise Additional Budget Request
              </button>
            )}
            <button
              type="button"
              onClick={onCheckBudget}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition shadow-2xs"
            >
              <RefreshCw className="h-3 w-3 text-neutral-500" />
              {isValidated ? "Re-check Budget" : "Check Budget"}
            </button>
          </div>
        )}
      </div>
    </section>
  );
});

export default RfqBudgetValidationCard;
