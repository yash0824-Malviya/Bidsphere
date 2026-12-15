import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  Clock,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  X,
  FileText,
  Activity,
} from "lucide-react";
import { Link } from "react-router-dom";

import { getRFQs, getRFQ, type RFQListRow } from "../../api/sourcing";
import {
  deriveRfqProcurementWorkflow,
  type RfqProcurementWorkflow,
} from "../../api/rfqProcurementWorkflow";
import { formatRfqOwnerFromDoc } from "../../config/roles";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatDate } from "../../utils/format";

interface EnrichedRfqRow extends RFQListRow {
  department?: string;
  category?: string;
  supplierCount: number;
  workflow: RfqProcurementWorkflow;
  slaStatus: "On Track" | "Delayed" | "Critical";
  pendingDays: number;
  assignedUser: string;
}

export default function RfqMonitoringPage() {
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [slaFilter, setSlaFilter] = useState("all");
  const [selectedRfqName, setSelectedRfqName] = useState<string | null>(null);

  // 1. Fetch RFQs
  const { data: rawRfqs = [], isLoading } = useQuery({
    queryKey: ["admin-rfq-monitoring-list"],
    queryFn: () => getRFQs({ limit: 100 }),
    staleTime: 60_000,
  });

  // 2. Fetch selected RFQ details for the detail drawer
  const { data: selectedRfqDoc, isLoading: loadingDetail } = useQuery({
    queryKey: ["admin-rfq-detail", selectedRfqName],
    queryFn: () => (selectedRfqName ? getRFQ(selectedRfqName) : null),
    enabled: Boolean(selectedRfqName),
  });

  // Enrich rows with workflow & SLA status
  const enrichedRfqs = useMemo<EnrichedRfqRow[]>(() => {
    return rawRfqs.map((row) => {
      const workflow = deriveRfqProcurementWorkflow({
        transactionDate: row.modified,
        rfqStatus: row.status || undefined,
        supplierCount: 1, // list preview
        respondedCount: 0,
        hasQuotations: false,
        hasAnalysis: false,
        poExists: row.status === "PO Created",
      });

      // Calculate days pending from modified
      const modifiedDate = row.modified ? new Date(row.modified) : new Date();
      const now = new Date();
      const diffMs = Math.max(0, now.getTime() - modifiedDate.getTime());
      const pendingDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      let slaStatus: "On Track" | "Delayed" | "Critical" = "On Track";
      if (row.status !== "Completed" && row.status !== "PO Created") {
        if (pendingDays >= 5) {
          slaStatus = "Critical";
        } else if (pendingDays >= 2) {
          slaStatus = "Delayed";
        }
      }

      return {
        ...row,
        department: "Procurement",
        category: "General Sourcing",
        supplierCount: 1,
        workflow,
        slaStatus,
        pendingDays,
        assignedUser: formatRfqOwnerFromDoc(row),
      };
    });
  }, [rawRfqs]);

  // Filters
  const filteredRfqs = useMemo(() => {
    const q = search.toLowerCase().trim();
    return enrichedRfqs.filter((r) => {
      const matchSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        (r.status && r.status.toLowerCase().includes(q)) ||
        r.assignedUser.toLowerCase().includes(q) ||
        r.workflow.currentStage.toLowerCase().includes(q);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "open" && r.status !== "Completed" && r.status !== "Cancelled") ||
        (statusFilter === "completed" && r.status === "Completed") ||
        (statusFilter === "delayed" && r.slaStatus !== "On Track");

      const matchStage =
        stageFilter === "all" || r.workflow.currentStage.toLowerCase().includes(stageFilter.toLowerCase());

      const matchSla = slaFilter === "all" || r.slaStatus === slaFilter;

      return matchSearch && matchStatus && matchStage && matchSla;
    });
  }, [enrichedRfqs, search, statusFilter, stageFilter, slaFilter]);

  // Selected RFQ Workflow Detail
  const selectedWorkflow = useMemo(() => {
    if (!selectedRfqDoc) return null;
    return deriveRfqProcurementWorkflow({
      transactionDate: selectedRfqDoc.transaction_date || selectedRfqDoc.modified,
      rfqStatus: selectedRfqDoc.status,
      supplierCount: selectedRfqDoc.suppliers?.length ?? 0,
      respondedCount: 0,
      hasQuotations: false,
      hasAnalysis: false,
      poExists: (selectedRfqDoc.status as string) === "PO Created",
      currentOwnerOverride: formatRfqOwnerFromDoc(selectedRfqDoc),
    });
  }, [selectedRfqDoc]);

  // KPIs
  const stats = useMemo(() => {
    let open = 0;
    let delayed = 0;
    let critical = 0;
    for (const r of enrichedRfqs) {
      if (r.status !== "Completed" && r.status !== "Cancelled") open++;
      if (r.slaStatus === "Delayed") delayed++;
      if (r.slaStatus === "Critical") critical++;
    }
    return {
      total: enrichedRfqs.length,
      open,
      delayed,
      critical,
    };
  }, [enrichedRfqs]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
              <Activity className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Live RFQ Monitoring Center
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Real-time tracking of procurement lifecycles, stage bottlenecks, responsible actors, and SLA delays.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Total RFQs
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900">{stats.total}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
            <FileText className="h-3.5 w-3.5 text-blue-500" />
            <span>Sourcing requests</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            In-Progress RFQs
          </p>
          <p className="mt-1 text-2xl font-bold text-blue-600">{stats.open}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-blue-600">
            <Clock className="h-3.5 w-3.5" />
            <span>Active workflow stages</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            SLA Delayed
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.delayed}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Pending &gt; 48 hours</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Critical Bottlenecks
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stats.critical}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600">
            <XCircle className="h-3.5 w-3.5" />
            <span>Exceeded 5 days pending</span>
          </div>
        </div>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search by RFQ number, status, assigned user, or stage..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-blue-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Statuses</option>
            <option value="open">Active / In-Progress</option>
            <option value="completed">Completed</option>
            <option value="delayed">Delayed / Overdue</option>
          </select>

          {/* Stage Filter */}
          <select
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Stages</option>
            <option value="Material Request">Material Request</option>
            <option value="RFQ Created">RFQ Created</option>
            <option value="Supplier Invitation">Supplier Invitation</option>
            <option value="AI Analysis">AI Analysis</option>
            <option value="Legal Review">Legal Review</option>
            <option value="Finance Review">Finance Review</option>
            <option value="Purchase Order">Purchase Order</option>
          </select>

          {/* SLA Filter */}
          <select
            value={slaFilter}
            onChange={(e) => setSlaFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-blue-500"
          >
            <option value="all">All SLA Statuses</option>
            <option value="On Track">On Track</option>
            <option value="Delayed">Delayed</option>
            <option value="Critical">Critical</option>
          </select>
        </div>
      </div>

      {/* RFQ Monitoring Table */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">RFQ Number</th>
                <th className="px-3 py-3">Current Stage</th>
                <th className="px-3 py-3">Pending With</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">SLA Status</th>
                <th className="px-3 py-3">Last Activity</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="p-4">
                    <div className="space-y-2">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                      ))}
                    </div>
                  </td>
                </tr>
              ) : filteredRfqs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-neutral-500">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-neutral-300" />
                    <p className="mt-2 text-xs font-medium text-neutral-900">No RFQs found</p>
                    <p className="text-[11px] text-neutral-500">
                      Try adjusting your search query or filters.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredRfqs.map((rfq) => {
                  return (
                    <tr
                      key={rfq.name}
                      onClick={() => setSelectedRfqName(rfq.name)}
                      className="hover:bg-neutral-50/80 transition cursor-pointer"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-xs font-bold text-neutral-900">{rfq.name}</p>
                        <p className="text-[10px] text-neutral-400">
                          Owner: {rfq.assignedUser}
                        </p>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="rounded bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
                          {rfq.workflow.currentStage}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="font-medium text-neutral-800">
                          {rfq.workflow.currentOwner || rfq.assignedUser}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            rfq.status === "Completed" || rfq.status === "PO Created"
                              ? "bg-emerald-50 text-emerald-700"
                              : rfq.status === "Cancelled"
                              ? "bg-neutral-100 text-neutral-600"
                              : "bg-blue-50 text-blue-700"
                          }`}
                        >
                          {rfq.status || "Draft"}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            rfq.slaStatus === "On Track"
                              ? "bg-emerald-50 text-emerald-700"
                              : rfq.slaStatus === "Delayed"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          {rfq.slaStatus === "Critical" ? (
                            <XCircle className="h-3 w-3" />
                          ) : rfq.slaStatus === "Delayed" ? (
                            <AlertTriangle className="h-3 w-3" />
                          ) : (
                            <CheckCircle2 className="h-3 w-3" />
                          )}
                          {rfq.slaStatus} ({rfq.pendingDays}d)
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap text-neutral-500">
                        {rfq.modified ? formatDate(rfq.modified) : "—"}
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedRfqName(rfq.name);
                          }}
                          className="rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 transition"
                        >
                          View Lifecycle
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* RFQ Lifecycle Detail Modal / Drawer */}
      {selectedRfqName ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-4xl rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-neutral-100 pb-4 flex-shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <Activity className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-bold text-neutral-900">{selectedRfqName}</h3>
                    <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                      {selectedWorkflow?.currentStage || "Analyzing Stage"}
                    </span>
                  </div>
                  <p className="text-xs text-neutral-500">
                    Comprehensive RFQ Lifecycle & End-to-End Audit View
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedRfqName(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto py-5 space-y-6">
              {loadingDetail || !selectedWorkflow ? (
                <div className="space-y-4">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-16 w-full rounded-lg" />
                  ))}
                </div>
              ) : (
                <>
                  {/* Summary Bar */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-xl bg-neutral-50 p-4 text-xs">
                    <div>
                      <p className="text-[10px] uppercase font-semibold text-neutral-400">Currently Pending With</p>
                      <p className="mt-1 text-xs font-bold text-neutral-900">
                        {selectedWorkflow.currentOwner}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-semibold text-neutral-400">Next Approver / Action</p>
                      <p className="mt-1 text-xs font-bold text-neutral-900">
                        {selectedWorkflow.nextApprover}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-semibold text-neutral-400">Overall Workflow Status</p>
                      <p className="mt-1 text-xs font-bold text-blue-700">
                        {selectedWorkflow.workflowStatus}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] uppercase font-semibold text-neutral-400">Supplier Count</p>
                      <p className="mt-1 text-xs font-bold text-neutral-900">
                        {selectedRfqDoc?.suppliers?.length ?? 0} Invited
                      </p>
                    </div>
                  </div>

                  {/* Complete 10-Stage Lifecycle Stepper */}
                  <div>
                    <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700 mb-3">
                      End-to-End Sourcing & Procurement Lifecycle
                    </h4>
                    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
                      <div className="space-y-4">
                        {selectedWorkflow.stages.map((stage, idx) => {
                          const isCompleted = stage.state === "completed";
                          const isCurrent = stage.state === "current";
                          const isRejected = stage.state === "rejected";

                          return (
                            <div key={stage.id} className="flex items-start gap-3">
                              {/* Step Icon */}
                              <div className="flex flex-col items-center">
                                <div
                                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                                    isCompleted
                                      ? "bg-emerald-100 text-emerald-700"
                                      : isCurrent
                                      ? "bg-blue-600 text-white ring-4 ring-blue-100"
                                      : isRejected
                                      ? "bg-rose-100 text-rose-700"
                                      : "bg-neutral-100 text-neutral-400"
                                  }`}
                                >
                                  {isCompleted ? (
                                    <CheckCircle2 className="h-4 w-4" />
                                  ) : isRejected ? (
                                    <XCircle className="h-4 w-4" />
                                  ) : (
                                    idx + 1
                                  )}
                                </div>
                                {idx < selectedWorkflow.stages.length - 1 && (
                                  <div
                                    className={`w-0.5 h-6 mt-1 ${
                                      isCompleted ? "bg-emerald-300" : "bg-neutral-200"
                                    }`}
                                  />
                                )}
                              </div>

                              {/* Step Details */}
                              <div className="flex-1 pb-1">
                                <div className="flex items-center justify-between">
                                  <p
                                    className={`text-xs font-bold ${
                                      isCurrent
                                        ? "text-blue-700"
                                        : isCompleted
                                        ? "text-neutral-900"
                                        : "text-neutral-500"
                                    }`}
                                  >
                                    {stage.label}
                                  </p>
                                  <span
                                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                                      isCompleted
                                        ? "bg-emerald-50 text-emerald-700"
                                        : isCurrent
                                        ? "bg-blue-50 text-blue-700"
                                        : isRejected
                                        ? "bg-rose-50 text-rose-700"
                                        : "bg-neutral-50 text-neutral-400"
                                    }`}
                                  >
                                    {stage.state}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-neutral-500">
                                  {stage.meta || (isCurrent ? `Pending with ${selectedWorkflow.currentOwner}` : "Awaiting progression")}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Included Items Master */}
                  {selectedRfqDoc?.items && selectedRfqDoc.items.length > 0 && (
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-neutral-700 mb-2">
                        Line Items ({selectedRfqDoc.items.length})
                      </h4>
                      <div className="rounded-lg border border-neutral-200 overflow-hidden">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-neutral-50 border-b border-neutral-200 text-[10px] uppercase font-semibold text-neutral-500">
                            <tr>
                              <th className="px-3 py-2">Item Code</th>
                              <th className="px-3 py-2">Description</th>
                              <th className="px-3 py-2 text-right">Quantity</th>
                              <th className="px-3 py-2">UOM</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-neutral-100">
                            {selectedRfqDoc.items.map((item, idx) => (
                              <tr key={idx} className="hover:bg-neutral-50">
                                <td className="px-3 py-2 font-mono font-medium text-neutral-900">
                                  {item.item_code}
                                </td>
                                <td className="px-3 py-2 text-neutral-600 truncate max-w-xs">
                                  {item.item_name || item.description || "—"}
                                </td>
                                <td className="px-3 py-2 text-right font-medium text-neutral-900">
                                  {item.qty}
                                </td>
                                <td className="px-3 py-2 text-neutral-500">{item.uom || "Nos"}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Footer with Direct Action Link */}
            <div className="flex items-center justify-between border-t border-neutral-100 pt-4 flex-shrink-0">
              <Link
                to={`/sourcing/rfq/${selectedRfqName}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800"
              >
                <span>Open in Sourcing Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>

              <button
                onClick={() => setSelectedRfqName(null)}
                className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800"
              >
                Close View
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

