import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, Edit2, Plus, PowerOff, Search, X } from "lucide-react";

import { COMPANY } from "../../api/erpnext";
import {
  canManageWarehouses,
  createWarehouseApi,
  deactivateWarehouseApi,
  fetchWarehousesPaged,
  fetchWarehouseTypes,
  updateWarehouseApi,
  type WarehouseRecord,
  type WarehouseStatus,
} from "../../api/warehouses";
import { invalidateWarehouseStock } from "../../api/warehouseStock";
import EmptyState from "../../components/EmptyState";
import ErrorState from "../../components/ErrorState";
import { TableSkeleton } from "../../components/Skeleton";
import Pagination from "../../components/ui/Pagination";
import { useDebounce } from "../../hooks/useDebounce";
import { DEFAULT_PAGE_SIZE, usePagination } from "../../hooks/usePagination";
import { useAuthStore } from "../../store/authStore";

interface FormState {
  id?: string;
  code: string;
  name: string;
  type: string;
  address: string;
  status: WarehouseStatus;
}

const EMPTY_FORM: FormState = {
  code: "",
  name: "",
  type: "",
  address: "",
  status: "Active",
};

export default function WarehouseListPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = canManageWarehouses(user?.role);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState<WarehouseStatus | "">("");
  const [companyFilter, setCompanyFilter] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingOriginalType, setEditingOriginalType] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const warehouseTypesQuery = useQuery({
    queryKey: ["warehouse-types"],
    queryFn: fetchWarehouseTypes,
    staleTime: 5 * 60_000,
  });

  const { page, pageSize, setPage, setPageSize } = usePagination({
    defaultPageSize: DEFAULT_PAGE_SIZE,
    pageParam: "page",
    pageSizeParam: "page_size",
    resetKey: `${debouncedSearch}|${statusFilter}|${companyFilter}`,
  });

  const warehousesQuery = useQuery({
    queryKey: ["warehouses-management", debouncedSearch, statusFilter, companyFilter, page, pageSize],
    queryFn: () =>
      fetchWarehousesPaged({
        search: debouncedSearch,
        status: statusFilter,
        company: companyFilter,
        page,
        page_size: pageSize,
      }),
    retry: 1,
  });

  useEffect(() => {
    if (warehousesQuery.data && warehousesQuery.data.page !== page) {
      setPage(warehousesQuery.data.page);
    }
  }, [warehousesQuery.data, page, setPage]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["warehouses-management"] });
    void queryClient.invalidateQueries({ queryKey: ["warehouses"] });
    void queryClient.invalidateQueries({ queryKey: ["item-master-warehouses"] });
    invalidateWarehouseStock(queryClient);
  };

  const saveMutation = useMutation({
    mutationFn: async (state: FormState) => {
      if (!state.name.trim()) throw new Error("Warehouse Name is required.");
      if (!state.code.trim()) throw new Error("Warehouse Code is required.");
      const trimmedType = state.type.trim();
      if (state.id) {
        return updateWarehouseApi({
          id: state.id,
          code: state.code.trim(),
          name: state.name.trim(),
          ...(trimmedType
            ? { type: trimmedType }
            : editingOriginalType
              ? { type: "" }
              : {}),
          address: state.address.trim(),
          status: state.status,
        });
      }
      return createWarehouseApi({
        code: state.code.trim(),
        name: state.name.trim(),
        ...(trimmedType ? { type: trimmedType } : {}),
        address: state.address.trim(),
        status: state.status,
      });
    },
    onSuccess: () => {
      setModalOpen(false);
      setFormError(null);
      invalidateAll();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Failed to save warehouse.");
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: (id: string) => deactivateWarehouseApi(id),
    onSuccess: () => {
      setActionError(null);
      invalidateAll();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Failed to deactivate warehouse.",
      );
    },
  });

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setEditingOriginalType("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (row: WarehouseRecord) => {
    const rowType = row.type || "";
    setEditingOriginalType(rowType);
    setForm({
      id: row.id,
      code: row.code,
      name: row.name,
      type: rowType,
      address: row.address || "",
      status: row.status,
    });
    setFormError(null);
    setModalOpen(true);
  };

  if (warehousesQuery.isError) {
    return (
      <div className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">
        <ErrorState
          title="Unable to load Warehouses"
          description={
            warehousesQuery.error instanceof Error
              ? warehousesQuery.error.message
              : "Check your connection and try again."
          }
          onRetry={() => void warehousesQuery.refetch()}
        />
      </div>
    );
  }

  const rows = warehousesQuery.data?.data ?? [];
  const companyOptions = Array.from(
    new Set([COMPANY, ...rows.map((r) => r.company).filter(Boolean)]),
  ).sort((a, b) => a.localeCompare(b));
  const total = warehousesQuery.data?.total ?? 0;
  const totalPages = warehousesQuery.data?.total_pages ?? 1;
  const currentPage = warehousesQuery.data?.page ?? page;
  const activePageSize = warehousesQuery.data?.page_size ?? pageSize;

  return (
    <div className="flex w-full flex-col gap-6 animate-in fade-in duration-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Warehouses</h1>
          <p className="text-sm text-slate-500">
            Manage warehouse locations, codes, status, and view stock totals.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700"
          >
            <Plus className="h-4 w-4" />
            Add Warehouse
          </button>
        )}
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by code, name, type, or address..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <select
          value={companyFilter}
          onChange={(e) => setCompanyFilter(e.target.value)}
          aria-label="Filter by Company"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:w-48"
        >
          <option value="">All Companies</option>
          {companyOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as WarehouseStatus | "")}
          aria-label="Filter by Status"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm sm:w-44"
        >
          <option value="">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {warehousesQuery.isLoading ? (
          <div className="p-6">
            <TableSkeleton rows={6} columns={canEdit ? 8 : 7} />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex min-h-[300px] items-center justify-center p-12">
            <EmptyState
              icon={Building2}
              title="No Warehouses Found"
              description="Adjust your search or status filter, or add a new warehouse."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Code</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Company</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Address</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Total Stock</th>
                    {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/75">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-slate-700">
                        {row.code}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {row.id}
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {row.company || COMPANY}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.type || "—"}</td>
                      <td className="px-4 py-3 text-slate-600">{row.address || "—"}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${
                            row.status === "Active"
                              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                              : "border-slate-200 bg-slate-100 text-slate-600"
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-800">
                        {row.total_stock.toLocaleString()}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEdit(row)}
                              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            {row.status === "Active" && (
                              <button
                                type="button"
                                onClick={() => deactivateMutation.mutate(row.id)}
                                disabled={deactivateMutation.isPending}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                              >
                                <PowerOff className="h-3.5 w-3.5" />
                                Deactivate
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalRecords={total}
              pageSize={activePageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              recordLabel="warehouses"
            />
          </>
        )}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {form.id ? "Edit Warehouse" : "Add Warehouse"}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form
              className="mt-4 flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                saveMutation.mutate(form);
              }}
            >
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.code}
                    onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                    placeholder="e.g. WH-MAIN"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Main Stores"
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Type
                  </label>
                  <select
                    value={form.type}
                    onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">None</option>
                    {(warehouseTypesQuery.data ?? []).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Status
                  </label>
                  <select
                    value={form.status}
                    onChange={(e) =>
                      setForm((f) => ({
                        ...f,
                        status: e.target.value as WarehouseStatus,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Address
                </label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
                  placeholder="Warehouse location or street address"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {saveMutation.isPending ? "Saving…" : form.id ? "Save Changes" : "Create Warehouse"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
