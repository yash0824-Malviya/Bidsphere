import { Link, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  TrendingUp,
  Award,
  DollarSign,
  Percent,
  Plus,
  ArrowRight,
  Target,
  BarChart3,
  Calendar,
  Building2,
  Clock,
  Briefcase,
  Layers,
  Sparkles,
  RefreshCw,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { fetchCrmDashboardMetrics } from "../../api/crmService";
import { formatCurrencyCompact } from "../../utils/format";

const PIE_COLORS = [
  "#3B82F6",
  "#10B981",
  "#F59E0B",
  "#8B5CF6",
  "#EC4899",
  "#06B6D4",
  "#64748B",
  "#F97316",
];

export default function CrmDashboardPage() {
  const navigate = useNavigate();

  const {
    data: metrics,
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmDashboardMetrics"],
    queryFn: fetchCrmDashboardMetrics,
    staleTime: 30000,
  });

  return (
    <div className="space-y-6">
      {/* Top Banner / Hero */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-xl bg-gradient-to-r from-blue-700 via-indigo-700 to-blue-900 p-6 text-white shadow-lg">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center rounded-md bg-white/20 px-2 py-0.5 text-xs font-semibold backdrop-blur-md">
              CRM Workspace
            </span>
            <span className="text-xs text-blue-200">
              Live ERPNext Master & Transaction Sync
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">
            Customer Relationship Management
          </h1>
          <p className="mt-1 text-sm text-blue-100">
            Monitor incoming leads, opportunity stages, pipeline revenue, and customer lifecycle.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => refetch()}
            disabled={isRefetching}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-medium text-white hover:bg-white/20 backdrop-blur transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={() => navigate("/crm/leads?create=true")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3.5 py-2 text-xs font-semibold text-blue-900 shadow hover:bg-blue-50 transition"
          >
            <Plus className="h-4 w-4" />
            New Lead
          </button>
          <button
            onClick={() => navigate("/crm/opportunities?create=true")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 px-3.5 py-2 text-xs font-semibold text-white shadow transition"
          >
            <Plus className="h-4 w-4" />
            New Opportunity
          </button>
          <button
            onClick={() => navigate("/crm/pipeline")}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-semibold text-white shadow transition"
          >
            <Layers className="h-4 w-4" />
            Sales Pipeline
          </button>
        </div>
      </div>

      {/* KPI Cards Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {/* 1. New / Open Leads */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              New Leads
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Users className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {isLoading ? "—" : metrics?.newLeadsCount ?? 0}
            </span>
            <span className="text-xs font-medium text-blue-600">Active</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Prospects in qualification queue
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <Link
              to="/crm/leads"
              className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700"
            >
              View all leads <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* 2. Open Opportunities */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Open Deals
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <Target className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {isLoading ? "—" : metrics?.openOpportunitiesCount ?? 0}
            </span>
            <span className="text-xs font-medium text-indigo-600">
              of {metrics?.newOpportunitiesCount ?? 0} total
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Active deals being negotiated
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <Link
              to="/crm/opportunities"
              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Explore opportunities <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* 3. Won Opportunities */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Won Deals
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <Award className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {isLoading ? "—" : metrics?.wonOpportunitiesCount ?? 0}
            </span>
            <span className="text-xs font-medium text-emerald-600">Converted</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Successfully closed customer contracts
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <Link
              to="/crm/opportunities?status=Converted"
              className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 hover:text-emerald-700"
            >
              Won deals list <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* 4. Total Pipeline Value */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Pipeline Value
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <DollarSign className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {isLoading
                ? "—"
                : `₹${formatCurrencyCompact(metrics?.totalPipelineValue ?? 0)}`}
            </span>
            <span className="text-xs font-medium text-amber-600">INR</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Weighted open contract value
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <Link
              to="/crm/pipeline"
              className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 hover:text-amber-700"
            >
              Stage breakdown <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {/* 5. Conversion Rate */}
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Conversion Rate
            </span>
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-purple-50 text-purple-600">
              <Percent className="h-5 w-5" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-2xl font-bold text-slate-900">
              {isLoading ? "—" : `${metrics?.leadConversionRate ?? 0}%`}
            </span>
            <span className="text-xs font-medium text-purple-600">Benchmark</span>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Leads successfully converted to deals
          </p>
          <div className="mt-3 pt-3 border-t border-slate-100">
            <Link
              to="/crm/reports"
              className="inline-flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-700"
            >
              Conversion analysis <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>
      </div>

      {/* Main Charts Section */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Trend Bar Chart */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Incoming Leads & Opportunities Trend
              </h2>
              <p className="text-xs text-slate-500">
                Volume of new inquiries and active sales opportunities over time
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 bg-slate-100 px-2.5 py-1 rounded-md">
              <Calendar className="h-3.5 w-3.5" /> Past 6 Months
            </span>
          </div>

          <div className="h-72 w-full">
            {isLoading ? (
              <div className="flex h-full items-center justify-center text-xs text-slate-400">
                Loading analytics data...
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={metrics?.incomingLeadsTrend || []}
                  margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E2E8F0" />
                  <XAxis dataKey="month" stroke="#64748B" fontSize={12} />
                  <YAxis stroke="#64748B" fontSize={12} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#1E293B",
                      color: "#F8FAFC",
                      borderRadius: "8px",
                      border: "none",
                      fontSize: "12px",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: "12px", paddingTop: "10px" }} />
                  <Bar
                    dataKey="leads"
                    name="Incoming Leads"
                    fill="#3B82F6"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="opportunities"
                    name="Opportunities Created"
                    fill="#10B981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Lead Source Breakdown Pie Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Leads by Source
            </h2>
            <p className="text-xs text-slate-500 mb-2">
              Inquiry channels driving prospect acquisition
            </p>

            <div className="h-56 w-full">
              {isLoading ? (
                <div className="flex h-full items-center justify-center text-xs text-slate-400">
                  Loading sources...
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={metrics?.leadsBySource?.slice(0, 6) || []}
                      dataKey="count"
                      nameKey="source"
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={75}
                      paddingAngle={3}
                    >
                      {(metrics?.leadsBySource?.slice(0, 6) || []).map(
                        (_, index) => (
                          <Cell
                            key={`cell-${index}`}
                            fill={PIE_COLORS[index % PIE_COLORS.length]}
                          />
                        )
                      )}
                    </Pie>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "#1E293B",
                        color: "#F8FAFC",
                        borderRadius: "8px",
                        border: "none",
                        fontSize: "12px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          <div className="space-y-1.5 pt-2 border-t border-slate-100 max-h-36 overflow-y-auto">
            {(metrics?.leadsBySource?.slice(0, 5) || []).map((item, idx) => (
              <div
                key={item.source}
                className="flex items-center justify-between text-xs"
              >
                <div className="flex items-center gap-2 truncate">
                  <span
                    className="h-2.5 w-2.5 rounded-full flex-shrink-0"
                    style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                  />
                  <span className="text-slate-700 truncate">{item.source}</span>
                </div>
                <span className="font-semibold text-slate-900 ml-2">
                  {item.count} leads
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Pipeline Stage Distribution & Recent Activities */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Stage Value Horizontal Bar Chart */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Pipeline Value by Sales Stage
              </h2>
              <p className="text-xs text-slate-500">
                Total opportunity amount currently sitting in each pipeline stage
              </p>
            </div>
            <Link
              to="/crm/pipeline"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 inline-flex items-center gap-1"
            >
              Open Kanban <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="space-y-3">
            {(metrics?.opportunitiesByStage || []).map((stageItem) => {
              const maxVal = Math.max(
                1,
                ...((metrics?.opportunitiesByStage || []).map((s) => s.value))
              );
              const pct = Math.round((stageItem.value / maxVal) * 100);

              return (
                <div key={stageItem.stage} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-slate-800">
                      {stageItem.stage}
                    </span>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-500">
                        {stageItem.count} deal{stageItem.count === 1 ? "" : "s"}
                      </span>
                      <span className="font-semibold text-slate-900">
                        ₹{(stageItem.value || 0).toLocaleString()}
                      </span>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-blue-600 transition-all duration-500"
                      style={{ width: `${Math.max(4, pct)}%` }}
                    />
                  </div>
                </div>
              );
            })}

            {(!metrics?.opportunitiesByStage || metrics.opportunitiesByStage.length === 0) && (
              <div className="py-8 text-center text-xs text-slate-400">
                No active opportunities in pipeline.
              </div>
            )}
          </div>
        </div>

        {/* Recent Activities Feed */}
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                Recent Activity
              </h2>
              <p className="text-xs text-slate-500">
                Latest leads and deals modified
              </p>
            </div>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>

          <div className="space-y-3">
            {(metrics?.recentActivities || []).map((act) => (
              <div
                key={act.id}
                className="flex items-start gap-3 rounded-lg border border-slate-100 p-3 hover:bg-slate-50 transition"
              >
                <div
                  className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md ${
                    act.type === "opportunity"
                      ? "bg-indigo-50 text-indigo-600"
                      : act.type === "customer"
                      ? "bg-emerald-50 text-emerald-600"
                      : "bg-blue-50 text-blue-600"
                  }`}
                >
                  {act.type === "opportunity" ? (
                    <TrendingUp className="h-4 w-4" />
                  ) : act.type === "customer" ? (
                    <Building2 className="h-4 w-4" />
                  ) : (
                    <Users className="h-4 w-4" />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <p className="text-xs font-semibold text-slate-900 truncate">
                      {act.title}
                    </p>
                    <span className="text-[10px] text-slate-400 flex-shrink-0">
                      {act.time}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 line-clamp-1">
                    {act.description}
                  </p>
                  {act.status && (
                    <span className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {act.status}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {(!metrics?.recentActivities || metrics.recentActivities.length === 0) && (
              <div className="py-8 text-center text-xs text-slate-400">
                No recent activity records.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Navigation Cards */}
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-600 mb-4">
          CRM Workspaces & Master Setup
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <Link
            to="/crm/leads"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-blue-500 hover:bg-blue-50/50 transition group"
          >
            <Users className="h-6 w-6 text-slate-600 group-hover:text-blue-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-blue-700">
              Leads
            </span>
            <span className="text-[10px] text-slate-400">Prospect Directory</span>
          </Link>

          <Link
            to="/crm/opportunities"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-indigo-500 hover:bg-indigo-50/50 transition group"
          >
            <TrendingUp className="h-6 w-6 text-slate-600 group-hover:text-indigo-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-indigo-700">
              Opportunities
            </span>
            <span className="text-[10px] text-slate-400">Active Deals</span>
          </Link>

          <Link
            to="/crm/customers"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-emerald-500 hover:bg-emerald-50/50 transition group"
          >
            <Building2 className="h-6 w-6 text-slate-600 group-hover:text-emerald-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-emerald-700">
              Customers
            </span>
            <span className="text-[10px] text-slate-400">Accounts & Groups</span>
          </Link>

          <Link
            to="/crm/pipeline"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-purple-500 hover:bg-purple-50/50 transition group"
          >
            <Layers className="h-6 w-6 text-slate-600 group-hover:text-purple-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-purple-700">
              Sales Pipeline
            </span>
            <span className="text-[10px] text-slate-400">Kanban Board</span>
          </Link>

          <Link
            to="/crm/campaigns"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-pink-500 hover:bg-pink-50/50 transition group"
          >
            <Sparkles className="h-6 w-6 text-slate-600 group-hover:text-pink-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-pink-700">
              Campaigns
            </span>
            <span className="text-[10px] text-slate-400">Marketing Drives</span>
          </Link>

          <Link
            to="/crm/reports"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-cyan-500 hover:bg-cyan-50/50 transition group"
          >
            <BarChart3 className="h-6 w-6 text-slate-600 group-hover:text-cyan-600 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-cyan-700">
              Reports
            </span>
            <span className="text-[10px] text-slate-400">Conversion & ROI</span>
          </Link>

          <Link
            to="/crm/setup"
            className="flex flex-col items-center justify-center rounded-lg border border-slate-200 p-4 text-center hover:border-slate-500 hover:bg-slate-50/50 transition group"
          >
            <Briefcase className="h-6 w-6 text-slate-600 group-hover:text-slate-800 transition mb-2" />
            <span className="text-xs font-semibold text-slate-800 group-hover:text-slate-900">
              CRM Setup
            </span>
            <span className="text-[10px] text-slate-400">Master Data</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
