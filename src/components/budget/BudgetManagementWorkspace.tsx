import { useState, useLayoutEffect, useMemo, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Eye,
  FileCheck2,
  Filter,
  Layers,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShoppingCart,
  Wallet,
  X,
  Zap,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  fetchDepartmentBudgetRequirements,
  financeExecutiveReviewDepartmentRequirement,
  fetchProcurementBudgetRequirements,
  financeExecutiveReviewProcurementRequirement,
  fetchConsolidatedBudgetProposals,
  financeManagerApproveBudgetProposal,
  retryErpNextProposalSync,
  consolidateRequirementsToOfficialBudget,
  fetchAdditionalBudgetRequests,
  financeExecutiveReviewAdditionalBudget,
  financeManagerApproveAdditionalBudget,
  retryErpNextAdditionalBudgetSync,
  type DepartmentBudgetRequirement,
  type ProcurementBudgetRequirement,
  type ConsolidatedBudgetProposal,
  type AdditionalBudgetRequest,
} from "../../api/budgetRequirementsService";
import { fetchBudgets, fetchFiscalYears } from "../../api/budget";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { useAuthStore } from "../../store/authStore";
import PageHeader from "../PageHeader";
import EmptyState from "../EmptyState";
import { formatCurrency, formatDate } from "../../utils/format";

export type WorkspaceTabKey =
  | "department"
  | "procurement"
  | "review"
  | "proposals"
  | "official"
  | "additional";

const STATUS_BADGES: Record<string, string> = {
  Draft: "bg-neutral-100 text-neutral-700 border-neutral-200",
  Submitted: "bg-amber-50 text-amber-700 border-amber-200",
  "Submitted for Approval": "bg-amber-50 text-amber-700 border-amber-200",
  "Under Review": "bg-blue-50 text-blue-700 border-blue-200",
  "Finance Review": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Pending Finance Executive Review": "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Pending Finance Manager Approval": "bg-purple-50 text-purple-700 border-purple-200",
  "Validated for Consolidation": "bg-blue-100 text-blue-800 border-blue-300 font-medium",
  Reviewed: "bg-blue-100 text-blue-800 border-blue-300 font-medium",
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200 font-medium",
  Active: "bg-emerald-50 text-emerald-700 border-emerald-200 font-medium",
  Posted: "bg-emerald-100 text-emerald-800 border-emerald-300 font-medium",
  "Pending ERPNext Posting": "bg-amber-100 text-amber-800 border-amber-300 font-medium",
  Returned: "bg-orange-50 text-orange-700 border-orange-200",
  Rejected: "bg-rose-50 text-rose-700 border-rose-200",
  Cancelled: "bg-neutral-100 text-neutral-500 border-neutral-200",
  "Synchronization Failed": "bg-rose-100 text-rose-800 border-rose-300 font-medium",
};

interface BudgetManagementWorkspaceProps {
  initialTab?: WorkspaceTabKey;
}

export default function BudgetManagementWorkspace({
  initialTab,
}: BudgetManagementWorkspaceProps) {
  const layout = useOptionalLayout();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const userRole = user?.role;

  // Role permissions
  const isFinanceManager = userRole === "finance" || userRole === "admin";
  const isFinanceExecutive = userRole === "finance_executive" || userRole === "admin";
  const isProcurement =
    userRole === "procurement" || userRole === "procurement_team" || userRole === "admin";
  const isDepartmentUser =
    userRole === "department" || userRole === "department_head" || userRole === "admin";

  // Tab State: resolve from URL params or default based on role
  const urlTab = searchParams.get("tab") as WorkspaceTabKey | null;
  const defaultTabByRole = (): WorkspaceTabKey => {
    if (initialTab) return initialTab;
    if (userRole === "finance") return "proposals";
    if (userRole === "finance_executive") return "review";
    if (userRole === "procurement" || userRole === "procurement_team") return "procurement";
    return "department";
  };

  const [activeTab, setActiveTab] = useState<WorkspaceTabKey>(urlTab || defaultTabByRole());

  useEffect(() => {
    if (urlTab && urlTab !== activeTab) {
      setActiveTab(urlTab);
    }
  }, [urlTab]);

  const handleTabChange = (tab: WorkspaceTabKey) => {
    setActiveTab(tab);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set("tab", tab);
      return next;
    });
    setSearchTerm("");
    setStatusFilter("all");
  };

  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fiscalYearFilter, setFiscalYearFilter] = useState("all");
  const [companyFilter, setCompanyFilter] = useState("all");

  // Selection for Stage 3 consolidation
  const [selectedDeptIds, setSelectedDeptIds] = useState<string[]>([]);
  const [selectedProcIds, setSelectedProcIds] = useState<string[]>([]);

  // Modals & Action States
  const [showConsolidateModal, setShowConsolidateModal] = useState(false);

  const [showProposalActionModal, setShowProposalActionModal] = useState<{
    proposal: ConsolidatedBudgetProposal;
    action: "Approved" | "Rejected" | "Returned";
  } | null>(null);

  const [showAddBudgetActionModal, setShowAddBudgetActionModal] = useState<{
    request: AdditionalBudgetRequest;
    action: "Review" | "Approve" | "Reject" | "Return";
  } | null>(null);

  const [reviewTargetReq, setReviewTargetReq] = useState<{
    type: "dept" | "proc";
    item: DepartmentBudgetRequirement | ProcurementBudgetRequirement;
  } | null>(null);

  const [viewDetailTarget, setViewDetailTarget] = useState<{
    title: string;
    item: any;
    type: "dept" | "proc" | "proposal" | "official" | "additional";
  } | null>(null);

  const [reviewNotes, setReviewNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // ── Queries ───────────────────────────────────────────────────────────────

  // 1. Department Requirements
  const {
    data: deptReqs = [],
    isLoading: isDeptLoading,
    refetch: refetchDept,
  } = useQuery({
    queryKey: ["department-budget-requirements"],
    queryFn: () => fetchDepartmentBudgetRequirements(),
    staleTime: 10_000,
  });

  // 2. Procurement Requirements
  const {
    data: procReqs = [],
    isLoading: isProcLoading,
    refetch: refetchProc,
  } = useQuery({
    queryKey: ["procurement-budget-requirements"],
    queryFn: () => fetchProcurementBudgetRequirements(),
    staleTime: 10_000,
  });

  // 3. Consolidated Budget Proposals (Stage 4)
  const {
    data: proposals = [],
    isLoading: isProposalsLoading,
    refetch: refetchProposals,
  } = useQuery({
    queryKey: ["consolidated-budget-proposals"],
    queryFn: () => fetchConsolidatedBudgetProposals(),
    staleTime: 10_000,
  });

  // 4. Official ERPNext Budgets (Stage 5)
  const {
    data: officialBudgets = [],
    isLoading: isOfficialLoading,
    refetch: refetchOfficial,
  } = useQuery({
    queryKey: ["official-erpnext-budgets"],
    queryFn: () => fetchBudgets(),
    staleTime: 15_000,
  });

  // 5. Additional Budget Requests (Operational)
  const {
    data: additionalRequests = [],
    isLoading: isAdditionalLoading,
    refetch: refetchAdditional,
  } = useQuery({
    queryKey: ["additional-budget-requests"],
    queryFn: () => fetchAdditionalBudgetRequests(),
    staleTime: 10_000,
  });

  // 6. Fiscal Years
  const { data: fiscalYears = [] } = useQuery({
    queryKey: ["budget-fiscal-years"],
    queryFn: fetchFiscalYears,
    staleTime: 60_000,
  });

  // ── Tab Counts ────────────────────────────────────────────────────────────
  const counts = useMemo(() => {
    return {
      dept: deptReqs.length,
      proc: procReqs.length,
      review:
        deptReqs.filter((r) => r.status === "Submitted" || r.status === "Under Review").length +
        procReqs.filter((r) => r.status === "Submitted" || r.status === "Under Review").length,
      proposals: proposals.filter((p) => p.status === "Submitted for Approval").length,
      official: officialBudgets.length,
      additional: additionalRequests.filter(
        (r) =>
          r.status === "Submitted" ||
          r.status === "Finance Review" ||
          r.status === "Pending Finance Executive Review" ||
          r.status === "Pending Finance Manager Approval"
      ).length,
    };
  }, [deptReqs, procReqs, proposals, officialBudgets, additionalRequests]);

  // ── Filtered Records ──────────────────────────────────────────────────────

  // Filter Department Requirements
  const filteredDept = useMemo(() => {
    return deptReqs.filter((item) => {
      const matchesSearch =
        !searchTerm ||
        item.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.department.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.cost_center || "").toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || item.fiscal_year === fiscalYearFilter;
      const matchesCompany = companyFilter === "all" || item.company.toLowerCase() === companyFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesFiscal && matchesCompany;
    });
  }, [deptReqs, searchTerm, statusFilter, fiscalYearFilter, companyFilter]);

  // Filter Procurement Requirements
  const filteredProc = useMemo(() => {
    return procReqs.filter((item) => {
      const matchesSearch =
        !searchTerm ||
        item.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.procurement_category.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (item.cost_center || "").toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || item.fiscal_year === fiscalYearFilter;
      const matchesCompany = companyFilter === "all" || item.company.toLowerCase() === companyFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesFiscal && matchesCompany;
    });
  }, [procReqs, searchTerm, statusFilter, fiscalYearFilter, companyFilter]);

  // Combined for Finance Executive Review (Stage 3)
  const [reviewSubTab, setReviewSubTab] = useState<"all" | "dept" | "proc">("all");
  const filteredReviewDept = useMemo(() => {
    return deptReqs.filter((item) => {
      const matchesSearch =
        !searchTerm ||
        item.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.department.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || item.fiscal_year === fiscalYearFilter;
      return matchesSearch && matchesStatus && matchesFiscal;
    });
  }, [deptReqs, searchTerm, statusFilter, fiscalYearFilter]);

  const filteredReviewProc = useMemo(() => {
    return procReqs.filter((item) => {
      const matchesSearch =
        !searchTerm ||
        item.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        item.procurement_category.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || item.fiscal_year === fiscalYearFilter;
      return matchesSearch && matchesStatus && matchesFiscal;
    });
  }, [procReqs, searchTerm, statusFilter, fiscalYearFilter]);

  // Filter Proposals (Stage 4)
  const filteredProposals = useMemo(() => {
    return proposals.filter((p) => {
      const matchesSearch =
        !searchTerm ||
        p.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.cost_center.toLowerCase().includes(searchTerm.toLowerCase()) ||
        p.budget_account.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || p.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || p.fiscal_year === fiscalYearFilter;
      const matchesCompany = companyFilter === "all" || p.company.toLowerCase() === companyFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesFiscal && matchesCompany;
    });
  }, [proposals, searchTerm, statusFilter, fiscalYearFilter, companyFilter]);

  // Filter Official Budgets (Stage 5)
  const filteredOfficial = useMemo(() => {
    return officialBudgets.filter((b) => {
      const matchesSearch =
        !searchTerm ||
        b.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (b.cost_center || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (b.company || "").toLowerCase().includes(searchTerm.toLowerCase());
      const matchesFiscal = fiscalYearFilter === "all" || b.fiscal_year === fiscalYearFilter;
      const matchesCompany = companyFilter === "all" || (b.company || "").toLowerCase() === companyFilter.toLowerCase();
      return matchesSearch && matchesFiscal && matchesCompany;
    });
  }, [officialBudgets, searchTerm, fiscalYearFilter, companyFilter]);

  // Filter Additional Budget Requests (Operational)
  const filteredAdditional = useMemo(() => {
    return additionalRequests.filter((r) => {
      const matchesSearch =
        !searchTerm ||
        r.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.procurement_category || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.related_reference || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.requested_by.toLowerCase().includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === "all" || r.status === statusFilter;
      const matchesFiscal = fiscalYearFilter === "all" || r.fiscal_year === fiscalYearFilter;
      const matchesCompany = companyFilter === "all" || r.company.toLowerCase() === companyFilter.toLowerCase();
      return matchesSearch && matchesStatus && matchesFiscal && matchesCompany;
    });
  }, [additionalRequests, searchTerm, statusFilter, fiscalYearFilter, companyFilter]);

  // ── Dynamic Summary Cards Calculation ──────────────────────────────────────

  const summaryCards = useMemo(() => {
    switch (activeTab) {
      case "department": {
        const total = deptReqs.length;
        const pending = deptReqs.filter(
          (r) => r.status === "Submitted" || r.status === "Under Review"
        ).length;
        const validated = deptReqs.filter(
          (r) => r.status === "Validated for Consolidation" || r.status === "Reviewed" || r.status === "Approved"
        ).length;
        const totalAmount = deptReqs.reduce((s, r) => s + (r.estimated_amount || 0), 0);
        return [
          { label: "Total Dept Requirements", value: total.toString(), icon: Building2, color: "text-blue-600 bg-blue-50" },
          { label: "Pending Review", value: pending.toString(), icon: Clock, color: "text-amber-600 bg-amber-50" },
          { label: "Validated for Consolidation", value: validated.toString(), icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50" },
          { label: "Total Requested Amount", value: formatCurrency(totalAmount), icon: Wallet, color: "text-indigo-600 bg-indigo-50" },
        ];
      }
      case "procurement": {
        const total = procReqs.length;
        const pending = procReqs.filter(
          (r) => r.status === "Submitted" || r.status === "Under Review"
        ).length;
        const validated = procReqs.filter(
          (r) => r.status === "Validated for Consolidation" || r.status === "Reviewed" || r.status === "Approved"
        ).length;
        const totalAmount = procReqs.reduce((s, r) => s + (r.estimated_spend || 0), 0);
        return [
          { label: "Total Procurement Requirements", value: total.toString(), icon: ShoppingCart, color: "text-blue-600 bg-blue-50" },
          { label: "Pending Review", value: pending.toString(), icon: Clock, color: "text-amber-600 bg-amber-50" },
          { label: "Validated for Consolidation", value: validated.toString(), icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50" },
          { label: "Total Requested Spend", value: formatCurrency(totalAmount), icon: Wallet, color: "text-indigo-600 bg-indigo-50" },
        ];
      }
      case "review": {
        const totalIncoming = deptReqs.length + procReqs.length;
        const pendingReviews =
          deptReqs.filter((r) => r.status === "Submitted" || r.status === "Under Review").length +
          procReqs.filter((r) => r.status === "Submitted" || r.status === "Under Review").length;
        const returnedCount =
          deptReqs.filter((r) => r.status === "Returned").length +
          procReqs.filter((r) => r.status === "Returned").length;
        const validatedCount =
          deptReqs.filter((r) => r.status === "Validated for Consolidation" || r.status === "Reviewed" || r.status === "Approved").length +
          procReqs.filter((r) => r.status === "Validated for Consolidation" || r.status === "Reviewed" || r.status === "Approved").length;
        const totalProposed =
          deptReqs.reduce((s, r) => s + (r.estimated_amount || 0), 0) +
          procReqs.reduce((s, r) => s + (r.estimated_spend || 0), 0);
        return [
          { label: "Total Incoming Requirements", value: totalIncoming.toString(), icon: Layers, color: "text-blue-600 bg-blue-50" },
          { label: "Pending Reviews", value: pendingReviews.toString(), icon: Clock, color: "text-amber-600 bg-amber-50" },
          { label: "Returned Requirements", value: returnedCount.toString(), icon: RotateCcw, color: "text-orange-600 bg-orange-50" },
          { label: "Validated for Consolidation", value: validatedCount.toString(), icon: FileCheck2, color: "text-purple-600 bg-purple-50" },
          { label: "Total Proposed Budget", value: formatCurrency(totalProposed), icon: Wallet, color: "text-emerald-600 bg-emerald-50" },
        ];
      }
      case "proposals": {
        const pending = proposals.filter((p) => p.status === "Submitted for Approval").length;
        const approved = proposals.filter((p) => p.status === "Approved").length;
        const rejected = proposals.filter((p) => p.status === "Rejected").length;
        const totalAwaiting = proposals
          .filter((p) => p.status === "Submitted for Approval")
          .reduce((s, p) => s + (p.total_recommended_amount || p.total_requested_amount || 0), 0);
        return [
          { label: "Pending Approvals", value: pending.toString(), icon: Clock, color: "text-amber-600 bg-amber-50" },
          { label: "Approved Proposals", value: approved.toString(), icon: ShieldCheck, color: "text-emerald-600 bg-emerald-50" },
          { label: "Rejected Proposals", value: rejected.toString(), icon: ShieldAlert, color: "text-rose-600 bg-rose-50" },
          { label: "Awaiting Approval Amount", value: formatCurrency(totalAwaiting), icon: Wallet, color: "text-indigo-600 bg-indigo-50" },
        ];
      }
      case "official": {
        const activeBudgets = officialBudgets.filter((b) => b.status === "Active" || b.status === "Approved");
        const totalAllocation = activeBudgets.reduce((s, b) => s + (b.budget_amount || 0), 0);
        const syncFailures = proposals.filter((p) => p.erpnext_posting_status === "Failed").length;
        return [
          { label: "Total Active Budgets", value: activeBudgets.length.toString(), icon: Wallet, color: "text-blue-600 bg-blue-50" },
          { label: "Total Approved Allocation", value: formatCurrency(totalAllocation), icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50" },
          { label: "Total Registered Budgets", value: officialBudgets.length.toString(), icon: Layers, color: "text-purple-600 bg-purple-50" },
          { label: "ERPNext Sync Failures", value: syncFailures.toString(), icon: AlertCircle, color: syncFailures > 0 ? "text-rose-600 bg-rose-50" : "text-neutral-500 bg-neutral-100" },
        ];
      }
      case "additional": {
        const total = additionalRequests.length;
        const pendingFE = additionalRequests.filter(
          (r) => r.status === "Submitted" || r.status === "Pending Finance Executive Review"
        ).length;
        const pendingFM = additionalRequests.filter(
          (r) => r.status === "Finance Review" || r.status === "Pending Finance Manager Approval"
        ).length;
        const approved = additionalRequests.filter(
          (r) => r.status === "Approved" || r.status === "Posted"
        ).length;
        const totalShortfall = additionalRequests.reduce(
          (s, r) => s + (r.requested_additional_amount || 0),
          0
        );
        return [
          { label: "Total Additional Requests", value: total.toString(), icon: Zap, color: "text-amber-600 bg-amber-50" },
          { label: "Pending Finance Review", value: pendingFE.toString(), icon: Clock, color: "text-blue-600 bg-blue-50" },
          { label: "Pending FM Approval", value: pendingFM.toString(), icon: ShieldAlert, color: "text-purple-600 bg-purple-50" },
          { label: "Approved Requests", value: approved.toString(), icon: CheckCircle2, color: "text-emerald-600 bg-emerald-50" },
          { label: "Total Additional Requested", value: formatCurrency(totalShortfall), icon: Wallet, color: "text-indigo-600 bg-indigo-50" },
        ];
      }
      default:
        return [];
    }
  }, [activeTab, deptReqs, procReqs, proposals, officialBudgets, additionalRequests]);

  // ── Actions ───────────────────────────────────────────────────────────────

  const handleReviewDecision = async (
    action: "Validated for Consolidation" | "Returned" | "Rejected" | "Under Review"
  ) => {
    if (!reviewTargetReq) return;
    setIsSubmitting(true);
    try {
      const reviewerEmail = user?.email || "finance.executive@netlink.com";
      if (reviewTargetReq.type === "dept") {
        await financeExecutiveReviewDepartmentRequirement(
          reviewTargetReq.item.id,
          action,
          reviewNotes || `Requirement marked as ${action} by Finance Executive.`,
          reviewerEmail
        );
        toast.success(`Department requirement ${reviewTargetReq.item.id} updated: ${action}`);
        await refetchDept();
      } else {
        await financeExecutiveReviewProcurementRequirement(
          reviewTargetReq.item.id,
          action,
          reviewNotes || `Procurement requirement marked as ${action} by Finance Executive.`,
          reviewerEmail
        );
        toast.success(`Procurement requirement ${reviewTargetReq.item.id} updated: ${action}`);
        await refetchProc();
      }
      setReviewTargetReq(null);
      setReviewNotes("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Review update failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleConsolidateSubmit = async (params: {
    recommendedAmount: number;
    company: string;
    fiscalYear: string;
    costCenter: string;
    account: string;
    remarks: string;
  }) => {
    setIsSubmitting(true);
    try {
      const created = await consolidateRequirementsToOfficialBudget({
        departmentRequirementIds: selectedDeptIds,
        procurementRequirementIds: selectedProcIds,
        company: params.company,
        fiscalYear: params.fiscalYear,
        costCenter: params.costCenter,
        account: params.account,
        recommendedAmount: params.recommendedAmount,
        remarks: params.remarks,
        createdBy: user?.email || "finance.executive@netlink.com",
      });

      toast.success(
        `Consolidated Proposal ${created.proposal?.id || created.budgetName} created and submitted for Finance Manager approval!`
      );
      setSelectedDeptIds([]);
      setSelectedProcIds([]);
      setShowConsolidateModal(false);
      await Promise.all([refetchDept(), refetchProc(), refetchProposals(), refetchOfficial()]);
      handleTabChange("proposals");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Consolidation failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleProposalApprovalDecision = async () => {
    if (!showProposalActionModal) return;
    const { proposal, action } = showProposalActionModal;
    setIsSubmitting(true);
    try {
      const decider = user?.email || "finance@netlink.com";
      const updated = await financeManagerApproveBudgetProposal(
        proposal.id,
        action,
        reviewNotes || `Official budget proposal ${action.toLowerCase()} by Finance Manager.`,
        decider
      );

      if (action === "Approved") {
        if (updated.erpnext_posting_status === "Posted") {
          toast.success(`Proposal ${proposal.id} approved and official ERPNext Budget created!`);
        } else {
          toast.error(
            `Proposal ${proposal.id} approved, but ERPNext synchronization encountered an error: ${updated.erpnext_error || "Check ERP connection"}`
          );
        }
      } else {
        toast.success(`Proposal ${proposal.id} marked as ${action}.`);
      }

      setShowProposalActionModal(null);
      setReviewNotes("");
      await Promise.all([refetchProposals(), refetchOfficial()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Approval action failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleAdditionalApprovalDecision = async () => {
    if (!showAddBudgetActionModal) return;
    const { request, action } = showAddBudgetActionModal;
    setIsSubmitting(true);
    try {
      const decider = user?.email || "finance@netlink.com";
      if (action === "Review") {
        await financeExecutiveReviewAdditionalBudget(
          request.id,
          "Recommended",
          reviewNotes || "Reviewed and recommended to Finance Manager for allocation approval.",
          decider
        );
        toast.success(`Request ${request.id} recommended to Finance Manager.`);
      } else if (action === "Approve") {
        const res = await financeManagerApproveAdditionalBudget(
          request.id,
          "Approved",
          reviewNotes || "Additional budget allocation approved.",
          decider
        );
        if (res.erpnext_posting_status === "Posted") {
          toast.success(`Additional budget ${request.id} approved and posted to ERPNext!`);
        } else {
          toast.error(`Approved, but ERPNext posting failed. Status remains Pending ERPNext Posting.`);
        }
      } else if (action === "Reject") {
        await financeManagerApproveAdditionalBudget(
          request.id,
          "Rejected",
          reviewNotes || "Additional budget request rejected.",
          decider
        );
        toast.success(`Request ${request.id} rejected.`);
      } else if (action === "Return") {
        await financeManagerApproveAdditionalBudget(
          request.id,
          "Returned",
          reviewNotes || "Returned for revision.",
          decider
        );
        toast.success(`Request ${request.id} returned for revision.`);
      }
      setShowAddBudgetActionModal(null);
      setReviewNotes("");
      await Promise.all([refetchAdditional(), refetchOfficial()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRetryProposalSync = async (proposalId: string) => {
    try {
      toast.loading("Retrying ERPNext budget posting...", { id: "retry-sync" });
      await retryErpNextProposalSync(proposalId);
      toast.success("ERPNext budget successfully created and synchronized!", { id: "retry-sync" });
      await Promise.all([refetchProposals(), refetchOfficial()]);
    } catch (err) {
      toast.error(`Sync retry failed: ${err instanceof Error ? err.message : String(err)}`, { id: "retry-sync" });
    }
  };

  const handleRetryAdditionalSync = async (requestId: string) => {
    try {
      toast.loading("Retrying ERPNext allocation update...", { id: "retry-add-sync" });
      await retryErpNextAdditionalBudgetSync(requestId);
      toast.success("Allocation successfully posted to ERPNext Budget!", { id: "retry-add-sync" });
      await Promise.all([refetchAdditional(), refetchOfficial()]);
    } catch (err) {
      toast.error(`Sync retry failed: ${err instanceof Error ? err.message : String(err)}`, { id: "retry-add-sync" });
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Top Header ──────────────────────────────────────────────────────── */}
      <PageHeader
        title="Budget Command Center & Governance"
        description="Comprehensive 5-Stage Annual Budget Planning lifecycle and Operational Additional Budget Requests."
        actions={
          <div className="flex items-center gap-2">
            {/* Contextual Action Button based on stage and role */}
            {activeTab === "department" && isDepartmentUser && (
              <button
                type="button"
                onClick={() => navigate("/budget/department-requirements/new")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Submit Department Requirement
              </button>
            )}

            {activeTab === "procurement" && isProcurement && (
              <button
                type="button"
                onClick={() => navigate("/budget/procurement-requirements/new")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs font-semibold"
              >
                <Plus className="h-4 w-4" />
                Submit Procurement Requirement
              </button>
            )}

            {activeTab === "review" && isFinanceExecutive && (
              <button
                type="button"
                onClick={() => setShowConsolidateModal(true)}
                disabled={selectedDeptIds.length === 0 && selectedProcIds.length === 0}
                className="btn-primary inline-flex items-center gap-1.5 text-xs font-semibold disabled:opacity-50"
              >
                <FileCheck2 className="h-4 w-4" />
                Consolidate Selected ({selectedDeptIds.length + selectedProcIds.length})
              </button>
            )}

            {activeTab === "additional" && isProcurement && (
              <button
                type="button"
                onClick={() => navigate("/budget/additional-requests/new")}
                className="btn-primary inline-flex items-center gap-1.5 text-xs font-semibold bg-amber-600 hover:bg-amber-700"
              >
                <Zap className="h-4 w-4" />
                Raise Additional Budget Request
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                refetchDept();
                refetchProc();
                refetchProposals();
                refetchOfficial();
                refetchAdditional();
                toast.success("Data refreshed from ERPNext backend");
              }}
              className="btn-secondary inline-flex items-center gap-1.5 text-xs text-neutral-600"
              title="Refresh all budget records"
            >
              <RefreshCw className="h-4 w-4" />
              Refresh
            </button>
          </div>
        }
      />

      {/* ── Dual-Section Navigation Bar (Prompt Section 4) ──────────────────── */}
      <div className="rounded-xl border border-neutral-200 bg-white p-2.5 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Group A: 5-Stage Annual Budget Planning */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-2 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
              Annual Planning:
            </span>

            <button
              type="button"
              onClick={() => handleTabChange("department")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "department"
                  ? "bg-primary text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              1. Department Requirements ({counts.dept})
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("procurement")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "procurement"
                  ? "bg-primary text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              2. Procurement Requirements ({counts.proc})
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("review")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "review"
                  ? "bg-primary text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              3. Finance Review &amp; Consolidation ({counts.review})
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("proposals")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "proposals"
                  ? "bg-primary text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              4. Finance Manager Approval ({counts.proposals})
            </button>

            <button
              type="button"
              onClick={() => handleTabChange("official")}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                activeTab === "official"
                  ? "bg-primary text-white shadow-sm"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              }`}
            >
              5. Official ERPNext Budgets ({counts.official})
            </button>
          </div>

          {/* Divider */}
          <div className="hidden h-7 w-px bg-neutral-200 lg:block" />

          {/* Group B: Separate Operational Workflow */}
          <div className="flex items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-amber-600">
              Operational:
            </span>
            <button
              type="button"
              onClick={() => handleTabChange("additional")}
              className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition-all ${
                activeTab === "additional"
                  ? "bg-amber-600 text-white shadow-sm"
                  : "bg-amber-50 text-amber-800 hover:bg-amber-100"
              }`}
            >
              <Zap className="h-3.5 w-3.5" />
              Additional Budget Requests ({counts.additional})
            </button>
          </div>
        </div>
      </div>

      {/* ── Summary KPI Cards (Prompt Section 5) ────────────────────────────── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5">
        {summaryCards.map((card, idx) => {
          const Icon = card.icon;
          return (
            <div
              key={idx}
              className="rounded-xl border border-neutral-200/80 bg-white p-4 shadow-sm transition hover:shadow-md"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-neutral-500">{card.label}</span>
                <span className={`rounded-lg p-2 ${card.color}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <div className="mt-3 text-lg font-bold tracking-tight text-neutral-900">
                {card.value}
              </div>
            </div>
          );
        })}
      </div>

      {/* ── Stage Filter & Search Bar ────────────────────────────────────────── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-neutral-200 bg-white p-3 shadow-xs">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search by ID, Department, Category, Cost Centre..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-md border border-neutral-300 py-1.5 pl-9 pr-3 text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 text-xs text-neutral-600">
            <Filter className="h-3.5 w-3.5 text-neutral-400" />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs focus:border-primary focus:outline-none"
            >
              <option value="all">All Statuses</option>
              {activeTab === "department" || activeTab === "procurement" ? (
                <>
                  <option value="Draft">Draft</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Under Review">Under Review</option>
                  <option value="Validated for Consolidation">Validated for Consolidation</option>
                  <option value="Returned">Returned</option>
                  <option value="Rejected">Rejected</option>
                </>
              ) : activeTab === "proposals" ? (
                <>
                  <option value="Draft">Draft</option>
                  <option value="Submitted for Approval">Submitted for Approval</option>
                  <option value="Approved">Approved</option>
                  <option value="Rejected">Rejected</option>
                  <option value="Returned">Returned</option>
                </>
              ) : activeTab === "official" ? (
                <>
                  <option value="Active">Active</option>
                  <option value="Approved">Approved</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Draft">Draft</option>
                </>
              ) : (
                <>
                  <option value="Draft">Draft</option>
                  <option value="Submitted">Submitted</option>
                  <option value="Finance Review">Finance Review</option>
                  <option value="Approved">Approved</option>
                  <option value="Posted">Posted</option>
                  <option value="Returned">Returned</option>
                  <option value="Rejected">Rejected</option>
                </>
              )}
            </select>
          </div>

          {/* Fiscal Year Filter */}
          <select
            value={fiscalYearFilter}
            onChange={(e) => setFiscalYearFilter(e.target.value)}
            className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs focus:border-primary focus:outline-none"
          >
            <option value="all">All Fiscal Years</option>
            {fiscalYears.map((fy) => (
              <option key={fy} value={fy}>
                {fy}
              </option>
            ))}
          </select>

          {/* Company Filter */}
          <select
            value={companyFilter}
            onChange={(e) => setCompanyFilter(e.target.value)}
            className="rounded-md border border-neutral-300 bg-white px-2 py-1.5 text-xs focus:border-primary focus:outline-none"
          >
            <option value="all">All Companies</option>
            <option value="Netlink">Netlink</option>
          </select>
        </div>
      </div>

      {/* ── STAGE 1: DEPARTMENT REQUIREMENTS ─────────────────────────────────── */}
      {activeTab === "department" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  <th className="px-4 py-3">Requirement ID</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Cost Centre</th>
                  <th className="px-4 py-3">Fiscal Year</th>
                  <th className="px-4 py-3 text-right">Requested Budget</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submitted By</th>
                  <th className="px-4 py-3">Submission Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {isDeptLoading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      <span className="mt-2 block">Loading department requirements...</span>
                    </td>
                  </tr>
                ) : filteredDept.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-500">
                      <EmptyState
                        title="No Department Requirements Found"
                        description="No requirements match the selected filters. Department users can submit new annual requirements."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredDept.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/60 transition">
                      <td className="px-4 py-3 font-semibold text-primary">{row.id}</td>
                      <td className="px-4 py-3 font-medium text-neutral-900">{row.department}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.cost_center || "—"}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.fiscal_year}</td>
                      <td className="px-4 py-3 text-right font-semibold text-neutral-900">
                        {formatCurrency(row.estimated_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{row.submitted_by}</td>
                      <td className="px-4 py-3 text-neutral-600">{formatDate(row.submission_date)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setViewDetailTarget({
                                title: `Department Requirement: ${row.id}`,
                                item: row,
                                type: "dept",
                              })
                            }
                            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                            title="View full requirement details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {(row.status === "Draft" || row.status === "Returned") && isDepartmentUser && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/budget/department-requirements/edit/${encodeURIComponent(row.id)}`)
                              }
                              className="rounded p-1 text-blue-600 hover:bg-blue-50"
                              title="Edit draft requirement"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}

                          {isFinanceExecutive && (row.status === "Submitted" || row.status === "Under Review") && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTargetReq({ type: "dept", item: row });
                                setReviewNotes("");
                              }}
                              className="rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              Review &amp; Validate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── STAGE 2: PROCUREMENT REQUIREMENTS ────────────────────────────────── */}
      {activeTab === "procurement" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  <th className="px-4 py-3">Requirement ID</th>
                  <th className="px-4 py-3">Procurement Category</th>
                  <th className="px-4 py-3">Cost Centre</th>
                  <th className="px-4 py-3">Fiscal Year</th>
                  <th className="px-4 py-3 text-right">Requested Budget</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Submitted By</th>
                  <th className="px-4 py-3">Submission Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {isProcLoading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      <span className="mt-2 block">Loading procurement requirements...</span>
                    </td>
                  </tr>
                ) : filteredProc.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-500">
                      <EmptyState
                        title="No Procurement Requirements Found"
                        description="Procurement Manager submits annual purchasing requirements for strategic sourcing."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredProc.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/60 transition">
                      <td className="px-4 py-3 font-semibold text-primary">{row.id}</td>
                      <td className="px-4 py-3 font-medium text-neutral-900">{row.procurement_category}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.cost_center || "—"}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.fiscal_year}</td>
                      <td className="px-4 py-3 text-right font-semibold text-neutral-900">
                        {formatCurrency(row.estimated_spend)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{row.submitted_by}</td>
                      <td className="px-4 py-3 text-neutral-600">{formatDate(row.submission_date)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setViewDetailTarget({
                                title: `Procurement Requirement: ${row.id}`,
                                item: row,
                                type: "proc",
                              })
                            }
                            className="rounded p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                            title="View full requirement details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {(row.status === "Draft" || row.status === "Returned") && isProcurement && (
                            <button
                              type="button"
                              onClick={() =>
                                navigate(`/budget/procurement-requirements/edit/${encodeURIComponent(row.id)}`)
                              }
                              className="rounded p-1 text-blue-600 hover:bg-blue-50"
                              title="Edit draft requirement"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}

                          {isFinanceExecutive && (row.status === "Submitted" || row.status === "Under Review") && (
                            <button
                              type="button"
                              onClick={() => {
                                setReviewTargetReq({ type: "proc", item: row });
                                setReviewNotes("");
                              }}
                              className="rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                            >
                              Review &amp; Validate
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── STAGE 3: FINANCE EXECUTIVE REVIEW & CONSOLIDATION ────────────────── */}
      {activeTab === "review" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg bg-blue-50/70 p-3.5 text-xs text-blue-900 border border-blue-200">
            <div className="flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-blue-600" />
              <span>
                <strong>Finance Executive Consolidation Hub:</strong> Review incoming requirements, validate justifications, check for duplicate requests, and consolidate into an official Budget Proposal for Finance Manager approval.
              </span>
            </div>
            <div className="flex items-center gap-1 font-semibold text-blue-800">
              Selected: {selectedDeptIds.length} Dept + {selectedProcIds.length} Proc
            </div>
          </div>

          {/* Sub-tabs for Review */}
          <div className="flex items-center gap-2 border-b border-neutral-200 pb-2">
            <button
              type="button"
              onClick={() => setReviewSubTab("all")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                reviewSubTab === "all" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              All Requirements ({filteredReviewDept.length + filteredReviewProc.length})
            </button>
            <button
              type="button"
              onClick={() => setReviewSubTab("dept")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                reviewSubTab === "dept" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              Department Submissions ({filteredReviewDept.length})
            </button>
            <button
              type="button"
              onClick={() => setReviewSubTab("proc")}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                reviewSubTab === "proc" ? "bg-neutral-900 text-white" : "text-neutral-600 hover:bg-neutral-100"
              }`}
            >
              Procurement Submissions ({filteredReviewProc.length})
            </button>
          </div>

          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  {isFinanceExecutive && <th className="w-8 px-4 py-3">Select</th>}
                  <th className="px-4 py-3">Source &amp; ID</th>
                  <th className="px-4 py-3">Category / Department</th>
                  <th className="px-4 py-3">Cost Centre</th>
                  <th className="px-4 py-3 text-right">Requested Budget</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Justification</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {/* Department rows */}
                {(reviewSubTab === "all" || reviewSubTab === "dept") &&
                  filteredReviewDept.map((row) => {
                    const isSelected = selectedDeptIds.includes(row.id);
                    return (
                      <tr key={row.id} className={isSelected ? "bg-blue-50/40" : "hover:bg-neutral-50/60"}>
                        {isFinanceExecutive && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedDeptIds([...selectedDeptIds, row.id]);
                                else setSelectedDeptIds(selectedDeptIds.filter((id) => id !== row.id));
                              }}
                              className="rounded border-neutral-300 text-primary focus:ring-primary"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <span className="font-semibold text-primary">{row.id}</span>
                          <span className="ml-1.5 rounded bg-neutral-100 px-1.5 py-0.5 text-[10px] text-neutral-600">
                            Dept
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-neutral-900">{row.department}</td>
                        <td className="px-4 py-3 text-neutral-600">{row.cost_center || "—"}</td>
                        <td className="px-4 py-3 text-right font-semibold text-neutral-900">
                          {formatCurrency(row.estimated_amount)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-neutral-600 max-w-xs truncate" title={row.business_justification}>
                          {row.business_justification || row.requirement_description}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setViewDetailTarget({
                                  title: `Department Requirement: ${row.id}`,
                                  item: row,
                                  type: "dept",
                                })
                              }
                              className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {isFinanceExecutive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewTargetReq({ type: "dept", item: row });
                                  setReviewNotes(row.reviewer_comments || "");
                                }}
                                className="rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                Review
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                {/* Procurement rows */}
                {(reviewSubTab === "all" || reviewSubTab === "proc") &&
                  filteredReviewProc.map((row) => {
                    const isSelected = selectedProcIds.includes(row.id);
                    return (
                      <tr key={row.id} className={isSelected ? "bg-blue-50/40" : "hover:bg-neutral-50/60"}>
                        {isFinanceExecutive && (
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={(e) => {
                                if (e.target.checked) setSelectedProcIds([...selectedProcIds, row.id]);
                                else setSelectedProcIds(selectedProcIds.filter((id) => id !== row.id));
                              }}
                              className="rounded border-neutral-300 text-primary focus:ring-primary"
                            />
                          </td>
                        )}
                        <td className="px-4 py-3">
                          <span className="font-semibold text-primary">{row.id}</span>
                          <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                            Proc
                          </span>
                        </td>
                        <td className="px-4 py-3 font-medium text-neutral-900">{row.procurement_category}</td>
                        <td className="px-4 py-3 text-neutral-600">{row.cost_center || "—"}</td>
                        <td className="px-4 py-3 text-right font-semibold text-neutral-900">
                          {formatCurrency(row.estimated_spend)}
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                            }`}
                          >
                            {row.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-neutral-600 max-w-xs truncate" title={row.justification}>
                          {row.justification || row.planned_purchasing_requirements}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                setViewDetailTarget({
                                  title: `Procurement Requirement: ${row.id}`,
                                  item: row,
                                  type: "proc",
                                })
                              }
                              className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
                            >
                              <Eye className="h-4 w-4" />
                            </button>
                            {isFinanceExecutive && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReviewTargetReq({ type: "proc", item: row });
                                  setReviewNotes(row.reviewer_comments || "");
                                }}
                                className="rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100"
                              >
                                Review
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── STAGE 4: FINANCE MANAGER APPROVAL ────────────────────────────────── */}
      {activeTab === "proposals" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  <th className="px-4 py-3">Budget Proposal ID</th>
                  <th className="px-4 py-3">Fiscal Year</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Cost Centre &amp; Account</th>
                  <th className="px-4 py-3 text-right">Requested Amount</th>
                  <th className="px-4 py-3 text-right">Recommended Amount</th>
                  <th className="px-4 py-3">Approval Status</th>
                  <th className="px-4 py-3">Prepared By</th>
                  <th className="px-4 py-3">Submitted Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {isProposalsLoading ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-neutral-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      <span className="mt-2 block">Loading budget proposals...</span>
                    </td>
                  </tr>
                ) : filteredProposals.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-8 text-center text-neutral-500">
                      <EmptyState
                        title="No Budget Proposals Awaiting Approval"
                        description="Proposals consolidated by Finance Executive in Stage 3 will appear here for final Finance Manager approval."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredProposals.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/60 transition">
                      <td className="px-4 py-3 font-semibold text-primary">{row.id}</td>
                      <td className="px-4 py-3 text-neutral-700">{row.fiscal_year}</td>
                      <td className="px-4 py-3 text-neutral-700">{row.company}</td>
                      <td className="px-4 py-3 text-neutral-600">
                        <div className="font-medium text-neutral-900">{row.cost_center}</div>
                        <div className="text-[11px] text-neutral-500 truncate max-w-xs">{row.budget_account}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-medium text-neutral-700">
                        {formatCurrency(row.total_requested_amount)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-neutral-900">
                        {formatCurrency(row.total_recommended_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-1">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                              STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                            }`}
                          >
                            {row.status}
                          </span>
                          {row.erpnext_posting_status === "Failed" && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-semibold text-rose-700">
                              <AlertCircle className="h-3 w-3" /> Sync Failed
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">{row.prepared_by}</td>
                      <td className="px-4 py-3 text-neutral-600">{formatDate(row.submission_date)}</td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setViewDetailTarget({
                                title: `Budget Proposal: ${row.id}`,
                                item: row,
                                type: "proposal",
                              })
                            }
                            className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
                            title="View proposal details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {row.erpnext_posting_status === "Failed" && (
                            <button
                              type="button"
                              onClick={() => handleRetryProposalSync(row.id)}
                              className="rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              title="Retry posting to ERPNext"
                            >
                              Retry Sync
                            </button>
                          )}

                          {isFinanceManager && row.status === "Submitted for Approval" && (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowProposalActionModal({ proposal: row, action: "Approved" });
                                  setReviewNotes("");
                                }}
                                className="rounded bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowProposalActionModal({ proposal: row, action: "Returned" });
                                  setReviewNotes("");
                                }}
                                className="rounded bg-orange-50 px-2 py-1 text-[11px] font-semibold text-orange-700 hover:bg-orange-100"
                              >
                                Return
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowProposalActionModal({ proposal: row, action: "Rejected" });
                                  setReviewNotes("");
                                }}
                                className="rounded bg-rose-50 px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                Reject
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── STAGE 5: OFFICIAL ERPNEXT BUDGETS ─────────────────────────────────── */}
      {activeTab === "official" && (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  <th className="px-4 py-3">ERPNext Budget ID</th>
                  <th className="px-4 py-3">Company</th>
                  <th className="px-4 py-3">Fiscal Year</th>
                  <th className="px-4 py-3">Cost Centre</th>
                  <th className="px-4 py-3 text-right">Approved Amount</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Synchronization Status</th>
                  <th className="px-4 py-3">Created Date</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {isOfficialLoading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      <span className="mt-2 block">Loading official ERPNext budgets...</span>
                    </td>
                  </tr>
                ) : filteredOfficial.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-neutral-500">
                      <EmptyState
                        title="No Official ERPNext Budgets Found"
                        description="Official budgets created and approved through the enterprise governance workflow will appear here."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredOfficial.map((row) => (
                    <tr key={row.name} className="hover:bg-neutral-50/60 transition">
                      <td className="px-4 py-3 font-semibold text-primary">{row.name}</td>
                      <td className="px-4 py-3 font-medium text-neutral-900">{row.company || "Netlink"}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.fiscal_year}</td>
                      <td className="px-4 py-3 text-neutral-600">{row.cost_center || "—"}</td>
                      <td className="px-4 py-3 text-right font-bold text-neutral-900">
                        {formatCurrency(row.budget_amount)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                            STATUS_BADGES[row.status] || "bg-emerald-50 text-emerald-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          <Check className="h-3 w-3" /> Synced to ERPNext
                        </span>
                      </td>
                      <td className="px-4 py-3 text-neutral-600">
                        {row.creation ? formatDate(row.creation) : "2026-04-01"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setViewDetailTarget({
                                title: `Official Budget: ${row.name}`,
                                item: row,
                                type: "official",
                              })
                            }
                            className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
                            title="View details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(`/budget/detail/${encodeURIComponent(row.name)}`)}
                            className="rounded p-1 text-primary hover:bg-neutral-100"
                            title="Open full budget workspace"
                          >
                            <ExternalLink className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── OPERATIONAL SECTION: ADDITIONAL BUDGET REQUESTS (Prompt Section 3) ── */}
      {activeTab === "additional" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between rounded-lg bg-amber-50/80 p-3.5 text-xs text-amber-900 border border-amber-200">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-amber-600" />
              <span>
                <strong>Operational Sourcing Shortfall Workflow:</strong> Triggered only when pre-sourcing budget availability check detects a shortfall (<code>Available = Approved − Actual Spend − Open Commitments</code>).
              </span>
            </div>
            <span className="text-[11px] font-semibold text-amber-800">
              Rule: Pending/Rejected requests never increase available budget.
            </span>
          </div>

          <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-neutral-200 bg-neutral-50/80 font-semibold text-neutral-700">
                <tr>
                  <th className="px-3 py-3">Request ID</th>
                  <th className="px-3 py-3">Procurement Manager</th>
                  <th className="px-3 py-3">Category</th>
                  <th className="px-3 py-3">Fiscal Year</th>
                  <th className="px-3 py-3 text-right">Approved</th>
                  <th className="px-3 py-3 text-right">Actual Spend</th>
                  <th className="px-3 py-3 text-right">Open Commit.</th>
                  <th className="px-3 py-3 text-right">Available</th>
                  <th className="px-3 py-3 text-right">New Req.</th>
                  <th className="px-3 py-3 text-right font-bold text-amber-700">Shortfall</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-3 py-3">Submitted</th>
                  <th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 text-neutral-800">
                {isAdditionalLoading ? (
                  <tr>
                    <td colSpan={13} className="py-8 text-center text-neutral-400">
                      <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                      <span className="mt-2 block">Loading additional budget requests...</span>
                    </td>
                  </tr>
                ) : filteredAdditional.length === 0 ? (
                  <tr>
                    <td colSpan={13} className="py-8 text-center text-neutral-500">
                      <EmptyState
                        title="No Additional Budget Requests"
                        description="Procurement Manager raises an Additional Budget Request only when available budget is insufficient for sourcing."
                      />
                    </td>
                  </tr>
                ) : (
                  filteredAdditional.map((row) => (
                    <tr key={row.id} className="hover:bg-neutral-50/60 transition">
                      <td className="px-3 py-3 font-semibold text-primary">{row.id}</td>
                      <td className="px-3 py-3 text-neutral-700 truncate max-w-[120px]" title={row.requested_by}>
                        {row.requested_by.split("@")[0]}
                      </td>
                      <td className="px-3 py-3 font-medium text-neutral-900">{row.procurement_category || "General"}</td>
                      <td className="px-3 py-3 text-neutral-600">{row.fiscal_year}</td>
                      <td className="px-3 py-3 text-right text-neutral-600">{formatCurrency(row.original_approved_budget)}</td>
                      <td className="px-3 py-3 text-right text-neutral-600">{formatCurrency(row.actual_spend)}</td>
                      <td className="px-3 py-3 text-right text-neutral-600">{formatCurrency(row.open_commitments)}</td>
                      <td className="px-3 py-3 text-right font-semibold text-emerald-700">
                        {formatCurrency(row.available_balance)}
                      </td>
                      <td className="px-3 py-3 text-right text-neutral-700">{formatCurrency(row.new_requirement_amount)}</td>
                      <td className="px-3 py-3 text-right font-bold text-amber-700">
                        {formatCurrency(row.calculated_shortfall || row.requested_additional_amount)}
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            STATUS_BADGES[row.status] || "bg-neutral-100 text-neutral-700"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-neutral-600">{formatDate(row.created_at)}</td>
                      <td className="px-3 py-3 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setViewDetailTarget({
                                title: `Additional Budget Request: ${row.id}`,
                                item: row,
                                type: "additional",
                              })
                            }
                            className="rounded p-1 text-neutral-500 hover:bg-neutral-100"
                          >
                            <Eye className="h-4 w-4" />
                          </button>

                          {row.status === "Pending ERPNext Posting" && (
                            <button
                              type="button"
                              onClick={() => handleRetryAdditionalSync(row.id)}
                              className="rounded bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                            >
                              Retry Sync
                            </button>
                          )}

                          {isFinanceExecutive && (row.status === "Submitted" || row.status === "Pending Finance Executive Review") && (
                            <button
                              type="button"
                              onClick={() => {
                                setShowAddBudgetActionModal({ request: row, action: "Review" });
                                setReviewNotes("");
                              }}
                              className="rounded bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100"
                            >
                              Review &amp; Forward
                            </button>
                          )}

                          {isFinanceManager &&
                            (row.status === "Finance Review" ||
                              row.status === "Pending Finance Manager Approval" ||
                              row.status === "Submitted") && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAddBudgetActionModal({ request: row, action: "Approve" });
                                    setReviewNotes("");
                                  }}
                                  className="rounded bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700 hover:bg-emerald-100"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAddBudgetActionModal({ request: row, action: "Return" });
                                    setReviewNotes("");
                                  }}
                                  className="rounded bg-orange-50 px-2 py-1 text-[10px] font-semibold text-orange-700 hover:bg-orange-100"
                                >
                                  Return
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowAddBudgetActionModal({ request: row, action: "Reject" });
                                    setReviewNotes("");
                                  }}
                                  className="rounded bg-rose-50 px-2 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}



      {/* ── MODAL: Finance Executive Review Requirement ──────────────────────── */}
      {reviewTargetReq && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-neutral-900">
              Review {reviewTargetReq.type === "dept" ? "Department" : "Procurement"} Requirement:{" "}
              {reviewTargetReq.item.id}
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              Verify requested amount, cost center, and justification. Validated requirements become eligible for consolidation into the official budget proposal.
            </p>

            <div className="mt-4 rounded-lg bg-neutral-50 p-3 text-xs space-y-1.5 text-neutral-700">
              <div>
                <strong>Amount:</strong>{" "}
                {formatCurrency(
                  reviewTargetReq.type === "dept"
                    ? (reviewTargetReq.item as DepartmentBudgetRequirement).estimated_amount
                    : (reviewTargetReq.item as ProcurementBudgetRequirement).estimated_spend
                )}
              </div>
              <div>
                <strong>Cost Centre:</strong> {reviewTargetReq.item.cost_center || "—"}
              </div>
              <div>
                <strong>Justification:</strong>{" "}
                {reviewTargetReq.type === "dept"
                  ? (reviewTargetReq.item as DepartmentBudgetRequirement).business_justification
                  : (reviewTargetReq.item as ProcurementBudgetRequirement).justification}
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-neutral-700">
                Review Notes &amp; Observations
              </label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Enter review comments or instructions..."
                rows={3}
                className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setReviewTargetReq(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleReviewDecision("Returned")}
                className="rounded-md bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
              >
                Return for Clarification
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleReviewDecision("Rejected")}
                className="rounded-md bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
              >
                Reject
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => handleReviewDecision("Validated for Consolidation")}
                className="btn-primary text-xs"
              >
                {isSubmitting ? "Validating..." : "Validate for Consolidation"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Finance Executive Consolidation Modal ─────────────────────── */}
      {showConsolidateModal && (
        <ConsolidationModal
          selectedDeptIds={selectedDeptIds}
          selectedProcIds={selectedProcIds}
          deptReqs={deptReqs}
          procReqs={procReqs}
          fiscalYears={fiscalYears}
          onClose={() => setShowConsolidateModal(false)}
          onSubmit={handleConsolidateSubmit}
          isSubmitting={isSubmitting}
        />
      )}

      {/* ── MODAL: Finance Manager Proposal Approval Action Modal ─────────────── */}
      {showProposalActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-neutral-900">
              Finance Manager Decision: {showProposalActionModal.action} Proposal{" "}
              {showProposalActionModal.proposal.id}
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              {showProposalActionModal.action === "Approved"
                ? "Approving this proposal will submit and create the official ERPNext Budget DocType in the backend."
                : `Proposal will be marked as ${showProposalActionModal.action}.`}
            </p>

            <div className="mt-4 rounded-lg bg-neutral-50 p-3 text-xs space-y-1.5">
              <div>
                <strong>Recommended Allocation:</strong>{" "}
                {formatCurrency(showProposalActionModal.proposal.total_recommended_amount)}
              </div>
              <div>
                <strong>Company &amp; Cost Centre:</strong> {showProposalActionModal.proposal.company} —{" "}
                {showProposalActionModal.proposal.cost_center}
              </div>
              <div>
                <strong>Budget Account:</strong> {showProposalActionModal.proposal.budget_account}
              </div>
            </div>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-neutral-700">Approval Comments</label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Enter formal decision notes..."
                rows={3}
                className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowProposalActionModal(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleProposalApprovalDecision}
                className={`btn-primary text-xs ${
                  showProposalActionModal.action === "Approved"
                    ? "bg-emerald-600 hover:bg-emerald-700"
                    : showProposalActionModal.action === "Rejected"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-orange-600 hover:bg-orange-700"
                }`}
              >
                {isSubmitting ? "Processing..." : `Confirm ${showProposalActionModal.action}`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL: Additional Budget Request Action Modal ─────────────────────── */}
      {showAddBudgetActionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-neutral-900">
              {showAddBudgetActionModal.action} Additional Budget Request:{" "}
              {showAddBudgetActionModal.request.id}
            </h3>
            <p className="mt-1 text-xs text-neutral-500">
              Shortfall of{" "}
              <strong>
                {formatCurrency(showAddBudgetActionModal.request.requested_additional_amount)}
              </strong>{" "}
              requested for {showAddBudgetActionModal.request.related_reference || "procurement sourcing"}.
            </p>

            <div className="mt-4">
              <label className="block text-xs font-semibold text-neutral-700">Decision Notes</label>
              <textarea
                value={reviewNotes}
                onChange={(e) => setReviewNotes(e.target.value)}
                placeholder="Enter review or decision notes..."
                rows={3}
                className="mt-1 w-full rounded-md border border-neutral-300 p-2 text-xs focus:border-primary focus:outline-none"
              />
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAddBudgetActionModal(null)}
                className="btn-secondary text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleAdditionalApprovalDecision}
                className="btn-primary text-xs"
              >
                {isSubmitting ? "Submitting..." : `Confirm ${showAddBudgetActionModal.action}`}
              </button>
            </div>
          </div>
        </div>
      )}



      {/* ── MODAL: Generic View Detail ───────────────────────────────────────── */}
      {viewDetailTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-neutral-200 pb-3">
              <h3 className="text-base font-bold text-neutral-900">{viewDetailTarget.title}</h3>
              <button
                type="button"
                onClick={() => setViewDetailTarget(null)}
                className="rounded p-1 text-neutral-400 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-neutral-50 p-3">
                {Object.entries(viewDetailTarget.item).map(([k, v]) => {
                  if (typeof v === "object" || k === "decision_history" || k === "approval_history") return null;
                  return (
                    <div key={k}>
                      <span className="font-semibold text-neutral-500 uppercase text-[10px] tracking-wider block">
                        {k.replace(/_/g, " ")}
                      </span>
                      <span className="text-neutral-900 font-medium">
                        {typeof v === "number" && (k.includes("amount") || k.includes("budget") || k.includes("spend"))
                          ? formatCurrency(v)
                          : String(v ?? "—")}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Decision / Approval History */}
              {(viewDetailTarget.item.decision_history || viewDetailTarget.item.approval_history) && (
                <div className="mt-4">
                  <h4 className="font-bold text-neutral-900 mb-2">Audit &amp; Decision History</h4>
                  <div className="space-y-2 border-l-2 border-primary-200 pl-3">
                    {(viewDetailTarget.item.decision_history || viewDetailTarget.item.approval_history).map(
                      (h: any, i: number) => (
                        <div key={i} className="text-xs">
                          <div className="font-semibold text-neutral-800">
                            {h.action} — <span className="text-neutral-500 font-normal">{h.user} ({h.role})</span>
                          </div>
                          <div className="text-[11px] text-neutral-400">{h.date}</div>
                          {h.notes && <div className="mt-0.5 text-neutral-600 italic">"{h.notes}"</div>}
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setViewDetailTarget(null)}
                className="btn-secondary text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-Modals
// ─────────────────────────────────────────────────────────────────────────────

function ConsolidationModal({
  selectedDeptIds,
  selectedProcIds,
  deptReqs,
  procReqs,
  fiscalYears,
  onClose,
  onSubmit,
  isSubmitting,
}: {
  selectedDeptIds: string[];
  selectedProcIds: string[];
  deptReqs: DepartmentBudgetRequirement[];
  procReqs: ProcurementBudgetRequirement[];
  fiscalYears: string[];
  onClose: () => void;
  onSubmit: (params: {
    recommendedAmount: number;
    company: string;
    fiscalYear: string;
    costCenter: string;
    account: string;
    remarks: string;
  }) => Promise<void>;
  isSubmitting: boolean;
}) {
  const selectedDept = deptReqs.filter((r) => selectedDeptIds.includes(r.id));
  const selectedProc = procReqs.filter((r) => selectedProcIds.includes(r.id));

  const totalRequested =
    selectedDept.reduce((s, r) => s + r.estimated_amount, 0) +
    selectedProc.reduce((s, r) => s + r.estimated_spend, 0);

  const [recommendedAmount, setRecommendedAmount] = useState(totalRequested);
  const [company, setCompany] = useState("Netlink");
  const [fiscalYear, setFiscalYear] = useState("2026-2027");
  const [costCenter, setCostCenter] = useState("Main - N");
  const [account, setAccount] = useState("5111 - Direct Production Materials - N");
  const [remarks, setRemarks] = useState("");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-xl rounded-xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
        <h3 className="text-base font-bold text-neutral-900">
          Consolidate into Official Budget Proposal (Stage 3 &rarr; Stage 4)
        </h3>
        <p className="mt-1 text-xs text-neutral-500">
          Consolidate validated department and procurement submissions into a unified annual corporate budget proposal for final Finance Manager approval.
        </p>

        {/* Selected Requirements Summary */}
        <div className="mt-4 rounded-lg bg-neutral-50 p-3 text-xs space-y-2">
          <div className="font-semibold text-neutral-800">
            Selected Requirements ({selectedDept.length + selectedProc.length}):
          </div>
          <div className="max-h-32 overflow-y-auto space-y-1">
            {selectedDept.map((d) => (
              <div key={d.id} className="flex justify-between text-neutral-600">
                <span>{d.id} ({d.department})</span>
                <span className="font-medium text-neutral-900">{formatCurrency(d.estimated_amount)}</span>
              </div>
            ))}
            {selectedProc.map((p) => (
              <div key={p.id} className="flex justify-between text-neutral-600">
                <span>{p.id} ({p.procurement_category})</span>
                <span className="font-medium text-neutral-900">{formatCurrency(p.estimated_spend)}</span>
              </div>
            ))}
          </div>
          <div className="border-t border-neutral-200 pt-2 flex justify-between font-bold text-neutral-900">
            <span>Total Requested Amount:</span>
            <span>{formatCurrency(totalRequested)}</span>
          </div>
        </div>

        <div className="mt-4 space-y-3 text-xs">
          <div>
            <label className="font-semibold text-neutral-700">Total Recommended Amount (₹) *</label>
            <input
              type="number"
              value={recommendedAmount || ""}
              onChange={(e) => setRecommendedAmount(Number(e.target.value))}
              className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs font-bold text-primary focus:border-primary focus:outline-none"
            />
            <span className="text-[11px] text-neutral-400">
              Finance Executive can adjust requested amount according to corporate financial targets.
            </span>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-neutral-700">Company *</label>
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-neutral-700">Fiscal Year *</label>
              <select
                value={fiscalYear}
                onChange={(e) => setFiscalYear(e.target.value)}
                className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs"
              >
                {fiscalYears.map((fy) => (
                  <option key={fy} value={fy}>
                    {fy}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-semibold text-neutral-700">Cost Centre *</label>
              <input
                type="text"
                value={costCenter}
                onChange={(e) => setCostCenter(e.target.value)}
                className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs"
              />
            </div>
            <div>
              <label className="font-semibold text-neutral-700">Budget Account Head *</label>
              <input
                type="text"
                value={account}
                onChange={(e) => setAccount(e.target.value)}
                className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs"
              />
            </div>
          </div>

          <div>
            <label className="font-semibold text-neutral-700">Consolidation Remarks</label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Executive notes regarding inflation hedging, volume targets, or capital priorities..."
              className="mt-1 w-full rounded border border-neutral-300 p-2 text-xs focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-secondary text-xs">
            Cancel
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() =>
              onSubmit({
                recommendedAmount,
                company,
                fiscalYear,
                costCenter,
                account,
                remarks,
              })
            }
            className="btn-primary text-xs"
          >
            {isSubmitting ? "Creating Proposal..." : "Prepare & Submit Proposal"}
          </button>
        </div>
      </div>
    </div>
  );
}


