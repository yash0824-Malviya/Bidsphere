import { useState } from "react";
import { Link } from "react-router-dom";
<<<<<<< HEAD
import { AlertTriangle, ChevronDown, ChevronUp, Clock, ExternalLink } from "lucide-react";
import { clmRecordRoute, type ClmAlert } from "../../api/clm";
=======
import { clmRecordRoute, type ClmAlert } from "../../api/clm";
import { CLM_BUTTON } from "./ClmFields";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

export default function ClmAlerts({ alerts }: { alerts: ClmAlert[] }) {
  const [expanded, setExpanded] = useState(false);
  if (!alerts.length) return null;
  const visible = expanded ? alerts : alerts.slice(0, 10);
<<<<<<< HEAD

  const getSeverityBadge = (severity: string) => {
    const s = severity.toLowerCase();
    if (["critical", "high", "error", "danger"].includes(s)) {
      return "bg-rose-50 text-rose-700 border-rose-200";
    }
    if (s === "warning" || s === "medium") {
      return "bg-amber-50 text-amber-800 border-amber-200";
    }
    return "bg-blue-50 text-blue-700 border-blue-200";
  };

  return (
    <section aria-label="Contract alerts" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-2xs">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
            <AlertTriangle className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              Contract Alerts
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">
                {alerts.length}
              </span>
            </h2>
            <p className="text-xs text-slate-500">Upcoming dates, obligations, and items requiring attention</p>
          </div>
        </div>
      </div>

      <div className="divide-y divide-slate-100">
        {visible.map((alert) => (
          <div
            key={alert.id}
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 py-3 first:pt-1 last:pb-1 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <span
                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide shrink-0 ${getSeverityBadge(
                  alert.severity
                )}`}
              >
                {alert.kind.replaceAll("_", " ")}
              </span>

              <span className="font-mono text-xs font-bold text-slate-800 shrink-0 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                {alert.source_name || alert.contract}
              </span>

              <span className="text-slate-700 font-medium leading-relaxed break-words" title={alert.message}>
                {alert.message}
              </span>
            </div>

            <div className="flex items-center gap-4 shrink-0 self-start lg:self-auto pl-0 lg:pl-3">
              {alert.due_date && (
                <span className="text-slate-500 text-[11.5px] whitespace-nowrap flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5 text-slate-400" />
                  Due: {alert.due_date}
                </span>
              )}
              {alert.owner && (
                <span className="text-slate-500 text-[11.5px] whitespace-nowrap">
                  {alert.owner}
                </span>
              )}

              <Link
                className="inline-flex items-center gap-1.5 font-semibold text-[#1554D1] hover:text-[#1245AD] hover:underline whitespace-nowrap"
                to={clmRecordRoute("Contract", alert.contract)}
              >
                Open contract
                <ExternalLink className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        ))}
      </div>

      {alerts.length > 10 && (
        <div className="mt-3 pt-2 border-t border-slate-100">
          <button
            type="button"
            className="text-xs font-semibold text-[#1554D1] hover:text-[#1245AD] flex items-center gap-1 cursor-pointer transition"
            aria-expanded={expanded}
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? (
              <>
                Show fewer alerts
                <ChevronUp className="h-3.5 w-3.5" />
              </>
            ) : (
              <>
                View all {alerts.length} alerts
                <ChevronDown className="h-3.5 w-3.5" />
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
=======
  return <section aria-label="Contract alerts" className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5"><div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-sm font-semibold text-slate-900">Contract alerts <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">{alerts.length}</span></h2><p className="text-xs text-slate-500">Upcoming dates and items requiring attention</p></div>
    <ul className="divide-y divide-slate-100">{visible.map(alert => <li key={alert.id} className="flex flex-wrap items-start justify-between gap-3 py-3 first:pt-0 last:pb-0"><div className="min-w-0 flex-1 basis-64"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${["critical", "high", "error", "danger"].includes(alert.severity.toLowerCase()) ? "bg-rose-50 text-rose-700" : alert.severity.toLowerCase() === "warning" ? "bg-amber-50 text-amber-800" : "bg-blue-50 text-blue-700"}`}>{alert.kind.replaceAll("_", " ")}</span><span className="break-all font-mono text-xs text-slate-500">{alert.source_name}</span></div><p className="mt-1.5 break-words text-sm text-slate-700">{alert.message}</p>{(alert.due_date || alert.owner) && <p className="mt-1 text-xs text-slate-500">{alert.due_date ? `Due: ${alert.due_date}` : ""}{alert.due_date && alert.owner ? " · " : ""}{alert.owner ? `Owner: ${alert.owner}` : ""}</p>}</div><Link className="shrink-0 text-sm font-semibold text-blue-700 hover:underline" to={clmRecordRoute("Contract", alert.contract)}>Open contract</Link></li>)}</ul>
    {alerts.length > 10 && <button type="button" className={`${CLM_BUTTON} mt-4`} aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "Show fewer alerts" : `View all ${alerts.length} alerts`}</button>}
  </section>;
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
}
