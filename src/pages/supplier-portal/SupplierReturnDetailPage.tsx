import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Loader2,
  MessageSquare,
  PackageCheck,
  RefreshCw,
  RotateCcw,
  Upload,
} from "lucide-react";

import {
  getPurchaseReturnDetail,
  supplierAcceptRefund,
  supplierAcceptReplace,
  supplierAskMoreInfo,
  supplierConfirmReceived,
  supplierDisputeReturn,
  type PurchaseReturnDoc,
} from "../../api/purchaseReturn";
import { getFullFileUrl, uploadFileToERPNext } from "../../api/legalDocsStorage";
import EmptyState from "../../components/EmptyState";
import { Skeleton } from "../../components/Skeleton";
import StatusBadge from "../../components/StatusBadge";
import { useSupplierSession } from "../../hooks/useSupplierSession";
import { formatCurrency, formatDate, formatDateTime } from "../../utils/format";

export default function SupplierReturnDetailPage() {
  const { id = "" } = useParams<{ id: string }>();
  const name = decodeURIComponent(id);
  const { supplierName, isReady } = useSupplierSession();
  const queryClient = useQueryClient();

  const [mode, setMode] = useState<"none" | "replace" | "dispute" | "info">("none");
  const [replacementQty, setReplacementQty] = useState<number>(0);
  const [replacementDate, setReplacementDate] = useState<string>("");
  const [comment, setComment] = useState<string>("");
  const [disputeReason, setDisputeReason] = useState<string>("");
  const [disputeFiles, setDisputeFiles] = useState<File[]>([]);

  const detailQuery = useQuery<PurchaseReturnDoc>({
    queryKey: ["supplier-portal-return", name],
    queryFn: () => getPurchaseReturnDetail(name),
    enabled: !!name && isReady && !!supplierName,
  });

  const ret = detailQuery.data;
  const meta = ret?.return_meta;
  const status = meta?.status || ret?.custom_return_status || "Supplier Review";
  const maxQty = (ret?.items ?? []).reduce((s, it) => s + Math.abs(Number(it.qty || 0)), 0);
  const isSupplierReview = status === "Submitted" || status === "Supplier Review";

  const refresh = () => {
    setMode("none");
    setComment("");
    setDisputeReason("");
    setDisputeFiles([]);
    void queryClient.invalidateQueries({ queryKey: ["supplier-portal-return", name] });
    void queryClient.invalidateQueries({ queryKey: ["supplier-portal-returns", supplierName] });
  };

  const replaceMut = useMutation({
    mutationFn: () => {
      if (replacementQty <= 0 || replacementQty > maxQty) {
        throw new Error(`Replacement qty must be between 1 and ${maxQty}.`);
      }
      if (!replacementDate) throw new Error("Expected replacement date is required.");
      return supplierAcceptReplace({
        return_name: name,
        replacement_qty: replacementQty,
        replacement_date: replacementDate,
        comment: comment.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success("Accepted for replacement. Warehouse has been notified.");
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to submit."),
  });

  const refundMut = useMutation({
    mutationFn: () => supplierAcceptRefund({ return_name: name, comment: comment.trim() || undefined }),
    onSuccess: (updated) => {
      toast.success(
        `Accepted for refund. Debit Note ${updated.return_meta?.debit_note?.debit_note_id ?? ""} issued.`,
      );
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to submit."),
  });

  const disputeMut = useMutation({
    mutationFn: async () => {
      if (!disputeReason.trim()) throw new Error("Dispute reason is required.");
      if (disputeFiles.length === 0) throw new Error("Supporting photo/document is required to dispute.");
      const uploaded: Array<{ name: string; file_url: string }> = [];
      for (const f of disputeFiles) {
        const res = await uploadFileToERPNext(f, { doctype: "Purchase Receipt", docname: name });
        if (res?.file_url) uploaded.push({ name: f.name, file_url: res.file_url });
      }
      return supplierDisputeReturn({
        return_name: name,
        dispute_reason: disputeReason.trim(),
        dispute_attachments: uploaded,
        comment: comment.trim() || undefined,
      });
    },
    onSuccess: () => {
      toast.success("Dispute submitted for buyer review.");
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to submit dispute."),
  });

  const infoMut = useMutation({
    mutationFn: () => {
      if (!comment.trim()) throw new Error("Please enter your question or comment.");
      return supplierAskMoreInfo({ return_name: name, comment: comment.trim() });
    },
    onSuccess: () => {
      toast.success("Question sent to Warehouse.");
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to send message."),
  });

  const receivedMut = useMutation({
    mutationFn: () => supplierConfirmReceived(name),
    onSuccess: () => {
      toast.success("Confirmed goods received back.");
      refresh();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : "Failed to confirm receipt."),
  });

  if (!isReady || detailQuery.isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (detailQuery.isError || !ret) {
    return (
      <EmptyState
        icon={RotateCcw}
        title="Return Request not found"
        description={
          detailQuery.error instanceof Error
            ? detailQuery.error.message
            : "This return request could not be loaded."
        }
      />
    );
  }

  const poName = meta?.po_name || ret.items?.[0]?.purchase_order || "";
  const grnName = meta?.grn_name || ret.return_against || "";

  return (
    <div className="space-y-5">
      <Link to="/supplier/returns" className="inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600">
        <ArrowLeft className="h-4 w-4" />
        Back to Returns
      </Link>

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-neutral-900">{ret.name}</h1>
          <p className="text-sm text-neutral-500">
            PO:{" "}
            {poName ? (
              <Link to={`/supplier/po/${encodeURIComponent(poName)}`} className="text-primary-600 hover:underline">
                {poName}
              </Link>
            ) : "—"}{" "}
            &middot; GRN:{" "}
            {grnName ? (
              <Link to={`/supplier/grn/${encodeURIComponent(grnName)}`} className="text-primary-600 hover:underline">
                {grnName}
              </Link>
            ) : "—"}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {meta?.response_due_date && (
            <span className="rounded-lg border border-neutral-200 bg-white px-3 py-1 text-xs font-medium text-neutral-700">
              Due: {formatDate(meta.response_due_date)}
            </span>
          )}
          <StatusBadge status={status} />
        </div>
      </div>

      {/* Items Table */}
      <div className="overflow-x-auto rounded-xl border border-neutral-200 bg-white shadow-sm">
        <table className="min-w-full divide-y divide-neutral-200 text-sm">
          <thead className="bg-neutral-50 text-left text-xs font-semibold uppercase text-neutral-500">
            <tr>
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3 text-right">Return Qty</th>
              <th className="px-4 py-3">Rejection Reason</th>
              <th className="px-4 py-3">Source Warehouse</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {(ret.items ?? []).map((it, idx) => (
              <tr key={it.name ?? idx}>
                <td className="px-4 py-3 font-medium text-neutral-900">
                  {it.item_code}
                  {it.item_name && it.item_name !== it.item_code && (
                    <span className="block text-xs font-normal text-neutral-500">{it.item_name}</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right tabular-nums font-semibold">
                  {Math.abs(Number(it.qty || 0))} {it.uom || ""}
                </td>
                <td className="px-4 py-3 text-rose-700">
                  {it.custom_rejection_reason || "—"}
                </td>
                <td className="px-4 py-3 text-neutral-600">{it.rejected_warehouse || it.warehouse || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Photos / Attachments */}
      {meta?.attachments && meta.attachments.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-4 shadow-sm space-y-2">
          <h2 className="text-sm font-semibold text-neutral-900">Rejection Photos &amp; Documents</h2>
          <div className="flex flex-wrap gap-2">
            {meta.attachments.map((att, idx) => (
              <a
                key={idx}
                href={getFullFileUrl(att.file_url)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-xs font-medium text-primary-700 hover:bg-neutral-100"
              >
                <FileText className="h-3.5 w-3.5" />
                {att.name}
              </a>
            ))}
          </div>
        </div>
      )}

      {/* Debit Note */}
      {meta?.debit_note && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-emerald-900 flex items-center justify-between">
          <div>
            <p className="font-semibold">Debit Note Issued: {meta.debit_note.debit_note_id}</p>
            <p className="text-xs text-emerald-800">
              Amount: {formatCurrency(meta.debit_note.amount, meta.debit_note.currency)} &middot; Status: {meta.debit_note.status}
            </p>
          </div>
          <CheckCircle2 className="h-5 w-5 text-emerald-600" />
        </div>
      )}

      {/* Dispatch Info */}
      {meta?.dispatch_info && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 text-sm text-indigo-950 space-y-2">
          <p className="font-semibold">Return Dispatched</p>
          <p className="text-xs">
            Date: {formatDate(meta.dispatch_info.date)} &middot; Transporter: {meta.dispatch_info.transporter} &middot; Tracking: {meta.dispatch_info.tracking_number}
          </p>
          {status === "Return Dispatched" && (
            <button
              type="button"
              onClick={() => receivedMut.mutate()}
              disabled={receivedMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {receivedMut.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PackageCheck className="h-3.5 w-3.5" />}
              Goods received back
            </button>
          )}
        </div>
      )}

      {/* Supplier Review Actions */}
      {isSupplierReview && (
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4">
          <h2 className="text-sm font-semibold text-neutral-900">Your Response</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setReplacementQty(maxQty);
                setMode("replace");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3 py-2 text-xs font-semibold text-white hover:bg-primary-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Accept and Replace
            </button>
            <button
              type="button"
              onClick={() => refundMut.mutate()}
              disabled={refundMut.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
            >
              {refundMut.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Accept and Refund
            </button>
            <button
              type="button"
              onClick={() => setMode("dispute")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800 hover:bg-rose-100"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              Dispute
            </button>
            <button
              type="button"
              onClick={() => setMode("info")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              Ask for more info
            </button>
          </div>

          {mode === "replace" && (
            <div className="rounded-lg border border-primary-100 bg-primary-50/40 p-4 space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Replacement Qty (max {maxQty}) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={maxQty}
                    value={replacementQty}
                    onChange={(e) => setReplacementQty(Number(e.target.value) || 0)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-neutral-700 mb-1">
                    Expected Delivery Date *
                  </label>
                  <input
                    type="date"
                    value={replacementDate}
                    onChange={(e) => setReplacementDate(e.target.value)}
                    className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-sm"
                  />
                </div>
              </div>
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
                placeholder="Optional replacement remarks…"
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={replaceMut.isPending}
                onClick={() => replaceMut.mutate()}
                className="rounded-lg bg-primary-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {replaceMut.isPending ? "Submitting…" : "Confirm Replacement"}
              </button>
            </div>
          )}

          {mode === "dispute" && (
            <div className="rounded-lg border border-rose-200 bg-rose-50/40 p-4 space-y-3">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">Dispute Reason *</label>
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  rows={2}
                  placeholder="Explain why you are disputing this rejection…"
                  className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-rose-300 bg-white px-3 py-2.5 text-xs text-rose-700">
                <Upload className="h-4 w-4" />
                <span>
                  {disputeFiles.length > 0
                    ? `${disputeFiles.length} evidence file(s) selected`
                    : "Upload supporting evidence (required) *"}
                </span>
                <input
                  type="file"
                  multiple
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => setDisputeFiles(Array.from(e.target.files ?? []))}
                />
              </label>
              <button
                type="button"
                disabled={disputeMut.isPending}
                onClick={() => disputeMut.mutate()}
                className="rounded-lg bg-rose-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {disputeMut.isPending ? "Submitting…" : "Submit Dispute"}
              </button>
            </div>
          )}

          {mode === "info" && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-4 space-y-3">
              <textarea
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                rows={2}
                placeholder="Ask the warehouse team for clarification or additional photos…"
                className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs"
              />
              <button
                type="button"
                disabled={infoMut.isPending}
                onClick={() => infoMut.mutate()}
                className="rounded-lg bg-neutral-800 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-neutral-900 disabled:opacity-50"
              >
                {infoMut.isPending ? "Sending…" : "Send Message"}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Status Timeline */}
      {meta?.audit_trail && meta.audit_trail.length > 0 && (
        <div className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-neutral-500">
            Status Timeline
          </h2>
          <ol className="relative ml-2 border-l border-neutral-200 pl-4 space-y-3">
            {meta.audit_trail.map((entry, idx) => (
              <li key={idx} className="relative">
                <span className="absolute -left-[21px] top-1 flex h-2.5 w-2.5 rounded-full bg-primary-500 ring-4 ring-white" />
                <p className="text-sm font-medium text-neutral-900">{entry.action}</p>
                {entry.notes && <p className="text-xs text-neutral-600">{entry.notes}</p>}
                <p className="text-[11px] text-neutral-400">
                  {entry.actor} &middot; {formatDateTime(entry.at)}
                </p>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
