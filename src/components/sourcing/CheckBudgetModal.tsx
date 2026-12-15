import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus,
  Loader2,
  Send,
  Wallet,
  X,
  XCircle,
} from "lucide-react";
import toast from "react-hot-toast";

import { apiGet, buildListConfig, buildResourceUrl } from "../../api/erpnext";
import {
  getRfqBudgetSummary,
  type RfqBudgetSummary,
} from "../../api/erpBudget";
import { createAdditionalBudgetRequest } from "../../api/budgetRequirementsService";
import { useAuthStore } from "../../store/authStore";
import { resolveApiErrorMessage } from "../../utils/rfqDetailApiErrors";

export interface CheckBudgetRfqItem {
  item_code?: string;
  qty?: number;
  rate?: number;
  amount?: number;
  stock_qty?: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  /** Fired by "Continue to Submit RFQ". */
  onContinue: () => void;
  onValidated?: (result: {
    status: "Validated" | "Insufficient";
    rfqAmount: number;
    availableBudget: number;
    shortfall: number;
    validatedAt: string;
    matchedBudgetsCount: number;
    scopeLabel: string;
  }) => void;
  rfqName: string;
  company?: string | null;
  costCenter?: string | null;
  fiscalYear?: string | null;
  items: CheckBudgetRfqItem[];
}

const usd = (n: number): string =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(n) ? n : 0);

/**
 * Estimate the RFQ's monetary value. Draft RFQs carry no supplier prices, so we
 * use any rate/amount already on the line, then fall back to live ERPNext Item
 * rates (last purchase → valuation → standard) — never a hardcoded value.
 */
async function estimateRfqAmount(items: CheckBudgetRfqItem[]): Promise<number> {
  let total = 0;
  const missing: Array<{ code: string; qty: number }> = [];

  for (const it of items) {
    const qty = Number(it.qty ?? it.stock_qty) || 0;
    const direct = Number(it.amount) || (Number(it.rate) || 0) * qty;
    if (direct > 0) {
      total += direct;
    } else if (qty > 0 && it.item_code) {
      missing.push({ code: it.item_code, qty });
    }
  }

  if (missing.length > 0) {
    const codes = [...new Set(missing.map((m) => m.code))];
    try {
      const rows = await apiGet<
        Array<{
          name: string;
          valuation_rate?: number;
          last_purchase_rate?: number;
          standard_rate?: number;
        }>
      >(
        buildResourceUrl("Item"),
        buildListConfig({
          fields: ["name", "valuation_rate", "last_purchase_rate", "standard_rate"],
          filters: [["name", "in", codes]],
          limit_page_length: codes.length,
        }),
      );
      const rateByCode = new Map(
        (rows ?? []).map((r) => [
          r.name,
          Number(r.last_purchase_rate) ||
            Number(r.valuation_rate) ||
            Number(r.standard_rate) ||
            0,
        ]),
      );
      for (const m of missing) {
        total += (rateByCode.get(m.code) ?? 0) * m.qty;
      }
    } catch {
      /* rate lookup is best-effort; missing rates contribute 0 */
    }
  }

  return total;
}

interface BudgetCheckResult {
  rfqAmount: number;
  budget: RfqBudgetSummary;
}

export default function CheckBudgetModal({
  open,
  onClose,
  onContinue,
  onValidated,
  rfqName,
  company,
  costCenter,
  fiscalYear,
  items,
}: Props) {
  const user = useAuthStore((s) => s.user);
  const [showAddBudgetForm, setShowAddBudgetForm] = useState(false);
  const [additionalAmount, setAdditionalAmount] = useState<number | "">("");
  const [justification, setJustification] = useState("");
  const [urgency, setUrgency] = useState<"Low" | "Medium" | "High" | "Critical">("High");
  const [isSubmittingBudget, setIsSubmittingBudget] = useState(false);
  const [submittedRequestId, setSubmittedRequestId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const query = useQuery<BudgetCheckResult>({
    queryKey: ["rfq-budget-check", rfqName],
    enabled: open,
    staleTime: 0,
    queryFn: async () => {
      const [rfqAmount, budget] = await Promise.all([
        estimateRfqAmount(items),
        getRfqBudgetSummary({ company, costCenter, fiscalYear }),
      ]);
      return { rfqAmount, budget };
    },
  });

  useEffect(() => {
    if (!open || !query.data) return;
    const rfqAmt = query.data.rfqAmount ?? 0;
    const avail = query.data.budget.available ?? 0;
    const noBudget = query.data.budget.budgetAvailable === false;
    const isExceeded = !noBudget && rfqAmt > avail;
    const sf = Math.max(0, rfqAmt - avail);
    const scope = query.data.budget.scope === "cost-center" && costCenter
      ? `Cost Center: ${costCenter}`
      : query.data.budget.scope === "company" && company
        ? `Company: ${company}`
        : "All Cost Centers";
    onValidated?.({
      status: isExceeded ? "Insufficient" : "Validated",
      rfqAmount: rfqAmt,
      availableBudget: avail,
      shortfall: sf,
      validatedAt: new Date().toISOString(),
      matchedBudgetsCount: query.data.budget.matchedBudgetNames.length,
      scopeLabel: `${query.data.budget.matchedBudgetNames.length} active budget(s) (${scope})`,
    });
  }, [open, query.data, onValidated, costCenter, company]);

  if (!open) return null;

  const data = query.data;
  const rfqAmount = data?.rfqAmount ?? 0;
  const allocated = data?.budget.allocated ?? 0;
  const consumed = data?.budget.consumed ?? 0;
  const reserved = data?.budget.reserved ?? 0;
  const available = data?.budget.available ?? 0;
  const utilization = data?.budget.utilizationPct ?? 0;
  const remainingAfter = available - rfqAmount;
  // No approved/active budget in scope — informational only, never an error and
  // never flagged as "exceeded".
  const noActiveBudget = !!data && data.budget.budgetAvailable === false;
  const exceeded = !noActiveBudget && rfqAmount > available;
  const shortfall = Math.max(0, rfqAmount - available);

  const handleOpenAddBudget = () => {
    setAdditionalAmount(shortfall > 0 ? shortfall : 1000);
    setShowAddBudgetForm(true);
  };

  const handleRaiseBudgetRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!justification.trim()) {
      toast.error("Please enter a business justification for the budget request.");
      return;
    }
    const reqAmount = Number(additionalAmount);
    if (!reqAmount || reqAmount <= 0) {
      toast.error("Please enter a valid requested budget amount.");
      return;
    }

    setIsSubmittingBudget(true);
    try {
      const req = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        company: company || "Netlink",
        fiscal_year: fiscalYear || "2024-2025",
        cost_center: costCenter || undefined,
        budget_account: "5111 - Direct Production Materials - N",
        related_reference: rfqName,
        new_requirement_amount: rfqAmount,
        available_balance: available,
        calculated_shortfall: shortfall,
        requested_additional_amount: reqAmount,
        urgency,
        business_justification: justification.trim(),
        requested_by: user?.email || user?.full_name || "procurement@netlink.com",
        original_approved_budget: allocated,
        actual_spend: consumed,
        open_commitments: reserved,
        status: "Pending Finance Executive Review",
        erpnext_posting_status: "Pending",
      });

      setSubmittedRequestId(req.id);
      setShowAddBudgetForm(false);
      toast.success(`Additional Budget Request ${req.id} created! Sent to Finance Executive.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create budget request");
    } finally {
      setIsSubmittingBudget(false);
    }
  };

  const scopeCaption = (() => {
    if (!data) return "";
    const n = data.budget.matchedBudgetNames.length;
    const scope = data.budget.scope;
    const base = `Based on ${n} active budget${n === 1 ? "" : "s"}`;
    if (scope === "cost-center" && costCenter) return `${base} · ${costCenter}`;
    if (scope === "company" && company) return `${base} · ${company}`;
    return `${base} across all cost centers`;
  })();

  return (
    <div role="dialog" aria-modal="true" className="modal-overlay">
      <div
        className="absolute inset-0 bg-neutral-900/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden
      />
      <div className="modal-panel relative w-full max-w-lg p-0">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
              <Wallet className="h-5 w-5" />
            </span>
            <div>
              <h2 className="text-base font-semibold text-neutral-900">
                Budget Summary
              </h2>
              <p className="text-xs text-neutral-500">{rfqName}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-md text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4">
          {query.isLoading ? (
            <div className="flex items-center justify-center gap-3 py-14 text-neutral-500">
              <Loader2 className="h-5 w-5 animate-spin text-primary-500" />
              <span className="text-sm font-medium">
                Fetching latest budget information…
              </span>
            </div>
          ) : query.isError ? (
            <div className="flex items-start gap-3 rounded-xl border border-danger-200 bg-danger-50 px-4 py-3 text-sm text-danger-700">
              <XCircle className="mt-0.5 h-4 w-4 flex-shrink-0" />
              <div>
                <p className="font-semibold">Unable to load budget</p>
                <p className="mt-0.5 text-danger-600">
                  {query.error
                    ? resolveApiErrorMessage(
                        query.error,
                        "Please try again.",
                      )
                    : "Please try again."}
                </p>
              </div>
            </div>
          ) : noActiveBudget ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <div>
                  <p className="font-semibold">No active budget found</p>
                  <p className="mt-0.5 text-amber-700">
                    {data?.budget.message ??
                      "There is no approved or active budget in scope for this RFQ."}{" "}
                    This check is informational only and does not block
                    submission.
                  </p>
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border border-neutral-200">
                <SummaryRow
                  label="Current RFQ Amount"
                  value={usd(rfqAmount)}
                  valueClass="text-primary-700 font-semibold"
                  highlight
                />
              </div>
            </div>
          ) : (
            <>
              {/* Status badge */}
              <div className="mb-4 flex items-center justify-between gap-3">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${
                    exceeded
                      ? "bg-danger-100 text-danger-700"
                      : "bg-emerald-100 text-emerald-700"
                  }`}
                >
                  {exceeded ? (
                    <XCircle className="h-4 w-4" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  {exceeded ? "Budget Exceeded" : "Budget Available"}
                </span>
                {scopeCaption ? (
                  <span className="text-xs text-neutral-400">{scopeCaption}</span>
                ) : null}
              </div>

              {/* Summary rows */}
              <div className="overflow-hidden rounded-xl border border-neutral-200">
                <SummaryRow label="Allocated Budget" value={usd(allocated)} />
                <SummaryRow
                  label="Actual Spend (Consumed)"
                  value={usd(consumed)}
                  valueClass="text-neutral-700"
                />
                <SummaryRow
                  label="Open PO Commitments"
                  value={usd(reserved)}
                  valueClass="text-neutral-700"
                />
                <SummaryRow
                  label="Available Budget"
                  value={usd(available)}
                  valueClass="text-emerald-700 font-semibold"
                />
                <SummaryRow
                  label="Current RFQ Requirement"
                  value={usd(rfqAmount)}
                  valueClass="text-primary-700 font-semibold"
                  highlight
                />
                {exceeded ? (
                  <SummaryRow
                    label="Budget Shortfall"
                    value={usd(shortfall)}
                    valueClass="text-danger-600 font-semibold"
                  />
                ) : null}
                <SummaryRow
                  label="Remaining Balance After RFQ"
                  value={usd(remainingAfter)}
                  valueClass={
                    remainingAfter < 0
                      ? "text-danger-600 font-semibold"
                      : "text-neutral-900 font-semibold"
                  }
                />
              </div>

              {/* Utilization bar */}
              <div className="mt-4">
                <div className="mb-1 flex items-center justify-between text-xs font-medium text-neutral-500">
                  <span>Budget Utilization</span>
                  <span className="tabular-nums">{utilization}%</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-neutral-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      utilization >= 90
                        ? "bg-danger-500"
                        : utilization >= 70
                          ? "bg-orange-400"
                          : "bg-emerald-500"
                    }`}
                    style={{ width: `${Math.min(100, utilization)}%` }}
                  />
                </div>
              </div>

              {/* Exceeded warning & Additional Budget Request Workflow */}
              {exceeded ? (
                <div className="mt-4 space-y-3">
                  <div className="flex items-start gap-2.5 rounded-xl border border-danger-200 bg-danger-50 p-3.5 text-sm text-danger-800">
                    <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0 text-danger-600" />
                    <div className="flex-1">
                      <p className="font-semibold">Budget Shortfall Detected ({usd(shortfall)})</p>
                      <p className="mt-0.5 text-xs text-danger-700 leading-relaxed">
                        Available budget ({usd(available)}) is insufficient for this requirement ({usd(rfqAmount)}).
                        Procurement Manager can raise an Additional Budget Request for Finance review and approval.
                      </p>
                    </div>
                  </div>

                  {submittedRequestId ? (
                    <div className="flex items-center gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      <CheckCircle2 className="h-4 w-4 flex-shrink-0 text-emerald-600" />
                      <div>
                        <span className="font-semibold">Request Submitted: </span>
                        <span>{submittedRequestId} is pending Finance Executive review and Finance Manager approval.</span>
                      </div>
                    </div>
                  ) : showAddBudgetForm ? (
                    <form
                      onSubmit={handleRaiseBudgetRequest}
                      className="rounded-xl border border-neutral-200 bg-neutral-50/70 p-3.5 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold uppercase tracking-wider text-neutral-700">
                          Raise Additional Budget Request
                        </span>
                        <button
                          type="button"
                          onClick={() => setShowAddBudgetForm(false)}
                          className="text-xs text-neutral-500 hover:text-neutral-700"
                        >
                          Cancel
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                            Requested Amount ($) *
                          </label>
                          <input
                            type="number"
                            min="1"
                            step="0.01"
                            value={additionalAmount}
                            onChange={(e) =>
                              setAdditionalAmount(e.target.value ? Number(e.target.value) : "")
                            }
                            required
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-neutral-900 focus:border-primary-500 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                            Urgency Level
                          </label>
                          <select
                            value={urgency}
                            onChange={(e) =>
                              setUrgency(e.target.value as "Low" | "Medium" | "High" | "Critical")
                            }
                            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none"
                          >
                            <option value="Low">Low</option>
                            <option value="Medium">Medium</option>
                            <option value="High">High</option>
                            <option value="Critical">Critical</option>
                          </select>
                        </div>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                          Business Justification *
                        </label>
                        <textarea
                          rows={2}
                          value={justification}
                          onChange={(e) => setJustification(e.target.value)}
                          placeholder="State operational requirement and justification for budget increase..."
                          required
                          className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-primary-500 focus:outline-none"
                        />
                      </div>

                      <div className="flex justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setShowAddBudgetForm(false)}
                          className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          disabled={isSubmittingBudget}
                          className="inline-flex items-center gap-1.5 rounded-md bg-primary-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                        >
                          {isSubmittingBudget ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Send className="h-3.5 w-3.5" />
                          )}
                          Submit Request to Finance
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={handleOpenAddBudget}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-xs font-semibold text-primary-700 hover:bg-primary-100 transition shadow-xs"
                    >
                      <FilePlus className="h-4 w-4" />
                      Raise Additional Budget Request ({usd(shortfall)})
                    </button>
                  )}
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-col-reverse gap-2 border-t border-neutral-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 sm:w-auto"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => {
              if (exceeded) {
                toast.error(`Budget shortfall of ${usd(shortfall)} must be resolved before submission.`);
                return;
              }
              onContinue();
            }}
            disabled={query.isLoading || query.isError}
            className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto ${
              exceeded
                ? "bg-amber-600 hover:bg-amber-700"
                : "bg-primary-600 hover:bg-primary-700"
            }`}
          >
            {exceeded ? "Shortfall Detected" : "Confirm Budget & Proceed"}
          </button>
        </div>
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  valueClass = "text-neutral-900",
  highlight = false,
}: {
  label: string;
  value: string;
  valueClass?: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`flex items-center justify-between border-b border-neutral-100 px-4 py-2.5 last:border-b-0 ${
        highlight ? "bg-primary-50/40" : ""
      }`}
    >
      <span className="text-sm text-neutral-600">{label}</span>
      <span className={`text-sm tabular-nums ${valueClass}`}>{value}</span>
    </div>
  );
}
