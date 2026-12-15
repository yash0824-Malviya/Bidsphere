import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  Mail,
  Phone,
  Globe,
  TrendingUp,
  X,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchCustomers,
  createCustomer,
  updateCustomer,
  deleteCustomer,
  fetchCustomerGroups,
  fetchTerritories,
  fetchOpportunities,
  type CrmCustomer,
} from "../../api/crmService";

export default function CrmCustomersPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();

  // Search & Filters
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState("all");
  const [territoryFilter, setTerritoryFilter] = useState("all");

  // Pagination
  const [page, setPage] = useState(1);
  const pageSize = 12;

  // Modals
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingCust, setEditingCust] = useState<CrmCustomer | null>(null);

  // Form
  const [form, setForm] = useState({
    customer_name: "",
    customer_type: "Company" as "Company" | "Individual",
    customer_group: "Commercial",
    territory: "Rest Of The World",
    mobile_no: "",
    email_id: "",
  });

  // Queries
  const {
    data: customers = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmCustomers"],
    queryFn: () => fetchCustomers(),
  });

  const { data: customerGroups = [] } = useQuery({
    queryKey: ["crmCustomerGroups"],
    queryFn: fetchCustomerGroups,
  });

  const { data: territories = [] } = useQuery({
    queryKey: ["crmTerritories"],
    queryFn: fetchTerritories,
  });

  const { data: opportunities = [] } = useQuery({
    queryKey: ["crmOpportunities"],
    queryFn: () => fetchOpportunities(),
  });

  // Opp counts map by party_name or customer_name
  const oppCountsMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const o of opportunities) {
      if (o.party_name) map[o.party_name] = (map[o.party_name] || 0) + 1;
      if (o.customer_name && o.customer_name !== o.party_name) {
        map[o.customer_name] = (map[o.customer_name] || 0) + 1;
      }
    }
    return map;
  }, [opportunities]);

  // Mutations
  const createMutation = useMutation({
    mutationFn: createCustomer,
    onSuccess: () => {
      toast.success("Customer added successfully");
      queryClient.invalidateQueries({ queryKey: ["crmCustomers"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to create customer");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ name, data }: { name: string; data: Partial<CrmCustomer> }) =>
      updateCustomer(name, data),
    onSuccess: () => {
      toast.success("Customer updated");
      queryClient.invalidateQueries({ queryKey: ["crmCustomers"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
      setEditingCust(null);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update customer");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCustomer,
    onSuccess: () => {
      toast.success("Customer deleted");
      queryClient.invalidateQueries({ queryKey: ["crmCustomers"] });
      queryClient.invalidateQueries({ queryKey: ["crmDashboardMetrics"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete customer");
    },
  });

  function resetForm() {
    setForm({
      customer_name: "",
      customer_type: "Company",
      customer_group: "Commercial",
      territory: "Rest Of The World",
      mobile_no: "",
      email_id: "",
    });
  }

  function openEdit(c: CrmCustomer) {
    setEditingCust(c);
    setForm({
      customer_name: c.customer_name || c.name,
      customer_type: c.customer_type || "Company",
      customer_group: c.customer_group || "Commercial",
      territory: c.territory || "Rest Of The World",
      mobile_no: c.mobile_no || "",
      email_id: c.email_id || "",
    });
  }

  // Filtered
  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      if (groupFilter !== "all" && c.customer_group !== groupFilter) return false;
      if (territoryFilter !== "all" && c.territory !== territoryFilter) return false;
      if (search) {
        const q = search.toLowerCase();
        const matchesName = c.customer_name?.toLowerCase().includes(q);
        const matchesId = c.name?.toLowerCase().includes(q);
        const matchesEmail = c.email_id?.toLowerCase().includes(q);
        if (!matchesName && !matchesId && !matchesEmail) return false;
      }
      return true;
    });
  }, [customers, groupFilter, territoryFilter, search]);

  const totalPages = Math.ceil(filteredCustomers.length / pageSize) || 1;
  const paginatedCustomers = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredCustomers.slice(start, start + pageSize);
  }, [filteredCustomers, page, pageSize]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Customer Directory
          </h1>
          <p className="text-sm text-slate-500">
            Enterprise customer accounts, commercial classifications, territory assignments, and ongoing deal relationships.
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Customer
          </button>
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
              placeholder="Search customers by name, code, email..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
          </div>

          {/* Customer Group Filter */}
          <div>
            <select
              value={groupFilter}
              onChange={(e) => {
                setGroupFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
            >
              <option value="all">All Customer Groups</option>
              {customerGroups.map((g) => (
                <option key={g.name} value={g.name}>
                  {g.customer_group_name || g.name}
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
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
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
      </div>

      {/* Customer Directory Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Customer Name</th>
                <th className="py-3 px-4">Account Type</th>
                <th className="py-3 px-4">Customer Group</th>
                <th className="py-3 px-4">Territory</th>
                <th className="py-3 px-4">Contact Info</th>
                <th className="py-3 px-4">Active Deals</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Loading ERPNext Customers...
                  </td>
                </tr>
              ) : paginatedCustomers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    No customers found matching your criteria.
                  </td>
                </tr>
              ) : (
                paginatedCustomers.map((cust) => {
                  const dealCount =
                    oppCountsMap[cust.name] ||
                    oppCountsMap[cust.customer_name] ||
                    0;

                  return (
                    <tr
                      key={cust.name}
                      className="hover:bg-slate-50/80 transition"
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">
                          {cust.customer_name}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {cust.name}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center rounded bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          {cust.customer_type || "Company"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="inline-flex items-center rounded-md bg-blue-50 px-2 py-0.5 text-[11px] font-medium text-blue-700">
                          {cust.customer_group}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        <div className="flex items-center gap-1">
                          <Globe className="h-3 w-3 text-slate-400" />
                          <span>{cust.territory || "Rest Of The World"}</span>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        {cust.email_id ? (
                          <div className="flex items-center gap-1 text-slate-700 truncate max-w-[180px]">
                            <Mail className="h-3 w-3 text-slate-400 flex-shrink-0" />
                            <span className="truncate">{cust.email_id}</span>
                          </div>
                        ) : null}
                        {cust.mobile_no ? (
                          <div className="flex items-center gap-1 text-slate-500 text-[11px] mt-0.5">
                            <Phone className="h-3 w-3 text-slate-400 flex-shrink-0" />
                            <span>{cust.mobile_no}</span>
                          </div>
                        ) : null}
                        {!cust.email_id && !cust.mobile_no && "—"}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                            dealCount > 0
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-slate-100 text-slate-500"
                          }`}
                        >
                          {dealCount} {dealCount === 1 ? "deal" : "deals"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            title="Create Opportunity"
                            onClick={() =>
                              navigate(
                                `/crm/opportunities?create=true&customer=${encodeURIComponent(
                                  cust.name
                                )}`
                              )
                            }
                            className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 transition"
                          >
                            <TrendingUp className="h-3 w-3" />
                            Add Deal
                          </button>
                          <button
                            title="Edit"
                            onClick={() => openEdit(cust)}
                            className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            title="Delete"
                            onClick={() => {
                              if (
                                confirm(
                                  `Delete customer account ${cust.customer_name}?`
                                )
                              ) {
                                deleteMutation.mutate(cust.name);
                              }
                            }}
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div className="flex items-center justify-between px-4 py-3 bg-slate-50 border-t border-slate-200 text-xs text-slate-500">
          <div>
            Showing{" "}
            <span className="font-medium text-slate-800">
              {filteredCustomers.length > 0 ? (page - 1) * pageSize + 1 : 0}
            </span>{" "}
            to{" "}
            <span className="font-medium text-slate-800">
              {Math.min(page * pageSize, filteredCustomers.length)}
            </span>{" "}
            of{" "}
            <span className="font-medium text-slate-800">
              {filteredCustomers.length}
            </span>{" "}
            customers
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

      {/* CREATE / EDIT CUSTOMER MODAL */}
      {(isCreateOpen || editingCust) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => {
                setIsCreateOpen(false);
                setEditingCust(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">
              {editingCust ? "Edit Customer Record" : "Create New Customer"}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              {editingCust
                ? `Updating account details for ${editingCust.customer_name}`
                : "Register an official customer account in ERPNext."}
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.customer_name.trim()) {
                  toast.error("Customer Name is required");
                  return;
                }
                if (editingCust) {
                  updateMutation.mutate({
                    name: editingCust.name,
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
                  Customer Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.customer_name}
                  onChange={(e) =>
                    setForm({ ...form, customer_name: e.target.value })
                  }
                  placeholder="e.g. Siemens Energy Ltd"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Type
                  </label>
                  <select
                    value={form.customer_type}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        customer_type: e.target.value as "Company" | "Individual",
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    <option value="Company">Company</option>
                    <option value="Individual">Individual</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Group
                  </label>
                  <select
                    value={form.customer_group}
                    onChange={(e) =>
                      setForm({ ...form, customer_group: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  >
                    {customerGroups.map((g) => (
                      <option key={g.name} value={g.name}>
                        {g.customer_group_name || g.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Territory
                </label>
                <select
                  value={form.territory}
                  onChange={(e) =>
                    setForm({ ...form, territory: e.target.value })
                  }
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                >
                  {territories.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.territory_name || t.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={form.email_id}
                    onChange={(e) =>
                      setForm({ ...form, email_id: e.target.value })
                    }
                    placeholder="contact@company.com"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={form.mobile_no}
                    onChange={(e) =>
                      setForm({ ...form, mobile_no: e.target.value })
                    }
                    placeholder="+91 98765 00000"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-emerald-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setEditingCust(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-emerald-700 disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? "Saving..."
                    : editingCust
                    ? "Update Customer"
                    : "Save Customer"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
