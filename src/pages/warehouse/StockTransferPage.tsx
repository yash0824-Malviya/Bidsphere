import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  ArrowRightLeft,
  CheckCircle2,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
  XCircle,
} from "lucide-react";

import { formatWarehouseOptionLabel, getWarehouses } from "../../api/bom";
import { COMPANY } from "../../api/erpnext";
import {
  cancelStockTransferApi,
  completeStockTransferApi,
  createStockTransferApi,
  fetchSourceWarehouseStock,
  fetchStockTransfersPaged,
  updateStockTransferApi,
  type StockTransferRecord,
  type StockTransferStatus,
} from "../../api/stockTransfers";
import { canManageWarehouses } from "../../api/warehouses";
import { invalidateWarehouseStock } from "../../api/warehouseStock";
import EmptyState from "../../components/EmptyState";
import ErrorState from "../../components/ErrorState";
import { TableSkeleton } from "../../components/Skeleton";
import Pagination from "../../components/ui/Pagination";
import { useDebounce } from "../../hooks/useDebounce";
import { DEFAULT_PAGE_SIZE, usePagination } from "../../hooks/usePagination";
import { useAuthStore } from "../../store/authStore";

interface TransferItemDraft {
  item_id: string;
  item_name: string;
  quantity: string;
  uom: string;
}

const STATUS_BADGE: Record<StockTransferStatus, string> = {
  Draft: "border-amber-200 bg-amber-50 text-amber-800",
  Completed: "border-emerald-200 bg-emerald-50 text-emerald-800",
  Cancelled: "border-slate-200 bg-slate-100 text-slate-600",
};

export default function StockTransferPage() {
  const user = useAuthStore((s) => s.user);
  const canEdit = canManageWarehouses(user?.role);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState<StockTransferStatus | "">("");
  const [warehouseFilter, setWarehouseFilter] = useState("");

  const [createOpen, setCreateOpen] = useState(false);
  const [editingTransfer, setEditingTransfer] = useState<StockTransferRecord | null>(null);
  const [detailRow, setDetailRow] = useState<StockTransferRecord | null>(null);
  const [cancelConfirmRow, setCancelConfirmRow] = useState<StockTransferRecord | null>(null);

  const [fromWh, setFromWh] = useState("");
  const [toWh, setToWh] = useState("");
  const [transferDate, setTransferDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [remarks, setRemarks] = useState("");
  const [items, setItems] = useState<TransferItemDraft[]>([
    { item_id: "", item_name: "", quantity: "", uom: "Nos" },
  ]);
  const [formError, setFormError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { page, pageSize, setPage, setPageSize } = usePagination({
    defaultPageSize: DEFAULT_PAGE_SIZE,
    pageParam: "page",
    pageSizeParam: "page_size",
    resetKey: `${debouncedSearch}|${statusFilter}|${warehouseFilter}`,
  });

  const activeWarehousesQuery = useQuery({
    queryKey: ["warehouses", COMPANY],
    queryFn: getWarehouses,
    staleTime: 60_000,
  });

  const transfersQuery = useQuery({
    queryKey: [
      "stock-transfers",
      debouncedSearch,
      statusFilter,
      warehouseFilter,
      page,
      pageSize,
    ],
    queryFn: () =>
      fetchStockTransfersPaged({
        search: debouncedSearch,
        status: statusFilter,
        warehouse: warehouseFilter,
        page,
        page_size: pageSize,
      }),
    retry: 1,
  });

  const sourceStockQuery = useQuery({
    queryKey: ["stock-transfer-source-stock", fromWh],
    queryFn: () => fetchSourceWarehouseStock(fromWh),
    enabled: createOpen && Boolean(fromWh),
    staleTime: 10_000,
  });

  useEffect(() => {
    if (transfersQuery.data && transfersQuery.data.page !== page) {
      setPage(transfersQuery.data.page);
    }
  }, [transfersQuery.data, page, setPage]);

  const invalidateAll = () => {
    void queryClient.invalidateQueries({ queryKey: ["stock-transfers"] });
    void queryClient.invalidateQueries({ queryKey: ["stock-transfer-source-stock"] });
    invalidateWarehouseStock(queryClient);
  };

  const createMutation = useMutation({
    mutationFn: async (completeImmediately: boolean) => {
      if (!fromWh) throw new Error("Source (From) warehouse is required.");
      if (!toWh) throw new Error("Destination (To) warehouse is required.");
      if (fromWh === toWh) {
        throw new Error("From Warehouse and To Warehouse must be different.");
      }
      const fromWhObj = activeWarehouses.find((w) => w.name === fromWh);
      const toWhObj = activeWarehouses.find((w) => w.name === toWh);
      if (!fromWhObj) {
        throw new Error(
          `From Warehouse "${fromWh}" is invalid or inactive. Please select a valid warehouse.`,
        );
      }
      if (!toWhObj) {
        throw new Error(
          `To Warehouse "${toWh}" is invalid or inactive. Please select a valid warehouse.`,
        );
      }
      if (
        fromWhObj.company &&
        toWhObj.company &&
        fromWhObj.company !== toWhObj.company
      ) {
        throw new Error(
          `From Warehouse "${fromWh}" (${fromWhObj.company}) and To Warehouse "${toWh}" (${toWhObj.company}) must belong to the same company.`,
        );
      }

      const seen = new Set<string>();
      const sourceStock = sourceStockQuery.data ?? [];
      const payloadItems = items.map((row, idx) => {
        if (!row.item_id) throw new Error(`Row ${idx + 1}: Select an item.`);
        if (seen.has(row.item_id)) {
          throw new Error(`Duplicate item "${row.item_id}" in the same transfer.`);
        }
        seen.add(row.item_id);
        const qty = Number(row.quantity);
        if (!Number.isFinite(qty) || qty <= 0) {
          throw new Error(`Row ${idx + 1}: Quantity must be greater than 0.`);
        }
        const stock = sourceStock.find((s) => s.item_code === row.item_id);
        const available = stock?.available_qty ?? 0;
        if (qty > available) {
          throw new Error(
            `Row ${idx + 1} (${row.item_id}): Transfer qty (${qty}) exceeds available qty (${available}).`,
          );
        }
        return {
          item_id: row.item_id,
          item_name: row.item_name || row.item_id,
          quantity: qty,
          uom: row.uom || stock?.uom || "Nos",
        };
      });

      if (editingTransfer) {
        const updated = await updateStockTransferApi(editingTransfer.id, {
          from_warehouse_id: fromWh,
          to_warehouse_id: toWh,
          transfer_date: transferDate,
          remarks: remarks.trim(),
          items: payloadItems,
        });
        if (completeImmediately) {
          return completeStockTransferApi(updated.id);
        }
        return updated;
      }

      return createStockTransferApi({
        from_warehouse_id: fromWh,
        to_warehouse_id: toWh,
        transfer_date: transferDate,
        remarks: remarks.trim(),
        items: payloadItems,
        complete_immediately: completeImmediately,
      });
    },
    onSuccess: () => {
      setCreateOpen(false);
      setEditingTransfer(null);
      setFormError(null);
      invalidateAll();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : "Stock transfer failed.");
    },
  });

  const completeMutation = useMutation({
    mutationFn: (id: string) => completeStockTransferApi(id),
    onSuccess: () => {
      setActionError(null);
      invalidateAll();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : "Failed to complete transfer.",
      );
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (id: string) => cancelStockTransferApi(id),
    onSuccess: () => {
      setCancelConfirmRow(null);
      setActionError(null);
      toast.success("Draft transfer cancelled.");
      invalidateAll();
    },
    onError: (err) => {
      const msg =
        err instanceof Error ? err.message : "Failed to cancel transfer.";
      setCancelConfirmRow(null);
      setActionError(msg);
      toast.error(msg);
    },
  });

  const openNewTransfer = () => {
    setEditingTransfer(null);
    setFromWh("");
    setToWh("");
    setTransferDate(new Date().toISOString().slice(0, 10));
    setRemarks("");
    setItems([{ item_id: "", item_name: "", quantity: "", uom: "Nos" }]);
    setFormError(null);
    setCreateOpen(true);
  };

  const openEditTransfer = (row: StockTransferRecord) => {
    setEditingTransfer(row);
    setFromWh(row.from_warehouse_id || "");
    setToWh(row.to_warehouse_id || "");
    setTransferDate(row.transfer_date || new Date().toISOString().slice(0, 10));
    setRemarks(row.remarks ?? "");
    setItems(
      row.items.length > 0
        ? row.items.map((it) => ({
            item_id: it.item_id,
            item_name: it.item_name || it.item_id,
            quantity: String(it.quantity),
            uom: it.uom || "Nos",
          }))
        : [{ item_id: "", item_name: "", quantity: "", uom: "Nos" }],
    );
    setFormError(null);
    setCreateOpen(true);
  };

  if (transfersQuery.isError) {
    return (
      <div className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">
        <ErrorState
          title="Unable to load Stock Transfers"
          description={
            transfersQuery.error instanceof Error
              ? transfersQuery.error.message
              : "Check your connection and try again."
          }
          onRetry={() => void transfersQuery.refetch()}
        />
      </div>
    );
  }

  const activeWarehouses = activeWarehousesQuery.data ?? [];
  const sourceStock = sourceStockQuery.data ?? [];
  const rows = transfersQuery.data?.data ?? [];
  const total = transfersQuery.data?.total ?? 0;
  const totalPages = transfersQuery.data?.total_pages ?? 1;
  const currentPage = transfersQuery.data?.page ?? page;
  const activePageSize = transfersQuery.data?.page_size ?? pageSize;

  return (
    <div className="flex w-full flex-col gap-6 animate-in fade-in duration-300">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-bold text-slate-900">Stock Transfers</h1>
          <p className="text-sm text-slate-500">
            Transfer available stock atomically between active warehouses with ledger & audit tracking.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openNewTransfer}
            className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700"
          >
            <Plus className="h-4 w-4" />
            New Transfer
          </button>
        )}
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {actionError}
        </div>
      )}

      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search transfer no, warehouse, item, or remarks..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as StockTransferStatus | "")}
          aria-label="Filter by Status"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="Draft">Draft</option>
          <option value="Completed">Completed</option>
          <option value="Cancelled">Cancelled</option>
        </select>
        <select
          value={warehouseFilter}
          onChange={(e) => setWarehouseFilter(e.target.value)}
          aria-label="Filter by Warehouse"
          className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
        >
          <option value="">All Warehouses</option>
          {activeWarehouses.map((w) => (
            <option key={w.name} value={w.name}>
              {formatWarehouseOptionLabel(w)}
            </option>
          ))}
        </select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {transfersQuery.isLoading ? (
          <div className="p-6">
            <TableSkeleton rows={6} columns={8} />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex min-h-[300px] items-center justify-center p-12">
            <EmptyState
              icon={ArrowRightLeft}
              title="No Stock Transfers Found"
              description="Create a new transfer to move inventory between warehouses."
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <th className="px-4 py-3">Transfer No</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">From Warehouse</th>
                    <th className="px-4 py-3">To Warehouse</th>
                    <th className="px-4 py-3">Company</th>
                    <th className="px-4 py-3 text-right">Items</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {rows.map((row) => {
                    const activeSet = new Set(activeWarehouses.map((w) => w.name));
                    const invalidReason =
                      row.status === "Draft"
                        ? row.warehouse_warning ||
                          (activeWarehouses.length > 0 &&
                          (!activeSet.has(row.from_warehouse_id) ||
                            !activeSet.has(row.to_warehouse_id))
                            ? `Warehouse does not belong to company ${COMPANY} or is inactive. Cancel and recreate.`
                            : "")
                        : "";
                    return (
                    <tr key={row.id} className="hover:bg-slate-50/75">
                      <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-700">
                        {row.transfer_no}
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.transfer_date}</td>
                      <td className="px-4 py-3 text-slate-800">{row.from_warehouse_id}</td>
                      <td className="px-4 py-3 text-slate-800">{row.to_warehouse_id}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700">
                          {row.company || COMPANY}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-slate-700">
                        {row.items.length}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[row.status]}`}
                          >
                            {row.status}
                          </span>
                          {invalidReason && (
                            <span
                              title={invalidReason}
                              className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700"
                            >
                              <AlertTriangle className="h-3 w-3" />
                              {/company/i.test(invalidReason) ? "Company Mismatch" : "Invalid Warehouse"}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setDetailRow(row)}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Eye className="h-3.5 w-3.5" />
                            Details
                          </button>
                          {canEdit && row.status === "Draft" && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditTransfer(row)}
                                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                                Edit
                              </button>
                              <button
                                type="button"
                                title={invalidReason || "Complete transfer"}
                                onClick={() => completeMutation.mutate(row.id)}
                                disabled={completeMutation.isPending || Boolean(invalidReason)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <CheckCircle2 className="h-3.5 w-3.5" />
                                Complete
                              </button>
                              <button
                                type="button"
                                onClick={() => setCancelConfirmRow(row)}
                                disabled={cancelMutation.isPending}
                                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                              >
                                <XCircle className="h-3.5 w-3.5" />
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    );
                  })}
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
              recordLabel="transfers"
            />
          </>
        )}
      </div>

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-base font-bold text-slate-900">
                {editingTransfer
                  ? `Edit Draft Transfer ${editingTransfer.transfer_no}`
                  : "New Stock Transfer"}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setCreateOpen(false);
                  setEditingTransfer(null);
                }}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-4">
              {formError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                  {formError}
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    From Warehouse *
                  </label>
                  <select
                    value={fromWh}
                    onChange={(e) => {
                      setFromWh(e.target.value);
                      if (!editingTransfer) {
                        setItems([{ item_id: "", item_name: "", quantity: "", uom: "Nos" }]);
                      }
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Select Source</option>
                    {fromWh &&
                      activeWarehouses.length > 0 &&
                      !activeWarehouses.some((w) => w.name === fromWh) && (
                        <option value={fromWh} disabled>
                          {fromWh} (Invalid — select valid warehouse)
                        </option>
                      )}
                    {activeWarehouses.map((w) => (
                      <option key={w.name} value={w.name}>
                        {formatWarehouseOptionLabel(w)}
                      </option>
                    ))}
                  </select>
                  {fromWh &&
                    activeWarehouses.some((w) => w.name === fromWh) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Company:{" "}
                        <span className="font-medium text-slate-700">
                          {activeWarehouses.find((w) => w.name === fromWh)?.company || COMPANY}
                        </span>
                      </p>
                    )}
                  {fromWh &&
                    activeWarehouses.length > 0 &&
                    !activeWarehouses.some((w) => w.name === fromWh) && (
                      <p className="mt-1 text-xs font-medium text-rose-700">
                        Current warehouse &ldquo;{fromWh}&rdquo; is invalid or belongs to another company. Please select a valid warehouse.
                      </p>
                    )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    To Warehouse *
                  </label>
                  <select
                    value={toWh}
                    onChange={(e) => setToWh(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    <option value="">Select Destination</option>
                    {toWh &&
                      activeWarehouses.length > 0 &&
                      !activeWarehouses.some((w) => w.name === toWh) && (
                        <option value={toWh} disabled>
                          {toWh} (Invalid — select valid warehouse)
                        </option>
                      )}
                    {activeWarehouses
                      .filter((w) => {
                        if (w.name === fromWh) return false;
                        const fromObj = activeWarehouses.find((f) => f.name === fromWh);
                        if (fromObj?.company && w.company && fromObj.company !== w.company) {
                          return false;
                        }
                        return true;
                      })
                      .map((w) => (
                        <option key={w.name} value={w.name}>
                          {formatWarehouseOptionLabel(w)}
                        </option>
                      ))}
                  </select>
                  {toWh &&
                    activeWarehouses.some((w) => w.name === toWh) && (
                      <p className="mt-1 text-[11px] text-slate-500">
                        Company:{" "}
                        <span className="font-medium text-slate-700">
                          {activeWarehouses.find((w) => w.name === toWh)?.company || COMPANY}
                        </span>
                      </p>
                    )}
                  {toWh &&
                    activeWarehouses.length > 0 &&
                    !activeWarehouses.some((w) => w.name === toWh) && (
                      <p className="mt-1 text-xs font-medium text-rose-700">
                        Current warehouse &ldquo;{toWh}&rdquo; is invalid or belongs to another company. Please select a valid warehouse.
                      </p>
                    )}
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Transfer Date *
                  </label>
                  <input
                    type="date"
                    value={transferDate}
                    onChange={(e) => setTransferDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Remarks
                </label>
                <input
                  type="text"
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional reason or reference"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Items to Transfer
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => [
                        ...prev,
                        { item_id: "", item_name: "", quantity: "", uom: "Nos" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Row
                  </button>
                </div>

                <div className="space-y-2">
                  {items.map((row, idx) => {
                    const stock = sourceStock.find((s) => s.item_code === row.item_id);
                    const available = stock?.available_qty ?? 0;
                    return (
                      <div
                        key={idx}
                        className="grid items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 sm:grid-cols-12"
                      >
                        <div className="sm:col-span-6">
                          <select
                            value={row.item_id}
                            disabled={!fromWh}
                            onChange={(e) => {
                              const code = e.target.value;
                              const match = sourceStock.find((s) => s.item_code === code);
                              setItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx
                                    ? {
                                      ...it,
                                      item_id: code,
                                      item_name: match?.item_name ?? code,
                                      uom: match?.uom ?? "Nos",
                                    }
                                    : it,
                                ),
                              );
                            }}
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                          >
                            <option value="">
                              {fromWh ? "Select Item" : "Select From Warehouse first"}
                            </option>
                            {row.item_id &&
                              !sourceStock.some((s) => s.item_code === row.item_id) && (
                                <option value={row.item_id}>
                                  {row.item_id} — {row.item_name || row.item_id} (Avail: 0)
                                </option>
                              )}
                            {sourceStock.map((s) => (
                              <option key={s.item_code} value={s.item_code}>
                                {s.item_code} — {s.item_name} (Avail: {s.available_qty})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="text-xs text-slate-600 sm:col-span-2">
                          Avail:{" "}
                          <span className="font-semibold tabular-nums text-slate-900">
                            {row.item_id ? `${available} ${row.uom}` : "—"}
                          </span>
                        </div>
                        <div className="sm:col-span-3">
                          <input
                            type="number"
                            min={0}
                            step="any"
                            placeholder="Transfer Qty"
                            value={row.quantity}
                            onChange={(e) =>
                              setItems((prev) =>
                                prev.map((it, i) =>
                                  i === idx ? { ...it, quantity: e.target.value } : it,
                                ),
                              )
                            }
                            className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm"
                          />
                        </div>
                        <div className="flex justify-end sm:col-span-1">
                          {items.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setItems((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setCreateOpen(false);
                    setEditingTransfer(null);
                  }}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={createMutation.isPending}
                  onClick={() => createMutation.mutate(false)}
                  className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  {editingTransfer ? "Save Draft" : "Save as Draft"}
                </button>
                <button
                  type="button"
                  disabled={createMutation.isPending}
                  onClick={() => createMutation.mutate(true)}
                  className="rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
                >
                  {createMutation.isPending ? "Transferring…" : "Complete Transfer"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {cancelConfirmRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Cancel this draft transfer?
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  Draft transfer{" "}
                  <span className="font-mono font-semibold text-slate-900">
                    {cancelConfirmRow.transfer_no}
                  </span>{" "}
                  ({cancelConfirmRow.from_warehouse_id} →{" "}
                  {cancelConfirmRow.to_warehouse_id}) will be deleted and removed
                  from the list.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCancelConfirmRow(null)}
                disabled={cancelMutation.isPending}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelConfirmRow(null)}
                disabled={cancelMutation.isPending}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Keep Draft
              </button>
              <button
                type="button"
                onClick={() => cancelMutation.mutate(cancelConfirmRow.id)}
                disabled={cancelMutation.isPending}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {cancelMutation.isPending ? "Cancelling…" : "Cancel Transfer"}
              </button>
            </div>
          </div>
        </div>
      )}

      {detailRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Transfer {detailRow.transfer_no}
                </h2>
                <p className="text-xs text-slate-500">
                  {detailRow.from_warehouse_id} → {detailRow.to_warehouse_id} ·{" "}
                  {detailRow.transfer_date}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Items
                </h3>
                <table className="w-full border-collapse text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs text-slate-500">
                      <th className="py-2">Item</th>
                      <th className="py-2 text-right">Quantity</th>
                      <th className="py-2 pl-3">UOM</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {detailRow.items.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2 font-medium text-slate-800">
                          {it.item_id} {it.item_name && it.item_name !== it.item_id ? `— ${it.item_name}` : ""}
                        </td>
                        <td className="py-2 text-right tabular-nums">{it.quantity}</td>
                        <td className="py-2 pl-3 text-slate-500">{it.uom}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div>
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Audit Trail
                </h3>
                <div className="space-y-2">
                  {detailRow.audit_trail.map((a, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                    >
                      <span className="font-semibold">{a.action}</span> by{" "}
                      <span className="font-semibold">{a.actor}</span> ({a.role}) at{" "}
                      {new Date(a.at).toLocaleString()} — {a.from_warehouse_id} →{" "}
                      {a.to_warehouse_id}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
