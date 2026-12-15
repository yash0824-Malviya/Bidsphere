import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  GitPullRequest,
  FileSignature,
  Search,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ArrowRight,
  X,
  PenTool,
} from "lucide-react";
import { Link } from "react-router-dom";

import { fetchECRList } from "../../api/ecr";
import { getClmList, clmTitle, clmStatus, type ClmRecord } from "../../api/clm";
import { canonicalECRStage, formatECRNumber } from "../../config/ecrRoles";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatDate } from "../../utils/format";
import type { EngineeringChangeRequest } from "../../types/erpnext";

export default function EcrClmMonitoringPage() {
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const [activeTab, setActiveTab] = useState<"ecr" | "clm">("ecr");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedEcr, setSelectedEcr] = useState<EngineeringChangeRequest | null>(null);
  const [selectedContract, setSelectedContract] = useState<ClmRecord | null>(null);

  // 1. Fetch ECRs
  const { data: ecrList = [], isLoading: loadingEcr } = useQuery({
    queryKey: ["admin-ecr-monitoring-list"],
    queryFn: () => fetchECRList(),
    staleTime: 60_000,
  });

  // 2. Fetch CLM Contracts
  const { data: clmData, isLoading: loadingClm } = useQuery({
    queryKey: ["admin-clm-monitoring-list"],
    queryFn: () => getClmList("Contract"),
    staleTime: 60_000,
  });
  const contractList = clmData?.records ?? [];

  // Filtered ECRs
  const filteredEcrs = useMemo(() => {
    const q = search.toLowerCase().trim();
    return ecrList.filter((ecr) => {
      const num = (ecr.ecr_number || ecr.name || "").toLowerCase();
      const title = (ecr.ecr_title || "").toLowerCase();
      const dept = (ecr.requesting_department || "").toLowerCase();
      const owner = (ecr.ecr_owner || ecr.owner || "").toLowerCase();
      const stage = (ecr.select_pxfp || "").toLowerCase();

      const matchSearch =
        !q || num.includes(q) || title.includes(q) || dept.includes(q) || owner.includes(q);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "open" && !stage.includes("approved") && !stage.includes("rejected")) ||
        (statusFilter === "approved" && stage.includes("approved")) ||
        (statusFilter === "review" && (stage.includes("review") || stage.includes("pending")));

      return matchSearch && matchStatus;
    });
  }, [ecrList, search, statusFilter]);

  // Filtered Contracts
  const filteredContracts = useMemo(() => {
    const q = search.toLowerCase().trim();
    return contractList.filter((c) => {
      const name = (c.name || "").toLowerCase();
      const title = (clmTitle(c) || "").toLowerCase();
      const status = (clmStatus(c) || "").toLowerCase();
      const owner = typeof c.owner === "string" ? c.owner.toLowerCase() : "";

      const matchSearch =
        !q || name.includes(q) || title.includes(q) || owner.includes(q);

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && (status.includes("active") || status.includes("executed"))) ||
        (statusFilter === "review" && (status.includes("review") || status.includes("pending"))) ||
        (statusFilter === "draft" && status.includes("draft"));

      return matchSearch && matchStatus;
    });
  }, [contractList, search, statusFilter]);

  // ECR KPIs
  const ecrStats = useMemo(() => {
    let pendingApproval = 0;
    let inReview = 0;
    let highPriority = 0;
    for (const e of ecrList) {
      const stage = (e.select_pxfp || "").toLowerCase();
      if (stage.includes("approval") || stage.includes("pending")) pendingApproval++;
      if (stage.includes("review")) inReview++;
      if (e.priority === "High" || e.priority === "Critical") highPriority++;
    }
    return {
      total: ecrList.length,
      pendingApproval,
      inReview,
      highPriority,
    };
  }, [ecrList]);

  // CLM KPIs
  const clmStats = useMemo(() => {
    let executed = 0;
    let inReview = 0;
    let draft = 0;
    for (const c of contractList) {
      const st = (clmStatus(c) || "").toLowerCase();
      if (st.includes("active") || st.includes("executed")) executed++;
      else if (st.includes("review") || st.includes("pending")) inReview++;
      else draft++;
    }
    return {
      total: contractList.length,
      executed,
      inReview,
      draft,
    };
  }, [contractList]);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <GitPullRequest className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              ECR & CLM Lifecycle Monitoring
            </h1>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            System-wide oversight for Engineering Change Requests (ECR) and Contract Lifecycle Management (CLM).
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100 p-1">
          <button
            onClick={() => {
              setActiveTab("ecr");
              setSearch("");
              setStatusFilter("all");
            }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${activeTab === "ecr"
              ? "bg-white text-indigo-700 shadow-sm"
              : "text-neutral-600 hover:text-neutral-900"
              }`}
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            <span>ECR Monitoring ({ecrList.length})</span>
          </button>
          <button
            onClick={() => {
              setActiveTab("clm");
              setSearch("");
              setStatusFilter("all");
            }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${activeTab === "clm"
              ? "bg-white text-indigo-700 shadow-sm"
              : "text-neutral-600 hover:text-neutral-900"
              }`}
          >
            <FileSignature className="h-3.5 w-3.5" />
            <span>CLM Monitoring ({contractList.length})</span>
          </button>
        </div>
      </div>

      {activeTab === "ecr" ? (
        <>
          {/* ECR KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Total ECRs
              </p>
              <p className="mt-1 text-2xl font-bold text-neutral-900">{ecrStats.total}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <GitPullRequest className="h-3.5 w-3.5 text-indigo-500" />
                <span>All engineering changes</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                In Technical Review
              </p>
              <p className="mt-1 text-2xl font-bold text-blue-600">{ecrStats.inReview}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-blue-600">
                <Clock className="h-3.5 w-3.5" />
                <span>Engineering & quality reviews</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Pending Approvals
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{ecrStats.pendingApproval}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Manager & finance gates</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                High Priority Changes
              </p>
              <p className="mt-1 text-2xl font-bold text-rose-600">{ecrStats.highPriority}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-rose-600">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Critical production impact</span>
              </div>
            </div>
          </div>

          {/* Search and Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search ECR number, title, department, or owner..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-indigo-500"
            >
              <option value="all">All ECR Stages</option>
              <option value="open">Active / In-Progress</option>
              <option value="review">Technical Review</option>
              <option value="approved">Approved</option>
            </select>
          </div>

          {/* ECR Table */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">ECR Number & Title</th>
                    <th className="px-3 py-3">Department</th>
                    <th className="px-3 py-3">Requested By</th>
                    <th className="px-3 py-3">Current Stage</th>
                    <th className="px-3 py-3">Priority</th>
                    <th className="px-3 py-3">RFQ Required</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {loadingEcr ? (
                    <tr>
                      <td colSpan={7} className="p-4">
                        <div className="space-y-2">
                          {[1, 2, 3, 4, 5].map((i) => (
                            <Skeleton key={i} className="h-10 w-full" />
                          ))}
                        </div>
                      </td>
                    </tr>
                  ) : filteredEcrs.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-12 text-center text-neutral-500">
                        <GitPullRequest className="mx-auto h-8 w-8 text-neutral-300" />
                        <p className="mt-2 text-xs font-medium text-neutral-900">No ECRs found</p>
                      </td>
                    </tr>
                  ) : (
                    filteredEcrs.map((ecr) => {
                      const stage = canonicalECRStage(ecr.select_pxfp);
                      const isApproved = (ecr.select_pxfp || "").toLowerCase().includes("approved");
                      return (
                        <tr
                          key={ecr.name}
                          onClick={() => setSelectedEcr(ecr)}
                          className="hover:bg-neutral-50/80 transition cursor-pointer"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-bold text-neutral-900">
                              {formatECRNumber(ecr)}
                            </p>
                            <p className="text-[11px] text-neutral-500 truncate max-w-xs">
                              {ecr.ecr_title || "Untitled Engineering Change"}
                            </p>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-neutral-700">
                            {ecr.requesting_department || "Engineering"}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-neutral-600">
                            {ecr.ecr_owner || ecr.owner || "—"}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isApproved
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-indigo-50 text-indigo-700"
                                }`}
                            >
                              {ecr.select_pxfp || stage || "Submitted"}
                            </span>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${ecr.priority === "High" || ecr.priority === "Critical"
                                ? "bg-rose-50 text-rose-700"
                                : "bg-neutral-100 text-neutral-600"
                                }`}
                            >
                              {ecr.priority || "Medium"}
                            </span>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span className="text-[11px] text-neutral-600 font-medium">
                              {ecr.rfq_required ? "Yes (RFQ Triggered)" : "No"}
                            </span>
                          </td>

                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedEcr(ecr);
                              }}
                              className="rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 transition"
                            >
                              Inspect Details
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
        </>
      ) : (
        <>
          {/* CLM KPI Cards */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Total Contracts
              </p>
              <p className="mt-1 text-2xl font-bold text-neutral-900">{clmStats.total}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <FileSignature className="h-3.5 w-3.5 text-blue-500" />
                <span>Legal agreements</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                In Review / Approvals
              </p>
              <p className="mt-1 text-2xl font-bold text-amber-600">{clmStats.inReview}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-amber-600">
                <Clock className="h-3.5 w-3.5" />
                <span>Legal & finance gates</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Active / Executed
              </p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{clmStats.executed}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-emerald-600">
                <CheckCircle2 className="h-3.5 w-3.5" />
                <span>Fully signed & binding</span>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
              <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
                Draft Agreements
              </p>
              <p className="mt-1 text-2xl font-bold text-neutral-700">{clmStats.draft}</p>
              <div className="mt-2 flex items-center gap-1.5 text-[11px] text-neutral-500">
                <PenTool className="h-3.5 w-3.5" />
                <span>Pending initial submission</span>
              </div>
            </div>
          </div>

          {/* CLM Search and Filters */}
          <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <input
                type="text"
                placeholder="Search contract number, title, or owner..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-blue-500 focus:bg-white focus:outline-none"
              />
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-xs text-neutral-700 focus:outline-none focus:border-blue-500"
            >
              <option value="all">All Contract Statuses</option>
              <option value="active">Active / Executed</option>
              <option value="review">In Review / Signatures</option>
              <option value="draft">Drafts</option>
            </select>
          </div>

          {/* CLM Table */}
          <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
                  <tr>
                    <th className="px-4 py-3">Contract ID & Title</th>
                    <th className="px-3 py-3">Owner</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3">Expiry Date</th>
                    <th className="px-3 py-3">Last Modified</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {loadingClm ? (
                    <tr>
                      <td colSpan={6} className="p-4">
                        <div className="space-y-2">
                          {[1, 2, 3, 4, 5].map((i) => (
                            <Skeleton key={i} className="h-10 w-full" />
                          ))}
                        </div>
                      </td>
                    </tr>
                  ) : filteredContracts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-neutral-500">
                        <FileSignature className="mx-auto h-8 w-8 text-neutral-300" />
                        <p className="mt-2 text-xs font-medium text-neutral-900">No contracts found</p>
                      </td>
                    </tr>
                  ) : (
                    filteredContracts.map((c) => {
                      const title = clmTitle(c);
                      const status = clmStatus(c);
                      const isExecuted =
                        status.toLowerCase().includes("active") ||
                        status.toLowerCase().includes("executed");
                      return (
                        <tr
                          key={c.name}
                          onClick={() => setSelectedContract(c)}
                          className="hover:bg-neutral-50/80 transition cursor-pointer"
                        >
                          <td className="px-4 py-3 whitespace-nowrap">
                            <p className="font-mono text-xs font-bold text-neutral-900">{c.name}</p>
                            <p className="text-[11px] text-neutral-500 truncate max-w-xs">
                              {title}
                            </p>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-neutral-700">
                            {typeof c.owner === "string" ? c.owner : "—"}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${isExecuted
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-blue-50 text-blue-700"
                                }`}
                            >
                              {status || "Draft"}
                            </span>
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-neutral-600">
                            {c.end_date ? formatDate(String(c.end_date)) : "—"}
                          </td>

                          <td className="px-3 py-3 whitespace-nowrap text-neutral-500">
                            {c.modified ? formatDate(String(c.modified)) : "—"}
                          </td>

                          <td className="px-3 py-3 text-right whitespace-nowrap">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedContract(c);
                              }}
                              className="rounded-md border border-neutral-200 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:bg-neutral-100 transition"
                            >
                              Inspect Details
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
        </>
      )}

      {/* ECR Detail Modal */}
      {selectedEcr ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
                  <GitPullRequest className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">{formatECRNumber(selectedEcr)}</h3>
                  <p className="text-[11px] text-neutral-500">{selectedEcr.ecr_title || "Untitled"}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedEcr(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-lg bg-neutral-50 p-3">
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Department</p>
                  <p className="mt-0.5 font-medium text-neutral-900">{selectedEcr.requesting_department || "—"}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Requested By</p>
                  <p className="mt-0.5 font-medium text-neutral-900">{selectedEcr.ecr_owner || selectedEcr.owner || "—"}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Current Stage</p>
                  <p className="mt-0.5 font-bold text-indigo-700">{selectedEcr.select_pxfp || "Submitted"}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Priority</p>
                  <p className="mt-0.5 font-medium text-neutral-900">{selectedEcr.priority || "Medium"}</p>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-neutral-800">Operational Impacts</p>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px] text-neutral-600">
                  <div className="p-2 rounded border border-neutral-100 bg-neutral-50">
                    <span className="font-semibold text-neutral-800">Manufacturing:</span>{" "}
                    {selectedEcr.manufacturing_impact || "None identified"}
                  </div>
                  <div className="p-2 rounded border border-neutral-100 bg-neutral-50">
                    <span className="font-semibold text-neutral-800">Tooling:</span>{" "}
                    {selectedEcr.tooling_impact || "None identified"}
                  </div>
                  <div className="p-2 rounded border border-neutral-100 bg-neutral-50">
                    <span className="font-semibold text-neutral-800">Quality:</span>{" "}
                    {selectedEcr.quality_impact || "None identified"}
                  </div>
                  <div className="p-2 rounded border border-neutral-100 bg-neutral-50">
                    <span className="font-semibold text-neutral-800">Customer Delivery:</span>{" "}
                    {selectedEcr.delivery_impact || "None identified"}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-neutral-100 pt-3 flex-shrink-0">
              <Link
                to={`/ecr/${selectedEcr.name}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
              >
                <span>Open in ECR Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                onClick={() => setSelectedEcr(null)}
                className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* CLM Detail Modal */}
      {selectedContract ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3 flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                  <FileSignature className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-neutral-900">{selectedContract.name}</h3>
                  <p className="text-[11px] text-neutral-500">{clmTitle(selectedContract)}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedContract(null)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 rounded-lg bg-neutral-50 p-3">
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Contract Owner</p>
                  <p className="mt-0.5 font-medium text-neutral-900">{typeof selectedContract.owner === "string" ? selectedContract.owner : "—"}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Status</p>
                  <p className="mt-0.5 font-bold text-blue-700">{clmStatus(selectedContract)}</p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Expiry Date</p>
                  <p className="mt-0.5 font-medium text-neutral-900">
                    {selectedContract.end_date ? formatDate(String(selectedContract.end_date)) : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Last Modified</p>
                  <p className="mt-0.5 font-medium text-neutral-900">
                    {selectedContract.modified ? formatDate(String(selectedContract.modified)) : "—"}
                  </p>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-neutral-100 pt-3 flex-shrink-0">
              <Link
                to={`/contracts`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800"
              >
                <span>Open in Contracts Workspace</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <button
                onClick={() => setSelectedContract(null)}
                className="rounded-lg bg-neutral-900 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

