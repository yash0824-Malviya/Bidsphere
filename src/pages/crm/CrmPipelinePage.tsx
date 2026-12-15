import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  ArrowRight,
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Building,
  Calendar,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchOpportunities,
  updateOpportunityStage,
  fetchSalesStages,
  type CrmOpportunity,
} from "../../api/crmService";

export default function CrmPipelinePage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"All" | "Open" | "Won">("Open");

  // Queries
  const {
    data: opportunities = [],
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmOpportunities"],
    queryFn: () => fetchOpportunities(),
  });

  const { data: salesStages = [] } = useQuery({
    queryKey: ["crmSalesStages"],
    queryFn: fetchSalesStages,
  });

  // Stage list fallback if backend has fewer or different
  const pipelineStages = useMemo(() => {
    if (salesStages.length > 0) {
      return salesStages.map((s) => s.stage_name || s.name);
    }
    return [
      "Prospecting",
      "Qualification",
      "Needs Analysis",
      "Value Proposition",
      "Identifying Decision Makers",
      "Proposal / Price Quote",
      "Negotiation / Review",
      "Demo / Solution Validation",
    ];
  }, [salesStages]);

  // Stage advancement mutation
  const stageMutation = useMutation({
    mutationFn: ({
      name,
      stage,
      status,
    }: {
      name: string;
      stage: string;
      status?: CrmOpportunity["status"];
    }) => updateOpportunityStage(name, stage, status),
    onSuccess: (updated) => {
      toast.success(`Moved ${updated.title || updated.name} to ${updated.sales_stage}`);
      queryClient.invalidateQueries({ queryKey: ["crmOpportunities"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to advance stage");
    },
  });

  // Filtered
  const filteredOpps = useMemo(() => {
    return opportunities.filter((o) => {
      if (statusFilter === "Open" && (o.status === "Converted" || o.status === "Lost" || o.status === "Closed")) {
        return false;
      }
      if (statusFilter === "Won" && o.status !== "Converted") {
        return false;
      }
      if (search) {
        const q = search.toLowerCase();
        const matchesTitle = o.title?.toLowerCase().includes(q);
        const matchesParty = o.party_name?.toLowerCase().includes(q);
        const matchesCust = o.customer_name?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesParty && !matchesCust) return false;
      }
      return true;
    });
  }, [opportunities, statusFilter, search]);

  // Group by stage
  const dealsByStage = useMemo(() => {
    const map: Record<string, CrmOpportunity[]> = {};
    for (const stage of pipelineStages) {
      map[stage] = [];
    }
    for (const opp of filteredOpps) {
      const st = opp.sales_stage || pipelineStages[0];
      if (!map[st]) map[st] = [];
      map[st].push(opp);
    }
    return map;
  }, [filteredOpps, pipelineStages]);

  // Total summary
  const totalPipeline = useMemo(() => {
    return filteredOpps.reduce(
      (sum, o) => sum + (Number(o.opportunity_amount) || 0),
      0
    );
  }, [filteredOpps]);

  function advanceStage(opp: CrmOpportunity, direction: "next" | "prev") {
    const currentIdx = pipelineStages.indexOf(opp.sales_stage);
    if (currentIdx === -1) {
      stageMutation.mutate({ name: opp.name, stage: pipelineStages[0] });
      return;
    }
    const targetIdx = direction === "next" ? currentIdx + 1 : currentIdx - 1;
    if (targetIdx >= 0 && targetIdx < pipelineStages.length) {
      stageMutation.mutate({ name: opp.name, stage: pipelineStages[targetIdx] });
    }
  }

  function markDeal(opp: CrmOpportunity, status: "Converted" | "Lost") {
    const stage =
      status === "Converted"
        ? pipelineStages[pipelineStages.length - 1]
        : opp.sales_stage;
    stageMutation.mutate({ name: opp.name, stage, status });
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Sales Pipeline Kanban
          </h1>
          <p className="text-sm text-slate-500">
            Visual stage-by-stage opportunity flow. Move opportunities forward, track velocity, and manage deal progression.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={() => refetch()}
            disabled={isRefetching}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <Link
            to="/crm/opportunities?create=true"
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Deal
          </Link>
        </div>
      </div>

      {/* Filter and Overview Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-3">
          {/* Search */}
          <div className="relative w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Filter deals..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {/* Status buttons */}
          <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
            {(["Open", "Won", "All"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`rounded-md px-3 py-1 font-medium transition ${statusFilter === st
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                  }`}
              >
                {st === "Open" ? "Active Pipeline" : st === "Won" ? "Won Deals" : "All Deals"}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <div>
            <span className="text-slate-500">Deals in view: </span>
            <span className="font-bold text-slate-900">{filteredOpps.length}</span>
          </div>
          <div>
            <span className="text-slate-500">Total Value: </span>
            <span className="font-bold text-blue-700">
              ₹{totalPipeline.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {/* Kanban Board Container */}
      <div className="overflow-x-auto pb-4">
        <div className="inline-flex min-w-full gap-4 items-start">
          {pipelineStages.map((stage, sIdx) => {
            const stageDeals = dealsByStage[stage] || [];
            const stageTotal = stageDeals.reduce(
              (sum, d) => sum + (Number(d.opportunity_amount) || 0),
              0
            );

            return (
              <div
                key={stage}
                className="w-80 flex-shrink-0 rounded-xl border border-slate-200 bg-slate-50 shadow-sm flex flex-col max-h-[750px]"
              >
                {/* Column Header */}
                <div className="p-3.5 border-b border-slate-200 bg-white rounded-t-xl">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-800 truncate" title={stage}>
                      {stage}
                    </span>
                    <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">
                      {stageDeals.length}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span>Value</span>
                    <span className="font-semibold text-slate-900">
                      ₹{stageTotal.toLocaleString()}
                    </span>
                  </div>
                </div>

                {/* Deal Cards Container */}
                <div className="p-3 space-y-3 overflow-y-auto flex-1">
                  {stageDeals.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-lg">
                      No deals in this stage
                    </div>
                  ) : (
                    stageDeals.map((deal) => (
                      <div
                        key={deal.name}
                        className="rounded-lg border border-slate-200 bg-white p-3.5 shadow-sm hover:shadow-md transition space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3
                            className="text-xs font-semibold text-slate-900 line-clamp-2"
                            title={deal.title || deal.name}
                          >
                            {deal.title || deal.name}
                          </h3>
                          <span
                            className={`flex-shrink-0 rounded px-1.5 py-0.5 text-[9px] font-bold ${deal.status === "Converted"
                                ? "bg-emerald-100 text-emerald-800"
                                : deal.status === "Lost"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-blue-50 text-blue-700"
                              }`}
                          >
                            {deal.status}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 text-xs text-slate-600 truncate">
                          <Building className="h-3 w-3 text-slate-400 flex-shrink-0" />
                          <span className="truncate">
                            {deal.customer_name || deal.party_name}
                          </span>
                        </div>

                        <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-100">
                          <span className="font-bold text-slate-900">
                            ₹{(Number(deal.opportunity_amount) || 0).toLocaleString()}
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            Prob: {deal.probability ?? 50}%
                          </span>
                        </div>

                        {deal.expected_closing && (
                          <div className="flex items-center gap-1 text-[11px] text-slate-400">
                            <Calendar className="h-3 w-3" />
                            <span>Closes {deal.expected_closing}</span>
                          </div>
                        )}

                        {/* Kanban Action Buttons */}
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <button
                            title="Move to Previous Stage"
                            disabled={sIdx === 0 || stageMutation.isPending}
                            onClick={() => advanceStage(deal, "prev")}
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 disabled:hover:bg-transparent"
                          >
                            <ArrowLeft className="h-3.5 w-3.5" />
                          </button>

                          <div className="flex items-center gap-1">
                            {deal.status !== "Converted" && (
                              <button
                                title="Mark as Won"
                                onClick={() => markDeal(deal, "Converted")}
                                className="rounded p-1 text-emerald-600 hover:bg-emerald-50 transition"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                              </button>
                            )}
                            {deal.status !== "Lost" && (
                              <button
                                title="Mark as Lost"
                                onClick={() => markDeal(deal, "Lost")}
                                className="rounded p-1 text-red-500 hover:bg-red-50 transition"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                              </button>
                            )}
                          </div>

                          <button
                            title="Advance to Next Stage"
                            disabled={
                              sIdx === pipelineStages.length - 1 ||
                              stageMutation.isPending
                            }
                            onClick={() => advanceStage(deal, "next")}
                            className="inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-30 transition"
                          >
                            <span>Next</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
