import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search,
  Plus,
  Edit2,
  Trash2,
  X,
  RefreshCw,
} from "lucide-react";
import toast from "react-hot-toast";
import {
  fetchCampaigns,
  createCampaign,
  updateCampaign,
  deleteCampaign,
  fetchLeads,
  type CrmCampaign,
} from "../../api/crmService";

export default function CrmCampaignsPage() {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editingCamp, setEditingCamp] = useState<CrmCampaign | null>(null);

  const [form, setForm] = useState({
    campaign_name: "",
    description: "",
  });

  const {
    data: campaigns = [],
    isLoading,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: ["crmCampaigns"],
    queryFn: () => fetchCampaigns(),
  });

  const { data: leads = [] } = useQuery({
    queryKey: ["crmLeads"],
    queryFn: () => fetchLeads(),
  });

  const campaignLeadsCount = useMemo(() => {
    return leads.filter((l) => l.utm_source === "Campaign").length;
  }, [leads]);

  const createMutation = useMutation({
    mutationFn: createCampaign,
    onSuccess: () => {
      toast.success("Campaign created");
      queryClient.invalidateQueries({ queryKey: ["crmCampaigns"] });
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to create campaign");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ name, data }: { name: string; data: Partial<CrmCampaign> }) =>
      updateCampaign(name, data),
    onSuccess: () => {
      toast.success("Campaign updated");
      queryClient.invalidateQueries({ queryKey: ["crmCampaigns"] });
      setEditingCamp(null);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to update campaign");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: deleteCampaign,
    onSuccess: () => {
      toast.success("Campaign removed");
      queryClient.invalidateQueries({ queryKey: ["crmCampaigns"] });
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to delete campaign");
    },
  });

  function resetForm() {
    setForm({
      campaign_name: "",
      description: "",
    });
  }

  function openEdit(camp: CrmCampaign) {
    setEditingCamp(camp);
    setForm({
      campaign_name: camp.campaign_name || camp.name,
      description: camp.description || "",
    });
  }

  const filteredCampaigns = useMemo(() => {
    if (!search) return campaigns;
    const q = search.toLowerCase();
    return campaigns.filter(
      (c) =>
        c.campaign_name?.toLowerCase().includes(q) ||
        c.description?.toLowerCase().includes(q) ||
        c.name?.toLowerCase().includes(q)
    );
  }, [campaigns, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Marketing Campaigns
          </h1>
          <p className="text-sm text-slate-500">
            Strategic outreach campaigns, lead generation drives, and targeted procurement roadshows.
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-pink-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-pink-700 transition"
          >
            <Plus className="h-4 w-4" />
            New Campaign
          </button>
        </div>
      </div>

      {/* Overview Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Campaigns
          </div>
          <div className="mt-1 text-2xl font-bold text-slate-900">
            {campaigns.length}
          </div>
          <div className="text-xs text-slate-400">Configured in ERPNext</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Leads from Campaigns
          </div>
          <div className="mt-1 text-2xl font-bold text-pink-600">
            {campaignLeadsCount}
          </div>
          <div className="text-xs text-slate-400">Total attributed inquiries</div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Active Status
          </div>
          <div className="mt-1 text-2xl font-bold text-emerald-600">
            Active
          </div>
          <div className="text-xs text-slate-400">Synced with master database</div>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          placeholder="Search campaigns by name or description..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-pink-500 focus:outline-none focus:ring-1 focus:ring-pink-500"
        />
      </div>

      {/* Campaigns Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading ? (
          <div className="col-span-full py-12 text-center text-xs text-slate-400">
            Loading campaigns...
          </div>
        ) : filteredCampaigns.length === 0 ? (
          <div className="col-span-full py-12 text-center text-xs text-slate-400">
            No campaigns found.
          </div>
        ) : (
          filteredCampaigns.map((camp) => (
            <div
              key={camp.name}
              className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm hover:shadow-md transition flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 mb-2">
                  <h3 className="font-bold text-sm text-slate-900 line-clamp-1">
                    {camp.campaign_name || camp.name}
                  </h3>
                  <span className="flex-shrink-0 inline-flex items-center rounded-full bg-pink-50 px-2 py-0.5 text-[10px] font-semibold text-pink-700">
                    Campaign
                  </span>
                </div>
                <p className="text-xs text-slate-600 line-clamp-3 mb-4">
                  {camp.description || "No description provided."}
                </p>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-500">
                <span className="text-[11px] font-mono text-slate-400 truncate max-w-[150px]">
                  {camp.name}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEdit(camp)}
                    className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => {
                      if (
                        confirm(
                          `Delete campaign ${camp.campaign_name || camp.name}?`
                        )
                      ) {
                        deleteMutation.mutate(camp.name);
                      }
                    }}
                    className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 transition"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* CREATE / EDIT MODAL */}
      {(isCreateOpen || editingCamp) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm">
          <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <button
              onClick={() => {
                setIsCreateOpen(false);
                setEditingCamp(null);
              }}
              className="absolute right-4 top-4 text-slate-400 hover:text-slate-600"
            >
              <X className="h-5 w-5" />
            </button>

            <h2 className="text-lg font-bold text-slate-900">
              {editingCamp ? "Edit Campaign" : "New Marketing Campaign"}
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Configure outreach parameters in ERPNext Campaign DocType.
            </p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!form.campaign_name.trim()) {
                  toast.error("Campaign Name is required");
                  return;
                }
                if (editingCamp) {
                  updateMutation.mutate({
                    name: editingCamp.name,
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
                  Campaign Name *
                </label>
                <input
                  type="text"
                  required
                  value={form.campaign_name}
                  onChange={(e) =>
                    setForm({ ...form, campaign_name: e.target.value })
                  }
                  placeholder="e.g. Q4 Auto Components Outreach"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-pink-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description / Strategy
                </label>
                <textarea
                  rows={3}
                  value={form.description}
                  onChange={(e) =>
                    setForm({ ...form, description: e.target.value })
                  }
                  placeholder="Target audience, channels, strategic goals..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-pink-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => {
                    setIsCreateOpen(false);
                    setEditingCamp(null);
                  }}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="rounded-lg bg-pink-600 px-4 py-2 text-xs font-semibold text-white shadow hover:bg-pink-700 disabled:opacity-50"
                >
                  {createMutation.isPending || updateMutation.isPending
                    ? "Saving..."
                    : editingCamp
                      ? "Update Campaign"
                      : "Save Campaign"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
