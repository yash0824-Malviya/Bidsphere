import { useMemo, useState } from "react";
<<<<<<< HEAD
import { Link, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  Bot,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileCheck,
  FileText,
  Filter,
  Layers,
  LayoutDashboard,
  PenTool,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";
import PageHeader from "../../components/PageHeader";
import ClmAlerts from "../../components/contracts/ClmAlerts";
import {
  clmError,
  clmViewerKey,
  clmRecordRoute,
  clmStatus,
  clmTitle,
  getClmList,
  getClmMetadata,
  type ClmRecord,
} from "../../api/clm";
import {
  rfqClmRequestValue,
  rfqClmRequestWorkflowView,
  rfqClmWorkflowView,
} from "../../utils/rfqClmWorkflow";
=======
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Plus, RefreshCw, Settings2 } from "lucide-react";
import PageHeader from "../../components/PageHeader";
import ClmAlerts from "../../components/contracts/ClmAlerts";
import { CLM_BUTTON, CLM_INPUT, CLM_PRIMARY } from "../../components/contracts/ClmFields";
import { clmError, clmViewerKey, clmRecordRoute, clmStatus, clmTitle, getClmList, getClmMetadata, type ClmRecord } from "../../api/clm";
import { rfqClmRequestValue, rfqClmRequestWorkflowView, rfqClmWorkflowView } from "../../utils/rfqClmWorkflow";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

export function contractKpis(records: ClmRecord[], now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  const due = (row: ClmRecord) => {
<<<<<<< HEAD
    const end = String(row.end_date || "");
    const days = Number(row.custom_renewal_notice_days || 0);
    return Boolean(
      end &&
      end >= today &&
      Number.isFinite(days) &&
      (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 <= days
    );
  };
  return [
    ["Total contracts", records.length],
    [
      "Draft",
      records.filter((row) => {
        const workflow = rfqClmWorkflowView(row);
        return workflow ? workflow.phase === "draft" : clmStatus(row) === "Draft";
      }).length,
    ],
    [
      "Pending review / approval",
      records.filter((row) => {
        const workflow = rfqClmWorkflowView(row);
        return workflow
          ? ["legal_review", "finance_review"].includes(workflow.phase)
          : ["Under Review", "Pending Approval", "Pending Legal", "Pending Finance", "Pending Legal Review", "Pending Finance Review"].includes(clmStatus(row));
      }).length,
    ],
    [
      "Pending signatures",
      records.filter((row) => {
        const workflow = rfqClmWorkflowView(row);
        return workflow ? workflow.phase === "signature" : clmStatus(row) === "Pending Signature";
      }).length,
    ],
    ["Active", records.filter((row) => clmStatus(row) === "Active").length],
    ["Renewal notice due", records.filter((row) => clmStatus(row) === "Active" && due(row)).length],
    ["High / critical risk", records.filter((row) => ["High", "Critical"].includes(String(row.custom_risk_level))).length],
    ["Completed", records.filter((row) => rfqClmWorkflowView(row)?.phase === "completed").length],
  ] as const;
}

export default function ContractsPage({
  doctype = "Contract",
  supplier = false,
  initialTab,
}: {
  doctype?: string;
  supplier?: boolean;
  initialTab?: "dashboard" | "repository";
}) {
  const [searchParams] = useSearchParams();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [supplierFilter, setSupplierFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  const tabParam = searchParams.get("tab");
  const isDashboard =
    !supplier &&
    doctype === "Contract" &&
    (tabParam === "dashboard" || (initialTab === "dashboard" && tabParam !== "repository"));

  const query = useQuery({
    queryKey: ["clm", "list", doctype, supplier, clmViewerKey()],
    queryFn: () => getClmList(doctype),
    staleTime: 20_000,
    refetchInterval: 30_000,
  });

  const metadata = useQuery({
    queryKey: ["clm", "metadata", clmViewerKey()],
    queryFn: getClmMetadata,
    enabled: !supplier,
    staleTime: 60_000,
  });

  const records = query.data?.records || [];
  const allowed =
    query.data?.allowedCreate ||
    query.data?.allowed_create ||
    metadata.data?.allowedCreate ||
    metadata.data?.allowed_create ||
    [];

  const requests = doctype === "Contract Request";
  const showWorkflow = !supplier;
  const workflowFor = (row: ClmRecord) =>
    requests ? rfqClmRequestWorkflowView(row) : rfqClmWorkflowView(row);
  const displayStatus = (row: ClmRecord) =>
    showWorkflow ? workflowFor(row)?.status || clmStatus(row) : clmStatus(row);

  const today = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const due = (row: ClmRecord) => {
    const end = String(row.end_date || "");
    const days = Number(row.custom_renewal_notice_days || 0);
    return Boolean(
      end &&
      end >= today &&
      Number.isFinite(days) &&
      (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 <= days
    );
  };

  const filtered = useMemo(() => {
    return records.filter((row) => {
      const workflow = showWorkflow ? workflowFor(row) : undefined;
      const currentStat = workflow?.status || clmStatus(row);
      const matchesStatus = !status || currentStat === status;

      const rowSupplier = String(row.custom_supplier || row.supplier || row.party_name || "");
      const matchesSupplier = !supplierFilter || rowSupplier === supplierFilter;

      const rowType = String(row.custom_contract_type || row.contract_type || "");
      const matchesType = !typeFilter || rowType === typeFilter;

      const queryStr = `${row.name} ${clmTitle(row)} ${rowSupplier} ${showWorkflow ? String(row.custom_rfq || "") : ""
        } ${workflow?.award || ""} ${workflow?.stage || ""} ${workflow?.owner || ""
        } ${String(row.custom_project || "")} ${String(row.custom_part_numbers || "")} ${String(
          row.custom_item || ""
        )}`.toLowerCase();

      return matchesStatus && matchesSupplier && matchesType && queryStr.includes(search.toLowerCase());
    });
  }, [records, search, status, supplierFilter, typeFilter, showWorkflow, requests]);

  // KPI Calculations
  const totalContractsCount = records.length;
  const activeCount = records.filter((row) => clmStatus(row) === "Active").length;
  const draftCount = records.filter((row) => {
    const workflow = rfqClmWorkflowView(row);
    return workflow ? workflow.phase === "draft" : clmStatus(row) === "Draft";
  }).length;
  const pendingLegalCount = records.filter((row) => {
    const workflow = rfqClmWorkflowView(row);
    return workflow
      ? workflow.phase === "legal_review"
      : ["Under Review", "Pending Legal", "Pending Legal Review"].includes(clmStatus(row));
  }).length;
  const pendingReviewCount = records.filter((row) => {
    const workflow = rfqClmWorkflowView(row);
    return workflow
      ? ["legal_review", "finance_review"].includes(workflow.phase)
      : ["Under Review", "Pending Approval", "Pending Legal", "Pending Finance", "Pending Legal Review", "Pending Finance Review"].includes(clmStatus(row));
  }).length;
  const pendingSignaturesCount = records.filter((row) => {
    const workflow = rfqClmWorkflowView(row);
    return workflow ? workflow.phase === "signature" : clmStatus(row) === "Pending Signature";
  }).length;
  const pendingFinanceCount = records.filter((row) => {
    const workflow = rfqClmWorkflowView(row);
    return workflow
      ? workflow.phase === "finance_review"
      : ["Pending Finance", "Pending Finance Review"].includes(clmStatus(row));
  }).length;

  const expiringCount = records.filter((row) => {
    const end = String(row.end_date || "");
    if (!end || end < today) return false;
    const diffDays = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000;
    return diffDays <= 90;
  }).length;

  const expiredCount = records.filter((row) => {
    const end = String(row.end_date || "");
    return clmStatus(row) === "Expired" || (Boolean(end) && end < today && clmStatus(row) !== "Active");
  }).length;

  const renewalDueCount = records.filter((row) => clmStatus(row) === "Active" && due(row)).length;
  const amendmentCount = records.filter((row) =>
    ["Amendment", "Under Amendment"].some((term) =>
      `${row.custom_contract_status || ""} ${row.status || ""}`.includes(term)
    )
  ).length;

  const highRiskCount = records.filter((row) =>
    ["High", "Critical"].includes(String(row.custom_risk_level))
  ).length;
  const overdueObligationsCount = query.data?.kpis?.overdueObligations ?? 0;
  const slaBreachesCount = query.data?.kpis?.slaBreaches ?? 0;

  // Primary KPI definition (Row 1)
  const primaryKpis = [
    {
      id: "total",
      label: "Total contracts",
      count: totalContractsCount,
      icon: FileText,
      accentBg: "bg-blue-50 text-blue-600",
      description: "All recorded contracts",
      tooltip: "Total contracts registered in repository",
      filterStatus: "",
    },
    {
      id: "active",
      label: "Active",
      count: activeCount,
      icon: ShieldCheck,
      accentBg: "bg-emerald-50 text-emerald-600",
      description: "Legally active & binding",
      tooltip: "Contracts currently active and legally in effect",
      filterStatus: "Active",
    },
    {
      id: "review",
      label: "Pending review / approval",
      count: pendingReviewCount,
      icon: Clock,
      accentBg: pendingReviewCount === 0 ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-600",
      description: "Under Legal or Finance review",
      tooltip: "Contracts awaiting legal compliance or finance review approval",
      filterStatus: "Pending Legal Review",
    },
    {
      id: "signatures",
      label: "Pending signatures",
      count: pendingSignaturesCount,
      icon: PenTool,
      accentBg: pendingSignaturesCount === 0 ? "bg-slate-100 text-slate-500" : "bg-indigo-50 text-indigo-600",
      description: "Awaiting digital e-signature",
      tooltip: "Contracts approved and pending final digital signatures",
      filterStatus: "Pending Signatures",
    },
  ];

  // Secondary Risk & Commitment KPIs (Row 2)
  const secondaryKpis = [
    {
      id: "renewal",
      label: "Renewal due",
      count: renewalDueCount,
      icon: CalendarClock,
      accentBg: renewalDueCount === 0 ? "bg-slate-100 text-slate-500" : "bg-amber-50 text-amber-600",
      description: renewalDueCount === 0 ? "No renewals due" : `${renewalDueCount} nearing renewal`,
      tooltip: "Contracts requiring renewal notice within the notice period",
    },
    {
      id: "high_risk",
      label: "High / critical risk",
      count: highRiskCount,
      icon: ShieldAlert,
      accentBg: highRiskCount === 0 ? "bg-slate-100 text-slate-500" : "bg-rose-50 text-rose-600",
      description: highRiskCount === 0 ? "No risk flagged" : `${highRiskCount} high/critical risk`,
      tooltip: "Contracts evaluated with High or Critical risk level",
    },
    {
      id: "overdue_obligations",
      label: "Overdue obligations",
      count: overdueObligationsCount,
      icon: AlertTriangle,
      accentBg: overdueObligationsCount === 0 ? "bg-slate-100 text-slate-500" : "bg-rose-50 text-rose-600",
      description: overdueObligationsCount === 0 ? "All obligations on track" : `${overdueObligationsCount} overdue`,
      tooltip: "Tracked contractual commitments past their agreed due date",
    },
    {
      id: "sla_breaches",
      label: "SLA breaches",
      count: slaBreachesCount,
      icon: XCircle,
      accentBg: slaBreachesCount === 0 ? "bg-slate-100 text-slate-500" : "bg-rose-50 text-rose-600",
      description: slaBreachesCount === 0 ? "All SLAs compliant" : `${slaBreachesCount} SLA breaches`,
      tooltip: "Vendor performance metrics breaching agreed service level agreements",
    },
  ];

  // 10 Section 4.2 Dashboard KPIs
  const dashboardKpis = [
    { label: "Total Contracts", count: totalContractsCount, icon: FileText, color: "text-blue-600 bg-blue-50" },
    { label: "Active Contracts", count: activeCount, icon: ShieldCheck, color: "text-emerald-600 bg-emerald-50" },
    { label: "Draft Contracts", count: draftCount, icon: FileText, color: "text-slate-600 bg-slate-100" },
    { label: "Pending Legal Review", count: pendingLegalCount, icon: Scale, color: "text-amber-600 bg-amber-50" },
    { label: "Pending Signature", count: pendingSignaturesCount, icon: PenTool, color: "text-indigo-600 bg-indigo-50" },
    { label: "Pending Finance Approval", count: pendingFinanceCount, icon: Clock, color: "text-purple-600 bg-purple-50" },
    { label: "Expiring Contracts", count: expiringCount, icon: CalendarClock, color: "text-orange-600 bg-orange-50" },
    { label: "Expired Contracts", count: expiredCount, icon: AlertTriangle, color: "text-rose-600 bg-rose-50" },
    { label: "Contracts Pending Renewal", count: renewalDueCount, icon: RefreshCw, color: "text-amber-700 bg-amber-50" },
    { label: "Contracts Under Amendment", count: amendmentCount, icon: Layers, color: "text-teal-600 bg-teal-50" },
  ];

  // Supplier-wise breakdown
  const supplierSummary = useMemo(() => {
    const map = new Map<string, { count: number; totalValue: number; active: number; currency: string }>();
    records.forEach((row) => {
      const sName = String(row.custom_supplier || row.supplier || row.party_name || "Unknown");
      const val = Number(row.custom_contract_value || row.contract_value || 0);
      const curr = String(row.custom_currency || row.currency || "USD");
      const isActive = clmStatus(row) === "Active";

      const current = map.get(sName) || { count: 0, totalValue: 0, active: 0, currency: curr };
      current.count += 1;
      current.totalValue += val;
      if (isActive) current.active += 1;
      map.set(sName, current);
    });
    return Array.from(map.entries())
      .map(([name, data]) => ({ name, ...data }))
      .sort((a, b) => b.totalValue - a.totalValue);
  }, [records]);

  // Upcoming expiries list
  const upcomingExpiries = useMemo(() => {
    return records
      .filter((row) => Boolean(row.end_date))
      .map((row) => {
        const end = String(row.end_date);
        const days = Math.ceil((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
        let tier: "Overdue" | "<30 Days" | "30-60 Days" | "60-90 Days" | ">90 Days" = ">90 Days";
        if (days < 0) tier = "Overdue";
        else if (days <= 30) tier = "<30 Days";
        else if (days <= 60) tier = "30-60 Days";
        else if (days <= 90) tier = "60-90 Days";
        return {
          name: row.name,
          title: clmTitle(row),
          endDate: end,
          daysRemaining: days,
          tier,
        };
      })
      .filter((r) => r.tier !== ">90 Days")
      .sort((a, b) => a.daysRemaining - b.daysRemaining);
  }, [records, today]);

  // Pending Actions
  const pendingActions = useMemo(() => {
    return records.filter((row) => {
      const stat = displayStatus(row);
      return ["Pending Legal Review", "Pending Legal", "Pending Signature", "Pending Finance", "Pending Approval", "Under Review"].some((s) =>
        stat.includes(s)
      );
    });
  }, [records, showWorkflow]);

  const handleCardClick = (targetStatus?: string) => {
    if (targetStatus === undefined) return;
    if (status === targetStatus) {
      setStatus("");
    } else {
      setStatus(targetStatus);
    }
  };

  const getStatusBadge = (stat: string) => {
    const s = stat.toLowerCase();
    if (s.includes("active") || s.includes("completed") || s.includes("approved")) {
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    }
    if (s.includes("review") || s.includes("pending approval") || s.includes("pending legal")) {
      return "bg-amber-50 text-amber-800 border-amber-200";
    }
    if (s.includes("signature")) {
      return "bg-blue-50 text-blue-700 border-blue-200";
    }
    if (s.includes("rejected") || s.includes("cancelled") || s.includes("expired") || s.includes("terminated")) {
      return "bg-rose-50 text-rose-700 border-rose-200";
    }
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  return (
    <div className="dashboard-stack contracts-page space-y-6">
      <PageHeader />

      {/* Page Header: Title on Left, Actions on Right (Same Row) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-[#12213F] tracking-tight">
            {requests ? "Contract Requests" : "Contracts"}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            {supplier
              ? "Contracts assigned to your organization."
              : requests
                ? `Pending CLM Requests: ${records.length}`
                : "Track contract decisions, signatures, commitments and closure."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:shrink-0">
          <button
            type="button"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition shadow-2xs disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${query.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </button>

          {!supplier &&
            ["Contract Approval Matrix", "Contract Clause", "Contract Template"].some((type) =>
              allowed.includes(type)
            ) && (
              <Link
                to="/contracts/settings"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition shadow-2xs"
              >
                <Settings2 className="h-3.5 w-3.5 text-slate-500" />
                Configuration
              </Link>
            )}

          {!supplier && allowed.includes(doctype) && (
            <Link
              to={requests ? "/contract-requests/new" : "/contracts/new"}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#1554D1] hover:bg-[#1245AD] rounded-lg shadow-xs transition"
            >
              <Plus className="h-3.5 w-3.5" />
              {requests ? "New request" : "New contract"}
            </Link>
          )}
        </div>
      </div>

      {/* DASHBOARD VIEW (Section 4.2) */}
      {isDashboard ? (
        <div className="space-y-6">
          {/* 10 Enterprise Database KPIs Grid */}
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-600 mb-3">Contract Intelligence Overview</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              {dashboardKpis.map((kpi, idx) => {
                const Icon = kpi.icon;
                return (
                  <div
                    key={idx}
                    className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-2xs hover:border-[#1554D1]/40 transition"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-700 leading-tight truncate">{kpi.label}</span>
                      <div className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${kpi.color}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                    </div>
                    <div className="mt-3">
                      <p className="text-2xl font-bold tracking-tight text-slate-900">
                        {query.data && !query.isError ? kpi.count : "—"}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Actions & Upcoming Expiries Split */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pending Actions Queue */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-amber-600" />
                  <h3 className="text-sm font-bold text-slate-900">Pending Actions Queue</h3>
                </div>
                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                  {pendingActions.length} pending
                </span>
              </div>
              {!pendingActions.length ? (
                <p className="text-xs text-slate-500 py-6 text-center">No contracts currently require pending review or signature.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {pendingActions.slice(0, 6).map((item) => (
                    <div key={item.name} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <Link to={clmRecordRoute(doctype, item.name)} className="font-semibold text-[#1554D1] hover:underline truncate block">
                          {item.name} · {clmTitle(item)}
                        </Link>
                        <p className="text-slate-500 text-[11px] truncate">
                          {String(item.custom_supplier || item.supplier || "—")} · {displayStatus(item)}
                        </p>
                      </div>
                      <Link
                        to={clmRecordRoute(doctype, item.name)}
                        className="shrink-0 px-2.5 py-1 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md transition"
                      >
                        Action
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Contract Alerts & Expiry Timeline */}
            <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <CalendarClock className="h-4 w-4 text-orange-600" />
                  <h3 className="text-sm font-bold text-slate-900">Contract Alerts</h3>
                </div>
                <div className="flex items-center gap-3">
                  <Link to="/contracts/expiring" className="text-xs font-semibold text-slate-600 hover:text-[#1554D1] hover:underline">
                    Notification settings
                  </Link>
                  <Link to="/contracts/expiring" className="text-xs font-semibold text-[#1554D1] hover:underline">
                    View all
                  </Link>
                </div>
              </div>
              {!upcomingExpiries.length ? (
                <p className="text-xs text-slate-500 py-6 text-center">No contracts expiring within the next 90 days.</p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
                  {upcomingExpiries.slice(0, 6).map((item) => (
                    <div key={item.name} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <Link to={clmRecordRoute(doctype, item.name)} className="font-semibold text-[#1554D1] hover:underline truncate block">
                          {item.name} · {item.title}
                        </Link>
                        <p className="text-slate-500 text-[11px] truncate">
                          Expires: {item.endDate} ({item.daysRemaining} days remaining)
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-semibold border ${item.tier === "Overdue"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : item.tier === "<30 Days"
                              ? "bg-orange-50 text-orange-700 border-orange-200"
                              : "bg-amber-50 text-amber-700 border-amber-200"
                          }`}
                      >
                        {item.tier}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Supplier-wise Contract Overview */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#1554D1]" />
                <h3 className="text-sm font-bold text-slate-900">Supplier-wise Contract Overview</h3>
              </div>
              <span className="text-xs text-slate-500">{supplierSummary.length} total suppliers</span>
            </div>
            {!supplierSummary.length ? (
              <p className="text-xs text-slate-500 py-6 text-center">No supplier contract records registered.</p>
            ) : (
              <div className="max-w-full overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-2.5">Supplier</th>
                      <th className="px-4 py-2.5">Total Contracts</th>
                      <th className="px-4 py-2.5">Active Contracts</th>
                      <th className="px-4 py-2.5">Total Contract Value</th>
                      <th className="px-4 py-2.5">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {supplierSummary.slice(0, 8).map((s) => (
                      <tr key={s.name} className="hover:bg-slate-50/70 transition">
                        <td className="px-4 py-2.5 font-semibold text-slate-900">{s.name}</td>
                        <td className="px-4 py-2.5 text-slate-600">{s.count}</td>
                        <td className="px-4 py-2.5">
                          <span className="inline-flex items-center rounded-full bg-emerald-50 px-2 py-0.5 text-[10.5px] font-semibold text-emerald-700 border border-emerald-200">
                            {s.active} Active
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-bold text-slate-900">
                          {s.currency} {s.totalValue.toLocaleString()}
                        </td>
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSupplierFilter(s.name);
                              const next = new URLSearchParams(searchParams);
                              next.delete("tab");
                              setSearchParams(next);
                            }}
                            className="text-xs font-semibold text-[#1554D1] hover:underline cursor-pointer"
                          >
                            Filter contracts
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* REPOSITORY VIEW (Section 4.3) */
        <>
          {/* KPI Section (Primary 4 + Secondary 4 Grid with Equal Height and Structure) */}
          {!supplier && !requests && (
            <div className="space-y-3.5">
              {/* Primary Cards Row (4 Columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
                {primaryKpis.map((kpi) => {
                  const Icon = kpi.icon;
                  const isSelected = Boolean(status && status === kpi.filterStatus);
                  const isZero = kpi.count === 0;

                  return (
                    <div
                      key={kpi.id}
                      onClick={() => handleCardClick(kpi.filterStatus)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") handleCardClick(kpi.filterStatus);
                      }}
                      className={`flex flex-col justify-between h-full rounded-xl border p-4 sm:p-5 transition-all cursor-pointer relative select-none ${isSelected
                          ? "bg-[#EEF4FF]/40 border-[#1554D1] shadow-xs ring-2 ring-[#1554D1]"
                          : "bg-white border-slate-200 shadow-2xs hover:border-[#1554D1]/40 hover:shadow-xs"
                        }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-slate-800 leading-tight">
                          {kpi.label}
                        </span>
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${kpi.accentBg}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                      </div>

                      <div className="mt-2.5">
                        <p
                          className={`text-2xl font-bold ${
                            query.isError || !query.data ? "text-slate-900" : isZero ? "text-slate-400" : "text-slate-900"
                          }`}
                        >
                          {query.data && !query.isError ? kpi.count : "—"}
                        </p>
                      </div>

                      <p
                        className="mt-1 text-[11.5px] text-slate-500 font-medium truncate"
                        title={kpi.tooltip}
                      >
                        {kpi.description}
                      </p>
                    </div>
                  );
                })}
              </div>

              {/* Secondary Risk & Obligations Row (4 Columns) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 items-stretch">
                {secondaryKpis.map((kpi) => {
                  const Icon = kpi.icon;
                  const isZero = kpi.count === 0;

                  return (
                    <div
                      key={kpi.id}
                      className="flex flex-col justify-between h-full rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13.5px] font-semibold text-slate-800 leading-tight">
                          {kpi.label}
                        </span>
                        <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${kpi.accentBg}`}>
                          <Icon className="h-4 w-4" />
                        </div>
                      </div>

                      <div className="mt-2.5">
                        <p
                          className={`text-2xl font-bold ${
                            query.isError || !query.data ? "text-slate-900" : isZero ? "text-slate-400" : "text-slate-900"
                          }`}
                        >
                          {query.data && !query.isError ? kpi.count : "—"}
                        </p>
                      </div>

                      <p
                        className="mt-1 text-[11.5px] text-slate-500 font-medium truncate"
                        title={kpi.tooltip}
                      >
                        {kpi.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Compact Contract Alerts Section */}
          {!supplier && <ClmAlerts alerts={query.data?.alerts || []} />}

          {/* Search and Multi-Parameter Filter Row (Section 4.3) */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <div className="relative min-w-0 flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                type="text"
                aria-label="Search contracts"
                placeholder={
                  showWorkflow
                    ? "Search contract ID, title, supplier, RFQ, project, PN or owner..."
                    : "Search reference, title or supplier..."
                }
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-9 pr-8 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium placeholder:text-slate-400"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-sm font-bold"
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            <div className="sm:w-56">
              <select
                aria-label="Filter by contract status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
              >
                <option value="">All statuses ({records.length})</option>
                {[...new Set(records.map(displayStatus))]
                  .filter(Boolean)
                  .sort()
                  .map((val) => (
                    <option key={val} value={val}>
                      {val}
                    </option>
                  ))}
              </select>
            </div>

            {!requests && (
              <div className="sm:w-52">
                <select
                  aria-label="Filter by supplier"
                  value={supplierFilter}
                  onChange={(e) => setSupplierFilter(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-[#1554D1] font-medium text-slate-700"
                >
                  <option value="">All Suppliers</option>
                  {[...new Set(records.map((r) => String(r.custom_supplier || r.supplier || r.party_name || "")).filter(Boolean))]
                    .sort()
                    .map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                </select>
              </div>
            )}

            {(search || status || supplierFilter || typeFilter) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setStatus("");
                  setSupplierFilter("");
                  setTypeFilter("");
                }}
                className="px-3 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition"
              >
                Reset
              </button>
            )}
          </div>

          {/* Main Content Area: Loading, Error, Empty, or Table */}
          {query.isError ? (
            <div
              role="alert"
              className="p-4 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 flex items-start justify-between gap-3"
            >
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-semibold text-rose-900">Failed to load contracts</h4>
                  <p className="text-xs text-rose-700 mt-0.5">{clmError(query.error)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="px-3 py-1.5 text-xs font-semibold bg-white border border-rose-300 text-rose-700 rounded-lg hover:bg-rose-50 transition"
              >
                Retry
              </button>
            </div>
          ) : query.isLoading ? (
            <div className="flex flex-col items-center justify-center p-12 bg-white rounded-xl border border-slate-200 text-center">
              <RefreshCw className="h-6 w-6 animate-spin text-[#1554D1] mb-2" />
              <p className="text-sm font-medium text-slate-600">Loading contracts…</p>
            </div>
          ) : !filtered.length ? (
            <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
              <FileText className="h-8 w-8 text-slate-300 mx-auto" />
              <h3 className="text-sm font-semibold text-slate-800">
                No {requests ? "contract requests" : "contracts"} match this view
              </h3>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {search || status || supplierFilter
                  ? "No records match your active search or filter criteria. Try adjusting or clearing your filters."
                  : `There are currently no ${requests ? "contract requests" : "contracts"} in this view.`}
              </p>
              {(search || status || supplierFilter) && (
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSearch("");
                      setStatus("");
                      setSupplierFilter("");
                    }}
                    className="px-3.5 py-1.5 text-xs font-semibold text-[#1554D1] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 transition"
                  >
                    Clear all filters
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
              <div className="max-w-full overflow-x-auto" role="region" aria-label="Contracts table" tabIndex={0}>
                <table className={`w-full ${showWorkflow ? "min-w-[1200px]" : "min-w-[680px]"} text-left text-xs`}>
                  <thead className="bg-slate-50 text-[11px] uppercase tracking-wider text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      {[
                        "Reference",
                        "Title / Purpose",
                        "Supplier",
                        ...(showWorkflow ? ["RFQ", "Award"] : []),
                        "Status",
                        ...(showWorkflow ? ["Current Stage"] : []),
                        "Value",
                        ...(showWorkflow ? ["Start Date"] : []),
                        "End Date",
                        ...(showWorkflow ? ["Owner"] : []),
                        ...(!requests ? ["Files", "Ver."] : []),
                        "Action",
                      ].map((lbl, idx) => (
                        <th key={idx} className="px-4 py-3 font-bold">
                          {lbl}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((row) => {
                      const workflow = showWorkflow ? workflowFor(row) : undefined;
                      const requestWorkflow =
                        requests && workflow?.phase === "procurement_team" ? workflow : undefined;
                      const value = requests ? rfqClmRequestValue(row) : row.custom_contract_value ?? row.contract_value;
                      const rowStatus = displayStatus(row);
                      const hasDoc = Boolean(row.custom_contract_document);
                      const hasSigned = Boolean(row.custom_executed_contract || row.is_signed);

                      return (
                        <tr key={row.name} className="hover:bg-slate-50/70 transition-colors">
                          <td className="px-4 py-3 font-mono text-xs">
                            <Link
                              className="font-bold text-[#1554D1] hover:underline"
                              to={clmRecordRoute(doctype, row.name, supplier)}
                            >
                              {row.name}
                            </Link>
                          </td>
                          <td className="max-w-xs px-4 py-3 font-medium text-slate-900">
                            <div className="truncate font-semibold" title={clmTitle(row)}>
                              {clmTitle(row)}
                            </div>
                            {Boolean(row.custom_project || row.custom_part_numbers) && (
                              <div className="mt-0.5 text-[11px] text-slate-500 font-normal truncate">
                                {Boolean(row.custom_project) && <span>Project: {String(row.custom_project)} · </span>}
                                {Boolean(row.custom_part_numbers) && <span>PN: {String(row.custom_part_numbers)}</span>}
                              </div>
                            )}
                            {requestWorkflow?.initialRequest && (
                              <dl className="mt-1 space-y-0.5 text-[11px] font-normal text-slate-500">
                                {[
                                  ["Department", requestWorkflow.department || "—"],
                                  ["Requester", requestWorkflow.requester || "—"],
                                  ["Contract Required", requestWorkflow.contractRequired ? "Yes" : "—"],
                                ].map(([l, v]) => (
                                  <div key={l}>
                                    <dt className="inline">{l}: </dt>
                                    <dd className="inline font-medium text-slate-700">{v}</dd>
                                  </div>
                                ))}
                              </dl>
                            )}
                          </td>
                          <td className="max-w-[180px] px-4 py-3 text-slate-700 truncate">
                            {String(
                              row.custom_supplier ||
                              row.supplier ||
                              row.party_name ||
                              requestWorkflow?.supplier ||
                              (requestWorkflow?.initialRequest ? "Not yet awarded" : "—")
                            )}
                          </td>
                          {showWorkflow && (
                            <>
                              <td className="max-w-[160px] px-4 py-3 font-mono text-slate-600 truncate">
                                {String(row.custom_rfq || "—")}
                              </td>
                              <td className="max-w-[150px] px-4 py-3 text-slate-600 truncate">
                                {workflow?.award || (requestWorkflow?.initialRequest ? "Pending" : "—")}
                              </td>
                            </>
                          )}
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${getStatusBadge(
                                rowStatus
                              )}`}
                            >
                              {rowStatus}
                            </span>
                            {workflow?.phase === "completed" && (
                              <span className="mt-0.5 block text-[10.5px] text-slate-500">
                                Contract: {clmStatus(row)}
                              </span>
                            )}
                          </td>
                          {showWorkflow && (
                            <td className="px-4 py-3 text-slate-700 font-medium">
                              {workflow?.stage || "—"}
                            </td>
                          )}
                          <td className="whitespace-nowrap px-4 py-3 font-semibold text-slate-900">
                            {value !== undefined && Number(value) > 0
                              ? `${String(row.custom_currency || row.currency || "")} ${Number(
                                value
                              ).toLocaleString()}`.trim()
                              : "—"}
                          </td>
                          {showWorkflow && (
                            <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                              {String(row.start_date || row.contract_start_date || "—")}
                            </td>
                          )}
                          <td className="whitespace-nowrap px-4 py-3 text-slate-600">
                            {String(row.end_date || row.contract_end_date || "—")}
                          </td>
                          {showWorkflow && (
                            <td className="px-4 py-3 text-slate-600 truncate max-w-[140px]">
                              {workflow?.owner || String(row.custom_current_approver || "—")}
                            </td>
                          )}

                          {!requests && (
                            <>
                              <td className="whitespace-nowrap px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  {hasDoc ? (
                                    <span
                                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-slate-100 text-slate-700 border border-slate-200"
                                      title="Original contract file attached"
                                    >
                                      <FileText className="h-3 w-3 text-slate-500" />
                                      Doc
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">—</span>
                                  )}
                                  {hasSigned && (
                                    <span
                                      className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10.5px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      title="Signed e-signature contract verified"
                                    >
                                      <FileCheck className="h-3 w-3 text-emerald-600" />
                                      Signed
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-slate-600">
                                {String(row.custom_current_version || "1.0")}
                              </td>
                            </>
                          )}

                          <td className="px-4 py-3">
                            <div className="flex items-center gap-2">
                              <Link
                                className="inline-flex items-center gap-1 font-semibold text-[#1554D1] hover:text-[#1245AD] hover:underline"
                                to={clmRecordRoute(doctype, row.name, supplier)}
                              >
                                {requestWorkflow?.initialRequest && !requestWorkflow.award
                                  ? "Open request"
                                  : requests && workflow?.phase === "procurement_team"
                                    ? "Review & Create Contract"
                                    : "Open"}
                                <ExternalLink className="h-3 w-3" />
                              </Link>
                              {!requests && (
                                <Link
                                  to={`/contracts/ai-assistant?contract=${row.name}`}
                                  className="text-slate-400 hover:text-purple-600 transition"
                                  title="AI Contract Assistant"
                                >
                                  <Bot className="h-3.5 w-3.5" />
                                </Link>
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
        </>
      )}
    </div>
  );
=======
    const end = String(row.end_date || ""); const days = Number(row.custom_renewal_notice_days || 0);
    return Boolean(end && end >= today && Number.isFinite(days) && (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000 <= days);
  };
  return [
    ["Total contracts", records.length], ["Draft", records.filter(row => { const workflow = rfqClmWorkflowView(row); return workflow ? workflow.phase === "draft" : clmStatus(row) === "Draft"; }).length],
    ["Pending review / approval", records.filter(row => { const workflow = rfqClmWorkflowView(row); return workflow ? ["legal_review", "finance_review"].includes(workflow.phase) : ["Under Review", "Pending Approval", "Pending Legal", "Pending Finance"].includes(clmStatus(row)); }).length],
    ["Pending signatures", records.filter(row => { const workflow = rfqClmWorkflowView(row); return workflow ? workflow.phase === "signature" : clmStatus(row) === "Pending Signature"; }).length],
    ["Active", records.filter(row => clmStatus(row) === "Active").length],
    ["Renewal notice due", records.filter(row => clmStatus(row) === "Active" && due(row)).length],
    ["High / critical risk", records.filter(row => ["High", "Critical"].includes(String(row.custom_risk_level))).length],
    ["Completed", records.filter(row => rfqClmWorkflowView(row)?.phase === "completed").length],
  ] as const;
}
export default function ContractsPage({ doctype = "Contract", supplier = false }: { doctype?: string; supplier?: boolean }) {
  const [search, setSearch] = useState(""); const [status, setStatus] = useState("");
  const query = useQuery({ queryKey: ["clm", "list", doctype, supplier, clmViewerKey()], queryFn: () => getClmList(doctype), staleTime: 20_000, refetchInterval: 30_000 });
  const metadata = useQuery({ queryKey: ["clm", "metadata", clmViewerKey()], queryFn: getClmMetadata, enabled: !supplier, staleTime: 60_000 });
  const records = query.data?.records || [];
  const allowed = query.data?.allowedCreate || query.data?.allowed_create || metadata.data?.allowedCreate || metadata.data?.allowed_create || [];
  const requests = doctype === "Contract Request";
  const showWorkflow = !supplier;
  const workflowFor = (row: ClmRecord) => requests ? rfqClmRequestWorkflowView(row) : rfqClmWorkflowView(row);
  const displayStatus = (row: ClmRecord) => showWorkflow ? workflowFor(row)?.status || clmStatus(row) : clmStatus(row);
  const filtered = useMemo(() => records.filter(row => {
    const workflow = showWorkflow ? workflowFor(row) : undefined;
    return (!status || (workflow?.status || clmStatus(row)) === status) && `${row.name} ${clmTitle(row)} ${row.custom_supplier || row.supplier || row.party_name || ""} ${showWorkflow ? String(row.custom_rfq || "") : ""} ${workflow?.award || ""} ${workflow?.stage || ""} ${workflow?.owner || ""}`.toLowerCase().includes(search.toLowerCase());
  }), [records, search, status, showWorkflow, requests]);
  return <div className="mx-auto w-full min-w-0 max-w-7xl space-y-5 p-4 sm:p-6">
    <PageHeader actions={<><button className={CLM_BUTTON} disabled={query.isFetching} onClick={() => void query.refetch()}><RefreshCw className="h-4 w-4" />Refresh</button>
      {!supplier && ["Contract Approval Matrix", "Contract Clause", "Contract Template"].some(type => allowed.includes(type)) && <Link className={CLM_BUTTON} to="/contracts/settings"><Settings2 className="h-4 w-4" />Configuration</Link>}
      {!supplier && allowed.includes(doctype) && <Link className={CLM_PRIMARY} to={requests ? "/contract-requests/new" : "/contracts/new"}><Plus className="h-4 w-4" />{requests ? "New request" : "New contract"}</Link>}</>} />
    <div><h1 className="text-2xl font-bold text-slate-900">{requests ? "Contract Requests" : "Contracts"}</h1><p className="mt-1 text-sm text-slate-500">{supplier ? "Contracts assigned to your organization." : requests ? "Request and validate a contract before authoring." : "Track contract decisions, signatures, commitments and closure."}</p></div>
    {!supplier && requests && query.data && !query.isError && <p className="text-sm font-semibold text-slate-700">Pending CLM Requests: {records.filter(row => !!rfqClmRequestWorkflowView(row)).length}</p>}
    {!supplier && !requests && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[...contractKpis(records), ...(query.data?.kpis?.overdueObligations !== undefined ? [["Overdue obligations", query.data.kpis.overdueObligations] as const] : []), ...(query.data?.kpis?.slaBreaches !== undefined ? [["SLA breaches", query.data.kpis.slaBreaches] as const] : [])].map(([label, count]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold text-slate-900">{query.data && !query.isError ? count : "—"}</p></div>)}</div>}
    {!supplier && <ClmAlerts alerts={query.data?.alerts || []} />}
    {!supplier && <nav className="flex flex-wrap gap-4 text-sm font-semibold" aria-label="Contract workspace"><Link className="text-blue-700 hover:underline" to="/contracts">Contracts</Link><Link className="text-blue-700 hover:underline" to="/contract-requests">Contract Requests</Link></nav>}
    <div className="flex flex-wrap gap-3"><input className={`${CLM_INPUT} min-w-0 flex-1 basis-64`} aria-label="Search contracts" placeholder={showWorkflow ? "Search contract, supplier, RFQ, award or owner" : "Search reference, title or supplier"} value={search} onChange={e => setSearch(e.target.value)} /><select className={`${CLM_INPUT} sm:w-56`} aria-label="Filter by contract status" value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option>{[...new Set(records.map(displayStatus))].sort().map(value => <option key={value}>{value}</option>)}</select></div>
    {query.isError ? <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">{clmError(query.error)}</div> : query.isLoading ? <p role="status" className="p-8 text-center text-slate-500">Loading contracts…</p> : <div className="min-w-0 max-w-full overflow-hidden rounded-xl border border-slate-200 bg-white"><div className="max-w-full overflow-x-auto" role="region" aria-label="Contracts table" tabIndex={0}><table className={`w-full ${showWorkflow ? "min-w-[1200px]" : "min-w-[680px]"} text-left text-sm`}><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Reference", "Title / purpose", "Supplier", ...(showWorkflow ? ["RFQ", "Award"] : []), "Status", ...(showWorkflow ? ["Current Stage"] : []), "Value", ...(showWorkflow ? ["Start Date"] : []), "End Date", ...(showWorkflow ? ["Owner"] : []), "Action"].map((label, index) => <th key={index} className="px-4 py-3">{label}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">{filtered.map(row => {
      const workflow = showWorkflow ? workflowFor(row) : undefined;
      const requestWorkflow = requests && workflow?.phase === "procurement_team" ? workflow : undefined;
      const value = requests ? rfqClmRequestValue(row) : row.custom_contract_value ?? row.contract_value;
      return <tr key={row.name}><td className="break-words px-4 py-3 font-mono text-xs"><Link className="font-semibold text-blue-700 hover:underline" to={clmRecordRoute(doctype, row.name, supplier)}>{row.name}</Link></td><td className="max-w-xs break-words px-4 py-3 font-medium">{clmTitle(row)}{requestWorkflow?.initialRequest && <dl className="mt-2 space-y-1 text-xs font-normal text-slate-500">{[["Department", requestWorkflow.department || "—"], ["Requester", requestWorkflow.requester || "—"], ["Contract Required", requestWorkflow.contractRequired || "—"]].map(([label, value]) => <div key={label}><dt className="inline">{label}: </dt><dd className="inline">{value}</dd></div>)}</dl>}</td><td className="max-w-[180px] break-words px-4 py-3">{String(row.custom_supplier || row.supplier || row.party_name || requestWorkflow?.supplier || (requestWorkflow?.initialRequest ? "Not yet awarded" : "—"))}</td>
        {showWorkflow && <><td className="max-w-[160px] break-words px-4 py-3 text-xs">{String(row.custom_rfq || "—")}</td><td className="max-w-[150px] break-words px-4 py-3 text-xs">{workflow?.award || (requestWorkflow?.initialRequest ? "Pending" : "—")}</td></>}
        <td className="px-4 py-3"><span className="inline-block rounded-full bg-slate-100 px-2 py-1 text-xs font-semibold">{displayStatus(row)}</span>{workflow?.phase === "completed" && <span className="mt-1 block text-xs text-slate-500">Contract: {clmStatus(row)}</span>}</td>
        {showWorkflow && <td className="px-4 py-3">{workflow?.stage || "—"}</td>}
        <td className="whitespace-nowrap px-4 py-3">{value !== undefined ? `${String(row.custom_currency || row.currency || "")} ${Number(value).toLocaleString()}`.trim() : "—"}</td>
        {showWorkflow && <td className="whitespace-nowrap px-4 py-3">{String(row.start_date || row.contract_start_date || "—")}</td>}
        <td className="whitespace-nowrap px-4 py-3">{String(row.end_date || row.contract_end_date || "—")}</td>{showWorkflow && <td className="px-4 py-3">{workflow?.owner || String(row.custom_current_approver || "—")}</td>}
        <td className="px-4 py-3"><Link className="font-semibold text-blue-700 hover:underline" to={clmRecordRoute(doctype, row.name, supplier)}>{requestWorkflow?.initialRequest && !requestWorkflow.award ? "Open request" : requests && workflow?.phase === "procurement_team" ? "Review & Create Contract" : "Open"}</Link></td></tr>;
    })}</tbody></table></div>{!filtered.length && <p className="p-10 text-center text-sm text-slate-500">No {requests ? "contract requests" : "contracts"} match this view.</p>}</div>}
  </div>;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}
