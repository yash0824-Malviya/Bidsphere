import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Loader2,
  PackageCheck,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";

import {
  createPurchaseReturn,
  listPurchaseReturnsForGrn,
  warehouseMarkDispatched,
  warehouseResolveDispute,
  type PurchaseReturnDoc,
} from "../../api/purchaseReturn";
import { getFullFileUrl, uploadFileToERPNext } from "../../api/legalDocsStorage";
import { invalidateWarehouseStock } from "../../api/warehouseStock";
import type { PurchaseReceipt } from "../../types/erpnext";
import { formatCurrency, formatDate, formatDateTime, todayIso } from "../../utils/format";

interface Props {
  grn: PurchaseReceipt;
  isSubmitted: boolean;
  signatureComplete: boolean;
  canManageGRN: boolean;
  isReadOnly: boolean;
  poName?: string;
}

const STATUS_BADGE: Record<string, string> = {
  Draft: "bg-neutral-100 text-neutral-700",
  Submitted: "bg-amber-50 text-amber-800 border border-amber-200",
  "Supplier Review": "bg-amber-50 text-amber-800 border border-amber-200",
  "Accepted-Replace": "bg-sky-50 text-sky-800 border border-sky-200",
  "Accepted-Refund": "bg-emerald-50 text-emerald-800 border border-emerald-200",
  Disputed: "bg-rose-50 text-rose-800 border border-rose-200",
  "Return Dispatched": "bg-indigo-50 text-indigo-800 border border-indigo-200",
  "Supplier Received": "bg-indigo-50 text-indigo-800 border border-indigo-200",
  "Replacement Pending": "bg-indigo-50 text-indigo-800 border border-indigo-200",
  Refunded: "bg-emerald-50 text-emerald-800 border border-emerald-200",
  Closed: "bg-emerald-50 text-emerald-800 border border-emerald-200",
};

export default function PurchaseReturnSection({
  grn,
  isSubmitted,
  signatureComplete,
  canManageGRN,
  isReadOnly,
  poName,
}: Props) {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [notes, setNotes] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [qtyByRow, setQtyByRow] = useState<Record<string, number>>({});
  const [dispatchFor, setDispatchFor] = useState<string | null>(null);
  const [dispatchDate, setDispatchDate] = useState(todayIso());
  const [transporter, setTransporter] = useState("");
  const [trackingNumber, setTrackingNumber] = useState("");

  const returnsQuery = useQuery<PurchaseReturnDoc[]>({
    queryKey: ["purchase-returns-for-grn", grn.name],
    queryFn: () => listPurchaseReturnsForGrn(grn.name),
    enabled: !!grn.name && Number(grn.is_return ?? 0) !== 1,
    staleTime: 10_000,
  });

  const existingReturns = useMemo(() => returnsQuery.data ?? [], [returnsQuery.data]);

  const returnableRows = useMemo(() => {
    const returnedByKey = new Map<string, number>();
    for (const ret of existingReturns) {
      if (Number(ret.docstatus ?? 0) === 2) continue;
      for (const rItem of ret.items ?? []) {
        const qty = Math.abs(Number(rItem.qty ?? 0));
        const key = rItem.purchase_receipt_item || rItem.item_code;
        returnedByKey.set(key, (returnedByKey.get(key) ?? 0) + qty);
        if (rItem.purchase_receipt_item) {
          returnedByKey.set(rItem.item_code, (returnedByKey.get(rItem.item_code) ?? 0) + qty);
        }
      }
    }

    return (grn.items ?? [])
      .filter((it) => Number(it.rejected_qty ?? 0) > 0)
      .map((it) => {
        const rejectedQty = Number(it.rejected_qty ?? 0);
        const alreadyReturned =
          (it.name && returnedByKey.has(it.name)
            ? returnedByKey.get(it.name)
            : returnedByKey.get(it.item_code)) ?? 0;
        const remaining = Math.max(0, rejectedQty - alreadyReturned);
        return {
          key: it.name || it.item_code,
          purchase_receipt_item: it.name || "",
          item_code: it.item_code,
          item_name: it.item_name || it.item_code,
          rejected_qty: rejectedQty,
          already_returned_qty: alreadyReturned,
          remaining_returnable_qty: remaining,
          rate: Number(it.rate ?? 0),
          uom: it.uom || "Nos",
          source_warehouse: it.rejected_warehouse || grn.rejected_warehouse || "",
          reason: it.custom_rejection_reason || it.rejection_reason || "",
          purchase_order: it.purchase_order || poName || "",
          purchase_order_item: it.purchase_order_item || "",
        };
      });
  }, [grn.items, grn.rejected_warehouse, existingReturns, poName]);

  const totalReturnableQty = useMemo(
    () => returnableRows.reduce((s, r) => s + r.remaining_returnable_qty, 0),
    [returnableRows],
  );

  const canCreateReturn =
    !isReadOnly &&
    canManageGRN &&
    isSubmitted &&
    signatureComplete &&
    Number(grn.is_return ?? 0) !== 1 &&
    totalReturnableQty > 0;

  function openReturnModal() {
    const initial: Record<string, number> = {};
    for (const r of returnableRows) {
      initial[r.key] = r.remaining_returnable_qty;
    }
    setQtyByRow(initial);
    setNotes("");
    setFiles([]);
    setModalOpen(true);
  }

  const createMutation = useMutation({
    mutationFn: async () => {
      const items = returnableRows
        .map((r) => ({
          item_code: r.item_code,
          item_name: r.item_name,
          return_qty: Number(qtyByRow[r.key] ?? 0),
          rate: r.rate,
          uom: r.uom,
          source_warehouse: r.source_warehouse,
          reason: r.reason,
          purchase_order: r.purchase_order,
          purchase_order_item: r.purchase_order_item,
          purchase_receipt_item: r.purchase_receipt_item,
        }))
        .filter((it) => it.return_qty > 0);

      if (items.length === 0) {
        throw new Error("Enter a return quantity greater than 0 for at least one item.");
      }
      for (const it of items) {
        const match = returnableRows.find((r) => r.item_code === it.item_code);
        if (match && it.return_qty > match.remaining_returnable_qty) {
          throw new Error(
            `Cannot return ${it.return_qty} of ${it.item_code}; maximum returnable is ${match.remaining_returnable_qty}.`,
          );
        }
      }

      const uploaded: Array<{ name: string; file_url: string }> = [];
      for (const f of files) {
        const res = await uploadFileToERPNext(f, {
          doctype: "Purchase Receipt",
          docname: grn.name,
        }).catch(() => null);
        if (res?.file_url) {
          uploaded.push({ name: f.name, file_url: res.file_url });
        }
      }

      return createPurchaseReturn({
        grn_name: grn.name,
        items,
        notes: notes.trim() || undefined,
        attachments: uploaded.length ? uploaded : undefined,
      });
    },
    onSuccess: (created) => {
      toast.success(
        `Purchase Return ${created.name} created & Debit Note ${created.return_meta?.debit_note?.debit_note_id ?? ""} issued.`,
      );
      setModalOpen(false);
      invalidateWarehouseStock(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["purchase-returns-for-grn", grn.name] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-receipt", grn.name] });
      void queryClient.invalidateQueries({ queryKey: ["vouchers"] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Failed to create Purchase Return.");
    },
  });

  const dispatchMutation = useMutation({
    mutationFn: (returnName: string) => {
      if (!dispatchDate || !transporter.trim() || !trackingNumber.trim()) {
        throw new Error("Dispatch date, transporter, and tracking number are required.");
      }
      return warehouseMarkDispatched({
        return_name: returnName,
        dispatch_info: {
          date: dispatchDate,
          transporter: transporter.trim(),
          tracking_number: trackingNumber.trim(),
        },
      });
    },
    onSuccess: () => {
      toast.success("Return marked dispatched and rejected stock deducted.");
      setDispatchFor(null);
      setTransporter("");
      setTrackingNumber("");
      invalidateWarehouseStock(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["purchase-returns-for-grn", grn.name] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to mark dispatched."),
  });

  const disputeMutation = useMutation({
    mutationFn: (input: { return_name: string; resolution: "accept_dispute" | "reject_dispute" }) =>
      warehouseResolveDispute(input),
    onSuccess: (_, vars) => {
      toast.success(
        vars.resolution === "accept_dispute"
          ? "Dispute accepted — return closed without refund."
          : "Dispute rejected — Debit Note issued and supplier notified.",
      );
      void queryClient.invalidateQueries({ queryKey: ["purchase-returns-for-grn", grn.name] });
      void queryClient.invalidateQueries({ queryKey: ["vouchers"] });
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to resolve dispute."),
  });

  if (Number(grn.is_return ?? 0) === 1) return null;
  if (returnableRows.length === 0 && existingReturns.length === 0) return null;

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-neutral-900">
            Rejected Items &amp; Purchase Returns
          </h2>
          <p className="text-xs text-neutral-500">
            {totalReturnableQty > 0
              ? `${totalReturnableQty} rejected unit(s) available to return to supplier.`
              : "All rejected quantities have been processed."}
          </p>
        </div>

        {canCreateReturn && (
          <button
            type="button"
            onClick={openReturnModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 shadow-sm"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Create Purchase Return
          </button>
        )}
      </div>

      {returnableRows.length > 0 && (
        <div className="overflow-x-auto rounded-lg border border-rose-100 bg-rose-50/30">
          <table className="min-w-full text-xs">
            <thead>
              <tr className="border-b border-rose-100 text-left font-semibold uppercase tracking-wider text-rose-700">
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2">Rejected Warehouse</th>
                <th className="px-3 py-2">Reason</th>
                <th className="px-3 py-2 text-right">Rejected</th>
                <th className="px-3 py-2 text-right">Returned</th>
                <th className="px-3 py-2 text-right">Returnable</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rose-100">
              {returnableRows.map((r) => (
                <tr key={r.key}>
                  <td className="px-3 py-2 font-medium text-neutral-900">{r.item_code}</td>
                  <td className="px-3 py-2 text-neutral-700">{r.source_warehouse || "—"}</td>
                  <td className="px-3 py-2 text-rose-700">{r.reason || "—"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.rejected_qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{r.already_returned_qty}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-bold text-rose-800">
                    {r.remaining_returnable_qty}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {existingReturns.length > 0 && (
        <div className="space-y-2.5 pt-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Purchase Returns &amp; Debit Notes
          </p>
          {existingReturns.map((ret) => {
            const status = ret.return_meta?.status || ret.custom_return_status || "Submitted";
            const dn = ret.return_meta?.debit_note;
            const targetPo = ret.return_meta?.po_name || poName;
            return (
              <div
                key={ret.name}
                className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 text-neutral-500" />
                    <span className="font-semibold text-sm text-neutral-900">{ret.name}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        STATUS_BADGE[status] ?? "bg-neutral-100 text-neutral-700"
                      }`}
                    >
                      {status}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {dn && (
                      <span className="rounded bg-white border border-neutral-200 px-2 py-0.5 text-xs font-medium text-neutral-700">
                        Debit Note: <strong>{dn.debit_note_id}</strong> ({formatCurrency(dn.amount, dn.currency)} · {dn.status})
                      </span>
                    )}
                    {(status === "Accepted-Replace" || status === "Accepted-Refund") && canManageGRN && !isReadOnly && (
                      <button
                        type="button"
                        onClick={() => setDispatchFor(dispatchFor === ret.name ? null : ret.name)}
                        className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                      >
                        Mark Dispatched
                      </button>
                    )}
                    {status === "Disputed" && canManageGRN && !isReadOnly && (
                      <>
                        <button
                          type="button"
                          disabled={disputeMutation.isPending}
                          onClick={() => disputeMutation.mutate({ return_name: ret.name, resolution: "accept_dispute" })}
                          className="rounded-md border border-neutral-300 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
                        >
                          Accept Dispute &amp; Close
                        </button>
                        <button
                          type="button"
                          disabled={disputeMutation.isPending}
                          onClick={() => disputeMutation.mutate({ return_name: ret.name, resolution: "reject_dispute" })}
                          className="rounded-md bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                        >
                          Reject Dispute &amp; Issue Debit Note
                        </button>
                      </>
                    )}
                    {(status === "Replacement Pending" || status === "Accepted-Replace") && targetPo && canManageGRN && !isReadOnly && (
                      <Link
                        to={`/warehouse/inventory/create-grn?po=${encodeURIComponent(targetPo)}&returnFor=${encodeURIComponent(ret.name)}`}
                        className="inline-flex items-center gap-1 rounded-md bg-primary-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-primary-700"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Receive Replacement GRN
                      </Link>
                    )}
                  </div>
                </div>
                {ret.return_meta?.supplier_comment && (
                  <p className="text-xs text-neutral-700 bg-white rounded border border-neutral-200 px-2.5 py-1.5">
                    <strong>Supplier Note:</strong> {ret.return_meta.supplier_comment}
                    {ret.return_meta.replacement_qty ? ` · Replacement Qty: ${ret.return_meta.replacement_qty}` : ""}
                    {ret.return_meta.replacement_date ? ` · ETA: ${formatDate(ret.return_meta.replacement_date)}` : ""}
                  </p>
                )}
                {ret.return_meta?.dispute_reason && (
                  <div className="text-xs text-rose-800 bg-rose-50 rounded border border-rose-200 px-2.5 py-1.5 space-y-1">
                    <p><strong>Dispute Reason:</strong> {ret.return_meta.dispute_reason}</p>
                    {ret.return_meta.dispute_attachments?.map((att, idx) => (
                      <a key={idx} href={getFullFileUrl(att.file_url)} target="_blank" rel="noreferrer" className="inline-block mr-2 underline text-rose-700">
                        {att.name}
                      </a>
                    ))}
                  </div>
                )}
                {dispatchFor === ret.name && (
                  <div className="grid gap-2 sm:grid-cols-4 bg-white p-2.5 rounded border border-indigo-200">
                    <input
                      type="date"
                      value={dispatchDate}
                      onChange={(e) => setDispatchDate(e.target.value)}
                      className="rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={transporter}
                      onChange={(e) => setTransporter(e.target.value)}
                      placeholder="Transporter name"
                      className="rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    <input
                      type="text"
                      value={trackingNumber}
                      onChange={(e) => setTrackingNumber(e.target.value)}
                      placeholder="Tracking #"
                      className="rounded border border-neutral-300 px-2 py-1 text-xs"
                    />
                    <button
                      type="button"
                      disabled={dispatchMutation.isPending}
                      onClick={() => dispatchMutation.mutate(ret.name)}
                      className="rounded bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      {dispatchMutation.isPending ? "Saving…" : "Confirm Dispatch"}
                    </button>
                  </div>
                )}
                {ret.return_meta?.replacement_grn && (
                  <p className="text-xs text-emerald-700 flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Replacement received via{" "}
                    <Link
                      to={`/p2p/grn/${encodeURIComponent(ret.return_meta.replacement_grn)}`}
                      className="font-semibold underline"
                    >
                      {ret.return_meta.replacement_grn}
                    </Link>
                  </p>
                )}
                {ret.return_meta?.audit_trail && ret.return_meta.audit_trail.length > 0 && (
                  <ul className="space-y-1 border-t border-neutral-200 pt-2 text-[11px] text-neutral-600">
                    {ret.return_meta.audit_trail.map((entry, idx) => (
                      <li key={idx} className="flex flex-wrap items-center justify-between gap-2">
                        <span>
                          <strong>{entry.action}</strong> by {entry.actor}
                          {entry.qty != null ? ` (${entry.qty} qty)` : ""}
                          {entry.notes ? ` — ${entry.notes}` : ""}
                        </span>
                        <span className="text-neutral-400">{formatDateTime(entry.at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow-xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-neutral-900">
                  Create Purchase Return &amp; Debit Note
                </h3>
                <p className="text-xs text-neutral-500">
                  Source GRN: {grn.name} · Reduces rejected stock and notifies supplier
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="overflow-x-auto rounded-lg border border-neutral-200">
              <table className="min-w-full text-xs">
                <thead className="bg-neutral-50 text-left uppercase text-neutral-500">
                  <tr>
                    <th className="px-3 py-2">Item</th>
                    <th className="px-3 py-2">Rejected Warehouse</th>
                    <th className="px-3 py-2">Reason</th>
                    <th className="px-3 py-2 text-right">Max Returnable</th>
                    <th className="px-3 py-2 text-right">Return Qty</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {returnableRows.map((r) => (
                    <tr key={r.key}>
                      <td className="px-3 py-2 font-medium text-neutral-900">{r.item_code}</td>
                      <td className="px-3 py-2 text-neutral-600">{r.source_warehouse || "—"}</td>
                      <td className="px-3 py-2 text-rose-700">{r.reason || "—"}</td>
                      <td className="px-3 py-2 text-right tabular-nums">
                        {r.remaining_returnable_qty}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <input
                          type="number"
                          min={0}
                          max={r.remaining_returnable_qty}
                          value={qtyByRow[r.key] ?? 0}
                          onChange={(e) => {
                            const val = Math.max(
                              0,
                              Math.min(r.remaining_returnable_qty, Number(e.target.value) || 0),
                            );
                            setQtyByRow((prev) => ({ ...prev, [r.key]: val }));
                          }}
                          className="w-20 rounded border border-neutral-300 px-2 py-1 text-right tabular-nums"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-600 mb-1">
                Return Notes
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Instructions for supplier replacement or refund…"
                className="w-full rounded-lg border border-neutral-300 px-3 py-2 text-xs"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wide text-neutral-600 mb-1">
                Photos / Supporting Documents
              </label>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-neutral-50 px-3 py-3 text-xs text-neutral-600 hover:bg-neutral-100">
                <Upload className="h-4 w-4" />
                <span>{files.length > 0 ? `${files.length} file(s) selected` : "Attach damage photos or debit memo"}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-3">
              <span className="flex items-center gap-1.5 text-xs text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                Cannot exceed remaining rejected qty.
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="rounded-lg border border-neutral-300 px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => createMutation.mutate()}
                  disabled={createMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Submit Return &amp; Issue Debit Note
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
