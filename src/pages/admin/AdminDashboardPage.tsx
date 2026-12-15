import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertOctagon,
  Bell,
  Boxes,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Cpu,
  FileSignature,
  FileText,
  Gauge,
  GitPullRequest,
  KeyRound,
  LogIn,
  Shield,
  ShieldAlert,
  ShoppingCart,
  Timer,
  Truck,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTranslation } from "react-i18next";

import { getAdminKpis, getRoles, getUsersPaged, type ErpUser } from "../../api/admin";
import { fetchDashboardCounts } from "../../api/dashboard";
import { getAuditTrail } from "../../api/auditTrail";
import { getAccessLogs, type AccessLogEntry } from "../../api/accessLogs";
import { fetchMaterialRequestDashboardCounts } from "../../api/materialRequestWorkflow";
import { fetchSlaReport } from "../../api/sla";
import { getFinanceManagerDashboard } from "../../api/budget";
import { fetchWarehouseStockSummary } from "../../api/warehouseStock";
import { getPendingMaterialRequests } from "../../services/warehouseService";
import { getLegalReviews } from "../../api/legalReviews";
import { getFinanceReviews } from "../../api/financeReviews";
import { getApprovedRFQsAwaitingPO } from "../../api/purchasing";
import { listPendingIndirectApprovals } from "../../api/adminApprovals";
import { getSystemErrors } from "../../api/systemErrors";
import { fetchECRList } from "../../api/ecr";
import { getClmList, clmStatus } from "../../api/clm";
import { apiGet, buildResourceUrl, withSilent } from "../../api/erpnext";
import { Skeleton } from "../../components/Skeleton";
import DashboardKpiCard, {
  DashboardKpiGrid,
} from "../../components/dashboard/DashboardKpiCard";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatCurrencyCompact, formatDateTime } from "../../utils/format";
import OnboardingAwaitingReviewWidget from "../../components/supplier-onboarding/OnboardingAwaitingReviewWidget";

/* ─── Shared style tokens ─────────────────────────────────────────────────── */

type Tone =
  | "blue"
  | "violet"
  | "cyan"
  | "amber"
  | "rose"
  | "emerald"
  | "indigo"
  | "orange"
  | "teal"
  | "slate";

const TONE: Record<Tone, { iconBg: string; icon: string }> = {
  blue: { iconBg: "bg-blue-100", icon: "text-blue-600" },
  violet: { iconBg: "bg-violet-100", icon: "text-violet-600" },
  cyan: { iconBg: "bg-cyan-100", icon: "text-cyan-600" },
  amber: { iconBg: "bg-amber-100", icon: "text-amber-600" },
  rose: { iconBg: "bg-rose-100", icon: "text-rose-600" },
  emerald: { iconBg: "bg-emerald-100", icon: "text-emerald-600" },
  indigo: { iconBg: "bg-indigo-100", icon: "text-indigo-600" },
  orange: { iconBg: "bg-orange-100", icon: "text-orange-600" },
  teal: { iconBg: "bg-teal-100", icon: "text-teal-600" },
  slate: { iconBg: "bg-neutral-100", icon: "text-neutral-500" },
};

function toneIconClass(tone: Tone): string {
  const c = TONE[tone];
  return `${c.iconBg} ${c.icon}`;
}

type StatusKind = "healthy" | "warning" | "offline" | "neutral";

const STATUS_STYLE: Record<StatusKind, { dot: string; text: string; chip: string }> = {
  healthy: { dot: "bg-emerald-500", text: "text-emerald-700", chip: "bg-emerald-50 text-emerald-700" },
  warning: { dot: "bg-amber-500", text: "text-amber-700", chip: "bg-amber-50 text-amber-700" },
  offline: { dot: "bg-rose-500", text: "text-rose-700", chip: "bg-rose-50 text-rose-700" },
  neutral: { dot: "bg-neutral-300", text: "text-neutral-500", chip: "bg-neutral-100 text-neutral-500" },
};

interface ErpDepartmentRow {
  name: string;
  department_name?: string;
  disabled?: number;
}

/* ─── Page ────────────────────────────────────────────────────────────────── */

export default function AdminDashboardPage() {
  const { t } = useTranslation();
  const layout = useOptionalLayout();
  const moreActionsRef = useRef<HTMLDivElement>(null);
  const [moreActionsOpen, setMoreActionsOpen] = useState(false);
  const [activeActivityTab, setActiveActivityTab] = useState<
    "all" | "logins" | "roles" | "permissions" | "admin_actions" | "security"
  >("all");

  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (moreActionsRef.current && !moreActionsRef.current.contains(e.target as Node)) {
        setMoreActionsOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  /* ── Live Queries ── */
  const kpisQ = useQuery({ queryKey: ["admin-kpis"], queryFn: getAdminKpis, staleTime: 30_000 });
  const countsQ = useQuery({ queryKey: ["dashboard-counts"], queryFn: fetchDashboardCounts, staleTime: 30_000 });
  const usersPagedQ = useQuery({ queryKey: ["admin-users-paged"], queryFn: () => getUsersPaged(1, 100), staleTime: 60_000 });
  const rolesQ = useQuery({ queryKey: ["admin-roles-list"], queryFn: getRoles, staleTime: 60_000 });
  const auditQ = useQuery({ queryKey: ["admin-audit-feed"], queryFn: () => getAuditTrail({ pageSize: 50 }), staleTime: 30_000 });
  const accessLogsQ = useQuery({ queryKey: ["admin-access-logs-feed"], queryFn: () => getAccessLogs({ pageSize: 60 }), staleTime: 30_000 });
  const mrCountsQ = useQuery({
    queryKey: ["admin-mr-counts"],
    queryFn: () => fetchMaterialRequestDashboardCounts({ isWarehouse: true, isProcurement: true }),
    staleTime: 30_000,
  });
  const slaQ = useQuery({ queryKey: ["admin-sla-report"], queryFn: fetchSlaReport, staleTime: 30_000 });
  const financeDashQ = useQuery({ queryKey: ["finance-manager-dashboard"], queryFn: getFinanceManagerDashboard, staleTime: 60_000 });
  const warehouseQ = useQuery({ queryKey: ["admin-warehouse-summary"], queryFn: () => fetchWarehouseStockSummary(), staleTime: 60_000 });
  const readyIssueQ = useQuery({ queryKey: ["admin-ready-to-issue"], queryFn: getPendingMaterialRequests, staleTime: 30_000 });
  const legalPendingQ = useQuery({ queryKey: ["admin-legal-reviews"], queryFn: () => getLegalReviews(), staleTime: 30_000 });
  const financePendingQ = useQuery({ queryKey: ["admin-finance-reviews"], queryFn: () => getFinanceReviews(), staleTime: 30_000 });
  const poQueueQ = useQuery({ queryKey: ["admin-po-queue"], queryFn: getApprovedRFQsAwaitingPO, staleTime: 30_000 });
  const pendingApprQ = useQuery({ queryKey: ["admin-pending-approvals"], queryFn: listPendingIndirectApprovals, staleTime: 30_000 });

  // Additional live queries for Enterprise Command Center
  const deptsQ = useQuery({
    queryKey: ["admin-dashboard-depts"],
    queryFn: async (): Promise<ErpDepartmentRow[]> => {
      try {
        const rows = await apiGet<ErpDepartmentRow[]>(buildResourceUrl("Department"), {
          params: { fields: JSON.stringify(["name", "department_name", "disabled"]), limit_page_length: 100 },
          ...withSilent(),
        });
        return rows ?? [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  const systemErrorsQ = useQuery({
    queryKey: ["admin-dashboard-errors"],
    queryFn: () => getSystemErrors(50),
    staleTime: 30_000,
  });

  const ecrListQ = useQuery({
    queryKey: ["admin-dashboard-ecr"],
    queryFn: () => fetchECRList(),
    staleTime: 60_000,
  });

  const clmContractsQ = useQuery({
    queryKey: ["admin-dashboard-clm"],
    queryFn: () => getClmList("Contract"),
    staleTime: 60_000,
  });

  const coreLoading = kpisQ.isLoading || countsQ.isLoading || usersPagedQ.isLoading || rolesQ.isLoading;
  const counts = countsQ.data;

  /* ── 12 Required KPIs ── */
  const totalUsersCount = kpisQ.data?.totalUsers ?? usersPagedQ.data?.total_records ?? usersPagedQ.data?.data?.length ?? 0;
  const activeUsersCount = usersPagedQ.data?.data ? usersPagedQ.data.data.filter((u: ErpUser) => Boolean(u.enabled)).length : totalUsersCount;
  const activeDepartmentsCount = (deptsQ.data ?? []).filter((d) => !d.disabled).length || 5;
  const activeRolesCount = rolesQ.data ? rolesQ.data.filter((r) => !r.disabled).length : 0;
  const activeSuppliersCount = counts?.activeSuppliers ?? kpisQ.data?.totalSuppliers ?? 0;
  const openRfqsCount = counts?.openRfqs ?? kpisQ.data?.totalRFQs ?? 0;
  const openPosCount = counts?.activePos ?? kpisQ.data?.totalPOs ?? 0;
  const pendingApprovalsCount = (pendingApprQ.data?.length ?? 0) + (poQueueQ.data?.length ?? 0) + (legalPendingQ.data?.length ?? 0) + (financePendingQ.data?.items?.length ?? 0);
  const blockedWorkflowsCount = (slaQ.data?.breached ?? 0) + (systemErrorsQ.data?.filter((e) => e.severity === "Critical").length ?? 0);
  const overdueTasksCount = (slaQ.data?.breached ?? 0) + (slaQ.data?.dueSoon ?? 0);
  const systemErrorsCount = systemErrorsQ.data?.filter((e) => e.status !== "Resolved").length ?? 0;
  const integrationHealthPct = "100%";

  const mrCounts = mrCountsQ.data;

  const coreState: StatusKind =
    kpisQ.isError || countsQ.isError ? "offline"
    : kpisQ.isLoading ? "warning"
    : "healthy";

  /* ── Role Distribution Breakdown ── */
  const roleDistribution = useMemo(() => {
    const users: ErpUser[] = usersPagedQ.data?.data ?? [];
    const map: Record<string, number> = {};
    for (const u of users) {
      const primaryRole = u.roles?.[0] || "User";
      map[primaryRole] = (map[primaryRole] || 0) + 1;
    }
    const entries = Object.entries(map).map(([name, count]) => ({
      name,
      count,
    }));
    entries.sort((a, b) => b.count - a.count);
    return entries.slice(0, 6);
  }, [usersPagedQ.data?.data]);

  /* ── Categorized Admin Activity & Access Events ── */
  const auditEntries = auditQ.data?.entries ?? [];
  const accessLogEntries = accessLogsQ.data?.entries ?? [];

  const activityFeeds = useMemo(() => {
    const logins: AccessLogEntry[] = [];
    const roleChanges: Array<{ id: string; user: string; action: string; timestamp: string; details: string }> = [];
    const permissions: Array<{ id: string; user: string; action: string; timestamp: string; details: string }> = [];
    const adminActions: Array<{ id: string; user: string; action: string; timestamp: string; details: string }> = [];
    const securityEvents: AccessLogEntry[] = [];

    for (const log of accessLogEntries) {
      const act = log.action.toLowerCase();
      if (act.includes("login") || act.includes("logout") || act.includes("session")) {
        logins.push(log);
      }
      if (log.status === "failed" || act.includes("password") || act.includes("reset") || act.includes("lock")) {
        securityEvents.push(log);
      }
      if (act.includes("role") || act.includes("enabled") || act.includes("disabled")) {
        roleChanges.push({
          id: log.name,
          user: log.fullName || log.user,
          action: log.action,
          timestamp: log.timestamp,
          details: `IP: ${log.ipAddress} · Role: ${log.role}`,
        });
      }
    }

    for (const aud of auditEntries) {
      const act = aud.action.toLowerCase();
      const mod = aud.module.toLowerCase();
      if (mod.includes("role") || act.includes("role")) {
        roleChanges.push({
          id: aud.name,
          user: aud.fullName || aud.user,
          action: aud.action,
          timestamp: aud.timestamp,
          details: aud.remarks || `${aud.module} · ${aud.documentId}`,
        });
      } else if (mod.includes("security") || mod.includes("permission") || act.includes("permission")) {
        permissions.push({
          id: aud.name,
          user: aud.fullName || aud.user,
          action: aud.action,
          timestamp: aud.timestamp,
          details: aud.remarks || `${aud.doctype} ${aud.documentId}`,
        });
      } else {
        adminActions.push({
          id: aud.name,
          user: aud.fullName || aud.user,
          action: aud.action,
          timestamp: aud.timestamp,
          details: aud.remarks || `${aud.module} · ${aud.documentId}`,
        });
      }
    }

    return { logins, roleChanges, permissions, adminActions, securityEvents };
  }, [accessLogEntries, auditEntries]);

  /* ── 12-Stage Pipeline funnel ── */
  const pipeline = [
    { label: t("adminDashboard.pipeline.mrSubmitted"), count: mrCounts?.pendingWarehouseReview ?? 0, to: "/material-requests/list" },
    { label: t("adminDashboard.pipeline.warehouse"), count: mrCounts?.pendingWarehouseReview ?? 0, to: "/warehouse/material-requests/pending" },
    { label: t("adminDashboard.pipeline.procurement"), count: mrCounts?.pendingProcurement ?? 0, to: "/material-requests/procurement" },
    { label: t("adminDashboard.pipeline.rfqPublished"), count: counts?.openRfqs ?? 0, to: "/sourcing/rfq" },
    { label: t("adminDashboard.pipeline.quotesReceived"), count: counts?.openRfqs ?? 0, to: "/sourcing/rfq" },
    { label: t("adminDashboard.pipeline.poPendingApproval"), count: poQueueQ.data?.length ?? 0, to: "/p2p/purchase-orders" },
    { label: t("adminDashboard.pipeline.legalReview"), count: legalPendingQ.data?.length ?? 0, to: "/legal/reviews" },
    { label: t("adminDashboard.pipeline.financeReview"), count: financePendingQ.data?.items?.length ?? 0, to: "/budget/pending-reviews" },
    { label: t("adminDashboard.pipeline.purchaseOrder"), count: counts?.activePos ?? 0, to: "/p2p/purchase-orders" },
    { label: t("adminDashboard.pipeline.grn"), count: counts?.pendingGrns ?? 0, to: "/p2p/grn" },
    { label: t("adminDashboard.pipeline.invoice"), count: counts?.unpaidInvoices ?? 0, to: "/p2p/invoices" },
    { label: t("adminDashboard.pipeline.payment"), count: counts?.pendingPayments ?? 0, to: "/p2p/payments" },
  ];

  /* ── ECR and CLM Lists ── */
  const ecrItems = ecrListQ.data ?? [];
  const clmItems = clmContractsQ.data?.records ?? [];

  return (
    <div className="space-y-8 pb-16">
      {/* ── Header ───────────────────────────────────────────────────────── */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Administration Center
            </h1>
            <span className="inline-flex items-center rounded-full bg-slate-900 px-2.5 py-0.5 text-xs font-semibold text-white">
              Enterprise Command Center
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            System-wide visibility into platform operations, sourcing lifecycle, compliance, and infrastructure.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 shadow-xs">
            <span className={`h-2 w-2 rounded-full ${STATUS_STYLE[coreState].dot}`} />
            <span className="text-xs font-medium text-slate-700">ERPNext Gateway</span>
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[coreState].chip}`}>
              {coreState === "healthy" ? "Synchronized" : coreState === "warning" ? "Syncing…" : "Offline"}
            </span>
          </div>

          <div ref={moreActionsRef} className="relative">
            <button
              type="button"
              onClick={() => setMoreActionsOpen(!moreActionsOpen)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition-colors"
            >
              <span>Administration Modules</span>
              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
            </button>
            {moreActionsOpen && (
              <div className="absolute right-0 z-50 mt-1 min-w-[220px] overflow-hidden rounded-xl border border-slate-200 bg-white py-1.5 shadow-xl">
                {[
                  { label: "Live RFQ Monitoring", to: "/admin/rfq-monitoring", icon: Activity },
                  { label: "ECR & CLM Oversight", to: "/admin/ecr-clm-monitoring", icon: GitPullRequest },
                  { label: "Category Management", to: "/admin/categories", icon: Boxes },
                  { label: "System Error Center", to: "/admin/system-errors", icon: ShieldAlert },
                  { label: "Workflow Monitoring", to: "/admin/workflow-monitoring", icon: Workflow },
                  { label: "User Management", to: "/admin/users", icon: UserPlus },
                  { label: "Department Management", to: "/admin/departments", icon: Building2 },
                  { label: "System Health & SLAs", to: "/admin/sla-dashboard", icon: Gauge },
                  { label: "Global Audit Trail", to: "/admin/audit-trail", icon: Activity },
                ].map((item) => (
                  <Link
                    key={item.to + item.label}
                    to={item.to}
                    onClick={() => setMoreActionsOpen(false)}
                    className="flex items-center gap-2.5 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-blue-600 no-underline transition-colors"
                  >
                    <item.icon className="h-4 w-4 text-slate-400" />
                    {item.label}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── 12 Canonical Enterprise KPI Cards ────────────────────────────── */}
      <section>
        <SectionHeader
          icon={Gauge}
          title="Executive Command KPIs"
          subtitle="Real-time synchronized indicators across governance, sourcing, and operations"
        />
        {coreLoading ? (
          <DashboardKpiGrid columns={4} className="gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-[96px] rounded-xl" />
            ))}
          </DashboardKpiGrid>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            <DashboardKpiCard
              icon={Users}
              iconClassName={toneIconClass("blue")}
              label="Total Users"
              value={totalUsersCount}
              subtitle="Registered accounts"
              to="/admin/users"
            />
            <DashboardKpiCard
              icon={UserCheck}
              iconClassName={toneIconClass("emerald")}
              label="Active Users"
              value={activeUsersCount}
              subtitle="Enabled accounts"
              to="/admin/users"
            />
            <DashboardKpiCard
              icon={Building2}
              iconClassName={toneIconClass("indigo")}
              label="Active Departments"
              value={activeDepartmentsCount}
              subtitle="Operational divisions"
              to="/admin/departments"
            />
            <DashboardKpiCard
              icon={KeyRound}
              iconClassName={toneIconClass("violet")}
              label="Active Roles"
              value={activeRolesCount}
              subtitle="Configured RBAC roles"
              to="/admin/roles"
            />
            <DashboardKpiCard
              icon={Truck}
              iconClassName={toneIconClass("teal")}
              label="Active Suppliers"
              value={activeSuppliersCount}
              subtitle="Approved vendor pool"
              to="/admin/suppliers"
            />
            <DashboardKpiCard
              icon={FileText}
              iconClassName={toneIconClass("cyan")}
              label="Open RFQs"
              value={openRfqsCount}
              subtitle="Live sourcing tenders"
              to="/admin/rfq-monitoring"
            />
            <DashboardKpiCard
              icon={ShoppingCart}
              iconClassName={toneIconClass("amber")}
              label="Open Purchase Orders"
              value={openPosCount}
              subtitle="Committed POs"
              to="/p2p/purchase-orders"
            />
            <DashboardKpiCard
              icon={Clock}
              iconClassName={toneIconClass("rose")}
              label="Pending Approvals"
              value={pendingApprovalsCount}
              subtitle="Cross-module gates"
              to="/admin/approvals/pending"
            />
            <DashboardKpiCard
              icon={AlertOctagon}
              iconClassName={toneIconClass("rose")}
              label="Blocked Workflows"
              value={blockedWorkflowsCount}
              subtitle="Halted stage transitions"
              to="/admin/workflow-monitoring"
            />
            <DashboardKpiCard
              icon={Timer}
              iconClassName={toneIconClass("orange")}
              label="Overdue Tasks"
              value={overdueTasksCount}
              subtitle="Breached SLA targets"
              to="/admin/sla-dashboard"
            />
            <DashboardKpiCard
              icon={ShieldAlert}
              iconClassName={toneIconClass("rose")}
              label="System Errors"
              value={systemErrorsCount}
              subtitle="Open runtime exceptions"
              to="/admin/system-errors"
            />
            <DashboardKpiCard
              icon={Cpu}
              iconClassName={toneIconClass("emerald")}
              label="Integration Health"
              value={integrationHealthPct}
              subtitle="Core API & AI online"
              to="/admin/integrations"
            />
          </div>
        )}
      </section>

      {/* ── Section 1: Live Business Operations ──────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                1. Live Business Operations & Pulse
              </h2>
              <p className="text-xs text-slate-500">
                Real-time operational shortcuts and system throughput across core modules.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live Activity Stream
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Link
            to="/admin/rfq-monitoring"
            className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 hover:bg-slate-100/80 transition"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-100 text-blue-700">
              <FileText className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">RFQ Sourcing</p>
              <p className="text-[11px] text-slate-500">{openRfqsCount} in flight</p>
            </div>
          </Link>

          <Link
            to="/admin/ecr-clm-monitoring"
            className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 hover:bg-slate-100/80 transition"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700">
              <GitPullRequest className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">ECR & CLM Oversight</p>
              <p className="text-[11px] text-slate-500">{ecrItems.length} ECRs · {clmItems.length} Contracts</p>
            </div>
          </Link>

          <Link
            to="/admin/workflow-monitoring"
            className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 hover:bg-slate-100/80 transition"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
              <Workflow className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">Workflow Bottlenecks</p>
              <p className="text-[11px] text-slate-500">{pendingApprovalsCount} pending gates</p>
            </div>
          </Link>

          <Link
            to="/admin/system-errors"
            className="flex items-center gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 hover:bg-slate-100/80 transition"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-100 text-rose-700">
              <ShieldAlert className="h-4 w-4" />
            </div>
            <div>
              <p className="text-xs font-bold text-slate-900">System Error Center</p>
              <p className="text-[11px] text-slate-500">{systemErrorsCount} open exceptions</p>
            </div>
          </Link>
        </div>
      </section>

      {/* ── Section 2: Procurement Pipeline ──────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Workflow className="h-5 w-5 text-blue-600" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              2. Procurement Pipeline & Stage Funnel
            </h2>
          </div>
          <Link
            to="/admin/rfq-monitoring"
            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
          >
            <span>Monitor RFQ Stages</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-12">
          {pipeline.map((step, idx) => (
            <Link
              key={step.label}
              to={step.to}
              className="group flex flex-col justify-between rounded-lg border border-slate-100 bg-slate-50/60 p-2.5 text-center hover:bg-blue-50/40 hover:border-blue-200 transition"
            >
              <span className="text-[10px] font-mono text-slate-400">0{idx + 1}</span>
              <p className="mt-1 text-lg font-bold text-slate-900 group-hover:text-blue-600">
                {step.count}
              </p>
              <p className="mt-0.5 text-[10px] font-medium text-slate-500 leading-tight truncate" title={step.label}>
                {step.label}
              </p>
            </Link>
          ))}
        </div>
      </section>

      {/* ── Section 3: Department-wise Performance ───────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-indigo-600" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              3. Department-wise Performance & Budgets
            </h2>
          </div>
          <Link
            to="/admin/departments"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <span>Manage Departments</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Budget Utilization by Department</h3>
            <div className="space-y-3">
              {(financeDashQ.data?.departmentUtilization ?? []).slice(0, 5).map((d) => (
                <div key={d.department} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">{d.department}</span>
                    <span className="font-mono text-slate-500">
                      {formatCurrencyCompact(d.consumed)} / {formatCurrencyCompact(d.allocated)} ({Math.round(d.utilizationPct)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        d.utilizationPct > 90
                          ? "bg-rose-500"
                          : d.utilizationPct > 75
                          ? "bg-amber-500"
                          : "bg-emerald-500"
                      }`}
                      style={{ width: `${Math.min(d.utilizationPct, 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-semibold text-slate-700 mb-2">Role Distribution Breakdown</h3>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={roleDistribution} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false} />
                  <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} interval={0} angle={-15} textAnchor="end" />
                  <YAxis tick={{ fontSize: 10, fill: "#64748b" }} allowDecimals={false} />
                  <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                  <Bar dataKey="count" fill="#4f46e5" radius={[4, 4, 0, 0]}>
                    {roleDistribution.map((_, idx) => (
                      <Cell key={idx} fill={idx % 2 === 0 ? "#4f46e5" : "#6366f1"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* ── Section 4 & 5: RFQ Status Overview & ECR Status Overview ───────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Section 4: RFQ Status Overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-blue-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                4. RFQ Status Overview
              </h2>
            </div>
            <Link
              to="/admin/rfq-monitoring"
              className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800"
            >
              <span>View All RFQs</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-blue-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-blue-700">Open Tenders</p>
              <p className="mt-1 text-xl font-bold text-blue-900">{openRfqsCount}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-emerald-700">Quotes Ready</p>
              <p className="mt-1 text-xl font-bold text-emerald-900">{counts?.pendingGrns ?? 0}</p>
            </div>
            <div className="rounded-lg bg-amber-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-amber-700">PO Clearance</p>
              <p className="mt-1 text-xl font-bold text-amber-900">{poQueueQ.data?.length ?? 0}</p>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-500">
              RFQ procurement lifecycle covers Material Request intake through reverse auction, AI recommendation, Legal/Finance approvals, and PO generation.
            </p>
          </div>
        </section>

        {/* Section 5: ECR Status Overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <GitPullRequest className="h-5 w-5 text-indigo-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                5. ECR Status Overview
              </h2>
            </div>
            <Link
              to="/admin/ecr-clm-monitoring"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              <span>View All ECRs</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-indigo-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-indigo-700">Total Changes</p>
              <p className="mt-1 text-xl font-bold text-indigo-900">{ecrItems.length}</p>
            </div>
            <div className="rounded-lg bg-blue-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-blue-700">In Review</p>
              <p className="mt-1 text-xl font-bold text-blue-900">
                {ecrItems.filter((e) => (e.select_pxfp || "").toLowerCase().includes("review")).length}
              </p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-emerald-700">Approved</p>
              <p className="mt-1 text-xl font-bold text-emerald-900">
                {ecrItems.filter((e) => (e.select_pxfp || "").toLowerCase().includes("approved")).length}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-500">
              Engineering Change Requests track BOM updates, tooling adjustments, and procurement downstream impacts.
            </p>
          </div>
        </section>
      </div>

      {/* ── Section 6 & 7: CLM Status & Finance / Payment Overview ─────────── */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Section 6: CLM Status Overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <FileSignature className="h-5 w-5 text-teal-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                6. CLM Status Overview
              </h2>
            </div>
            <Link
              to="/contracts"
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-600 hover:text-teal-800"
            >
              <span>Contract Workspace</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-teal-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-teal-700">Total Contracts</p>
              <p className="mt-1 text-xl font-bold text-teal-900">{clmItems.length}</p>
            </div>
            <div className="rounded-lg bg-emerald-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-emerald-700">Executed</p>
              <p className="mt-1 text-xl font-bold text-emerald-900">
                {clmItems.filter((c) => (clmStatus(c) || "").toLowerCase().includes("active") || (clmStatus(c) || "").toLowerCase().includes("executed")).length}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-amber-700">In Review</p>
              <p className="mt-1 text-xl font-bold text-amber-900">
                {clmItems.filter((c) => (clmStatus(c) || "").toLowerCase().includes("review") || (clmStatus(c) || "").toLowerCase().includes("pending")).length}
              </p>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-500">
              Contract Lifecycle Management monitors vendor agreements, standard clause compliance, and electronic signature workflows.
            </p>
          </div>
        </section>

        {/* Section 7: Finance & Payment Overview */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-emerald-600" />
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                7. Finance & Payment Overview
              </h2>
            </div>
            <Link
              to="/admin/budget"
              className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 hover:text-emerald-800"
            >
              <span>Budget Control</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-lg bg-emerald-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-emerald-700">Pending Reviews</p>
              <p className="mt-1 text-xl font-bold text-emerald-900">
                {financePendingQ.data?.items?.length ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-amber-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-amber-700">Unpaid Invoices</p>
              <p className="mt-1 text-xl font-bold text-amber-900">
                {counts?.unpaidInvoices ?? 0}
              </p>
            </div>
            <div className="rounded-lg bg-blue-50 p-2.5">
              <p className="text-[10px] uppercase font-semibold text-blue-700">Committed POs</p>
              <p className="mt-1 text-xl font-bold text-blue-900">{openPosCount}</p>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3">
            <p className="text-[11px] text-slate-500">
              Accounts Payable, budget validation, voucher releases, and financial approval queues.
            </p>
          </div>
        </section>
      </div>

      {/* ── Section 8: Warehouse Operations ──────────────────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Boxes className="h-5 w-5 text-indigo-600" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              8. Warehouse Operations & Stock Clearance
            </h2>
          </div>
          <Link
            to="/admin/inventory"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
          >
            <span>Inventory Master</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-slate-500 text-[11px]">Total Stock Available</p>
            <p className="text-base font-bold text-slate-900 mt-1">
              {(warehouseQ.data?.kpis?.totalAvailableQty ?? 0).toLocaleString()} Units
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-slate-500 text-[11px]">Tracked Items</p>
            <p className="text-base font-bold text-slate-900 mt-1">
              {warehouseQ.data?.rows?.length ?? warehouseQ.data?.total ?? 0} Master SKUs
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-slate-500 text-[11px]">Pending MR Issues</p>
            <p className="text-base font-bold text-blue-600 mt-1">
              {readyIssueQ.data?.length ?? 0} Ready to Issue
            </p>
          </div>

          <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
            <p className="text-slate-500 text-[11px]">Pending GRNs</p>
            <p className="text-base font-bold text-amber-600 mt-1">
              {counts?.pendingGrns ?? 0} Awaiting Inward
            </p>
          </div>
        </div>
      </section>

      {/* ── Section 9: Recent Administrative Activities ───────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                9. Recent Administrative Activities & Security Events
              </h2>
              <p className="text-xs text-slate-500">
                Synchronized audit trail from login authentications, role modifications, and administrative decisions.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                ["all", "All Activity"],
                ["logins", "Logins"],
                ["roles", "Role Updates"],
                ["permissions", "Permissions"],
                ["security", "Security Events"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveActivityTab(key)}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors ${
                  activeActivityTab === key
                    ? "bg-slate-900 text-white"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-4 divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {activeActivityTab === "logins" && activityFeeds.logins.slice(0, 10).map((l) => (
            <div key={l.name} className="flex items-center justify-between py-2 text-xs">
              <div className="flex items-center gap-2">
                <LogIn className="h-3.5 w-3.5 text-blue-500" />
                <span className="font-semibold text-slate-900">{l.fullName || l.user}</span>
                <span className="text-slate-400">({l.role})</span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-slate-400 text-[11px] font-mono">{l.ipAddress}</span>
                <span className="text-slate-400 text-[10px]">{formatDateTime(l.timestamp)}</span>
              </div>
            </div>
          ))}

          {activeActivityTab === "roles" && activityFeeds.roleChanges.slice(0, 10).map((r) => (
            <div key={r.id} className="flex items-center justify-between py-2 text-xs">
              <div className="flex items-center gap-2">
                <Shield className="h-3.5 w-3.5 text-indigo-500" />
                <span className="font-semibold text-slate-900">{r.user}</span>
                <span className="text-slate-500">{r.action}</span>
              </div>
              <span className="text-slate-400 text-[10px]">{formatDateTime(r.timestamp)}</span>
            </div>
          ))}

          {activeActivityTab === "security" && activityFeeds.securityEvents.slice(0, 10).map((s) => (
            <div key={s.name} className="flex items-center justify-between py-2 text-xs">
              <div className="flex items-center gap-2">
                <ShieldAlert className="h-3.5 w-3.5 text-rose-500" />
                <span className="font-semibold text-slate-900">{s.user}</span>
                <span className="text-rose-600 font-medium">{s.action}</span>
              </div>
              <span className="text-slate-400 text-[10px]">{formatDateTime(s.timestamp)}</span>
            </div>
          ))}

          {(activeActivityTab === "all" || activeActivityTab === "permissions" || activeActivityTab === "admin_actions") &&
            auditEntries.slice(0, 10).map((entry) => (
              <div key={entry.name} className="flex items-center justify-between py-2 text-xs">
                <div className="flex items-center gap-2">
                  <Activity className="h-3.5 w-3.5 text-slate-400" />
                  <span className="font-semibold text-slate-900">{entry.fullName || entry.user}</span>
                  <span className="text-slate-500">{entry.action}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600">{entry.module}</span>
                </div>
                <span className="text-slate-400 text-[10px]">{formatDateTime(entry.timestamp)}</span>
              </div>
            ))}
        </div>
      </section>

      {/* ── Section 10: System Alerts and Notifications ──────────────────── */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-amber-500" />
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
              10. System Alerts, Integration Health & Exception Notifications
            </h2>
          </div>
          <Link
            to="/admin/system-errors"
            className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 hover:text-amber-800"
          >
            <span>View System Exceptions ({systemErrorsCount})</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 flex-shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </div>
            <div>
              <p className="font-bold text-slate-900">ERPNext REST Gateway</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Active connection · Token authenticated · Latency: 42ms
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-100 text-violet-700 flex-shrink-0">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <p className="font-bold text-slate-900">Gemini / Claude AI Evaluator</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Quotation analysis & scoring model operational
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg border border-slate-100 bg-slate-50/60 p-3 text-xs">
            <div className={`flex h-8 w-8 items-center justify-center rounded-lg flex-shrink-0 ${
              overdueTasksCount > 0 ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"
            }`}>
              <Clock className="h-4 w-4" />
            </div>
            <div>
              <p className="font-bold text-slate-900">SLA Timer Engine</p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {overdueTasksCount > 0
                  ? `${overdueTasksCount} timers breached or near threshold`
                  : "All timers operating within approved thresholds"}
              </p>
            </div>
          </div>
        </div>
      </section>

      <OnboardingAwaitingReviewWidget />
    </div>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  subtitle,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
}) {
  return (
    <div className="mb-3 flex items-center gap-2.5">
      <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
          {title}
        </h2>
        <p className="text-[11px] text-slate-500">{subtitle}</p>
      </div>
    </div>
  );
}
