import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  Search,
  Globe,
  Users,
  UserCheck,
  Briefcase,
  Layers,
  Sparkles,
  X,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchTerritories,
  createTerritory,
  fetchCustomerGroups,
  createCustomerGroup,
  fetchContacts,
  createContact,
  fetchProspects,
  createProspect,
  fetchSalesPersons,
  createSalesPerson,
  fetchSalesStages,
  createSalesStage,
  fetchLeadSources,
  createLeadSource,
} from "../../api/crmService";

type TabKey =
  | "territory"
  | "customer-group"
  | "contact"
  | "prospect"
  | "sales-person"
  | "sales-stage"
  | "lead-source";

export default function CrmSetupPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();

  const activeTab: TabKey =
    (searchParams.get("tab") as TabKey) || "territory";

  const [search, setSearch] = useState("");
  const [isModalOpen, setIsModalOpen] = useState(false);

  // Form states
  const [territoryForm, setTerritoryForm] = useState({
    territory_name: "",
    parent_territory: "All Territories",
    is_group: 0,
  });

  const [groupForm, setGroupForm] = useState({
    customer_group_name: "",
    parent_customer_group: "All Customer Groups",
    is_group: 0,
  });

  const [contactForm, setContactForm] = useState({
    first_name: "",
    last_name: "",
    email_id: "",
    mobile_no: "",
    phone: "",
    company_name: "",
  });

  const [prospectForm, setProspectForm] = useState({
    company_name: "",
    customer_group: "Commercial",
    territory: "Rest Of The World",
    annual_revenue: 0,
    no_of_employees: "10-50",
    industry: "",
  });

  const [salesPersonForm, setSalesPersonForm] = useState({
    sales_person_name: "",
    parent_sales_person: "Sales Team",
    commission_rate: 0,
  });

  const [stageForm, setStageForm] = useState({
    stage_name: "",
  });

  const [sourceForm, setSourceForm] = useState({
    name: "",
    description: "",
  });

  // Queries
  const { data: territories = [], isLoading: tLoading, refetch: refetchT } = useQuery({
    queryKey: ["crmTerritories"],
    queryFn: fetchTerritories,
  });

  const { data: customerGroups = [], isLoading: cgLoading, refetch: refetchCG } = useQuery({
    queryKey: ["crmCustomerGroups"],
    queryFn: fetchCustomerGroups,
  });

  const { data: contacts = [], isLoading: cLoading, refetch: refetchC } = useQuery({
    queryKey: ["crmContacts"],
    queryFn: fetchContacts,
  });

  const { data: prospects = [], isLoading: pLoading, refetch: refetchP } = useQuery({
    queryKey: ["crmProspects"],
    queryFn: fetchProspects,
  });

  const { data: salesPersons = [], isLoading: spLoading, refetch: refetchSP } = useQuery({
    queryKey: ["crmSalesPersons"],
    queryFn: fetchSalesPersons,
  });

  const { data: salesStages = [], isLoading: ssLoading, refetch: refetchSS } = useQuery({
    queryKey: ["crmSalesStages"],
    queryFn: fetchSalesStages,
  });

  const { data: leadSources = [], isLoading: lsLoading, refetch: refetchLS } = useQuery({
    queryKey: ["crmLeadSources"],
    queryFn: fetchLeadSources,
  });

  // Mutations
  const createTerritoryMutation = useMutation({
    mutationFn: createTerritory,
    onSuccess: () => {
      toast.success("Territory created");
      queryClient.invalidateQueries({ queryKey: ["crmTerritories"] });
      setIsModalOpen(false);
      setTerritoryForm({ territory_name: "", parent_territory: "All Territories", is_group: 0 });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create territory"),
  });

  const createGroupMutation = useMutation({
    mutationFn: createCustomerGroup,
    onSuccess: () => {
      toast.success("Customer Group created");
      queryClient.invalidateQueries({ queryKey: ["crmCustomerGroups"] });
      setIsModalOpen(false);
      setGroupForm({ customer_group_name: "", parent_customer_group: "All Customer Groups", is_group: 0 });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create customer group"),
  });

  const createContactMutation = useMutation({
    mutationFn: createContact,
    onSuccess: () => {
      toast.success("Contact created");
      queryClient.invalidateQueries({ queryKey: ["crmContacts"] });
      setIsModalOpen(false);
      setContactForm({ first_name: "", last_name: "", email_id: "", mobile_no: "", phone: "", company_name: "" });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create contact"),
  });

  const createProspectMutation = useMutation({
    mutationFn: createProspect,
    onSuccess: () => {
      toast.success("Prospect created");
      queryClient.invalidateQueries({ queryKey: ["crmProspects"] });
      setIsModalOpen(false);
      setProspectForm({ company_name: "", customer_group: "Commercial", territory: "Rest Of The World", annual_revenue: 0, no_of_employees: "10-50", industry: "" });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create prospect"),
  });

  const createSalesPersonMutation = useMutation({
    mutationFn: createSalesPerson,
    onSuccess: () => {
      toast.success("Sales Person created");
      queryClient.invalidateQueries({ queryKey: ["crmSalesPersons"] });
      setIsModalOpen(false);
      setSalesPersonForm({ sales_person_name: "", parent_sales_person: "Sales Team", commission_rate: 0 });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create sales person"),
  });

  const createStageMutation = useMutation({
    mutationFn: createSalesStage,
    onSuccess: () => {
      toast.success("Sales Stage created");
      queryClient.invalidateQueries({ queryKey: ["crmSalesStages"] });
      setIsModalOpen(false);
      setStageForm({ stage_name: "" });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create sales stage"),
  });

  const createSourceMutation = useMutation({
    mutationFn: createLeadSource,
    onSuccess: () => {
      toast.success("Lead Source created");
      queryClient.invalidateQueries({ queryKey: ["crmLeadSources"] });
      setIsModalOpen(false);
      setSourceForm({ name: "", description: "" });
    },
    onError: (e: any) => toast.error(e?.message || "Failed to create lead source"),
  });

  function setTab(tab: TabKey) {
    setSearchParams({ tab });
    setSearch("");
  }

  function handleRefresh() {
    if (activeTab === "territory") refetchT();
    else if (activeTab === "customer-group") refetchCG();
    else if (activeTab === "contact") refetchC();
    else if (activeTab === "prospect") refetchP();
    else if (activeTab === "sales-person") refetchSP();
    else if (activeTab === "sales-stage") refetchSS();
    else if (activeTab === "lead-source") refetchLS();
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            CRM Master Setup
          </h1>
          <p className="text-sm text-slate-500">
            Configure CRM DocTypes: Territories, Customer Groups, Contacts, Prospects, Sales Team, Stages, and Lead Sources.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            onClick={handleRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <button
            onClick={() => setIsModalOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-blue-700 transition"
          >
            <Plus className="h-4 w-4" />
            Add{" "}
            {activeTab === "territory"
              ? "Territory"
              : activeTab === "customer-group"
                ? "Customer Group"
                : activeTab === "contact"
                  ? "Contact"
                  : activeTab === "prospect"
                    ? "Prospect"
                    : activeTab === "sales-person"
                      ? "Sales Person"
                      : activeTab === "sales-stage"
                        ? "Sales Stage"
                        : "Lead Source"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setTab("territory")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "territory"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Globe className="h-4 w-4" />
          Territory ({territories.length})
        </button>

        <button
          onClick={() => setTab("customer-group")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "customer-group"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Users className="h-4 w-4" />
          Customer Group ({customerGroups.length})
        </button>

        <button
          onClick={() => setTab("contact")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "contact"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <UserCheck className="h-4 w-4" />
          Contact ({contacts.length})
        </button>

        <button
          onClick={() => setTab("prospect")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "prospect"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Briefcase className="h-4 w-4" />
          Prospect ({prospects.length})
        </button>

        <button
          onClick={() => setTab("sales-person")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "sales-person"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <UserCheck className="h-4 w-4" />
          Sales Person ({salesPersons.length})
        </button>

        <button
          onClick={() => setTab("sales-stage")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "sales-stage"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Layers className="h-4 w-4" />
          Sales Stage ({salesStages.length})
        </button>

        <button
          onClick={() => setTab("lead-source")}
          className={`flex items-center gap-1.5 border-b-2 py-3 px-4 text-xs font-semibold whitespace-nowrap transition ${activeTab === "lead-source"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Sparkles className="h-4 w-4" />
          Lead Source ({leadSources.length})
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          placeholder="Filter master records..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none"
        />
      </div>

      {/* Active Tab Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        {activeTab === "territory" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Territory Name</th>
                <th className="py-3 px-4">Parent Territory</th>
                <th className="py-3 px-4">Is Group</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {tLoading ? (
                <tr><td colSpan={3} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : (
                territories
                  .filter((t) => !search || t.territory_name?.toLowerCase().includes(search.toLowerCase()))
                  .map((t) => (
                    <tr key={t.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{t.territory_name || t.name}</td>
                      <td className="py-3 px-4 text-slate-500">{t.parent_territory || "—"}</td>
                      <td className="py-3 px-4">{t.is_group ? "Yes (Folder)" : "No (Leaf)"}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "customer-group" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Customer Group Name</th>
                <th className="py-3 px-4">Parent Customer Group</th>
                <th className="py-3 px-4">Is Group</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cgLoading ? (
                <tr><td colSpan={3} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : (
                customerGroups
                  .filter((g) => !search || g.customer_group_name?.toLowerCase().includes(search.toLowerCase()))
                  .map((g) => (
                    <tr key={g.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{g.customer_group_name || g.name}</td>
                      <td className="py-3 px-4 text-slate-500">{g.parent_customer_group || "—"}</td>
                      <td className="py-3 px-4">{g.is_group ? "Yes (Folder)" : "No (Leaf)"}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "contact" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Full Name</th>
                <th className="py-3 px-4">Email ID</th>
                <th className="py-3 px-4">Mobile</th>
                <th className="py-3 px-4">Company</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {cLoading ? (
                <tr><td colSpan={4} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : contacts.length === 0 ? (
                <tr><td colSpan={4} className="py-8 text-center text-slate-400">No contacts registered.</td></tr>
              ) : (
                contacts
                  .filter((c) => !search || `${c.first_name} ${c.last_name}`.toLowerCase().includes(search.toLowerCase()))
                  .map((c) => (
                    <tr key={c.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {c.first_name} {c.last_name || ""}
                      </td>
                      <td className="py-3 px-4 text-slate-700">{c.email_id || "—"}</td>
                      <td className="py-3 px-4 text-slate-700">{c.mobile_no || c.phone || "—"}</td>
                      <td className="py-3 px-4 text-slate-600">{c.company_name || "—"}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "prospect" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Company Name</th>
                <th className="py-3 px-4">Customer Group</th>
                <th className="py-3 px-4">Territory</th>
                <th className="py-3 px-4">Employees</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {pLoading ? (
                <tr><td colSpan={4} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : prospects.length === 0 ? (
                <tr><td colSpan={4} className="py-8 text-center text-slate-400">No prospects registered in Prospect DocType.</td></tr>
              ) : (
                prospects
                  .filter((p) => !search || p.company_name?.toLowerCase().includes(search.toLowerCase()))
                  .map((p) => (
                    <tr key={p.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{p.company_name}</td>
                      <td className="py-3 px-4">{p.customer_group || "Commercial"}</td>
                      <td className="py-3 px-4">{p.territory || "Rest Of The World"}</td>
                      <td className="py-3 px-4">{p.no_of_employees || "—"}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "sales-person" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Sales Person Name</th>
                <th className="py-3 px-4">Parent Group</th>
                <th className="py-3 px-4">Commission Rate (%)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {spLoading ? (
                <tr><td colSpan={3} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : (
                salesPersons
                  .filter((sp) => !search || sp.sales_person_name?.toLowerCase().includes(search.toLowerCase()))
                  .map((sp) => (
                    <tr key={sp.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{sp.sales_person_name || sp.name}</td>
                      <td className="py-3 px-4">{sp.parent_sales_person || "Sales Team"}</td>
                      <td className="py-3 px-4">{sp.commission_rate ?? 0}%</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "sales-stage" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Sales Stage Name</th>
                <th className="py-3 px-4">Stage ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ssLoading ? (
                <tr><td colSpan={2} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : (
                salesStages
                  .filter((st) => !search || (st.stage_name || st.name).toLowerCase().includes(search.toLowerCase()))
                  .map((st) => (
                    <tr key={st.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{st.stage_name || st.name}</td>
                      <td className="py-3 px-4 font-mono text-slate-400">{st.name}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}

        {activeTab === "lead-source" && (
          <table className="w-full text-left text-xs text-slate-600">
            <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Source Name</th>
                <th className="py-3 px-4">Description</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lsLoading ? (
                <tr><td colSpan={2} className="py-8 text-center text-slate-400">Loading...</td></tr>
              ) : (
                leadSources
                  .filter((s) => !search || s.name.toLowerCase().includes(search.toLowerCase()))
                  .map((s) => (
                    <tr key={s.name} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.name}</td>
                      <td className="py-3 px-4 text-slate-500">{s.description || "Standard lead channel"}</td>
                    </tr>
                  ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* CREATE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => setIsModalOpen(false)}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">
              Add New{" "}
              {activeTab === "territory"
                ? "Territory"
                : activeTab === "customer-group"
                  ? "Customer Group"
                  : activeTab === "contact"
                    ? "Contact"
                    : activeTab === "prospect"
                      ? "Prospect"
                      : activeTab === "sales-person"
                        ? "Sales Person"
                        : activeTab === "sales-stage"
                          ? "Sales Stage"
                          : "Lead Source"}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Direct write to ERPNext DocType.
            </p>

            {activeTab === "territory" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!territoryForm.territory_name.trim()) return;
                  createTerritoryMutation.mutate(territoryForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Territory Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={territoryForm.territory_name}
                    onChange={(e) =>
                      setTerritoryForm({ ...territoryForm, territory_name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Parent Territory
                  </label>
                  <select
                    value={territoryForm.parent_territory}
                    onChange={(e) =>
                      setTerritoryForm({ ...territoryForm, parent_territory: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  >
                    <option value="All Territories">All Territories</option>
                    {territories.map((t) => (
                      <option key={t.name} value={t.name}>
                        {t.territory_name || t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "customer-group" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!groupForm.customer_group_name.trim()) return;
                  createGroupMutation.mutate(groupForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Customer Group Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={groupForm.customer_group_name}
                    onChange={(e) =>
                      setGroupForm({ ...groupForm, customer_group_name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "contact" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!contactForm.first_name.trim()) return;
                  createContactMutation.mutate(contactForm);
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      First Name *
                    </label>
                    <input
                      type="text"
                      required
                      value={contactForm.first_name}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, first_name: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Last Name
                    </label>
                    <input
                      type="text"
                      value={contactForm.last_name}
                      onChange={(e) =>
                        setContactForm({ ...contactForm, last_name: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email ID
                  </label>
                  <input
                    type="email"
                    value={contactForm.email_id}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, email_id: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mobile Number
                  </label>
                  <input
                    type="text"
                    value={contactForm.mobile_no}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, mobile_no: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name
                  </label>
                  <input
                    type="text"
                    value={contactForm.company_name}
                    onChange={(e) =>
                      setContactForm({ ...contactForm, company_name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "prospect" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!prospectForm.company_name.trim()) return;
                  createProspectMutation.mutate(prospectForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Company Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={prospectForm.company_name}
                    onChange={(e) =>
                      setProspectForm({ ...prospectForm, company_name: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Customer Group
                    </label>
                    <select
                      value={prospectForm.customer_group}
                      onChange={(e) =>
                        setProspectForm({ ...prospectForm, customer_group: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {customerGroups.map((g) => (
                        <option key={g.name} value={g.name}>
                          {g.customer_group_name || g.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Territory
                    </label>
                    <select
                      value={prospectForm.territory}
                      onChange={(e) =>
                        setProspectForm({ ...prospectForm, territory: e.target.value })
                      }
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    >
                      {territories.map((t) => (
                        <option key={t.name} value={t.name}>
                          {t.territory_name || t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "sales-person" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!salesPersonForm.sales_person_name.trim()) return;
                  createSalesPersonMutation.mutate(salesPersonForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sales Person Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={salesPersonForm.sales_person_name}
                    onChange={(e) =>
                      setSalesPersonForm({
                        ...salesPersonForm,
                        sales_person_name: e.target.value,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Commission Rate (%)
                  </label>
                  <input
                    type="number"
                    value={salesPersonForm.commission_rate}
                    onChange={(e) =>
                      setSalesPersonForm({
                        ...salesPersonForm,
                        commission_rate: Number(e.target.value) || 0,
                      })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "sales-stage" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!stageForm.stage_name.trim()) return;
                  createStageMutation.mutate(stageForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Sales Stage Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={stageForm.stage_name}
                    onChange={(e) =>
                      setStageForm({ ...stageForm, stage_name: e.target.value })
                    }
                    placeholder="e.g. Contract Signoff"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activeTab === "lead-source" && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!sourceForm.name.trim()) return;
                  createSourceMutation.mutate(sourceForm);
                }}
                className="space-y-3"
              >
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lead Source Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={sourceForm.name}
                    onChange={(e) =>
                      setSourceForm({ ...sourceForm, name: e.target.value })
                    }
                    placeholder="e.g. LinkedIn Outreach"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Description
                  </label>
                  <input
                    type="text"
                    value={sourceForm.description}
                    onChange={(e) =>
                      setSourceForm({ ...sourceForm, description: e.target.value })
                    }
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t">
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    className="rounded-lg border px-3 py-1.5 text-xs text-slate-600"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
