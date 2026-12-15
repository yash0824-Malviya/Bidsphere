import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Database } from "lucide-react";
import { formatWarehouseOptionLabel } from "../../api/bom";
import { COMPANY } from "../../api/erpnext";
import { useDebounce } from "../../hooks/useDebounce";
import {
  fetchWarehouseNames,
  fetchWarehouseStockSummaryPaged,
  WAREHOUSE_NAMES_QUERY_KEY,
  WAREHOUSE_STOCK_QUERY_KEY,
  WAREHOUSE_STOCK_STALE_MS,
  type WarehouseStockStatus,
} from "../../api/warehouseStock";
import EmptyState from "../../components/EmptyState";
import ErrorState from "../../components/ErrorState";
import { TableSkeleton } from "../../components/Skeleton";
import Pagination from "../../components/ui/Pagination";
import ReorderStockStatusBadge from "../../components/warehouse/item-master/ReorderStockStatusBadge";
import {
  DEFAULT_PAGE_SIZE,
  usePagination,
} from "../../hooks/usePagination";
import { getStockStatus } from "../../utils/reorderPlanning";

export default function WarehouseStockOverviewPage() {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<WarehouseStockStatus | "">("");
  const [warehouseFilter, setWarehouseFilter] = useState("");
  const debouncedSearch = useDebounce(search, 250);

  const { page, pageSize, setPage, setPageSize } = usePagination({
    defaultPageSize: DEFAULT_PAGE_SIZE,
    pageParam: "page",
    pageSizeParam: "page_size",
    resetKey: `${debouncedSearch}|${statusFilter}|${warehouseFilter}`,
  });

  const warehouseNamesQuery = useQuery({
    queryKey: WAREHOUSE_NAMES_QUERY_KEY,
    queryFn: fetchWarehouseNames,
    staleTime: WAREHOUSE_STOCK_STALE_MS,
    retry: 1,
  });

  const stockQuery = useQuery({
    queryKey: [
      ...WAREHOUSE_STOCK_QUERY_KEY,
      warehouseFilter,
      statusFilter,
      debouncedSearch,
      page,
      pageSize,
    ],
    queryFn: () =>
      fetchWarehouseStockSummaryPaged({
        warehouse: warehouseFilter,
        status: statusFilter,
        search: debouncedSearch,
        page,
        page_size: pageSize,
      }),
    staleTime: WAREHOUSE_STOCK_STALE_MS,
    retry: 1,
  });

  useEffect(() => {
    if (stockQuery.data && stockQuery.data.page !== page) {
      setPage(stockQuery.data.page);
    }
  }, [stockQuery.data, page, setPage]);

  const paginatedData = stockQuery.data?.data ?? [];
  const totalItems = stockQuery.data?.total ?? 0;
  const totalPages = stockQuery.data?.total_pages ?? 1;
  const currentPage = stockQuery.data?.page ?? page;
  const activePageSize = stockQuery.data?.page_size ?? pageSize;

  const kpis = stockQuery.data?.kpis
    ? {
        totalQty: stockQuery.data.kpis.totalAvailableQty,
        lowStock: stockQuery.data.kpis.lowStockCount,
        outOfStock: stockQuery.data.kpis.outOfStockCount,
        grnsLast30Days: stockQuery.data.kpis.grnsLast30Days,
      }
    : { totalQty: 0, lowStock: 0, outOfStock: 0, grnsLast30Days: 0 };

  const warehouses = warehouseNamesQuery.data ?? [];

  if (stockQuery.isError) {
    return (
      <div className="w-full">
        <div className="rounded-2xl border border-slate-100 bg-white p-8 shadow-sm">
          <ErrorState
            title="Unable to load stock data."
            description="We couldn't retrieve inventory. Check your connection and try again."
            onRetry={() => void stockQuery.refetch()}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-6 animate-in fade-in duration-300">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Total Available Qty
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            {stockQuery.isLoading ? (
              <div className="h-8 w-20 animate-pulse rounded bg-slate-100" />
            ) : (
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.totalQty.toLocaleString()}
              </span>
            )}
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
              Units
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Low Stock Items
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            {stockQuery.isLoading ? (
              <div className="h-8 w-16 animate-pulse rounded bg-slate-100" />
            ) : (
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.lowStock}
              </span>
            )}
            {kpis.lowStock > 0 ? (
              <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 border border-amber-100">
                Action Required
              </span>
            ) : (
              <span className="rounded-full bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-500">
                Optimal
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Out of Stock Items
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            {stockQuery.isLoading ? (
              <div className="h-8 w-16 animate-pulse rounded bg-slate-100" />
            ) : (
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.outOfStock}
              </span>
            )}
            {kpis.outOfStock > 0 ? (
              <span className="rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700 border border-rose-100">
                Critical Shortage
              </span>
            ) : (
              <span className="rounded-full bg-slate-50 px-2 py-0.5 text-xs font-semibold text-slate-500">
                None
              </span>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            GRNs Posted (30d)
          </p>
          <div className="mt-2 flex items-baseline justify-between">
            {stockQuery.isLoading ? (
              <div className="h-8 w-16 animate-pulse rounded bg-slate-100" />
            ) : (
              <span className="text-2xl font-bold text-slate-900 tabular-nums">
                {kpis.grnsLast30Days}
              </span>
            )}
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
              Receipts
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search items by code, name, or specifications..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 pl-10 pr-4 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div className="w-full md:w-48">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as WarehouseStockStatus | "")}
            className="w-full rounded-lg border border-slate-200 py-2 px-3 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            <option value="">All Items</option>
            <option value="In Stock">In Stock</option>
            <option value="Low Stock">Low Stock</option>
            <option value="Out of Stock">Out of Stock</option>
          </select>
        </div>

        <div className="w-full md:w-48">
          <select
            value={warehouseFilter}
            onChange={(e) => setWarehouseFilter(e.target.value)}
            className="w-full rounded-lg border border-slate-200 py-2 px-3 text-sm focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            <option value="">All Warehouses</option>
            {warehouses.map((wh) => (
              <option key={wh} value={wh}>
                {formatWarehouseOptionLabel({ name: wh, company: COMPANY })}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden flex flex-col">
        {stockQuery.isLoading ? (
          <div className="p-6">
            <TableSkeleton rows={6} columns={6} />
          </div>
        ) : paginatedData.length === 0 ? (
          <div className="flex-1 flex items-center justify-center p-12">
            <EmptyState
              icon={Database}
              title="No stock data available"
              description={
                search || statusFilter || warehouseFilter
                  ? "Adjust your filters or search terms to find records."
                  : "No warehouse stock records were returned. Stock will appear here once items are received into inventory."
              }
            />
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="sticky top-0 z-10 border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                    <th className="py-4 px-6">Item</th>
                    <th className="py-4 px-6">Warehouse</th>
                    <th className="py-4 px-6 text-right">Current Stock</th>
                    <th className="py-4 px-6 text-right">Available Qty</th>
                    <th className="py-4 px-6 text-right">Reserved Qty</th>
                    <th className="py-4 px-6 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {paginatedData.map((row) => (
                    <tr
                      key={`${row.item_code}-${row.warehouse}`}
                      className="hover:bg-slate-50/75 transition-colors"
                    >
                      <td className="py-4 px-6">
                        <div>
                          <p className="font-semibold text-slate-900">{row.item_name}</p>
                          <p className="text-xs text-slate-400 font-mono mt-0.5">{row.item_code}</p>
                        </div>
                      </td>
                      <td className="py-4 px-6 text-slate-600">{row.warehouse}</td>
                      <td className="py-4 px-6 text-right text-slate-600 tabular-nums">
                        {Math.max(0, row.current_stock).toLocaleString()} {row.uom}
                      </td>
                      <td className="py-4 px-6 text-right font-medium text-slate-900 tabular-nums">
                        {Math.max(0, row.available_qty).toLocaleString()} {row.uom}
                      </td>
                      <td className="py-4 px-6 text-right text-slate-500 tabular-nums">
                        {Math.max(0, row.reserved_qty).toLocaleString()} {row.uom}
                      </td>
                      <td className="py-4 px-6 text-center">
                        <ReorderStockStatusBadge status={getStockStatus(row.available_qty)} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalRecords={totalItems}
              pageSize={activePageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              recordLabel="items"
            />
          </>
        )}
      </div>
    </div>
  );
}
