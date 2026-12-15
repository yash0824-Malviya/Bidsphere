import { useEffect, useState, useRef } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  Building2,
  FileText,
  Loader2,
  Save,
  Send,
  Wallet,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  createDepartmentBudgetRequirement,
  updateDepartmentBudgetRequirement,
  getDepartmentBudgetRequirement,
  type DepartmentBudgetRequirement,
} from "../../api/budgetRequirementsService";
import { fetchFiscalYears } from "../../api/budget";
import { ConfirmDialog } from "../../components/ui";
import { useAuthStore } from "../../store/authStore";
import { formatCurrency } from "../../utils/format";

export default function DepartmentRequirementFormPage() {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);

  const user = useAuthStore((s) => s.user);

  // Form State
  const [department, setDepartment] = useState("");
  const [fiscalYear, setFiscalYear] = useState("2026-2027");
  const [company, setCompany] = useState("Netlink");
  const [costCenter, setCostCenter] = useState("Main - N");
  const [budgetAccount, setBudgetAccount] = useState("5111 - Direct Production Materials - N");
  const [description, setDescription] = useState("");
  const [estimatedAmount, setEstimatedAmount] = useState<number | "">("");
  const [justification, setJustification] = useState("");

  const [existingRecord, setExistingRecord] = useState<DepartmentBudgetRequirement | null>(null);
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
    if (!id) {
      // Default department from user profile if available
      setDepartment(user?.department || "Production");
      return;
    }

    async function loadReq() {
      try {
        setLoadingInitial(true);
        const req = await getDepartmentBudgetRequirement(id!);
        setExistingRecord(req);
        setDepartment(req.department);
        setFiscalYear(req.fiscal_year);
        setCompany(req.company || "Netlink");
        setCostCenter(req.cost_center || "Main - N");
        setBudgetAccount(req.budget_account);
        setDescription(req.requirement_description);
        setEstimatedAmount(req.estimated_amount);
        setJustification(req.business_justification);
      } catch (err) {
        toast.error("Failed to load department requirement details.");
        navigate("/budget?tab=department", { replace: true });
      } finally {
        setLoadingInitial(false);
      }
    }

    loadReq();
  }, [id, navigate, user]);

  // Check if form is dirty
  const isDirty =
    Boolean(department) ||
    Boolean(description) ||
    Boolean(justification) ||
    (typeof estimatedAmount === "number" && estimatedAmount > 0);

  const handleCancel = () => {
    if (isDirty) {
      setShowCancelConfirm(true);
    } else {
      navigate("/budget?tab=department");
    }
  };

  const handleSave = async (status: "Draft" | "Submitted") => {
    if (submittingRef.current || isSubmitting) return;

    // Validations
    if (!department.trim()) {
      toast.error("Department name is required.");
      return;
    }
    if (!budgetAccount.trim()) {
      toast.error("Budget Head / Account is required.");
      return;
    }
    if (!estimatedAmount || Number(estimatedAmount) <= 0) {
      toast.error("Please enter a valid estimated annual budget amount.");
      return;
    }
    if (status === "Submitted") {
      if (!description.trim()) {
        toast.error("Requirement description is required before submission.");
        return;
      }
      if (!justification.trim()) {
        toast.error("Business justification is required before submission.");
        return;
      }
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      if (isEditMode && existingRecord) {
        await updateDepartmentBudgetRequirement(existingRecord.id, {
          department: department.trim(),
          fiscal_year: fiscalYear,
          company,
          cost_center: costCenter.trim(),
          budget_account: budgetAccount.trim(),
          requirement_description: description.trim(),
          estimated_amount: Number(estimatedAmount),
          business_justification: justification.trim(),
          status,
        });
        toast.success(
          status === "Submitted"
            ? `Requirement ${existingRecord.id} submitted for Finance review!`
            : `Requirement ${existingRecord.id} draft saved.`
        );
      } else {
        const created = await createDepartmentBudgetRequirement({
          department: department.trim(),
          fiscal_year: fiscalYear,
          company,
          cost_center: costCenter.trim(),
          budget_account: budgetAccount.trim(),
          requirement_description: description.trim(),
          estimated_amount: Number(estimatedAmount),
          allocation_frequency: "Yearly",
          business_justification: justification.trim(),
          submitted_by: user?.email || "department@netlink.com",
          submission_date: new Date().toISOString().split("T")[0],
          status,
        });
        toast.success(
          status === "Submitted"
            ? `Department requirement ${created.id} submitted for Finance review!`
            : `Department requirement ${created.id} saved as draft.`
        );
      }

      navigate("/budget?tab=department");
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
        <span className="ml-3 text-sm text-neutral-500">Loading requirement details...</span>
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
        <Link to="/budget?tab=department" className="hover:text-primary transition-colors">
          Budget Dashboard
        </Link>
        <span>/</span>
        <Link to="/budget?tab=department" className="hover:text-primary transition-colors">
          Department Requirements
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
        <ArrowLeft className="h-4 w-4" /> Back to Department Requirements
      </button>

      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-neutral-200/80 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              {isEditMode
                ? `Edit Department Requirement: ${id}`
                : "Submit Annual Department Budget Requirement"}
            </h1>
            <p className="mt-1 text-xs text-neutral-500">
              Submit your department's annual operational budget requirements for Finance review and consolidation.
            </p>
          </div>
          {isEditMode && existingRecord && (
            <span className="inline-flex items-center rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-blue-700 border border-blue-200">
              Status: {existingRecord.status}
            </span>
          )}
        </div>
      </div>

      {/* ── Form Card ────────────────────────────────────────────────────── */}
      <div className="rounded-xl border border-neutral-200/80 bg-white shadow-xs divide-y divide-neutral-200/80">
        {/* Section 1: Department Information */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Building2 className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Department Information</h2>
              <p className="text-xs text-neutral-500">
                Identify the requesting organizational unit and target fiscal period.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Department <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g. Production, Engineering, IT"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Fiscal Year <span className="text-rose-500">*</span>
              </label>
              <select
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {fiscalYears.length > 0 ? (
                  fiscalYears.map((fy) => (
                    <option key={fy} value={fy}>
                      {fy}
                    </option>
                  ))
                ) : (
                  <>
                    <option value="2026-2027">2026-2027</option>
                    <option value="2025-2026">2025-2026</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Cost Centre
              </label>
              <input
                type="text"
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value)}
                placeholder="e.g. Main - N, Plant-1"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Budget Information */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Wallet className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Budget Head &amp; Allocation</h2>
              <p className="text-xs text-neutral-500">
                Specify the expense chart-of-accounts head and total projected annual requirement.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Budget Head / Account <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={budgetAccount}
                onChange={(e) => setBudgetAccount(e.target.value)}
                placeholder="e.g. 5111 - Direct Production Materials - N"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              <span className="mt-1 block text-[11px] text-neutral-400">
                Corresponds to ERPNext Expense Account for booking.
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Estimated Annual Amount (₹) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                step="1000"
                value={estimatedAmount}
                onChange={(e) =>
                  setEstimatedAmount(e.target.value === "" ? "" : Number(e.target.value))
                }
                placeholder="e.g. 1500000"
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs font-bold text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
              {typeof estimatedAmount === "number" && estimatedAmount > 0 && (
                <span className="mt-1 block text-xs font-semibold text-emerald-700">
                  Formatted: {formatCurrency(estimatedAmount)}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Section 3: Requirement Details & Justification */}
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FileText className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-neutral-900">Requirement Details &amp; Business Case</h2>
              <p className="text-xs text-neutral-500">
                Provide operational descriptions and business justifications for Finance review.
              </p>
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Requirement Description <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe planned operational activities, machinery overhauls, equipment parts, or consumable requirements..."
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-700">
                Business Justification <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={4}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder="Explain the business impact, projected downtime prevention, contract commitments, or compliance drivers justifying this allocation..."
                className="mt-1.5 w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
              />
            </div>
          </div>
        </div>

        {/* Section 4: Form Actions */}
        <div className="p-6 bg-neutral-50/70 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleCancel}
            disabled={isSubmitting}
            className="rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition"
          >
            Cancel
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSave("Draft")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition disabled:opacity-50"
            >
              <Save className="h-4 w-4 text-neutral-500" />
              Save as Draft
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSave("Submitted")}
              className="btn-primary inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Submitting...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" /> Submit Requirement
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
          navigate("/budget?tab=department");
        }}
        title="Discard Unsaved Changes?"
        description="You have unsaved changes in this requirement form. Leaving now will discard your input."
        confirmLabel="Discard & Leave"
        cancelLabel="Continue Editing"
        tone="danger"
      />
    </div>
  );
}
