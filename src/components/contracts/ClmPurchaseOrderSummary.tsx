import { Link } from "react-router-dom";
<<<<<<< HEAD
import { ArrowRight, FileText } from "lucide-react";
import type { ClmRecord } from "../../api/clm";
import { formatCurrencyIn, formatDisplayDateTime } from "../../utils/format";
import { rfqClmWorkflowView } from "../../utils/rfqClmWorkflow";
=======
import type { ClmRecord } from "../../api/clm";
import { formatCurrencyIn } from "../../utils/format";
import { rfqClmWorkflowView } from "../../utils/rfqClmWorkflow";
import { CLM_BUTTON } from "./ClmFields";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

/** Display only the saved completion receipt; opening a Contract never finalizes it. */
export default function ClmPurchaseOrderSummary({ record }: { record: ClmRecord }) {
  const workflow = rfqClmWorkflowView(record);
  if (workflow?.phase !== "completed" || !workflow.purchaseOrder) return null;
  let completion: Record<string, unknown> = {};
  try {
    const data = typeof record.custom_clm_data === "string" ? JSON.parse(record.custom_clm_data) : record.custom_clm_data;
    completion = data?.procurement_completion || {};
  } catch { return null; }
<<<<<<< HEAD

  const poNumber = workflow.purchaseOrder;
  const supplierName = String(completion.supplier_name || completion.supplier || "—");
  const poValue = formatCurrencyIn(completion.grand_total as number | undefined, String(completion.currency || ""));
  const createdDate = completion.created_at ? formatDisplayDateTime(completion.created_at as string) : "—";

  return (
    <section aria-label="Linked Purchase Order" className="min-w-0 rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-[#1554D1]">
            <FileText className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Linked Purchase Order</h2>
            <p className="text-xs text-slate-500">Procurement handoff and purchase order creation finalized</p>
          </div>
        </div>
        <Link
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1554D1] bg-[#EEF4FF] hover:bg-blue-100 border border-blue-200 rounded-lg transition"
          to={`/p2p/purchase-orders/${encodeURIComponent(poNumber)}`}
        >
          View Purchase Order
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      <dl className="mt-3.5 grid min-w-0 grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-slate-500">PO Number</dt>
          <dd className="mt-1 font-mono font-bold text-slate-900 break-words">{poNumber}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-slate-500">Supplier</dt>
          <dd className="mt-1 font-medium text-slate-800 break-words">{supplierName}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-slate-500">PO Value</dt>
          <dd className="mt-1 font-bold text-slate-900">{poValue}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[11px] font-medium text-slate-500">Created Date</dt>
          <dd className="mt-1 text-slate-700 font-medium break-words">{createdDate}</dd>
        </div>
      </dl>
    </section>
  );
=======
  return <section aria-label="Created Purchase Order" className="min-w-0 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
    <h2 className="text-sm font-semibold text-emerald-900">PO Created Successfully</h2>
    <dl className="mt-3 grid min-w-0 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
      <div className="min-w-0"><dt className="text-xs text-slate-500">Purchase Order</dt><dd className="mt-1 break-words font-semibold">{workflow.purchaseOrder}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-slate-500">Supplier</dt><dd className="mt-1 break-words">{String(completion.supplier_name || completion.supplier || "—")}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-slate-500">PO Value</dt><dd className="mt-1">{formatCurrencyIn(completion.grand_total as number | undefined, String(completion.currency || ""))}</dd></div>
      <div className="min-w-0"><dt className="text-xs text-slate-500">Created Date</dt><dd className="mt-1 break-words">{String(completion.created_at || "—")}</dd></div>
    </dl>
    <Link className={`${CLM_BUTTON} mt-3 inline-flex`} to={`/p2p/purchase-orders/${encodeURIComponent(workflow.purchaseOrder)}`}>View Purchase Order</Link>
  </section>;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}
