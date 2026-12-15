import { useState, useRef, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Calendar,
  FileText,
  Loader2,
  Send,
  Wallet,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  createAdditionalBudgetRequest,
} from "../../api/budgetRequirementsService";
import { fetchFiscalYears } from "../../api/budget";
import { ConfirmDialog } from "../../components/ui";
import { useAuthStore } from "../../store/authStore";
import { formatCurrency } from "../../utils/format";

export default function AdditionalBudgetRequestFormPage() {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);

  // Form State
  const [category, setCategory] = useState("Production");
  const [fiscalYear, setFiscalYear] = useState("2026-2027");
  const company = "Netlink";
  const [costCenter, setCostCenter] = useState("Main - N");
  const [budgetAccount, setBudgetAccount] = useState("5111 - Direct Production Materials - N");

  // Budget calculations
  const approvedBudget = 2000000;
  const actualSpend = 800000;
  const openCommitments = 1000000;
  const [requirementAmount, setRequirementAmount] = useState<number | "">(500000);

  const availableBalance = Math.max(approvedBudget - actualSpend - openCommitments, 0);
  const calculatedShortfall =
    typeof requirementAmount === "number" && requirementAmount > 0
      ? Math.max(requirementAmount - availableBalance, 0)
      : 0;

  const [requestedAmount, setRequestedAmount] = useState<number | "">(300000);
  const [relatedReference, setRelatedReference] = useState("");
  const [justification, setJustification] = useState("");
  const [urgency, setUrgency] = useState<"Low" | "Medium" | "High" | "Critical">("High");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const submittingRef = useRef(false);

  // Automatically sync requested amount with calculated shortfall if user hasn't explicitly customized
  useEffect(() => {
    if (calculatedShortfall > 0) {
      setRequestedAmount(calculatedShortfall);
    }
  }, [calculatedShortfall]);

  // Fetch Fiscal Years
  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["budget-fiscal-years"],
    queryFn: fetchFiscalYears,
    staleTime: 60_000,
  });

  // Check if form is dirty
  const isDirty =
    Boolean(relatedReference) ||
    Boolean(justification) ||
    (typeof requirementAmount === "number" && requirementAmount !== 500000);

  const handleCancel = () => {
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      navigate("/budget?tab=additional");
    }
  };

  const handleSubmit = async () => {
    if (submittingRef.current || isSubmitting) return;

    if (!category.trim()) {
      toast.error("Category is required.");
      return;
    }
    if (!requirementAmount || Number(requirementAmount) <= 0) {
      toast.error("Please enter a valid new requirement amount.");
      return;
    }
    if (!requestedAmount || Number(requestedAmount) <= 0) {
      toast.error("Please enter a valid requested additional budget amount.");
      return;
    }
    if (!justification.trim()) {
      toast.error("Business justification is required for additional budget requests.");
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const created = await createAdditionalBudgetRequest({
        request_type: "Additional Budget",
        requested_by: user?.email || "procurement@netlink.com",
        procurement_category: category.trim(),
        company,
        fiscal_year: fiscalYear,
        cost_center: costCenter.trim(),
        budget_account: budgetAccount.trim(),
        original_approved_budget: approvedBudget,
        actual_spend: actualSpend,
        open_commitments: openCommitments,
        available_balance: availableBalance,
        new_requirement_amount: Number(requirementAmount),
        requested_additional_amount: Number(requestedAmount),
        calculated_shortfall: calculatedShortfall,
        urgency,
        business_justification: justification.trim(),
        related_reference: relatedReference.trim() || undefined,
        status: "Submitted",
        erpnext_posting_status: "Pending",
      });

      toast.success(`Additional Budget Request ${created.id} submitted for Finance Executive review!`);
      navigate("/budget?tab=additional");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit additional budget request.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* ── Breadcrumb Navigation ────────────────────────────────────────── */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-neutral-500">
        <Link to="/dashboard" className="hover:text-primary transition-colors">
          Home
        </Link>
        <span>/</span>
        <Link to="/budget?tab=additional" className="hover:text-primary transition-colors">
          Budget Dashboard
        </Link>
        <span>/</span>
        <Link to="/budget?tab=additional" className="hover:text-primary transition-colors">
          Additional Budget Requests
        </Link>
        <span>/</span>
        <span className="font-semibold text-neutral-900">New Request</span>
      </nav>

      {/* ── Back to Listing Navigation Link ───────────────────────────────── */}
      <button
        type="button"
        onClick={handleCancel}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-primary transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Additional Requests
      </button>

      {/* ── Page Header Area ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1 border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-amber-50 p-2 text-amber-700">
            <Zap className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Raise Operational Additional Budget Request
            </h1>
            <p className="text-xs text-neutral-500">
              Operational Workflow: Triggered when pre-sourcing budget availability check detects a shortfall (Available = Approved − Actual Spend − Open Commitments).
            </p>
          </div>
        </div>
      </div>

      {/* ── Live Shortfall Calculation Summary Card ──────────────────────── */}
      <div className="rounded-xl border border-amber-300 bg-linear-to-br from-amber-50/90 via-amber-50/40 to-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-amber-200 pb-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600" />
            <span className="text-xs font-bold text-amber-950 uppercase tracking-wide">
              Pre-Sourcing Budget Availability Check
            </span>
          </div>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200">
            Enforced Formula: Available = Approved − Actual − Open Commitments
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-lg border border-neutral-200 bg-white p-3 shadow-xs">
            <div className="text-[11px] font-medium text-neutral-500">Original Approved</div>
            <div className="mt-1 text-sm font-bold text-neutral-900">
              {formatCurrency(approvedBudget)}
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-3 shadow-xs">
            <div className="text-[11px] font-medium text-neutral-500">Actual Spend</div>
            <div className="mt-1 text-sm font-bold text-rose-700">
              {formatCurrency(actualSpend)}
            </div>
          </div>

          <div className="rounded-lg border border-neutral-200 bg-white p-3 shadow-xs">
            <div className="text-[11px] font-medium text-neutral-500">Open Commitments</div>
            <div className="mt-1 text-sm font-bold text-orange-700">
              {formatCurrency(openCommitments)}
            </div>
          </div>

          <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 shadow-xs">
            <div className="text-[11px] font-medium text-emerald-800">Available Balance</div>
            <div className="mt-1 text-sm font-bold text-emerald-900">
              {formatCurrency(availableBalance)}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col justify-between gap-3 rounded-lg border border-amber-200 bg-amber-100/60 px-4 py-3 sm:flex-row sm:items-center">
          <div className="text-xs text-amber-900">
            New Requirement: <span className="font-bold">{formatCurrency(Number(requirementAmount) || 0)}</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-amber-900">Calculated Shortfall:</span>
            <span className="rounded-md bg-amber-600 px-2.5 py-1 text-xs font-bold text-white shadow-xs">
              {formatCurrency(calculatedShortfall)}
            </span>
          </div>
        </div>
      </div>

      {/* ── Form Card Container ──────────────────────────────────────────── */}
      <div className="space-y-6 rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        {/* ── Section 1: Target Scope & Period ────────────────────────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <Building2 className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Target Category &amp; Period</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Category */}
            <div>
              <label htmlFor="procurement-category" className="block text-xs font-semibold text-neutral-700">
                Procurement Category <span className="text-rose-500">*</span>
              </label>
              <input
                id="procurement-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Production, Raw Material"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Fiscal Year */}
            <div>
              <label htmlFor="fiscal-year" className="block text-xs font-semibold text-neutral-700">
                Fiscal Year <span className="text-rose-500">*</span>
              </label>
              <div className="relative mt-1.5">
                <select
                  id="fiscal-year"
                  value={fiscalYear}
                  onChange={(e) => setFiscalYear(e.target.value)}
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {fiscalYears.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))}
                  {!fiscalYears.includes("2026-2027") && (
                    <option value="2026-2027">2026-2027</option>
                  )}
                </select>
                <Calendar className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-neutral-400" />
              </div>
            </div>

            {/* Cost Centre */}
            <div>
              <label htmlFor="cost-centre" className="block text-xs font-semibold text-neutral-700">
                Cost Centre
              </label>
              <input
                id="cost-centre"
                type="text"
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Budget Account */}
            <div>
              <label htmlFor="budget-account" className="block text-xs font-semibold text-neutral-700">
                Budget Head / Account <span className="text-rose-500">*</span>
              </label>
              <input
                id="budget-account"
                type="text"
                value={budgetAccount}
                onChange={(e) => setBudgetAccount(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {/* ── Section 2: Requirement & Shortfall Quantification ───────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <Wallet className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Requirement &amp; Shortfall Quantification</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* New Requirement Amount */}
            <div>
              <label htmlFor="requirement-amount" className="block text-xs font-semibold text-neutral-700">
                New Requirement Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3 top-2 text-xs font-semibold text-neutral-500">
                  ₹
                </span>
                <input
                  id="requirement-amount"
                  type="number"
                  min="0"
                  step="1000"
                  value={requirementAmount}
                  onChange={(e) =>
                    setRequirementAmount(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  placeholder="e.g. 500000"
                  className="w-full rounded-lg border border-neutral-300 py-2 pl-7 pr-3 text-xs font-semibold focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              {typeof requirementAmount === "number" && requirementAmount > 0 && (
                <div className="mt-1 text-[11px] font-medium text-neutral-600">
                  Formatted: {formatCurrency(requirementAmount)}
                </div>
              )}
            </div>

            {/* Requested Additional Amount */}
            <div>
              <label htmlFor="requested-amount" className="block text-xs font-semibold text-neutral-700">
                Requested Additional Budget (₹) <span className="text-rose-500">*</span>
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3 top-2 text-xs font-semibold text-amber-700">
                  ₹
                </span>
                <input
                  id="requested-amount"
                  type="number"
                  min="0"
                  step="1000"
                  value={requestedAmount}
                  onChange={(e) =>
                    setRequestedAmount(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  placeholder="e.g. 300000"
                  className="w-full rounded-lg border border-amber-300 bg-amber-50/30 py-2 pl-7 pr-3 text-xs font-bold text-amber-900 focus:border-amber-500 focus:outline-none focus:ring-1 focus:ring-amber-500"
                />
              </div>
              <span className="mt-1 block text-[11px] text-amber-700">
                Auto-calculated shortfall: {formatCurrency(calculatedShortfall)}
              </span>
            </div>

            {/* Urgency */}
            <div>
              <label htmlFor="urgency" className="block text-xs font-semibold text-neutral-700">
                Urgency Level
              </label>
              <select
                id="urgency"
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as any)}
                className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="Low">Low (Next Quarter)</option>
                <option value="Medium">Medium (Within Month)</option>
                <option value="High">High (Immediate Production Sourcing)</option>
                <option value="Critical">Critical (Assembly Line Stoppage Risk)</option>
              </select>
            </div>

            {/* Related Reference (RFQ / MR) */}
            <div>
              <label htmlFor="related-reference" className="block text-xs font-semibold text-neutral-700">
                Related Reference (RFQ / Material Request)
              </label>
              <input
                id="related-reference"
                type="text"
                placeholder="e.g. RFQ-2026-00042, MAT-MR-2026-00109"
                value={relatedReference}
                onChange={(e) => setRelatedReference(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                Identifier of the originating document causing the budget shortfall.
              </span>
            </div>
          </div>
        </div>

        {/* ── Section 3: Operational Justification ─────────────────────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <FileText className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Operational Justification</h2>
          </div>

          <div className="mt-4">
            <label htmlFor="business-justification" className="block text-xs font-semibold text-neutral-700">
              Business Justification <span className="text-rose-500">*</span>
            </label>
            <textarea
              id="business-justification"
              rows={4}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder="Explain why the current available allocation is insufficient, what caused the surge in demand/cost, and operational impact if this additional budget is not approved..."
              className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
            />
            <span className="mt-1 block text-[11px] text-neutral-400">
              Finance Executive and Finance Manager require detailed operational reasoning before approving budget extensions.
            </span>
          </div>
        </div>

        {/* ── Form Actions Bar ────────────────────────────────────────────── */}
        <div className="flex flex-col-reverse items-center justify-between gap-3 border-t border-neutral-100 pt-5 sm:flex-row">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleCancel}
            className="w-full rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition-colors sm:w-auto"
          >
            Cancel
          </button>

          <button
            type="button"
            disabled={isSubmitting}
            onClick={handleSubmit}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-amber-600 px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-amber-700 disabled:opacity-50 transition-colors sm:w-auto"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Submitting Request...
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                Submit Additional Budget Request
              </>
            )}
          </button>
        </div>
      </div>

      {/* ── Unsaved Changes Confirmation Dialog ───────────────────────────── */}
      <ConfirmDialog
        open={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => {
          setShowCancelConfirm(false);
          navigate("/budget?tab=additional");
        }}
        title="Discard Unsaved Changes?"
        description="You have unsaved details in this additional budget request. If you navigate away now, your input will be lost."
        confirmLabel="Discard & Leave"
        cancelLabel="Continue Editing"
        tone="danger"
      />
    </div>
  );
}
