import { useLayoutEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Building2,
  CheckCircle2,
  ChevronRight,
  Search,
  Users,
  X,
  XCircle,
  Plus,
  Edit2,
} from "lucide-react";
import toast from "react-hot-toast";

import { apiGet, apiPost, apiPut, buildResourceUrl, withSilent } from "../../api/erpnext";
import { getFinanceManagerDashboard } from "../../api/budget";
import { getUsersPaged, type ErpUser } from "../../api/admin";
import { Skeleton } from "../../components/Skeleton";
import { useOptionalLayout } from "../../contexts/LayoutContext";
import { formatCurrencyCompact } from "../../utils/format";

interface ErpDepartment {
  name: string;
  department_name?: string;
  parent_department?: string;
  company?: string;
  disabled?: number;
  is_group?: number;
  custom_head_of_department?: string;
  description?: string;
}

export default function DepartmentManagementPage() {
  const layout = useOptionalLayout();
  useLayoutEffect(() => {
    layout?.registerPageHeader();
    return () => layout?.unregisterPageHeader();
  }, [layout]);

  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [selectedDept, setSelectedDept] = useState<string | null>(null);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [editingDeptName, setEditingDeptName] = useState<string | null>(null);

  // Form State
  const [formName, setFormName] = useState("");
  const [formCode, setFormCode] = useState("");
  const [formParent, setFormParent] = useState("");
  const [formHead, setFormHead] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formIsActive, setFormIsActive] = useState(true);

  // 1. Fetch departments from ERPNext
  const deptsQuery = useQuery({
    queryKey: ["admin-departments"],
    queryFn: async (): Promise<ErpDepartment[]> => {
      try {
        const rows = await apiGet<ErpDepartment[]>(
          buildResourceUrl("Department"),
          {
            params: {
              fields: JSON.stringify([
                "name",
                "department_name",
                "parent_department",
                "company",
                "disabled",
                "is_group",
              ]),
              limit_page_length: 100,
            },
            ...withSilent(),
          },
        );
        return rows ?? [];
      } catch {
        return [];
      }
    },
    staleTime: 60_000,
  });

  // 2. Fetch department budget utilization
  const budgetQuery = useQuery({
    queryKey: ["finance-manager-dashboard"],
    queryFn: getFinanceManagerDashboard,
    staleTime: 60_000,
  });

  // 3. Fetch users for Department Head selection & mapping
  const usersQuery = useQuery({
    queryKey: ["admin-users-list"],
    queryFn: () => getUsersPaged(0, 150),
    staleTime: 60_000,
  });

  const rawDepts = deptsQuery.data ?? [];
  const deptUtilization = budgetQuery.data?.departmentUtilization ?? [];
  const usersList: ErpUser[] = usersQuery.data?.data ?? [];

  // Mutations
  const createDeptMutation = useMutation({
    mutationFn: async (payload: {
      name: string;
      department_name: string;
      parent_department?: string;
      disabled?: number;
    }) => {
      return apiPost(buildResourceUrl("Department"), {
        doctype: "Department",
        department_name: payload.department_name,
        parent_department: payload.parent_department || undefined,
        disabled: payload.disabled ?? 0,
      });
    },
    onSuccess: () => {
      toast.success("Department created successfully!");
      queryClient.invalidateQueries({ queryKey: ["admin-departments"] });
      closeModal();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to create department";
      toast.error(msg);
    },
  });

  const updateDeptMutation = useMutation({
    mutationFn: async ({
      name,
      updates,
    }: {
      name: string;
      updates: Partial<ErpDepartment>;
    }) => {
      return apiPut(buildResourceUrl("Department", name), updates);
    },
    onSuccess: () => {
      toast.success("Department updated successfully!");
      queryClient.invalidateQueries({ queryKey: ["admin-departments"] });
      closeModal();
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update department";
      toast.error(msg);
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async ({ name, disabled }: { name: string; disabled: number }) => {
      return apiPut(buildResourceUrl("Department", name), { disabled });
    },
    onSuccess: (_, vars) => {
      toast.success(
        `Department ${vars.disabled === 0 ? "activated" : "deactivated"}!`
      );
      queryClient.invalidateQueries({ queryKey: ["admin-departments"] });
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : "Failed to update status";
      toast.error(msg);
    },
  });

  function openCreateModal() {
    setModalMode("create");
    setEditingDeptName(null);
    setFormName("");
    setFormCode("");
    setFormParent("");
    setFormHead("");
    setFormDescription("");
    setFormIsActive(true);
    setIsModalOpen(true);
  }

  function openEditModal(dept: ErpDepartment) {
    setModalMode("edit");
    setEditingDeptName(dept.name);
    setFormName(dept.department_name || dept.name);
    setFormCode(dept.name);
    setFormParent(dept.parent_department || "");
    setFormHead(dept.custom_head_of_department || "");
    setFormDescription(dept.description || "");
    setFormIsActive(dept.disabled !== 1);
    setIsModalOpen(true);
  }

  function closeModal() {
    setIsModalOpen(false);
    setEditingDeptName(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!formName.trim()) {
      toast.error("Department name is required");
      return;
    }

    if (modalMode === "create") {
      // Check unique code
      const code = formCode.trim() || formName.trim();
      const duplicate = rawDepts.some(
        (d) => d.name.toLowerCase() === code.toLowerCase()
      );
      if (duplicate) {
        toast.error("Department code already exists in the system.");
        return;
      }

      createDeptMutation.mutate({
        name: code,
        department_name: formName.trim(),
        parent_department: formParent.trim() || undefined,
        disabled: formIsActive ? 0 : 1,
      });
    } else if (editingDeptName) {
      updateDeptMutation.mutate({
        name: editingDeptName,
        updates: {
          department_name: formName.trim(),
          parent_department: formParent.trim() || undefined,
          disabled: formIsActive ? 0 : 1,
        },
      });
    }
  }

  // Merge department data with budget & user count
  const departments = useMemo(() => {
    const budgetMap = new Map<
      string,
      { allocated: number; consumed: number; percentage: number }
    >();

    for (const u of deptUtilization) {
      const key = u.department.toLowerCase();
      budgetMap.set(key, {
        allocated: u.allocated,
        consumed: u.consumed,
        percentage: Math.round(u.utilizationPct ?? 0),
      });
    }

    let list: ErpDepartment[] = rawDepts;
    if (list.length === 0 && deptUtilization.length > 0) {
      list = deptUtilization.map((d) => ({
        name: d.department,
        department_name: d.department,
        company: "Netlink",
        disabled: 0,
      }));
    }

    return list.map((dept) => {
      const dName = dept.department_name || dept.name;
      const budget = budgetMap.get(dName.toLowerCase()) ?? {
        allocated: 0,
        consumed: 0,
        percentage: 0,
      };

      const members = usersList.filter((u) =>
        u.roles?.some((r) => r.toLowerCase().includes(dName.toLowerCase()))
      );

      return {
        ...dept,
        displayName: dName,
        allocated: budget.allocated,
        consumed: budget.consumed,
        percentage: budget.percentage,
        memberCount: members.length,
        members,
        isActive: !dept.disabled,
      };
    });
  }, [rawDepts, deptUtilization, usersList]);

  // Filtered rows
  const filtered = useMemo(() => {
    return departments.filter((d) => {
      const q = search.trim().toLowerCase();
      const matchSearch =
        !q ||
        d.displayName.toLowerCase().includes(q) ||
        (d.parent_department && d.parent_department.toLowerCase().includes(q)) ||
        (d.company && d.company.toLowerCase().includes(q));

      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && d.isActive) ||
        (statusFilter === "inactive" && !d.isActive);

      return matchSearch && matchStatus;
    });
  }, [departments, search, statusFilter]);

  // Aggregate stats
  const totalDepts = departments.length;
  const activeDepts = departments.filter((d) => d.isActive).length;
  const totalAllocated = departments.reduce((acc, d) => acc + d.allocated, 0);
  const totalConsumed = departments.reduce((acc, d) => acc + d.consumed, 0);
  const avgUtilization =
    totalAllocated > 0 ? Math.round((totalConsumed / totalAllocated) * 100) : 0;

  const activeSelected = departments.find((d) => d.name === selectedDept);

  return (
    <div className="space-y-6 pb-12">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-700">
              <Building2 className="h-4 w-4" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900">
              Department Management
            </h1>
            <span className="inline-flex items-center rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700">
              ERPNext Master
            </span>
          </div>
          <p className="mt-1 text-xs text-neutral-500">
            Create, configure, and monitor organizational divisions, budget ceilings, and staff assignments.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="inline-flex items-center gap-2 rounded-lg bg-neutral-900 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
        >
          <Plus className="h-4 w-4" />
          Create Department
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Total Departments
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900">{totalDepts}</p>
          <p className="mt-1 text-[11px] text-neutral-400">Registered units</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Active Units
          </p>
          <p className="mt-1 text-2xl font-bold text-emerald-600">{activeDepts}</p>
          <p className="mt-1 text-[11px] text-emerald-600 font-medium">Operational status</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Allocated Budget
          </p>
          <p className="mt-1 text-2xl font-bold text-neutral-900">
            {formatCurrencyCompact(totalAllocated)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">FY2026 total cap</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Consumed Budget
          </p>
          <p className="mt-1 text-2xl font-bold text-amber-600">
            {formatCurrencyCompact(totalConsumed)}
          </p>
          <p className="mt-1 text-[11px] text-neutral-400">Committed & spent</p>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
          <p className="text-[11px] font-medium text-neutral-500 uppercase tracking-wider">
            Avg Utilization
          </p>
          <p className="mt-1 text-2xl font-bold text-indigo-600">{avgUtilization}%</p>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className={`h-full rounded-full ${
                avgUtilization > 90
                  ? "bg-rose-500"
                  : avgUtilization > 75
                  ? "bg-amber-500"
                  : "bg-emerald-500"
              }`}
              style={{ width: `${Math.min(avgUtilization, 100)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-neutral-200 bg-white p-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            placeholder="Search departments by name, code, or company..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-9 pr-3 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:bg-white focus:outline-none"
          />
        </div>

        <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs">
          <button
            onClick={() => setStatusFilter("all")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              statusFilter === "all"
                ? "bg-white text-neutral-900 shadow-sm"
                : "text-neutral-500 hover:text-neutral-900"
            }`}
          >
            All
          </button>
          <button
            onClick={() => setStatusFilter("active")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              statusFilter === "active"
                ? "bg-white text-emerald-700 shadow-sm"
                : "text-neutral-500 hover:text-neutral-900"
            }`}
          >
            Active
          </button>
          <button
            onClick={() => setStatusFilter("inactive")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition ${
              statusFilter === "inactive"
                ? "bg-white text-rose-700 shadow-sm"
                : "text-neutral-500 hover:text-neutral-900"
            }`}
          >
            Inactive
          </button>
        </div>
      </div>

      {/* Department Table */}
      <div className="rounded-xl border border-neutral-200 bg-white shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50 text-[11px] font-semibold text-neutral-500 uppercase tracking-wider">
              <tr>
                <th className="px-4 py-3">Department</th>
                <th className="px-3 py-3">Parent Division</th>
                <th className="px-3 py-3">Personnel</th>
                <th className="px-3 py-3">Budget Allocated</th>
                <th className="px-3 py-3">Budget Consumed</th>
                <th className="px-3 py-3">Utilization</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {deptsQuery.isLoading ? (
                <tr>
                  <td colSpan={8} className="p-4">
                    <div className="space-y-2">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <Skeleton key={i} className="h-10 w-full" />
                      ))}
                    </div>
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-12 text-center text-neutral-500">
                    <Building2 className="mx-auto h-8 w-8 text-neutral-300" />
                    <p className="mt-2 text-xs font-medium text-neutral-900">No departments found</p>
                    <p className="text-[11px] text-neutral-500">
                      Try adjusting your search criteria or create a new department.
                    </p>
                  </td>
                </tr>
              ) : (
                filtered.map((dept) => {
                  return (
                    <tr
                      key={dept.name}
                      onClick={() => setSelectedDept(dept.name)}
                      className="hover:bg-neutral-50/80 transition cursor-pointer"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <p className="font-semibold text-neutral-900">{dept.displayName}</p>
                        <p className="text-[10px] font-mono text-neutral-400">{dept.name}</p>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap text-neutral-600">
                        {dept.parent_department || "Top Level"}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-2 py-0.5 text-[10px] font-medium text-neutral-700">
                          <Users className="h-3 w-3 text-neutral-500" />
                          {dept.memberCount} members
                        </span>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap font-medium text-neutral-900">
                        {formatCurrencyCompact(dept.allocated)}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap font-medium text-neutral-700">
                        {formatCurrencyCompact(dept.consumed)}
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 w-16 overflow-hidden rounded-full bg-neutral-100">
                            <div
                              className={`h-full rounded-full ${
                                dept.percentage > 90
                                  ? "bg-rose-500"
                                  : dept.percentage > 75
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                              }`}
                              style={{ width: `${Math.min(dept.percentage, 100)}%` }}
                            />
                          </div>
                          <span className="text-[10px] font-semibold text-neutral-700">
                            {dept.percentage}%
                          </span>
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleStatusMutation.mutate({
                              name: dept.name,
                              disabled: dept.isActive ? 1 : 0,
                            });
                          }}
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium transition ${
                            dept.isActive
                              ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              : "bg-neutral-100 text-neutral-600 hover:bg-neutral-200"
                          }`}
                        >
                          {dept.isActive ? (
                            <>
                              <CheckCircle2 className="h-3 w-3" /> Active
                            </>
                          ) : (
                            <>
                              <XCircle className="h-3 w-3" /> Inactive
                            </>
                          )}
                        </button>
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEditModal(dept);
                            }}
                            className="p-1 rounded text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition"
                            title="Edit department"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedDept(dept.name);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 hover:text-indigo-800 transition"
                          >
                            <span>Details</span>
                            <ChevronRight className="h-3 w-3" />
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
      </div>

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Building2 className="h-4 w-4" />
                </div>
                <h3 className="text-sm font-bold text-neutral-900">
                  {modalMode === "create" ? "Create New Department" : "Edit Department"}
                </h3>
              </div>
              <button
                onClick={closeModal}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Department Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Supply Chain, Advanced Engineering, Quality Assurance"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              {modalMode === "create" && (
                <div>
                  <label className="block text-xs font-medium text-neutral-700">
                    Department Code (Unique identifier)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. SCM, ADV-ENG, QA (Auto-generated from name if left empty)"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Parent Department (Optional)
                </label>
                <select
                  value={formParent}
                  onChange={(e) => setFormParent(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                >
                  <option value="">None (Top-Level Department)</option>
                  {rawDepts.map((d) => (
                    <option key={d.name} value={d.name}>
                      {d.department_name || d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Department Head / Approver
                </label>
                <select
                  value={formHead}
                  onChange={(e) => setFormHead(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 focus:border-indigo-500 focus:outline-none bg-white"
                >
                  <option value="">Assign Later</option>
                  {usersList.map((u) => (
                    <option key={u.email} value={u.email}>
                      {u.full_name || u.email} ({u.roles?.[0] || "User"})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-neutral-700">
                  Description / Department Scope
                </label>
                <textarea
                  rows={2}
                  placeholder="Operational scope of this department..."
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs text-neutral-900 placeholder-neutral-400 focus:border-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  id="formDeptIsActive"
                  checked={formIsActive}
                  onChange={(e) => setFormIsActive(e.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 text-indigo-600 focus:ring-indigo-500"
                />
                <label htmlFor="formDeptIsActive" className="text-xs text-neutral-700">
                  Active (available in requisition drop-downs and workflow forms)
                </label>
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-neutral-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createDeptMutation.isPending || updateDeptMutation.isPending}
                  className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-indigo-700 disabled:opacity-50"
                >
                  {createDeptMutation.isPending || updateDeptMutation.isPending
                    ? "Saving..."
                    : modalMode === "create"
                    ? "Create Department"
                    : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {activeSelected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-xl border border-neutral-200 bg-white p-6 shadow-2xl animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-neutral-900 text-base">
                    {activeSelected.displayName}
                  </h3>
                  <p className="text-[11px] font-mono text-neutral-400">
                    ID: {activeSelected.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDept(null)}
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg bg-neutral-50 p-3">
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Operational Status</p>
                  <p className="font-semibold text-neutral-900 mt-0.5">
                    {activeSelected.isActive ? "Operational (Active)" : "Disabled / Inactive"}
                  </p>
                </div>
                <div className="rounded-lg bg-neutral-50 p-3">
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Company</p>
                  <p className="font-semibold text-neutral-900 mt-0.5">
                    {activeSelected.company || "Netlink"}
                  </p>
                </div>
                <div className="rounded-lg bg-neutral-50 p-3">
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Allocated Budget</p>
                  <p className="font-semibold text-neutral-900 mt-0.5">
                    {formatCurrencyCompact(activeSelected.allocated)}
                  </p>
                </div>
                <div className="rounded-lg bg-neutral-50 p-3">
                  <p className="text-[10px] uppercase font-semibold text-neutral-400">Consumed Budget</p>
                  <p className="font-semibold text-neutral-900 mt-0.5">
                    {formatCurrencyCompact(activeSelected.consumed)} ({activeSelected.percentage}%)
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-700 mb-2">
                  Assigned Personnel ({activeSelected.members.length})
                </h4>
                {activeSelected.members.length === 0 ? (
                  <p className="text-xs text-neutral-400 italic">
                    No users explicitly assigned to this department.
                  </p>
                ) : (
                  <div className="max-h-48 overflow-y-auto divide-y divide-neutral-100 border border-neutral-200 rounded-lg">
                    {activeSelected.members.map((u) => (
                      <div
                        key={u.email}
                        className="flex items-center justify-between p-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-neutral-900">
                            {u.full_name || u.email}
                          </p>
                          <p className="text-neutral-400">{u.email}</p>
                        </div>
                        <span className="rounded bg-neutral-100 px-2 py-0.5 text-neutral-600 font-medium">
                          {u.roles?.[0] || "User"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-neutral-100 pt-3">
              <button
                type="button"
                onClick={() => {
                  const d = activeSelected;
                  setSelectedDept(null);
                  openEditModal(d);
                }}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
              >
                Edit Department
              </button>
              <button
                type="button"
                onClick={() => setSelectedDept(null)}
                className="rounded-lg border border-neutral-200 px-4 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
