import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  Search,
  RefreshCw,
  CheckCircle2,
  Clock,
  ShieldAlert,
  Download,
  Copy,
  Check,
  X,
  FileCode,
  RotateCcw,
} from "lucide-react";
import toast from "react-hot-toast";

import {
  getSystemErrors,
  updateSystemErrorState,
  retrySystemError,
  type SystemErrorItem,
  type SystemModule,
  type ErrorSeverity,
  type ErrorStatus,
} from "../../api/systemErrors";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatDateTime } from "../../utils/format";

const MODULES: SystemModule[] = [
  "RFQ",
  "AI Evaluation",
  "ECR",
  "CLM",
  "Finance",
  "Procurement",
  "Warehouse",
  "ERPNext / API",
  "Integration",
  "Workflow",
];

export default function SystemErrorsPage() {
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState<string>("all");
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  const [selectedError, setSelectedError] = useState<SystemErrorItem | null>(null);
  const [copied, setCopied] = useState(false);

  const { data: errors = [], isLoading, isRefetching } = useQuery({
    queryKey: ["admin-system-errors"],
    queryFn: () => getSystemErrors(150),
    staleTime: 30_000,
  });

  const retryMutation = useMutation({
    mutationFn: (errorId: string) => retrySystemError(errorId),
    onSuccess: (_, errorId) => {
      toast.success("Safe retry triggered. Status set to Investigating.");
      queryClient.invalidateQueries({ queryKey: ["admin-system-errors"] });
      if (selectedError && selectedError.id === errorId) {
        setSelectedError((prev) =>
          prev
            ? {
                ...prev,
                status: "Investigating",
                retryCount: prev.retryCount + 1,
                lastRetry: new Date().toISOString(),
              }
            : null
        );
      }
    },
  });

  function handleStatusChange(errorId: string, nextStatus: ErrorStatus) {
    updateSystemErrorState(errorId, { status: nextStatus });
    toast.success(`Error marked as ${nextStatus}`);
    queryClient.invalidateQueries({ queryKey: ["admin-system-errors"] });
    if (selectedError && selectedError.id === errorId) {
      setSelectedError((prev) => (prev ? { ...prev, status: nextStatus } : null));
    }
  }

  function handleAssigneeChange(errorId: string, assignee: string) {
    updateSystemErrorState(errorId, { assignee });
    toast.success("Assignee updated");
    queryClient.invalidateQueries({ queryKey: ["admin-system-errors"] });
    if (selectedError && selectedError.id === errorId) {
      setSelectedError((prev) => (prev ? { ...prev, assignee } : null));
    }
  }

  function handleCopyTrace(trace: string) {
    navigator.clipboard.writeText(trace);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
    toast.success("Trace copied to clipboard (credentials sanitized)");
  }

  function handleExport() {
    const jsonStr = JSON.stringify(errors, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bidsphere-system-errors-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success("Exported system error logs");
  }

  // Filter errors
  const filteredErrors = useMemo(() => {
    const q = search.toLowerCase().trim();
    return errors.filter((err) => {
      const matchSearch =
        !q ||
        err.id.toLowerCase().includes(q) ||
        err.errorDescription.toLowerCase().includes(q) ||
        (err.relatedRecord && err.relatedRecord.toLowerCase().includes(q)) ||
        err.responsibleUser.toLowerCase().includes(q);

      const matchModule = moduleFilter === "all" || err.module === moduleFilter;
      const matchSeverity = severityFilter === "all" || err.severity === severityFilter;
      const matchStatus = statusFilter === "all" || err.status === statusFilter;

      return matchSearch && matchModule && matchSeverity && matchStatus;
    });
  }, [errors, search, moduleFilter, severityFilter, statusFilter]);

  // KPIs
  const stats = useMemo(() => {
    let openCount = 0;
    let criticalCount = 0;
    let investigatingCount = 0;
    for (const e of errors) {
      if (e.status === "Open") openCount++;
      if (e.status === "Investigating") investigatingCount++;
      if (e.severity === "Critical") criticalCount++;
    }
    return {
      total: errors.length,
      open: openCount,
      critical: criticalCount,
      investigating: investigatingCount,
    };
  }, [errors]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
              <ShieldAlert className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              System Error & Exception Center
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Centralized monitoring of ERPNext runtime exceptions, workflow failures, and platform errors.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => queryClient.invalidateQueries({ queryKey: ["admin-system-errors"] })}
            disabled={isRefetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 shadow-sm hover:bg-neutral-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-neutral-900 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export Logs
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Total Logged Errors
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900">{stats.total}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
            <FileCode className="h-3.5 w-3.5 text-neutral-400" />
            <span>Captured from ERP Error Log</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Open Exceptions
          </p>
          <p className="mt-1 text-2xl font-bold text-rose-600">{stats.open}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600">
            <AlertTriangle className="h-3.5 w-3.5" />
            <span>Requires administrative action</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Critical Severity
          </p>
          <p className="mt-1 text-2xl font-bold text-red-700">{stats.critical}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-red-600">
            <ShieldAlert className="h-3.5 w-3.5" />
            <span>High impact failure</span>
          </div>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Investigating
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">{stats.investigating}</p>
          <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600">
            <Clock className="h-3.5 w-3.5" />
            <span>In-progress retry / review</span>
          </div>
        </div>
      </div>

      {/* Filter and Search */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search error message, ID, or related record (e.g. RFQ-001)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-rose-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Module Filter */}
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-rose-500"
          >
            <option value="all">All Modules</option>
            {MODULES.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          {/* Severity Filter */}
          <select
            value={severityFilter}
            onChange={(e) => setSeverityFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-rose-500"
          >
            <option value="all">All Severities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-rose-500"
          >
            <option value="all">All Statuses</option>
            <option value="Open">Open</option>
            <option value="Investigating">Investigating</option>
            <option value="Resolved">Resolved</option>
          </select>
        </div>
      </div>

      {/* Errors Table */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Error ID & Timestamp</th>
                <th className="px-3 py-3">Module</th>
                <th className="px-3 py-3">Severity</th>
                <th className="px-3 py-3">Related Record</th>
                <th className="px-4 py-3">Description</th>
                <th className="px-3 py-3">Status</th>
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
              ) : filteredErrors.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-neutral-500">
                    <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-500" />
                    <p className="mt-2 text-xs font-medium text-neutral-900">
                      No system exceptions found
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      System runtime is healthy or filters matched zero records.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredErrors.map((err) => {
                  return (
                    <tr
                      key={err.id}
                      className="hover:bg-neutral-50/80 transition cursor-pointer"
                      onClick={() => setSelectedError(err)}
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-mono text-[11px] font-semibold text-neutral-900">
                          {err.id}
                        </p>
                        <p className="text-[10px] text-neutral-400">
                          {formatDateTime(err.timestamp)}
                        </p>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="rounded bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                          {err.module}
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <SeverityBadge severity={err.severity} />
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        {err.relatedRecord ? (
                          <span className="rounded bg-indigo-50 px-2 py-0.5 text-[10px] font-mono text-indigo-700 font-semibold">
                            {err.relatedRecord}
                          </span>
                        ) : (
                          <span className="text-neutral-400">—</span>
                        )}
                      </td>

                      <td className="px-4 py-3 max-w-md">
                        <p className="truncate text-xs text-neutral-800 font-medium" title={err.errorDescription}>
                          {err.errorDescription}
                        </p>
                        <p className="text-[10px] text-neutral-400 truncate">
                          User: {err.responsibleUser}
                        </p>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <StatusBadge status={err.status} />
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedError(err);
                          }}
                          className="rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 transition"
                        >
                          Inspect Trace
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

      {/* Error Details Modal */}
      {selectedError ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-3xl rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-rose-50 text-rose-700">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-neutral-900">{selectedError.id}</h3>
                    <SeverityBadge severity={selectedError.severity} />
                    <StatusBadge status={selectedError.status} />
                  </div>
                  <p className="text-[11px] text-neutral-500">
                    Module: {selectedError.module} • {formatDateTime(selectedError.timestamp)}
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedError(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto py-4 space-y-4">
              {/* Quick Info Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-lg bg-neutral-50 p-3 text-xs">
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Related Record</p>
                  <p className="mt-0.5 font-mono font-medium text-neutral-900">
                    {selectedError.relatedRecord || "None"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Responsible User</p>
                  <p className="mt-0.5 font-medium text-neutral-900 truncate">
                    {selectedError.responsibleUser}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Retry Count</p>
                  <p className="mt-0.5 font-medium text-neutral-900">{selectedError.retryCount}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Last Retry</p>
                  <p className="mt-0.5 font-medium text-neutral-900 truncate">
                    {selectedError.lastRetry ? formatDateTime(selectedError.lastRetry) : "Never"}
                  </p>
                </div>
              </div>

              {/* Sanitize Alert Banner */}
              <div className="flex items-center justify-between rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                <span className="flex items-center gap-1.5">
                  <ShieldAlert className="h-4 w-4 text-amber-600 flex-shrink-0" />
                  <span>Security Sanitized: API tokens, bearer keys, and secrets have been redacted.</span>
                </span>
                <button
                  onClick={() => handleCopyTrace(selectedError.fullTrace)}
                  className="inline-flex items-center gap-1 font-semibold text-amber-900 hover:underline"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "Copied" : "Copy Trace"}
                </button>
              </div>

              {/* Trace View */}
              <div>
                <p className="text-xs font-semibold text-neutral-800 mb-1">Full Exception Traceback</p>
                <pre className="max-h-72 overflow-x-auto rounded-lg bg-neutral-900 p-3 font-mono text-[11px] leading-relaxed text-neutral-200">
                  {selectedError.fullTrace || "No traceback content recorded."}
                </pre>
              </div>

              {/* Status Update & Safe Actions */}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-t border-neutral-100 pt-4">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-neutral-700">Set Status:</label>
                    <select
                      value={selectedError.status}
                      onChange={(e) =>
                        handleStatusChange(selectedError.id, e.target.value as ErrorStatus)
                      }
                      className="rounded-md border border-neutral-300 px-2 py-1 text-xs text-neutral-900 focus:outline-none bg-white"
                    >
                      <option value="Open">Open</option>
                      <option value="Investigating">Investigating</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2">
                    <label className="text-xs font-medium text-neutral-700">Assignee:</label>
                    <input
                      type="text"
                      placeholder="Admin username"
                      value={selectedError.assignee || ""}
                      onChange={(e) => handleAssigneeChange(selectedError.id, e.target.value)}
                      className="rounded-md border border-neutral-300 px-2 py-1 text-xs text-neutral-900 focus:outline-none bg-white w-28"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => retryMutation.mutate(selectedError.id)}
                    disabled={retryMutation.isPending}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 transition"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Safe Retry
                  </button>

                  {selectedError.status !== "Resolved" ? (
                    <button
                      onClick={() => handleStatusChange(selectedError.id, "Resolved")}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 transition"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Mark Resolved
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SeverityBadge({ severity }: { severity: ErrorSeverity }) {
  if (severity === "Critical") {
    return (
      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-800">
        Critical
      </span>
    );
  }
  if (severity === "High") {
    return (
      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
        High
      </span>
    );
  }
  if (severity === "Medium") {
    return (
      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
        Medium
      </span>
    );
  }
  return (
    <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-600">
      Low
    </span>
  );
}

function StatusBadge({ status }: { status: ErrorStatus }) {
  if (status === "Resolved") {
    return (
      <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
        Resolved
      </span>
    );
  }
  if (status === "Investigating") {
    return (
      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
        Investigating
      </span>
    );
  }
  return (
    <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
      Open
    </span>
  );
}

