import { useLayoutEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Eye,
  RefreshCw,
  Search,
  ShieldAlert,
  Wallet,
  XCircle,
  RotateCcw,
  Loader2,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  approveBudget,
  canApproveBudget,
  fetchBudgets,
  fetchCompanies,
  fetchFiscalYears,
  rejectBudget,
  type BudgetListItem,
} from "../../api/budget";
import {
  triggerBudgetApproved,
  triggerBudgetRejected,
} from "../../api/notifications";
import {
  fetchAdditionalBudgetRequests,
  financeManagerApproveAdditionalBudget,
  financeManagerRejectAdditionalBudget,
  financeManagerReturnAdditionalBudget,
  type AdditionalBudgetRequest,
} from "../../api/budgetRequirementsService";
import PageHeader from "../../components/PageHeader";
import EmptyState from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import { ConfirmDialog } from "../../components/ui";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { useAuthStore } from "../../store/authStore";
import { formatCurrency, formatDateTime } from "../../utils/format";

const fmt = (n: number) => formatCurrency(n);

type SortKey = "newest" | "oldest" | "largest";
type ApprovalTab = "official" | "additional";

type PendingAction = {
  type: "approve" | "reject";
  item: BudgetListItem;
};

type PendingAdditionalAction = {
  type: "approve" | "reject" | "return";
  item: AdditionalBudgetRequest;
};

export default function BudgetApprovalsPage() {
  const layout = useOptionalLayout();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const canAct = canApproveBudget(role);

  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const [activeTab, setActiveTab] = useState<ApprovalTab>("official");

  // Official budgets query
  const { data: submitted = [], isLoading, refetch: refetchSubmitted } = useQuery({
    queryKey: ["budget-approvals-pending"],
    queryFn: async () => {
      const all = await fetchBudgets();
      return all.filter((b) => b.status === "Submitted");
    },
    enabled: canAct,
  });

  // Additional budget requests query
  const {
    data: additionalRequests = [],
    isLoading: isAddLoading,
    refetch: refetchAdditional,
  } = useQuery({
    queryKey: ["additional-budget-approvals"],
    queryFn: () => fetchAdditionalBudgetRequests(),
    enabled: canAct,
  });

  const pendingAdditional = useMemo(
    () =>
      additionalRequests.filter(
        (r) =>
          r.status === "Pending Finance Manager Approval" ||
          r.status === "Pending Finance Executive Review" ||
          r.status === "Finance Review" ||
          r.status === "Submitted",
      ),
    [additionalRequests],
  );

  const { data: companies = [] } = useQuery({
    queryKey: ["budget-companies"],
    queryFn: fetchCompanies,
    enabled: canAct,
  });

  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["fiscal-years"],
    queryFn: fetchFiscalYears,
    enabled: canAct,
  });

  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("");
  const [fiscalYearFilter, setFiscalYearFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("newest");

  // Official budget action state
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionNotes, setActionNotes] = useState("");
  const [acting, setActing] = useState(false);

  // Additional budget action state
  const [pendingAdditionalAction, setPendingAdditionalAction] =
    useState<PendingAdditionalAction | null>(null);
  const [additionalNotes, setAdditionalNotes] = useState("");
  const [actingAdditional, setActingAdditional] = useState(false);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const b of submitted) {
      const dept = b.cost_center ?? b.project ?? "";
      if (dept) set.add(dept);
    }
    return [...set].sort();
  }, [submitted]);

  const filtered = useMemo(() => {
    let list = submitted;
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (b) =>
          b.name.toLowerCase().includes(q) ||
          b.owner.toLowerCase().includes(q) ||
          (b.cost_center ?? "").toLowerCase().includes(q) ||
          (b.account ?? "").toLowerCase().includes(q),
      );
    }
    if (companyFilter) list = list.filter((b) => b.company === companyFilter);
    if (fiscalYearFilter) list = list.filter((b) => b.fiscal_year === fiscalYearFilter);
    if (deptFilter) {
      list = list.filter((b) => (b.cost_center ?? b.project) === deptFilter);
    }
    list = [...list];
    if (sortKey === "newest") list.sort((a, b) => b.modified.localeCompare(a.modified));
    if (sortKey === "oldest") list.sort((a, b) => a.modified.localeCompare(b.modified));
    if (sortKey === "largest") list.sort((a, b) => b.budget_amount - a.budget_amount);
    return list;
  }, [submitted, search, companyFilter, fiscalYearFilter, deptFilter, sortKey]);

  async function invalidate() {
    await queryClient.invalidateQueries({ queryKey: ["budget-approvals-pending"] });
    await queryClient.invalidateQueries({ queryKey: ["additional-budget-approvals"] });
    await queryClient.invalidateQueries({ queryKey: ["additional-budget-requests"] });
    await queryClient.invalidateQueries({ queryKey: ["finance-manager-budget-dashboard"] });
    await queryClient.invalidateQueries({ queryKey: ["budget-kpis"] });
    await queryClient.invalidateQueries({ queryKey: ["budget-history"] });
    await queryClient.invalidateQueries({ queryKey: ["budget-plans"] });
    await queryClient.invalidateQueries({ queryKey: ["budget-executive-list"] });
  }

  async function confirmAction() {
    if (!pendingAction || !canAct) return;
    if (pendingAction.type === "reject" && !actionNotes.trim()) {
      toast.error("Rejection reason is required");
      return;
    }
    setActing(true);
    try {
      if (pendingAction.type === "approve") {
        await approveBudget(pendingAction.item.name, actionNotes || undefined);
        triggerBudgetApproved(
          pendingAction.item.name,
          pendingAction.item.budget_amount,
          user?.email ?? user?.full_name,
        );
        toast.success("Budget approved and activated");
      } else {
        await rejectBudget(pendingAction.item.name, actionNotes.trim());
        triggerBudgetRejected(
          pendingAction.item.name,
          user?.email ?? user?.full_name,
          actionNotes.trim(),
        );
        toast.error("Budget rejected");
      }
      await invalidate();
      setPendingAction(null);
      setActionNotes("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setActing(false);
    }
  }

  // Handle Additional Budget Approval actions
  async function confirmAdditionalAction() {
    if (!pendingAdditionalAction || !canAct) return;
    const { type, item } = pendingAdditionalAction;

    if (type === "reject" && !additionalNotes.trim()) {
      toast.error("Rejection reason is required");
      return;
    }

    setActingAdditional(true);
    try {
      if (type === "approve") {
        await financeManagerApproveAdditionalBudget(
          item.id,
          "Approved",
          additionalNotes || "Approved additional budget allocation",
          user?.email ?? user?.full_name ?? "finance.manager@netlink.com",
        );
        toast.success(
          `Approved Additional Budget of ${fmt(item.requested_additional_amount)}. Allocation updated in ERPNext.`,
        );
      } else if (type === "reject") {
        await financeManagerRejectAdditionalBudget(
          item.id,
          additionalNotes.trim(),
          user?.email ?? user?.full_name ?? "finance.manager@netlink.com",
        );
        toast.error("Additional budget request rejected");
      } else if (type === "return") {
        await financeManagerReturnAdditionalBudget(
          item.id,
          additionalNotes || "Returned for further justification",
          user?.email ?? user?.full_name ?? "finance.manager@netlink.com",
        );
        toast.success("Request returned to Procurement for revision");
      }

      await invalidate();
      setPendingAdditionalAction(null);
      setAdditionalNotes("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setActingAdditional(false);
    }
  }

  if (!canAct) {
    return (
      <div className="rounded-xl border border-neutral-200 bg-white p-8 text-center">
        <p className="text-sm text-neutral-600">
          Budget approval is restricted to Finance Manager role.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <PageHeader
          title="Finance Manager Budget Approval Authority"
          description="Final governance layer: Approve official ERPNext Budgets and sanction Additional Budget Shortfall Requests."
        />
        <button
          type="button"
          onClick={() => {
            refetchSubmitted();
            refetchAdditional();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 shadow-xs"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {/* Tabs */}
      <div className="border-b border-neutral-200 bg-white px-2 pt-2 rounded-t-xl shadow-xs">
        <nav className="flex space-x-3" aria-label="Tabs">
          <button
            type="button"
            onClick={() => setActiveTab("official")}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${activeTab === "official"
                ? "border-primary-600 text-primary-600"
                : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700"
              }`}
          >
            <Wallet className="h-4 w-4" />
            <span>Official ERPNext Budgets</span>
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800 font-bold">
              {submitted.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("additional")}
            className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition ${activeTab === "additional"
                ? "border-primary-600 text-primary-600"
                : "border-transparent text-neutral-500 hover:border-neutral-300 hover:text-neutral-700"
              }`}
          >
            <ShieldAlert className="h-4 w-4" />
            <span>Additional Budget Requests (Shortfall)</span>
            <span className="rounded-full bg-purple-100 px-2 py-0.5 text-xs text-purple-800 font-bold">
              {pendingAdditional.length}
            </span>
          </button>
        </nav>
      </div>

      {/* TAB 1: OFFICIAL BUDGETS */}
      {activeTab === "official" && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <div className="relative min-w-[200px] flex-1">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search budget ID, department, requester…"
                className="w-full rounded-lg border border-neutral-200 py-2 pl-9 pr-3 text-sm"
              />
            </div>
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
            >
              <option value="">All Companies</option>
              {companies.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.company_name ?? c.name}
                </option>
              ))}
            </select>
            <select
              value={fiscalYearFilter}
              onChange={(e) => setFiscalYearFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
            >
              <option value="">All Fiscal Years</option>
              {fiscalYears.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={sortKey}
              onChange={(e) => setSortKey(e.target.value as SortKey)}
              className="rounded-lg border border-neutral-200 px-3 py-2 text-sm"
            >
              <option value="newest">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="largest">Largest Budget</option>
            </select>
          </div>

          {isLoading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : filtered.length === 0 ? (
            <EmptyState
              title="No official budgets pending approval"
              description="Submitted budgets from Finance Executives will appear here for Finance Manager approval."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase text-neutral-500">
                    <tr>
                      <th className="px-4 py-3">Budget ID</th>
                      <th className="px-4 py-3">Company</th>
                      <th className="px-4 py-3">Fiscal Year</th>
                      <th className="px-4 py-3">Cost Center</th>
                      <th className="px-4 py-3">Expense Account</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                      <th className="px-4 py-3">Requested By</th>
                      <th className="px-4 py-3">Submitted</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {filtered.map((item) => (
                      <tr key={item.name} className="hover:bg-neutral-50 transition">
                        <td className="px-4 py-3 font-medium text-primary-700">{item.name}</td>
                        <td className="px-4 py-3">{item.company}</td>
                        <td className="px-4 py-3">{item.fiscal_year}</td>
                        <td className="px-4 py-3">{item.cost_center ?? "—"}</td>
                        <td className="px-4 py-3 max-w-[140px] truncate">{item.account ?? "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-bold text-neutral-900">
                          {fmt(item.budget_amount)}
                        </td>
                        <td className="px-4 py-3 text-neutral-600">{item.owner}</td>
                        <td className="px-4 py-3 text-neutral-500">
                          {formatDateTime(item.modified)}
                        </td>
                        <td className="px-4 py-3">
                          <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                            Submitted
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex flex-wrap justify-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/budget/detail/${encodeURIComponent(item.name)}`)
                              }
                              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                            >
                              <Eye className="h-3 w-3" /> View
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionNotes("");
                                setPendingAction({ type: "approve", item });
                              }}
                              className="inline-flex items-center gap-1 rounded-md bg-success-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-success-700"
                            >
                              <Check className="h-3 w-3" /> Approve
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionNotes("");
                                setPendingAction({ type: "reject", item });
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-danger-200 px-2 py-1 text-xs font-semibold text-danger-700 hover:bg-danger-50"
                            >
                              <XCircle className="h-3 w-3" /> Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ADDITIONAL BUDGET SHORTFALL REQUESTS */}
      {activeTab === "additional" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-4">
            <h3 className="text-sm font-bold text-neutral-900">
              Procurement Additional Budget Governance (Shortfall Allocations)
            </h3>
            <p className="mt-1 text-xs text-neutral-600 leading-relaxed">
              When an RFQ's requirement amount exceeds available budget (Approved Budget − Actual Spend − Open Commitments),
              Procurement Manager submits an Additional Budget Request. Upon Finance Manager approval, the official ERPNext
              budget allocation is updated (+shortfall) and procurement proceeds immediately.
            </p>
          </div>

          {isAddLoading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : additionalRequests.length === 0 ? (
            <EmptyState
              title="No additional budget requests"
              description="Conditional shortfall requests raised during procurement sourcing will appear here."
            />
          ) : (
            <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
              <div className="overflow-x-auto">
                <table className="min-w-full text-sm">
                  <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase text-neutral-500">
                    <tr>
                      <th className="px-4 py-3">Request ID</th>
                      <th className="px-4 py-3">Cost Center</th>
                      <th className="px-4 py-3">Linked RFQ</th>
                      <th className="px-4 py-3 text-right">Available Budget</th>
                      <th className="px-4 py-3 text-right">Shortfall</th>
                      <th className="px-4 py-3 text-right">Requested Addition</th>
                      <th className="px-4 py-3">Urgency</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">ERPNext Posting</th>
                      <th className="px-4 py-3 text-center">FM Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {additionalRequests.map((req) => {
                      const isActionable =
                        req.status === "Pending Finance Manager Approval" ||
                        req.status === "Pending Finance Executive Review";
                      return (
                        <tr key={req.id} className="hover:bg-neutral-50 transition">
                          <td className="px-4 py-3 font-semibold text-primary-700">{req.id}</td>
                          <td className="px-4 py-3">{req.cost_center || "—"}</td>
                          <td className="px-4 py-3 text-xs text-primary-600">{req.related_reference || "—"}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-neutral-700">
                            {fmt(req.available_balance)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-semibold text-danger-600">
                            {fmt(req.calculated_shortfall)}
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums font-bold text-neutral-900">
                            {fmt(req.requested_additional_amount)}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${req.urgency === "Critical"
                                  ? "bg-danger-100 text-danger-800"
                                  : req.urgency === "High"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-neutral-100 text-neutral-700"
                                }`}
                            >
                              {req.urgency}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${req.status === "Approved"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : req.status === "Rejected"
                                    ? "bg-danger-50 text-danger-700 border-danger-200"
                                    : "bg-purple-50 text-purple-700 border-purple-200"
                                }`}
                            >
                              {req.status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-xs font-semibold">
                            <span
                              className={
                                req.erpnext_posting_status === "Posted"
                                  ? "text-emerald-600"
                                  : req.erpnext_posting_status === "Failed"
                                    ? "text-danger-600"
                                    : "text-neutral-400"
                              }
                            >
                              {req.erpnext_posting_status}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center">
                            {isActionable ? (
                              <div className="flex flex-wrap justify-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdditionalNotes("");
                                    setPendingAdditionalAction({ type: "approve", item: req });
                                  }}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3 w-3" /> Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdditionalNotes("");
                                    setPendingAdditionalAction({ type: "return", item: req });
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-orange-300 bg-orange-50 px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                                >
                                  <RotateCcw className="h-3 w-3" /> Return
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdditionalNotes("");
                                    setPendingAdditionalAction({ type: "reject", item: req });
                                  }}
                                  className="inline-flex items-center gap-1 rounded border border-danger-200 px-2 py-1 text-xs font-semibold text-danger-700 hover:bg-danger-50"
                                >
                                  <XCircle className="h-3 w-3" /> Reject
                                </button>
                              </div>
                            ) : (
                              <span className="text-xs text-neutral-400">
                                {req.finance_manager_comments ? `Notes: ${req.finance_manager_comments}` : "Completed"}
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Official Budget Confirm Dialog */}
      <ConfirmDialog
        open={!!pendingAction}
        onClose={() => {
          if (!acting) {
            setPendingAction(null);
            setActionNotes("");
          }
        }}
        onConfirm={confirmAction}
        isLoading={acting}
        tone={pendingAction?.type === "approve" ? "primary" : "danger"}
        title={pendingAction?.type === "approve" ? "Approve Official Budget?" : "Reject Budget?"}
        description={
          pendingAction
            ? `${pendingAction.item.name} · ${fmt(pendingAction.item.budget_amount)} · ${pendingAction.item.cost_center ?? pendingAction.item.project ?? "—"
            }`
            : undefined
        }
        confirmLabel={pendingAction?.type === "approve" ? "Approve & Activate" : "Reject Budget"}
      />

      {pendingAction && (
        <div className="fixed inset-x-0 bottom-0 z-50 mx-auto mb-4 max-w-lg rounded-xl border border-neutral-200 bg-white p-4 shadow-xl sm:relative sm:mt-4 sm:shadow-sm">
          <label className="mb-1 block text-xs font-semibold text-neutral-600">
            {pendingAction.type === "reject" ? "Rejection reason *" : "Approval notes (optional)"}
          </label>
          <textarea
            value={actionNotes}
            onChange={(e) => setActionNotes(e.target.value)}
            rows={2}
            className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
            placeholder={
              pendingAction.type === "reject"
                ? "Explain why this budget is rejected…"
                : "Optional notes for audit trail…"
            }
          />
        </div>
      )}

      {/* Additional Budget Action Modal */}
      {pendingAdditionalAction && (
        <div role="dialog" aria-modal="true" className="modal-overlay">
          <div className="modal-panel max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-neutral-900">
              {pendingAdditionalAction.type === "approve"
                ? "Approve Additional Budget Allocation"
                : pendingAdditionalAction.type === "return"
                  ? "Return Additional Budget Request"
                  : "Reject Additional Budget Request"}
            </h3>

            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-xs space-y-1">
              <p>
                <span className="font-semibold">Request ID:</span> {pendingAdditionalAction.item.id}
              </p>
              <p>
                <span className="font-semibold">Cost Center:</span>{" "}
                {pendingAdditionalAction.item.cost_center || "—"}
              </p>
              <p>
                <span className="font-semibold">Requirement Shortfall:</span>{" "}
                {fmt(pendingAdditionalAction.item.calculated_shortfall)}
              </p>
              <p>
                <span className="font-semibold">Requested Addition:</span>{" "}
                <span className="font-bold text-neutral-900">
                  {fmt(pendingAdditionalAction.item.requested_additional_amount)}
                </span>
              </p>
              {pendingAdditionalAction.item.finance_executive_comments ? (
                <p className="border-t pt-1 text-neutral-600">
                  <span className="font-semibold">Executive Notes:</span>{" "}
                  {pendingAdditionalAction.item.finance_executive_comments}
                </p>
              ) : null}
            </div>

            <div>
              <label className="block text-xs font-medium text-neutral-700 mb-1">
                {pendingAdditionalAction.type === "reject"
                  ? "Rejection Reason *"
                  : pendingAdditionalAction.type === "return"
                    ? "Revision Instructions *"
                    : "Finance Manager Approval Notes"}
              </label>
              <textarea
                rows={3}
                value={additionalNotes}
                onChange={(e) => setAdditionalNotes(e.target.value)}
                placeholder={
                  pendingAdditionalAction.type === "approve"
                    ? "Enter allocation comments (official ERPNext budget will be automatically updated)..."
                    : "Enter notes for procurement..."
                }
                className="w-full rounded-lg border border-neutral-300 p-2.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <button
                type="button"
                onClick={() => {
                  setPendingAdditionalAction(null);
                  setAdditionalNotes("");
                }}
                className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={actingAdditional}
                onClick={confirmAdditionalAction}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-1.5 text-xs font-semibold text-white shadow-xs ${pendingAdditionalAction.type === "approve"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : pendingAdditionalAction.type === "return"
                      ? "bg-orange-600 hover:bg-orange-700"
                      : "bg-danger-600 hover:bg-danger-700"
                  }`}
              >
                {actingAdditional ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                {pendingAdditionalAction.type === "approve"
                  ? "Confirm & Update ERPNext Allocation"
                  : pendingAdditionalAction.type === "return"
                    ? "Return Request"
                    : "Reject Request"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
