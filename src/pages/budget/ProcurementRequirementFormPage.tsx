import { useEffect, useState, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  Calendar,
  FileText,
  Info,
  Loader2,
  Save,
  Send,
  ShoppingBag,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  createProcurementBudgetRequirement,
  updateProcurementBudgetRequirement,
  getProcurementBudgetRequirement,
  type ProcurementBudgetRequirement,
} from "../../api/budgetRequirementsService";
import { fetchFiscalYears } from "../../api/budget";
import { ConfirmDialog } from "../../components/ui";
import { useAuthStore } from "../../store/authStore";
import { formatCurrency } from "../../utils/format";

export default function ProcurementRequirementFormPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);

  const user = useAuthStore((s) => s.user);

  // Form State
  const [category, setCategory] = useState("Raw Material");
  const [fiscalYear, setFiscalYear] = useState("2026-2027");
  const [company, setCompany] = useState("Netlink");
  const [costCenter, setCostCenter] = useState("Main - N");
  const [budgetAccount, setBudgetAccount] = useState("5111 - Direct Production Materials - N");
  const [estimatedSpend, setEstimatedSpend] = useState<number | "">("");
  const [plannedRequirements, setPlannedRequirements] = useState("");
  const [justification, setJustification] = useState("");

  const [existingRecord, setExistingRecord] = useState<ProcurementBudgetRequirement | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(isEditMode);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const submittingRef = useRef(false);

  // Fetch Fiscal Years
  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["budget-fiscal-years"],
    queryFn: fetchFiscalYears,
    staleTime: 60_000,
  });

  // Load existing requirement if edit mode
  useEffect(() => {
    if (!id) return;

    async function loadReq() {
      try {
        setLoadingInitial(true);
        const req = await getProcurementBudgetRequirement(id!);
        setExistingRecord(req);
        setCategory(req.procurement_category);
        setFiscalYear(req.fiscal_year);
        setCompany(req.company || "Netlink");
        setCostCenter(req.cost_center || "Main - N");
        setBudgetAccount(req.budget_account);
        setEstimatedSpend(req.estimated_spend);
        setPlannedRequirements(req.planned_purchasing_requirements);
        setJustification(req.justification);
      } catch (err) {
        toast.error("Failed to load procurement requirement details.");
        navigate("/budget?tab=procurement", { replace: true });
      } finally {
        setLoadingInitial(false);
      }
    }

    loadReq();
  }, [id, navigate]);

  // Check if form is dirty
  const isDirty =
    category !== "Raw Material" ||
    Boolean(plannedRequirements) ||
    Boolean(justification) ||
    (typeof estimatedSpend === "number" && estimatedSpend > 0);

  const handleCancel = () => {
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      navigate("/budget?tab=procurement");
    }
  };

  const handleSave = async (status: "Draft" | "Submitted") => {
    if (submittingRef.current || isSubmitting) return;

    // Validations
    if (!category.trim()) {
      toast.error("Procurement Category is required.");
      return;
    }
    if (!budgetAccount.trim()) {
      toast.error("Budget Head / Account is required.");
      return;
    }
    if (!estimatedSpend || Number(estimatedSpend) <= 0) {
      toast.error("Please enter a valid estimated annual purchasing spend.");
      return;
    }
    if (status === "Submitted") {
      if (!plannedRequirements.trim()) {
        toast.error("Planned purchasing requirements are required before submission.");
        return;
      }
      if (!justification.trim()) {
        toast.error("Sourcing justification is required before submission.");
        return;
      }
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      if (isEditMode && existingRecord) {
        await updateProcurementBudgetRequirement(existingRecord.id, {
          procurement_category: category.trim(),
          fiscal_year: fiscalYear,
          company,
          cost_center: costCenter.trim(),
          budget_account: budgetAccount.trim(),
          estimated_spend: Number(estimatedSpend),
          planned_purchasing_requirements: plannedRequirements.trim(),
          justification: justification.trim(),
          status,
        });
        toast.success(
          status === "Submitted"
            ? `Procurement requirement ${existingRecord.id} submitted for Finance review!`
            : `Procurement requirement ${existingRecord.id} draft saved.`
        );
      } else {
        const created = await createProcurementBudgetRequirement({
          procurement_category: category.trim(),
          fiscal_year: fiscalYear,
          company,
          cost_center: costCenter.trim(),
          budget_account: budgetAccount.trim(),
          estimated_spend: Number(estimatedSpend),
          planned_purchasing_requirements: plannedRequirements.trim(),
          justification: justification.trim(),
          submitted_by: user?.email || "procurement@netlink.com",
          submission_date: new Date().toISOString().split("T")[0],
          status,
        });
        toast.success(
          status === "Submitted"
            ? `Procurement requirement ${created.id} submitted for Finance review!`
            : `Procurement requirement ${created.id} saved as draft.`
        );
      }

      navigate("/budget?tab=procurement");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save requirement.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  if (loadingInitial) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <span className="ml-3 text-sm text-neutral-500">Loading procurement requirement details...</span>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      {/* ── Breadcrumb Navigation ────────────────────────────────────────── */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-neutral-500">
        <Link to="/dashboard" className="hover:text-primary transition-colors">
          Home
        </Link>
        <span>/</span>
        <Link to="/budget?tab=procurement" className="hover:text-primary transition-colors">
          Budget Dashboard
        </Link>
        <span>/</span>
        <Link to="/budget?tab=procurement" className="hover:text-primary transition-colors">
          Procurement Requirements
        </Link>
        <span>/</span>
        <span className="font-semibold text-neutral-900">
          {isEditMode ? `Edit Requirement (${id})` : "New Requirement"}
        </span>
      </nav>

      {/* ── Back to Listing Navigation Link ───────────────────────────────── */}
      <button
        type="button"
        onClick={handleCancel}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-neutral-600 hover:text-primary transition-colors"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Procurement Requirements
      </button>

      {/* ── Page Header Area ─────────────────────────────────────────────── */}
      <div className="flex flex-col gap-1 border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-2">
          <span className="rounded-lg bg-indigo-50 p-2 text-indigo-700">
            <ShoppingBag className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              {isEditMode ? "Edit Annual Procurement Budget Requirement" : "Submit Annual Procurement Budget Requirement"}
            </h1>
            <p className="text-xs text-neutral-500">
              Stage 2: Procurement Manager submits annual purchasing spend estimates for strategic sourcing and volume contract requirements.
            </p>
          </div>
        </div>
      </div>

      {/* ── Governance Context Notice ─────────────────────────────────────── */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-xs text-indigo-900 shadow-xs">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-700" />
          <div className="space-y-1">
            <div className="font-semibold text-indigo-950">Procurement Planning Governance (Stage 2)</div>
            <p className="text-indigo-800 leading-relaxed">
              Procurement requirements consolidate anticipated bulk purchases, strategic framework agreements, and supplier price volume hedging for Finance review and consolidation into the unified master budget proposal.
            </p>
          </div>
        </div>
      </div>

      {/* ── Form Card Container ──────────────────────────────────────────── */}
      <div className="space-y-6 rounded-xl border border-neutral-200 bg-white p-6 shadow-sm">
        {/* ── Section 1: Category & Sourcing Scope ────────────────────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <Building2 className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Category &amp; Sourcing Scope</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Procurement Category */}
            <div>
              <label htmlFor="procurement-category" className="block text-xs font-semibold text-neutral-700">
                Procurement Category <span className="text-rose-500">*</span>
              </label>
              <input
                id="procurement-category"
                type="text"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. Raw Material, Packaging, Tooling, Fasteners"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                Select or specify the procurement category for volume planning.
              </span>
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
                placeholder="e.g. Main - N"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            {/* Company */}
            <div>
              <label htmlFor="company" className="block text-xs font-semibold text-neutral-700">
                Company
              </label>
              <input
                id="company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Netlink"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {/* ── Section 2: Financial Allocation & Spend ─────────────────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <Wallet className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Financial Spend Estimation</h2>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Budget Head / Account */}
            <div>
              <label htmlFor="budget-account" className="block text-xs font-semibold text-neutral-700">
                Budget Head / Account <span className="text-rose-500">*</span>
              </label>
              <input
                id="budget-account"
                type="text"
                value={budgetAccount}
                onChange={(e) => setBudgetAccount(e.target.value)}
                placeholder="e.g. 5111 - Direct Production Materials - N"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                ERPNext Chart of Accounts expense ledger code.
              </span>
            </div>

            {/* Estimated Annual Spend */}
            <div>
              <label htmlFor="estimated-spend" className="block text-xs font-semibold text-neutral-700">
                Estimated Annual Spend (₹) <span className="text-rose-500">*</span>
              </label>
              <div className="relative mt-1.5">
                <span className="pointer-events-none absolute left-3 top-2 text-xs font-semibold text-neutral-500">
                  ₹
                </span>
                <input
                  id="estimated-spend"
                  type="number"
                  min="0"
                  step="1000"
                  value={estimatedSpend}
                  onChange={(e) =>
                    setEstimatedSpend(e.target.value === "" ? "" : Number(e.target.value))
                  }
                  placeholder="e.g. 3500000"
                  className="w-full rounded-lg border border-neutral-300 py-2 pl-7 pr-3 text-xs font-semibold focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
                />
              </div>
              {typeof estimatedSpend === "number" && estimatedSpend > 0 && (
                <div className="mt-1 text-[11px] font-medium text-emerald-700">
                  Formatted: {formatCurrency(estimatedSpend)}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── Section 3: Purchasing & Strategy Details ─────────────────────── */}
        <div>
          <div className="flex items-center gap-2 border-b border-neutral-100 pb-2">
            <FileText className="h-4 w-4 text-neutral-500" />
            <h2 className="text-sm font-bold text-neutral-900">Purchasing &amp; Sourcing Details</h2>
          </div>

          <div className="mt-4 space-y-4">
            {/* Planned Purchasing Requirements */}
            <div>
              <label htmlFor="planned-requirements" className="block text-xs font-semibold text-neutral-700">
                Planned Purchasing Requirements <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="planned-requirements"
                rows={3}
                value={plannedRequirements}
                onChange={(e) => setPlannedRequirements(e.target.value)}
                placeholder="Details of bulk contracts, supplier framework allocations, anticipated volume commitments, or critical commodity groups..."
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                Summarize supplier allocations and procurement volume requirements.
              </span>
            </div>

            {/* Sourcing Justification */}
            <div>
              <label htmlFor="sourcing-justification" className="block text-xs font-semibold text-neutral-700">
                Sourcing Justification <span className="text-rose-500">*</span>
              </label>
              <textarea
                id="sourcing-justification"
                rows={4}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Market index trends, hedging requirements, multi-supplier risk mitigation, expected volume discounts..."
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                Provide commercial and strategic rationale for Finance review.
              </span>
            </div>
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

          <div className="flex w-full items-center justify-end gap-2 sm:w-auto">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSave("Draft")}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50 transition-colors sm:w-auto"
            >
              <Save className="h-3.5 w-3.5" />
              Save as Draft
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSave("Submitted")}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-xs font-semibold text-white shadow-xs hover:bg-primary/90 disabled:opacity-50 transition-colors sm:w-auto"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Submitting...
                </>
              ) : (
                <>
                  <Send className="h-3.5 w-3.5" />
                  Submit Requirement
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ── Unsaved Changes Confirmation Dialog ───────────────────────────── */}
      <ConfirmDialog
        open={showCancelConfirm}
        onClose={() => setShowCancelConfirm(false)}
        onConfirm={() => {
          setShowCancelConfirm(false);
          navigate("/budget?tab=procurement");
        }}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes in this procurement requirement. If you navigate away now, your modifications will be lost."
        confirmLabel="Discard & Leave"
        cancelLabel="Continue Editing"
        tone="danger"
      />
    </div>
  );
}
