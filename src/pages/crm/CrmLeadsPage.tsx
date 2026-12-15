import { useState, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  TrendingUp,
  X,
  Phone,
  Mail,
  Building,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchLeads,
  createLead,
  updateLead,
  deleteLead,
  convertLeadToOpportunity,
  fetchLeadSources,
  fetchTerritories,
  fetchSalesStages,
  type CrmLead,
} from "../../api/crmService";

const STATUS_OPTIONS: Array<CrmLead["status"]> = [
  "Lead",
  "Open",
  "Replied",
  "Opportunity",
  "Quotation",
  "Lost Quotation",
  "Interested",
  "Converted",
  "Do Not Contact",
];

export default function CrmLeadsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();

  // Filters state
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState(
    searchParams.get("status") || "all"
  );
  const [sourceFilter, setSourceFilter] = useState("all");
  const [territoryFilter, setTerritoryFilter] = useState("all");

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Modal States
  const [isCreateOpen, setIsCreateOpen] = useState(
    searchParams.get("create") === "true"
  );
  const [editingLead, setEditingLead] = useState<CrmLead | null>(null);
  const [convertingLead, setConvertingLead] = useState<CrmLead | null>(null);

  // Form states for Create / Edit
  const [leadForm, setLeadForm] = useState<{
    lead_name: string;
    company_name: string;
    email_id: string;
    mobile_no: string;
    phone: string;
    status: CrmLead["status"];
    utm_source: string;
    territory: string;
    annual_revenue: number;
    notes: string;
  }>({
    lead_name: "",
    company_name: "",
    email_id: "",
    mobile_no: "",
    phone: "",
    status: "Lead",
    utm_source: "",
    territory: "",
    annual_revenue: 0,
    notes: "",
  });

  // Form state for Convert to Opportunity
  const [convertForm, setConvertForm] = useState({
    title: "",
    opportunity_amount: 100000,
    sales_stage: "Prospecting",
    expected_closing: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
      .toISOString()
      .split("T")[0],
    probability: 50,
  });

  // Queries
  const {
    data: leads = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmLeads"],
    queryFn: () => fetchLeads(),
  });

  const { data: leadSources = [] } = useQuery({
    queryKey: ["crmLeadSources"],
    queryFn: fetchLeadSources,
  });

  const { data: territories = [] } = useQuery({
    queryKey: ["crmTerritories"],
    queryFn: fetchTerritories,
  });

  const { data: salesStages = [] } = useQuery({
    queryKey: ["crmSalesStages"],
    queryFn: fetchSalesStages,
  });

  // Mutations
  const createMutation = useMutation({
    mutationFn: createLead,
    onSuccess: () => {
      toast.success("Lead created successfully");
      queryClient.invalidateQueries({ queryKey: ["crmLeads"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to create lead");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ name, data }: { name: string; data: Partial<CrmLead> }) =>
      updateLead(name, data),
    onSuccess: () => {
      toast.success("Lead updated successfully");
      queryClient.invalidateQueries({ queryKey: ["crmLeads"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setEditingLead(null);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update lead");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteLead,
    onSuccess: () => {
      toast.success("Lead removed");
      queryClient.invalidateQueries({ queryKey: ["crmLeads"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete lead");
    },
  });

  const convertMutation = useMutation({
    mutationFn: ({
      leadName,
      data,
    }: {
      leadName: string;
      data: typeof convertForm;
    }) => convertLeadToOpportunity(leadName, data as any),
    onSuccess: (opp) => {
      toast.success(`Successfully converted to Opportunity (${opp.name})`);
      queryClient.invalidateQueries({ queryKey: ["crmLeads"] });
      queryClient.invalidateQueries({ queryKey: ["crmOpportunities"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setConvertingLead(null);
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to convert lead to opportunity");
    },
  });

  function resetForm() {
    setLeadForm({
      lead_name: "",
      company_name: "",
      email_id: "",
      mobile_no: "",
      phone: "",
      status: "Lead",
      utm_source: "",
      territory: "",
      annual_revenue: 0,
      notes: "",
    });
  }

  function openEdit(lead: CrmLead) {
    setEditingLead(lead);
    setLeadForm({
      lead_name: lead.lead_name || "",
      company_name: lead.company_name || "",
      email_id: lead.email_id || "",
      mobile_no: lead.mobile_no || "",
      phone: lead.phone || "",
      status: lead.status || "Lead",
      utm_source: lead.utm_source || "",
      territory: lead.territory || "",
      annual_revenue: lead.annual_revenue || 0,
      notes: lead.notes || "",
    });
  }

  function openConvert(lead: CrmLead) {
    setConvertingLead(lead);
    setConvertForm({
      title: `${lead.company_name || lead.lead_name} - Supply Requirement`,
      opportunity_amount: lead.annual_revenue || 250000,
      sales_stage: "Prospecting",
      expected_closing: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
        .toISOString()
        .split("T")[0],
      probability: 60,
    });
  }

  // Filtered Leads
  const filteredLeads = useMemo(() => {
    return leads.filter((l) => {
      if (statusFilter !== "all" && l.status !== statusFilter) return false;
      if (sourceFilter !== "all" && l.utm_source !== sourceFilter) return false;
      if (territoryFilter !== "all" && l.territory !== territoryFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchesName = l.lead_name?.toLowerCase().includes(q);
        const matchesCompany = l.company_name?.toLowerCase().includes(q);
        const matchesEmail = l.email_id?.toLowerCase().includes(q);
        const matchesId = l.name?.toLowerCase().includes(q);
        if (!matchesName && !matchesCompany && !matchesEmail && !matchesId) return false;
      }
      return true;
    });
  }, [leads, statusFilter, sourceFilter, territoryFilter, search]);

  const totalPages = Math.ceil(filteredLeads.length / pageSize) || 1;
  const paginatedLeads = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredLeads.slice(start, start + pageSize);
  }, [filteredLeads, page, pageSize]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Leads Directory
          </h1>
          <p className="text-sm text-slate-500">
            Track inquiries, qualify prospective customers, and convert qualified leads into active opportunities.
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Lead
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {/* Search input */}
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search leads by name, company, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Statuses ({leads.length})</option>
              {STATUS_OPTIONS.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          {/* Lead Source Filter */}
          <div>
            <select
              value={sourceFilter}
              onChange={(e) => {
                setSourceFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Lead Sources</option>
              {leadSources.map((src) => (
                <option key={src.name} value={src.name}>
                  {src.name}
                </option>
              ))}
            </select>
          </div>

          {/* Territory Filter */}
          <div>
            <select
              value={territoryFilter}
              onChange={(e) => {
                setTerritoryFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="all">All Territories</option>
              {territories.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.territory_name || t.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Quick status tabs count */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-xs text-slate-500">
          <span className="font-medium mr-1">Quick Filters:</span>
          {["Lead", "Open", "Opportunity", "Converted"].map((st) => {
            const count = leads.filter((l) => l.status === st).length;
            const active = statusFilter === st;
            return (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(active ? "all" : st);
                  setPage(1);
                }}
                className={`rounded-full px-2.5 py-0.5 text-xs transition ${active
                    ? "bg-blue-600 text-white font-medium"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>
      </div>

      {/* Leads Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Lead Name / Code</th>
                <th className="py-3 px-4">Company</th>
                <th className="py-3 px-4">Contact Info</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4">Territory</th>
                <th className="py-3 px-4">Annual Revenue</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    Loading ERPNext Leads...
                  </td>
                </tr>
              ) : paginatedLeads.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-slate-400">
                    No leads found matching your criteria.
                  </td>
                </tr>
              ) : (
                paginatedLeads.map((lead) => (
                  <tr
                    key={lead.name}
                    className="hover:bg-slate-50/80 transition"
                  >
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {lead.lead_name}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {lead.name}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5 text-slate-800">
                        <Building className="h-3.5 w-3.5 text-slate-400 flex-shrink-0" />
                        <span className="truncate max-w-[160px]">
                          {lead.company_name || "—"}
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      {lead.email_id ? (
                        <div className="flex items-center gap-1 text-slate-700 truncate max-w-[180px]">
                          <Mail className="h-3 w-3 text-slate-400 flex-shrink-0" />
                          <span className="truncate">{lead.email_id}</span>
                        </div>
                      ) : null}
                      {lead.mobile_no || lead.phone ? (
                        <div className="flex items-center gap-1 text-slate-500 text-[11px] mt-0.5">
                          <Phone className="h-3 w-3 text-slate-400 flex-shrink-0" />
                          <span>{lead.mobile_no || lead.phone}</span>
                        </div>
                      ) : null}
                      {!lead.email_id && !lead.mobile_no && !lead.phone && "—"}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {lead.utm_source || "Unspecified"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {lead.territory || "—"}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">
                      {lead.annual_revenue
                        ? `₹${Number(lead.annual_revenue).toLocaleString()}`
                        : "—"}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${lead.status === "Converted"
                            ? "bg-emerald-100 text-emerald-800"
                            : lead.status === "Opportunity"
                              ? "bg-indigo-100 text-indigo-800"
                              : lead.status === "Open"
                                ? "bg-blue-100 text-blue-800"
                                : lead.status === "Do Not Contact" || lead.status === "Lost Quotation"
                                  ? "bg-red-100 text-red-800"
                                  : "bg-slate-100 text-slate-800"
                          }`}
                      >
                        {lead.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {lead.status !== "Converted" && (
                          <button
                            title="Convert to Opportunity"
                            onClick={() => openConvert(lead)}
                            className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 transition"
                          >
                            <TrendingUp className="h-3 w-3" />
                            Convert
                          </button>
                        )}
                        <button
                          title="Edit Lead"
                          onClick={() => openEdit(lead)}
                          className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          title="Delete Lead"
                          onClick={() => {
                            if (
                              confirm(
                                `Are you sure you want to remove lead ${lead.lead_name}?`
                              )
                            ) {
                              deleteMutation.mutate(lead.name);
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
              {filteredLeads.length > 0 ? (page - 1) * pageSize + 1 : 0}
            </span>{" "}
            to{" "}
            <span className="font-medium text-slate-800">
              {Math.min(page * pageSize, filteredLeads.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-slate-800">
              {filteredLeads.length}
            </span>{" "}
            leads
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

      {/* CREATE / EDIT LEAD MODAL */}
      {(isCreateOpen || editingLead) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-lg rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => {
                setIsCreateOpen(false);
                setEditingLead(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">
              {editingLead ? "Edit Lead Record" : "Create New Lead"}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              {editingLead
                ? `Updating lead details for ${editingLead.name}`
                : "Capture new prospect contact info and business requirements."}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!leadForm.lead_name.trim()) {
                  toast.error("Lead Name is required");
                  return;
                }
                if (editingLead) {
                  updateMutation.mutate({
                    name: editingLead.name,
                    data: leadForm,
                  });
                } else {
                  createMutation.mutate(leadForm);
                }
              }}
              className="space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lead Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={leadForm.lead_name}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, lead_name: e.target.value })
                    }
                    placeholder="e.g. John Doe"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={leadForm.company_name}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, company_name: e.target.value })
                    }
                    placeholder="e.g. Acme Corp"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={leadForm.email_id}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, email_id: e.target.value })
                    }
                    placeholder="john@example.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={leadForm.mobile_no}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, mobile_no: e.target.value })
                    }
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status
                  </label>
                  <select
                    value={leadForm.status}
                    onChange={(e) =>
                      setLeadForm({
                        ...leadForm,
                        status: e.target.value as CrmLead["status"],
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    {STATUS_OPTIONS.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lead Source
                  </label>
                  <select
                    value={leadForm.utm_source}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, utm_source: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Select Source</option>
                    {leadSources.map((src) => (
                      <option key={src.name} value={src.name}>
                        {src.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Territory
                  </label>
                  <select
                    value={leadForm.territory}
                    onChange={(e) =>
                      setLeadForm({ ...leadForm, territory: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value="">Select Territory</option>
                    {territories.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.territory_name || t.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Annual Revenue (₹)
                </label>
                <input
                  type="number"
                  value={leadForm.annual_revenue || ""}
                  onChange={(e) =>
                    setLeadForm({
                      ...leadForm,
                      annual_revenue: Number(e.target.value) || 0,
                    })
                  }
                  placeholder="e.g. 500000"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Notes / Qualification Details
                </label>
                <textarea
                  rows={2}
                  value={leadForm.notes}
                  onChange={(e) =>
                    setLeadForm({ ...leadForm, notes: e.target.value })
                  }
                  placeholder="Key buyer requirements, technical needs, or procurement timeline..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setEditingLead(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-blue-700 disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? "Saving..."
                    : editingLead
                      ? "Update Lead"
                      : "Save Lead"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* CONVERT TO OPPORTUNITY MODAL */}
      {convertingLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => setConvertingLead(null)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-indigo-600 mb-1">
              <TrendingUp className="h-5 w-5" />
              <h2 className="text-base font-bold text-slate-900">
                Convert Lead to Opportunity
              </h2>
            </div>
            <p className="text-xs text-slate-500 mb-4">
              Creating an active deal for <strong>{convertingLead.lead_name}</strong>{" "}
              ({convertingLead.company_name || "Direct"}). Lead status will be marked as <em>Converted</em>.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                convertMutation.mutate({
                  leadName: convertingLead.name,
                  data: convertForm,
                });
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
                  value={convertForm.title}
                  onChange={(e) =>
                    setConvertForm({ ...convertForm, title: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Expected Value (₹)
                  </label>
                  <input
                    type="number"
                    value={convertForm.opportunity_amount}
                    onChange={(e) =>
                      setConvertForm({
                        ...convertForm,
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
                    value={convertForm.probability}
                    onChange={(e) =>
                      setConvertForm({
                        ...convertForm,
                        probability: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Initial Sales Stage
                  </label>
                  <select
                    value={convertForm.sales_stage}
                    onChange={(e) =>
                      setConvertForm({
                        ...convertForm,
                        sales_stage: e.target.value,
                      })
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
                    Target Closing Date
                  </label>
                  <input
                    type="date"
                    value={convertForm.expected_closing}
                    onChange={(e) =>
                      setConvertForm({
                        ...convertForm,
                        expected_closing: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setConvertingLead(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={convertMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-indigo-700 disabled:opacity-50"
                >
                  {convertMutation.isPending ? "Converting..." : "Convert to Deal"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
