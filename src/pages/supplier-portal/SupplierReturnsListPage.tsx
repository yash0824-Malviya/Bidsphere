import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Clock, RotateCcw } from "lucide-react";

import { listPurchaseReturnsForSupplier, type PurchaseReturnDoc } from "../../api/purchaseReturn";
import EmptyState from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import StatusBadge from "../../components/StatusBadge";
import { useSupplierSession } from "../../hooks/useSupplierSession";
import { formatDate } from "../../utils/format";

function dueState(dueDate?: string, status?: string): "overdue" | "reminder" | "ok" | "done" {
  if (status !== "Submitted" && status !== "Supplier Review") return "done";
  if (!dueDate) return "ok";
  const diffHours = (new Date(dueDate).getTime() - Date.now()) / (1000 * 60 * 60);
  if (diffHours < 0) return "overdue";
  if (diffHours <= 24) return "reminder";
  return "ok";
}

export default function SupplierReturnsListPage() {
  const { supplierName, isReady } = useSupplierSession();

  const returnsQuery = useQuery<PurchaseReturnDoc[]>({
    queryKey: ["supplier-portal-returns", supplierName],
    queryFn: () => listPurchaseReturnsForSupplier(supplierName),
    enabled: isReady && !!supplierName,
    staleTime: 15_000,
  });

  const rows = returnsQuery.data ?? [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">Returns</h1>
        <p className="text-sm text-neutral-500">
          Review rejected goods return requests, respond before the due date, and track replacements or debit notes.
        </p>
      </div>

      {!isReady || returnsQuery.isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          icon={RotateCcw}
          title="No return requests"
          description="When Netlink Warehouse raises a return request for rejected items, it will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-sm">
          <table className="min-w-full divide-y divide-neutral-200 text-sm">
            <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase tracking-wider text-neutral-500">
              <tr>
                <th className="px-4 py-3">Return ID</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Purchase Order</th>
                <th className="px-4 py-3">GRN</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3">Response Due Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map((ret) => {
                const status = ret.return_meta?.status || ret.custom_return_status || "Supplier Review";
                const po = ret.return_meta?.po_name || ret.items?.[0]?.purchase_order || "";
                const grn = ret.return_meta?.grn_name || ret.return_against || "";
                const qty = (ret.items ?? []).reduce((s, it) => s + Math.abs(Number(it.qty || 0)), 0);
                const due = ret.return_meta?.response_due_date;
                const sla = dueState(due, status);

                return (
                  <tr key={ret.name} className="hover:bg-neutral-50">
                    <td className="px-4 py-3 font-semibold text-primary-600">
                      <Link to={`/supplier/returns/${encodeURIComponent(ret.name)}`} className="hover:underline">
                        {ret.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={status} />
                    </td>
                    <td className="px-4 py-3 text-neutral-700">
                      {po ? (
                        <Link to={`/supplier/po/${encodeURIComponent(po)}`} className="text-primary-600 hover:underline">
                          {po}
                        </Link>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-3 text-neutral-700">
                      {grn ? (
                        <Link to={`/supplier/grn/${encodeURIComponent(grn)}`} className="text-primary-600 hover:underline">
                          {grn}
                        </Link>
                      ) : "—"}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums font-medium text-neutral-900">
                      {qty}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span>{due ? formatDate(due) : "—"}</span>
                        {sla === "overdue" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">
                            <AlertTriangle className="h-3 w-3" /> Overdue
                          </span>
                        )}
                        {sla === "reminder" && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                            <Clock className="h-3 w-3" /> Due Soon
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
