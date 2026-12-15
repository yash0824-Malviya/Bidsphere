import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Calendar,
  Building,
  X,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchOpportunities,
  createOpportunity,
  updateOpportunity,
  deleteOpportunity,
  fetchCustomers,
  fetchLeads,
  fetchSalesStages,
  type CrmOpportunity,
} from "../../api/crmService";

const STATUS_OPTIONS: Array<CrmOpportunity["status"]> = [
  "Open",
  "Quotation",
  "Converted",
  "Lost",
  "Closed",
];

export default function CrmOpportunitiesPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  // Filter state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get("status") || "all"
  );
  const [stageFilter, setStageFilter] = useState("all");

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(
    searchParams.get("create") === "true"
  );
  const [editingOpp, setEditingOpp] = useState<CrmOpportunity | null>(null);

  // Form State
  const [form, setForm] = useState({
    title: "",
    opportunity_from: "Customer" as "Lead" | "Customer",
    party_name: "",
    customer_name: "",
    status: "Open" as CrmOpportunity["status"],
    sales_stage: "Prospecting",
    expected_closing: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0],
    opportunity_amount: 150000,
    probability: 60,
  });

  // Queries
  const {
    data: opportunities = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmOpportunities"],
    queryFn: () => fetchOpportunities(),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["crmCustomers"],
    queryFn: () => fetchCustomers(),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ["crmLeads"],
    queryFn: () => fetchLeads(),
  });

  const { data: salesStages = [] } = useQuery({
    queryKey: ["crmSalesStages"],
    queryFn: fetchSalesStages,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: createOpportunity,
    onSuccess: () => {
      toast.success("Opportunity created successfully");
      queryClient.invalidateQueries({ queryKey: ["crmOpportunities"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to create opportunity");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({
      name,
      data,
    }: {
      name: string;
      data: Partial<CrmOpportunity>;
    }) => updateOpportunity(name, data),
    onSuccess: () => {
      toast.success("Opportunity updated");
      queryClient.invalidateQueries({ queryKey: ["crmOpportunities"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setEditingOpp(null);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update opportunity");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteOpportunity,
    onSuccess: () => {
      toast.success("Opportunity deleted");
      queryClient.invalidateQueries({ queryKey: ["crmOpportunities"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete opportunity");
    },
  });

  function resetForm() {
    setForm({
      title: "",
      opportunity_from: "Customer",
      party_name: "",
      customer_name: "",
      status: "Open",
      sales_stage: "Prospecting",
      expected_closing: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0],
      opportunity_amount: 150000,
      probability: 60,
    });
  }

  function openEdit(opp: CrmOpportunity) {
    setEditingOpp(opp);
    setForm({
      title: opp.title || opp.name,
      opportunity_from: opp.opportunity_from || "Customer",
      party_name: opp.party_name || "",
      customer_name: opp.customer_name || opp.party_name || "",
      status: opp.status || "Open",
      sales_stage: opp.sales_stage || "Prospecting",
      expected_closing:
        opp.expected_closing ||
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
          .toISOString()
          .split("T")[0],
      opportunity_amount: opp.opportunity_amount || 0,
      probability: opp.probability ?? 50,
    });
  }

  // Filtered Opportunities
  const filteredOpps = useMemo(() => {
    return opportunities.filter((o) => {
      if (statusFilter !== "all" && o.status !== statusFilter) return false;
      if (stageFilter !== "all" && o.sales_stage !== stageFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchesTitle = o.title?.toLowerCase().includes(q);
        const matchesParty = o.party_name?.toLowerCase().includes(q);
        const matchesCust = o.customer_name?.toLowerCase().includes(q);
        const matchesName = o.name?.toLowerCase().includes(q);
        if (!matchesTitle && !matchesParty && !matchesCust && !matchesName) return false;
      }
      return true;
    });
  }, [opportunities, statusFilter, stageFilter, search]);

  const totalPages = Math.ceil(filteredOpps.length / pageSize) || 1;
  const paginatedOpps = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredOpps.slice(start, start + pageSize);
  }, [filteredOpps, page, pageSize]);

  // Aggregate summary
  const totalPipelineVal = useMemo(() => {
    return filteredOpps.reduce(
      (sum, o) => sum + (Number(o.opportunity_amount) || 0),
      0
    );
  }, [filteredOpps]);

  const wonDealsCount = useMemo(() => {
    return opportunities.filter((o) => o.status === "Converted").length;
  }, [opportunities]);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Sales Opportunities
          </h1>
          <p className="text-sm text-slate-500">
            Manage active sales pursuits, stage progression, deal values, and closing probabilities.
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
          <button
            onClick={() => {
              resetForm();
              setIsCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Opportunity
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Total Opportunities
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {opportunities.length}
          </div>
          <div className="text-xs text-slate-400">All registered deals</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Filtered Pipeline Value
          </div>
          <div className="mt-1 text-2xl font-bold text-indigo-600">
            ₹{totalPipelineVal.toLocaleString()}
          </div>
          <div className="text-xs text-slate-400">Combined value</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Won / Converted
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">
            {wonDealsCount}
          </div>
          <div className="text-xs text-slate-400">Closed deals</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Open Pursuits
          </div>
          <div className="mt-1 text-2xl font-bold text-blue-600">
            {opportunities.filter((o) => o.status === "Open" || o.status === "Quotation").length}
          </div>
          <div className="text-xs text-slate-400">In negotiation</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {/* Search input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by title, customer, party..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            />
          </div>

          {/* Status Filter */}
          <div>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Statuses</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Sales Stage Filter */}
          <div>
            <select
              value={stageFilter}
              onChange={(e) => {
                setStageFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
            >
              <option value="all">All Sales Stages</option>
              {salesStages.map((st) => (
                <option key={st.name} value={st.stage_name || st.name}>
                  {st.stage_name || st.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Opportunities Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Opportunity / Code</th>
                <th className="py-3 px-4">Customer / Party</th>
                <th className="py-3 px-4">Source Type</th>
                <th className="py-3 px-4">Sales Stage</th>
                <th className="py-3 px-4">Deal Amount</th>
                <th className="py-3 px-4">Probability</th>
                <th className="py-3 px-4">Closing Date</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    Loading ERPNext Opportunities...
                  </td>
                </tr>
              ) : paginatedOpps.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-slate-400">
                    No opportunities match your filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedOpps.map((opp) => (
                  <tr key={opp.name} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {opp.title || opp.name}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {opp.name}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      <div className="flex items-center gap-1.5">
                        <Building className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                        <span className="truncate max-w-[170px]">
                          {opp.customer_name || opp.party_name}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                        {opp.opportunity_from || "Customer"}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                        {opp.sales_stage}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-900">
                      ₹{(Number(opp.opportunity_amount) || 0).toLocaleString()}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <div className="h-1.5 w-12 rounded-full bg-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-indigo-600"
                            style={{ width: `${opp.probability ?? 50}%` }}
                          />
                        </div>
                        <span className="text-[11px] font-medium text-slate-700">
                          {opp.probability ?? 50}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      <div className="flex items-center gap-1">
                        <Calendar className="h-3 w-3 text-slate-400" />
                        <span>{opp.expected_closing || "—"}</span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${opp.status === "Converted"
                            ? "bg-emerald-100 text-emerald-800"
                            : opp.status === "Open"
                              ? "bg-blue-100 text-blue-800"
                              : opp.status === "Quotation"
                                ? "bg-amber-100 text-amber-800"
                                : opp.status === "Lost"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-slate-100 text-slate-800"
                          }`}
                      >
                        {opp.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          title="Edit Opportunity"
                          onClick={() => openEdit(opp)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          title="Delete"
                          onClick={() => {
                            if (confirm(`Remove opportunity ${opp.title || opp.name}?`)) {
                              deleteMutation.mutate(opp.name);
                            }
                          }}
                          className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
          <div>
            Showing{" "}
            <span className="font-medium text-slate-800">
              {filteredOpps.length > 0 ? (page - 1) * pageSize + 1 : 0}
            </span>{" "}
            to{" "}
            <span className="font-medium text-slate-800">
              {Math.min(page * pageSize, filteredOpps.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-slate-800">
              {filteredOpps.length}
            </span>{" "}
            opportunities
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page === 1}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-2 font-medium text-slate-700">
              {page} / {totalPages}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page === totalPages}
              className="rounded p-1.5 text-slate-600 hover:bg-slate-200 disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* CREATE / EDIT OPPORTUNITY MODAL */}
      {(isCreateOpen || editingOpp) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => {
                setIsCreateOpen(false);
                setEditingOpp(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">
              {editingOpp ? "Edit Opportunity" : "Create New Opportunity"}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              {editingOpp
                ? `Updating deal terms for ${editingOpp.name}`
                : "Register a high-probability commercial requirement."}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.title.trim()) {
                  toast.error("Opportunity Title is required");
                  return;
                }
                if (!form.party_name.trim()) {
                  toast.error("Party Name is required");
                  return;
                }

                if (editingOpp) {
                  updateMutation.mutate({
                    name: editingOpp.name,
                    data: form,
                  });
                } else {
                  createMutation.mutate(form);
                }
              }}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Opportunity Title *
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Annual Fleet Lubricants Contract"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opportunity From
                  </label>
                  <select
                    value={form.opportunity_from}
                    onChange={(e) => {
                      const val = e.target.value as "Lead" | "Customer";
                      setForm({
                        ...form,
                        opportunity_from: val,
                        party_name: "",
                      });
                    }}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="Customer">Existing Customer</option>
                    <option value="Lead">Lead</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select {form.opportunity_from} *
                  </label>
                  {form.opportunity_from === "Customer" ? (
                    <select
                      required
                      value={form.party_name}
                      onChange={(e) => {
                        const name = e.target.value;
                        const c = customers.find((cust) => cust.name === name);
                        setForm({
                          ...form,
                          party_name: name,
                          customer_name: c?.customer_name || name,
                        });
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Select Customer</option>
                      {customers.map((c) => (
                        <option key={c.name} value={c.name}>
                          {c.customer_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      required
                      value={form.party_name}
                      onChange={(e) => {
                        const name = e.target.value;
                        const l = leads.find((lead) => lead.name === name);
                        setForm({
                          ...form,
                          party_name: name,
                          customer_name: l?.company_name || l?.lead_name || name,
                        });
                      }}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                    >
                      <option value="">Select Lead</option>
                      {leads.map((l) => (
                        <option key={l.name} value={l.name}>
                          {l.lead_name} ({l.company_name || "Direct"})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sales Stage
                  </label>
                  <select
                    value={form.sales_stage}
                    onChange={(e) =>
                      setForm({ ...form, sales_stage: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    {salesStages.map((st) => (
                      <option key={st.name} value={st.stage_name || st.name}>
                        {st.stage_name || st.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Deal Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        status: e.target.value as CrmOpportunity["status"],
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Opportunity Amount (₹)
                  </label>
                  <input
                    type="number"
                    value={form.opportunity_amount || ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        opportunity_amount: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Probability (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={form.probability}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        probability: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Closing Date
                  </label>
                  <input
                    type="date"
                    value={form.expected_closing}
                    onChange={(e) =>
                      setForm({ ...form, expected_closing: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setEditingOpp(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? "Saving..."
                    : editingOpp
                      ? "Update Opportunity"
                      : "Save Opportunity"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
