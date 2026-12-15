/**
 * Supplier GRN Detail — read-only goods receipt view.
 * Accessible at /supplier/grn/:id
 */

import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, FileText, PackagePlus, RotateCcw } from "lucide-react";

import { getPurchaseReceipt } from "../../api/purchasing";
import {
  listPurchaseReturnsForGrn,
  type PurchaseReturnDoc,
} from "../../api/purchaseReturn";
import SupplierAccessDenied from "../../components/supplier-portal/SupplierAccessDenied";
import EmptyState from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import StatusBadge from "../../components/StatusBadge";
import { useSupplierSession } from "../../hooks/useSupplierSession";
import { formatCurrency, formatDate, formatDateTime, formatPercent } from "../../utils/format";
import {
  grnDisplayStatus,
  grnProgress,
  primaryPOFromReceipt,
  primaryWarehouseFromReceipt,
  supplierOwnsRecord,
} from "../../utils/supplierPortalUtils";

export default function SupplierGRNDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const name = decodeURIComponent(id);
  const { supplierName, isReady } = useSupplierSession();

  const {
    data: grn,
    isLoading,
    isError,
  } = useQuery({
    queryKey: ["supplier-portal-grn", name],
    queryFn: () => getPurchaseReceipt(name),
    enabled: !!name && isReady && !!supplierName,
  });

  const returnsQuery = useQuery<PurchaseReturnDoc[]>({
    queryKey: ["supplier-portal-grn-returns", name],
    queryFn: () => listPurchaseReturnsForGrn(name),
    enabled: !!name && isReady && !!supplierName,
    staleTime: 10_000,
  });

  if (!isReady || isLoading) {
    return (
      <>
        <div className="space-y-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </>
    );
  }

  if (isError || !grn) {
    return (
      <>
        <BackLink />
        <EmptyState
          icon={PackagePlus}
          title="GRN not found"
          description={`"${name}" may have been deleted or you may not have access.`}
        />
      </>
    );
  }

  if (!supplierOwnsRecord(supplierName, grn)) {
    return (
      <>
        <BackLink />
        <SupplierAccessDenied description="This goods receipt does not belong to your supplier account." />
      </>
    );
  }

  const displayStatus = grnDisplayStatus(grn);
  const progress = grnProgress(grn);
  const poRef = primaryPOFromReceipt(grn);
  const warehouse = primaryWarehouseFromReceipt(grn);

  const statusText =
    displayStatus === "Completed"
      ? "Fully received"
      : displayStatus === "Partial"
        ? "Partially received"
        : "Pending receipt";

  return (
    <>
      <BackLink />

      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">{grn.name}</h1>
          <p className="text-sm text-neutral-500">
            {grn.supplier_name ?? grn.supplier}
          </p>
        </div>
        <StatusBadge status={displayStatus} />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <InfoCard label="GRN Number" value={grn.name} />
        <InfoCard
          label="PO Reference"
          value={
            poRef ? (
              <Link
                to={`/supplier/po/${encodeURIComponent(poRef)}`}
                className="text-primary-600 hover:underline"
              >
                {poRef}
              </Link>
            ) : (
              "—"
            )
          }
        />
        <InfoCard label="Receipt Date" value={formatDate(grn.posting_date)} />
        <InfoCard label="Warehouse" value={warehouse ?? "—"} />
      </div>

      <div className="mt-4 rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-neutral-700">
            Received {progress.received} / {progress.ordered}
          </p>
          <p className="text-sm font-semibold tabular-nums text-neutral-900">
            {formatPercent(progress.pct)}
          </p>
        </div>
        <div className="mt-3 h-2 w-full rounded-full bg-neutral-100">
          <div
            className="h-2 rounded-full bg-accent-500"
            style={{ width: `${progress.pct}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm text-neutral-600">
          <span>
            Remaining:{" "}
            <span className="font-medium tabular-nums text-neutral-900">
              {progress.remaining}
            </span>
          </span>
          <span className="font-medium text-neutral-700">{statusText}</span>
        </div>
      </div>

      <div className="mt-6 card">
        <div className="border-b border-neutral-200 px-5 py-3">
          <h3 className="text-sm font-semibold text-neutral-900">Items</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-neutral-200 text-sm">
            <thead className="bg-neutral-50 text-left text-xs font-medium uppercase tracking-wider text-neutral-500">
              <tr>
                <th className="px-4 py-2">Item Code</th>
                <th className="px-4 py-2">Item Name</th>
                <th className="px-4 py-2 text-right">Ordered Qty</th>
                <th className="px-4 py-2 text-right">Accepted Qty</th>
                <th className="px-4 py-2 text-right">Rejected Qty</th>
                <th className="px-4 py-2">Rejection Reason</th>
                <th className="px-4 py-2">UOM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200">
              {(grn.items ?? []).map((item, idx) => {
                const ordered = item.qty ?? 0;
                const accepted = item.qty ?? 0;
                const rejected = item.rejected_qty ?? 0;
                return (
                  <tr key={item.name ?? idx}>
                    <td className="px-4 py-2 font-medium text-neutral-900">
                      {item.item_code}
                    </td>
                    <td className="px-4 py-2 text-neutral-600">
                      {item.item_name ?? "—"}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums">
                      {ordered}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-accent-700">
                      {accepted}
                    </td>
                    <td className="px-4 py-2 text-right tabular-nums text-rose-700">
                      {rejected}
                    </td>
                    <td className="px-4 py-2 text-xs text-rose-700">
                      {rejected > 0 ? item.custom_rejection_reason || item.rejection_reason || "—" : "—"}
                    </td>
                    <td className="px-4 py-2 text-neutral-600">
                      {item.uom ?? item.stock_uom ?? "—"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {(returnsQuery.data ?? []).length > 0 && (
        <div className="mt-6 rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-rose-600" />
            <h3 className="text-sm font-semibold text-neutral-900">
              Purchase Returns &amp; Debit Notes
            </h3>
          </div>
          {(returnsQuery.data ?? []).map((ret) => {
            const status = ret.return_meta?.status || ret.custom_return_status || "Supplier Review";
            const dn = ret.return_meta?.debit_note;
            return (
              <div key={ret.name} className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-neutral-500" />
                    <Link
                      to={`/supplier/returns/${encodeURIComponent(ret.name)}`}
                      className="font-semibold text-sm text-primary-600 hover:underline"
                    >
                      {ret.name}
                    </Link>
                    <StatusBadge status={status} />
                  </div>
                  <div className="flex items-center gap-2">
                    {dn && (
                      <span className="text-xs font-medium text-neutral-700">
                        Debit Note: <strong>{dn.debit_note_id}</strong> ({formatCurrency(dn.amount, dn.currency)})
                      </span>
                    )}
                    <Link
                      to={`/supplier/returns/${encodeURIComponent(ret.name)}`}
                      className="rounded-lg bg-primary-600 px-3 py-1 text-xs font-semibold text-white hover:bg-primary-700"
                    >
                      View &amp; Respond
                    </Link>
                  </div>
                </div>

                {ret.return_meta?.audit_trail && ret.return_meta.audit_trail.length > 0 && (
                  <ol className="space-y-1.5 border-t border-neutral-200 pt-2 text-xs text-neutral-600">
                    {ret.return_meta.audit_trail.map((entry, idx) => (
                      <li key={idx} className="flex flex-wrap justify-between gap-2">
                        <span>
                          <strong>{entry.action}</strong> — {entry.notes || entry.actor}
                        </span>
                        <span className="text-neutral-400">{formatDateTime(entry.at)}</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            );
          })}
        </div>
      )}

      <p className="mt-4 text-center text-xs text-neutral-400">
        This is a read-only view. Contact Netlink procurement for any queries
        about this receipt.
      </p>
    </>
  );
}

function BackLink() {
  return (
    <Link
      to="/supplier/grn"
      className="mb-4 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600"
    >
      <ArrowLeft className="h-4 w-4" />
      Back to Goods Receipts
    </Link>
  );
}

function InfoCard({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm">
      <p className="text-xs uppercase tracking-wide text-neutral-500">{label}</p>
      <p className="mt-1 truncate text-sm font-medium text-neutral-900">
        {value}
      </p>
    </div>
  );
}
