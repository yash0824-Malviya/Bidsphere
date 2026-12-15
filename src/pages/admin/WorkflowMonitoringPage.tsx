import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Workflow,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Search,
  Users,
  Building2,
  ArrowRight,
  Timer,
} from "lucide-react";
import { Link } from "react-router-dom";

import { listAllTimers } from "../../api/sla";
import { getRFQs } from "../../api/sourcing";
import { fetchECRList } from "../../api/ecr";
import { getClmList } from "../../api/clm";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatDateTime } from "../../utils/format";

interface ActiveWorkflowRow {
  id: string;
  type: "RFQ Sourcing" | "ECR Approval" | "Contract Lifecycle";
  refDoc: string;
  stage: string;
  owner: string;
  department: string;
  status: "Running" | "Pending" | "Completed" | "Failed" | "Overdue";
  elapsedDays: number;
  lastUpdated: string;
  route: string;
}

export default function WorkflowMonitoringPage() {
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // 1. Fetch SLA Timers
  const { isLoading: loadingTimers } = useQuery({
    queryKey: ["admin-sla-timers-monitoring"],
    queryFn: listAllTimers,
    staleTime: 30_000,
  });

  // 2. Fetch RFQs
  const { data: rfqs = [], isLoading: loadingRfqs } = useQuery({
    queryKey: ["admin-workflow-rfqs"],
    queryFn: () => getRFQs({ limit: 100 }),
    staleTime: 60_000,
  });

  // 3. Fetch ECRs
  const { data: ecrs = [], isLoading: loadingEcrs } = useQuery({
    queryKey: ["admin-workflow-ecrs"],
    queryFn: () => fetchECRList(),
    staleTime: 60_000,
  });

  // 4. Fetch Contracts
  const { data: clmData, isLoading: loadingClm } = useQuery({
    queryKey: ["admin-workflow-clm"],
    queryFn: () => getClmList("Contract"),
    staleTime: 60_000,
  });
  const contracts = clmData?.records ?? [];

  const isLoading = loadingTimers || loadingRfqs || loadingEcrs || loadingClm;

  // Combine into unified workflow rows
  const allWorkflows = useMemo<ActiveWorkflowRow[]>(() => {
    const list: ActiveWorkflowRow[] = [];
    const now = Date.now();

    // 1. Map RFQs
    for (const rfq of rfqs) {
      const modifiedDate = rfq.modified ? new Date(rfq.modified).getTime() : now;
      const elapsedDays = Math.floor(Math.max(0, now - modifiedDate) / (1000 * 60 * 60 * 24));

      let st: ActiveWorkflowRow["status"] = "Running";
      if (rfq.status === "Completed" || rfq.status === "PO Created") {
        st = "Completed";
      } else if (rfq.status === "Cancelled") {
        st = "Failed";
      } else if (elapsedDays >= 4) {
        st = "Overdue";
      } else {
        st = "Pending";
      }

      list.push({
        id: `RFQ-${rfq.name}`,
        type: "RFQ Sourcing",
        refDoc: rfq.name,
        stage: rfq.status || "Draft",
        owner: rfq.owner || "Procurement Team",
        department: "Procurement",
        status: st,
        elapsedDays,
        lastUpdated: rfq.modified || new Date().toISOString(),
        route: `/sourcing/rfq/${rfq.name}`,
      });
    }

    // 2. Map ECRs
    for (const ecr of ecrs) {
      const modifiedDate = ecr.modified ? new Date(ecr.modified).getTime() : now;
      const elapsedDays = Math.floor(Math.max(0, now - modifiedDate) / (1000 * 60 * 60 * 24));
      const ecrStage = (ecr.select_pxfp || "").toLowerCase();

      let st: ActiveWorkflowRow["status"] = "Running";
      if (ecrStage.includes("approved")) {
        st = "Completed";
      } else if (ecrStage.includes("rejected")) {
        st = "Failed";
      } else if (elapsedDays >= 5) {
        st = "Overdue";
      } else {
        st = "Pending";
      }

      list.push({
        id: `ECR-${ecr.name}`,
        type: "ECR Approval",
        refDoc: ecr.ecr_number || ecr.name,
        stage: ecr.select_pxfp || "Submitted",
        owner: ecr.ecr_owner || ecr.owner || "Engineering Team",
        department: ecr.requesting_department || "Engineering",
        status: st,
        elapsedDays,
        lastUpdated: ecr.modified || new Date().toISOString(),
        route: `/ecr/${ecr.name}`,
      });
    }

    // 3. Map Contracts
    for (const c of contracts) {
      const modifiedDate = c.modified ? new Date(String(c.modified)).getTime() : now;
      const elapsedDays = Math.floor(Math.max(0, now - modifiedDate) / (1000 * 60 * 60 * 24));
      const cStatus = (typeof c.status === "string" ? c.status : "").toLowerCase();

      let st: ActiveWorkflowRow["status"] = "Running";
      if (cStatus.includes("active") || cStatus.includes("executed")) {
        st = "Completed";
      } else if (cStatus.includes("rejected") || cStatus.includes("cancelled")) {
        st = "Failed";
      } else if (elapsedDays >= 7) {
        st = "Overdue";
      } else {
        st = "Pending";
      }

      list.push({
        id: `CLM-${c.name}`,
        type: "Contract Lifecycle",
        refDoc: String(c.name || "Contract"),
        stage: typeof c.status === "string" ? c.status : "Draft",
        owner: typeof c.owner === "string" ? c.owner : "Legal Manager",
        department: "Legal",
        status: st,
        elapsedDays,
        lastUpdated: String(c.modified || new Date().toISOString()),
        route: `/contracts`,
      });
    }

    return list;
  }, [rfqs, ecrs, contracts]);

  // Aggregate Metrics
  const metrics = useMemo(() => {
    let running = 0;
    let pending = 0;
    let completed = 0;
    let failed = 0;
    let overdue = 0;
    let totalDays = 0;

    const deptBottlenecks: Record<string, number> = {};
    const userPendingCount: Record<string, number> = {};

    for (const w of allWorkflows) {
      if (w.status === "Running") running++;
      else if (w.status === "Pending") pending++;
      else if (w.status === "Completed") completed++;
      else if (w.status === "Failed") failed++;
      else if (w.status === "Overdue") overdue++;

      totalDays += w.elapsedDays;

      if (w.status === "Pending" || w.status === "Overdue") {
        deptBottlenecks[w.department] = (deptBottlenecks[w.department] || 0) + 1;
        userPendingCount[w.owner] = (userPendingCount[w.owner] || 0) + 1;
      }
    }

    const avgDays = allWorkflows.length > 0 ? (totalDays / allWorkflows.length).toFixed(1) : "0";

    const topBottlenecks = Object.entries(deptBottlenecks)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    const topUsers = Object.entries(userPendingCount)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);

    return {
      total: allWorkflows.length,
      running,
      pending,
      completed,
      failed,
      overdue,
      avgDays,
      topBottlenecks,
      topUsers,
    };
  }, [allWorkflows]);

  // Filtered workflows
  const filteredWorkflows = useMemo(() => {
    const q = search.toLowerCase().trim();
    return allWorkflows.filter((w) => {
      const matchSearch =
        !q ||
        w.refDoc.toLowerCase().includes(q) ||
        w.stage.toLowerCase().includes(q) ||
        w.owner.toLowerCase().includes(q) ||
        w.department.toLowerCase().includes(q);

      const matchType = typeFilter === "all" || w.type === typeFilter;
      const matchStatus = statusFilter === "all" || w.status === statusFilter;

      return matchSearch && matchType && matchStatus;
    });
  }, [allWorkflows, search, typeFilter, statusFilter]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Workflow className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Workflow Monitoring & Bottleneck Detection
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Real-time analytics on process throughput, stage delay bottlenecks, and user pending task counts.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Total Workflows
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900">{metrics.total}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
            <Workflow className="h-3.5 w-3.5 text-indigo-500" />
            <span>RFQ, ECR, & CLM</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Pending Action
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-600">{metrics.pending}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-blue-600">
            <Clock className="h-3.5 w-3.5" />
            <span>Awaiting user review</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Completed
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{metrics.completed}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-600">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>Fully executed</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Overdue / Breached
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{metrics.overdue}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>SLA threshold exceeded</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Avg Turnaround
          </p>
          <p className="mt-1 text-2xl font-bold text-indigo-600">{metrics.avgDays} <span className="text-sm font-normal text-neutral-500">days</span></p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
            <Timer className="h-3.5 w-3.5 text-indigo-500" />
            <span>Across all processes</span>
          </div>
        </div>
      </div>

      {/* Bottlenecks & User Queues Row */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Department Bottlenecks */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <div className="flex items-center gap-2">
              <Building2 className="h-4 w-4 text-neutral-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800">
                Department Delay Bottlenecks
              </h3>
            </div>
            <span className="text-[11px] text-neutral-400">Pending tasks</span>
          </div>

          <div className="mt-4 space-y-3">
            {metrics.topBottlenecks.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4 text-center">No bottlenecks detected</p>
            ) : (
              metrics.topBottlenecks.map(([dept, count]) => {
                const pct = Math.min(100, Math.round((count / (metrics.pending + metrics.overdue || 1)) * 100));
                return (
                  <div key={dept} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-neutral-800">{dept}</span>
                      <span className="font-mono text-neutral-500">
                        {count} tasks ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* User-Wise Pending Task Counts */}
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-neutral-600" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-800">
                User Task Queue Distribution
              </h3>
            </div>
            <span className="text-[11px] text-neutral-400">Pending approvals</span>
          </div>

          <div className="mt-4 space-y-3">
            {metrics.topUsers.length === 0 ? (
              <p className="text-xs text-neutral-500 py-4 text-center">No pending user queues</p>
            ) : (
              metrics.topUsers.map(([user, count]) => {
                const pct = Math.min(100, Math.round((count / (metrics.pending + metrics.overdue || 1)) * 100));
                return (
                  <div key={user} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-neutral-800 truncate max-w-xs">{user}</span>
                      <span className="font-mono text-neutral-500">
                        {count} assigned
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-blue-600 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search reference doc, stage, department, or owner..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Type Filter */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Workflow Types</option>
            <option value="RFQ Sourcing">RFQ Sourcing</option>
            <option value="ECR Approval">ECR Approval</option>
            <option value="Contract Lifecycle">Contract Lifecycle</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-indigo-500"
          >
            <option value="all">All Statuses</option>
            <option value="Pending">Pending Action</option>
            <option value="Overdue">Overdue</option>
            <option value="Completed">Completed</option>
            <option value="Failed">Failed / Rejected</option>
          </select>
        </div>
      </div>

      {/* Workflows Table */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Workflow Reference</th>
                <th className="px-3 py-3">Type</th>
                <th className="px-3 py-3">Department</th>
                <th className="px-3 py-3">Current Stage</th>
                <th className="px-3 py-3">Assigned Owner</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Elapsed</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <div className="space-y-2">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                      ))}
                    </div>
                  </td>
                </tr>
              ) : filteredWorkflows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-neutral-500">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-neutral-300" />
                    <p className="mt-2 text-xs font-medium text-neutral-900">No active workflows match query</p>
                  </td>
                </tr>
              ) : (
                filteredWorkflows.map((w) => {
                  return (
                    <tr key={w.id} className="hover:bg-neutral-50/80 transition">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-bold text-neutral-900">{w.refDoc}</p>
                        <p className="text-[10px] text-neutral-400">
                          {formatDateTime(w.lastUpdated)}
                        </p>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="rounded bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                          {w.type}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap text-neutral-700">
                        {w.department}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          {w.stage}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap text-neutral-800 font-medium">
                        {w.owner}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            w.status === "Completed"
                              ? "bg-emerald-50 text-emerald-700"
                              : w.status === "Overdue"
                              ? "bg-rose-50 text-rose-700"
                              : w.status === "Failed"
                              ? "bg-red-50 text-red-700"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {w.status}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap font-mono text-neutral-600">
                        {w.elapsedDays}d
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <Link
                          to={w.route}
                          className="inline-flex items-center gap-1 rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 transition"
                        >
                          <span>Inspect</span>
                          <ArrowRight className="h-3 w-3" />
                        </Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

