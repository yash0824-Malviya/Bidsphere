import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, UserCheck } from "lucide-react";
import {
  listOnboardings,
  type OnboardingListRow,
} from "../../api/supplierOnboarding";
import {
  getCurrentStage,
  getStageLabel,
} from "../../config/supplierOnboardingStages";

export default function OnboardingAwaitingReviewWidget() {
  const [rows, setRows] = useState<OnboardingListRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const list = await listOnboardings({ awaitingMe: true, limit: 50 });
        if (active) setRows(list);
      } catch {
        if (active) setRows([]);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const topRows = rows.slice(0, 5);

  return (
    <section
      aria-label="Supplier Onboarding Awaiting My Review"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
            <UserCheck className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Supplier Onboarding Awaiting My Review
            </h2>
            <p className="text-xs text-slate-500">
              Onboardings currently at your approval stage
            </p>
          </div>
          <span className="ml-1 inline-flex items-center rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-bold tabular-nums text-amber-800 border border-amber-200">
            {loading ? "…" : rows.length}
          </span>
        </div>
        <Link
          to="/suppliers/onboarding"
          className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 hover:underline"
        >
          View all
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>

      {loading ? (
        <div className="py-6 text-center text-xs text-slate-400">
          Loading supplier onboardings…
        </div>
      ) : topRows.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500">
          No supplier onboardings currently awaiting your review.
        </div>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <th className="py-2 pr-3">ID</th>
                <th className="py-2 px-3">Company</th>
                <th className="py-2 px-3">Stage</th>
                <th className="py-2 px-3">Updated</th>
                <th className="py-2 pl-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {topRows.map((row) => {
                const stageKey = getCurrentStage(row as never) ?? "procurement";
                return (
                  <tr key={row.name} className="hover:bg-slate-50/75">
                    <td className="py-2.5 pr-3 font-mono font-semibold text-slate-700">
                      {row.name}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">
                      {row.company_name || row.name}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className="inline-flex rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800">
                        {getStageLabel(stageKey)}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-slate-500">
                      {row.modified ? String(row.modified).slice(0, 10) : "—"}
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <Link
                        to={`/suppliers/onboarding/${encodeURIComponent(row.name)}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-primary-200 bg-primary-50 px-2.5 py-1 text-xs font-semibold text-primary-700 hover:bg-primary-100"
                      >
                        Review
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
