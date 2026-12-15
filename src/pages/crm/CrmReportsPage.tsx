import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Download,
  TrendingUp,
  Users,
  PieChart as PieIcon,
  Layers,
} from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  fetchLeads,
  fetchOpportunities,
  fetchCustomers,
} from "../../api/crmService";

export default function CrmReportsPage() {
  const [activeReportTab, setActiveReportTab] = useState<
    "conversion" | "stage" | "source" | "territory"
  >("conversion");

  const { data: leads = [] } = useQuery({
    queryKey: ["crmLeads"],
    queryFn: () => fetchLeads(),
  });

  const { data: opportunities = [] } = useQuery({
    queryKey: ["crmOpportunities"],
    queryFn: () => fetchOpportunities(),
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["crmCustomers"],
    queryFn: () => fetchCustomers(),
  });

  // Funnel Analytics
  const funnel = useMemo(() => {
    const totalLeads = leads.length;
    const qualifiedLeads = leads.filter(
      (l) => l.status === "Opportunity" || l.status === "Converted" || l.status === "Quotation"
    ).length;
    const totalOpps = opportunities.length;
    const wonOpps = opportunities.filter((o) => o.status === "Converted").length;

    return [
      { step: "Total Leads", count: totalLeads, pct: 100 },
      {
        step: "Qualified Inquiries",
        count: qualifiedLeads,
        pct: totalLeads > 0 ? Math.round((qualifiedLeads / totalLeads) * 100) : 0,
      },
      {
        step: "Active Opportunities",
        count: totalOpps,
        pct: totalLeads > 0 ? Math.round((totalOpps / totalLeads) * 100) : 0,
      },
      {
        step: "Won Contracts",
        count: wonOpps,
        pct: totalLeads > 0 ? Math.round((wonOpps / totalLeads) * 100) : 0,
      },
    ];
  }, [leads, opportunities]);

  // Stage Distribution Analytics
  const stageStats = useMemo(() => {
    const stageMap: Record<
      string,
      { stage: string; count: number; value: number; avgProb: number }
    > = {};

    for (const o of opportunities) {
      const st = o.sales_stage || "Unassigned";
      if (!stageMap[st]) {
        stageMap[st] = { stage: st, count: 0, value: 0, avgProb: 0 };
      }
      stageMap[st].count += 1;
      stageMap[st].value += Number(o.opportunity_amount) || 0;
      stageMap[st].avgProb += o.probability ?? 50;
    }

    return Object.values(stageMap).map((s) => ({
      ...s,
      avgProb: s.count > 0 ? Math.round(s.avgProb / s.count) : 0,
      avgSize: s.count > 0 ? Math.round(s.value / s.count) : 0,
    }));
  }, [opportunities]);

  // Lead Source Effectiveness
  const sourceStats = useMemo(() => {
    const map: Record<string, { source: string; total: number; converted: number }> =
      {};
    for (const l of leads) {
      const src = l.utm_source || "Unspecified";
      if (!map[src]) map[src] = { source: src, total: 0, converted: 0 };
      map[src].total += 1;
      if (l.status === "Converted" || l.status === "Opportunity") {
        map[src].converted += 1;
      }
    }
    return Object.values(map)
      .map((s) => ({
        ...s,
        rate: s.total > 0 ? Math.round((s.converted / s.total) * 100) : 0,
      }))
      .sort((a, b) => b.total - a.total);
  }, [leads]);

  // Territory Breakdown
  const territoryStats = useMemo(() => {
    const map: Record<
      string,
      { territory: string; customers: number; leads: number }
    > = {};
    for (const c of customers) {
      const t = c.territory || "Rest Of The World";
      if (!map[t]) map[t] = { territory: t, customers: 0, leads: 0 };
      map[t].customers += 1;
    }
    for (const l of leads) {
      const t = l.territory || "Rest Of The World";
      if (!map[t]) map[t] = { territory: t, customers: 0, leads: 0 };
      map[t].leads += 1;
    }
    return Object.values(map);
  }, [customers, leads]);

  // CSV Export
  function exportReport() {
    let csv = "";
    if (activeReportTab === "conversion") {
      csv = "Funnel Step,Count,Percentage\n";
      funnel.forEach((f) => (csv += `"${f.step}",${f.count},${f.pct}%\n`));
    } else if (activeReportTab === "stage") {
      csv = "Sales Stage,Deals,Total Value,Avg Deal Size,Avg Probability\n";
      stageStats.forEach(
        (s) =>
          (csv += `"${s.stage}",${s.count},${s.value},${s.avgSize},${s.avgProb}%\n`)
      );
    } else if (activeReportTab === "source") {
      csv = "Lead Source,Total Leads,Converted,Conversion Rate\n";
      sourceStats.forEach(
        (s) => (csv += `"${s.source}",${s.total},${s.converted},${s.rate}%\n`)
      );
    } else {
      csv = "Territory,Customers,Leads\n";
      territoryStats.forEach(
        (t) => (csv += `"${t.territory}",${t.customers},${t.leads}\n`)
      );
    }

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `crm_${activeReportTab}_report.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            CRM Analytics & Performance Reports
          </h1>
          <p className="text-sm text-slate-500">
            Conversion metrics, stage velocity, lead acquisition performance, and geographic coverage.
          </p>
        </div>

        <button
          onClick={exportReport}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-sm hover:bg-slate-50 transition"
        >
          <Download className="h-4 w-4" />
          Export CSV
        </button>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          onClick={() => setActiveReportTab("conversion")}
          className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-semibold transition ${activeReportTab === "conversion"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <TrendingUp className="h-4 w-4" />
          Lead Conversion Funnel
        </button>

        <button
          onClick={() => setActiveReportTab("stage")}
          className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-semibold transition ${activeReportTab === "stage"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Layers className="h-4 w-4" />
          Stage Value Breakdown
        </button>

        <button
          onClick={() => setActiveReportTab("source")}
          className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-semibold transition ${activeReportTab === "source"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <PieIcon className="h-4 w-4" />
          Source Effectiveness
        </button>

        <button
          onClick={() => setActiveReportTab("territory")}
          className={`flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-semibold transition ${activeReportTab === "territory"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
        >
          <Users className="h-4 w-4" />
          Territory Distribution
        </button>
      </div>

      {/* TAB 1: CONVERSION FUNNEL */}
      {activeReportTab === "conversion" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Conversion Funnel Stages
            </h2>
            <p className="text-xs text-slate-500 mb-6">
              Step-by-step attrition from raw lead inquiry down to won contract.
            </p>

            <div className="space-y-4">
              {funnel.map((item, idx) => (
                <div key={item.step} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      {idx + 1}. {item.step}
                    </span>
                    <span className="font-bold text-slate-900">
                      {item.count} ({item.pct}%)
                    </span>
                  </div>
                  <div className="h-4 w-full rounded-md bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-md bg-gradient-to-r from-blue-600 to-indigo-600 transition-all duration-700"
                      style={{ width: `${Math.max(6, item.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm flex flex-col justify-between">
            <div>
              <h2 className="text-base font-bold text-slate-900 mb-1">
                Conversion Benchmarks
              </h2>
              <p className="text-xs text-slate-500 mb-4">
                Summary ratios calculated against ERPNext live database.
              </p>

              <div className="grid grid-cols-2 gap-3 mb-6">
                <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
                  <div className="text-[11px] font-medium text-slate-500">
                    Lead-to-Opp Rate
                  </div>
                  <div className="text-2xl font-bold text-blue-600 mt-1">
                    {funnel[0].count > 0
                      ? `${Math.round((funnel[2].count / funnel[0].count) * 100)}%`
                      : "0%"}
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 p-4 border border-slate-200">
                  <div className="text-[11px] font-medium text-slate-500">
                    Opp-to-Win Rate
                  </div>
                  <div className="text-2xl font-bold text-emerald-600 mt-1">
                    {funnel[2].count > 0
                      ? `${Math.round((funnel[3].count / funnel[2].count) * 100)}%`
                      : "0%"}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg bg-blue-50/60 p-4 border border-blue-100 text-xs text-blue-900 space-y-1">
              <span className="font-semibold block">Architecture Note</span>
              <span>
                Leads and Opportunities synchronize with standard Frappe REST API. Converting a Lead updates the docstatus and writes an Opportunity document in ERPNext.
              </span>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: STAGE BREAKDOWN */}
      {activeReportTab === "stage" && (
        <div className="space-y-6">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Opportunities by Sales Stage
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Value and probability breakdown across sales milestones.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Sales Stage</th>
                    <th className="py-3 px-4">Deals</th>
                    <th className="py-3 px-4">Total Value</th>
                    <th className="py-3 px-4">Average Deal Size</th>
                    <th className="py-3 px-4">Avg Probability</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stageStats.map((s) => (
                    <tr key={s.stage} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {s.stage}
                      </td>
                      <td className="py-3 px-4">{s.count}</td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        ₹{s.value.toLocaleString()}
                      </td>
                      <td className="py-3 px-4">₹{s.avgSize.toLocaleString()}</td>
                      <td className="py-3 px-4">{s.avgProb}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: SOURCE EFFECTIVENESS */}
      {activeReportTab === "source" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Lead Source Effectiveness Table
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Volume and conversion percentage per acquisition channel.
            </p>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-slate-600">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Total</th>
                    <th className="py-3 px-4">Converted</th>
                    <th className="py-3 px-4">Conversion Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sourceStats.map((s) => (
                    <tr key={s.source} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {s.source}
                      </td>
                      <td className="py-3 px-4">{s.total}</td>
                      <td className="py-3 px-4 text-emerald-600 font-medium">
                        {s.converted}
                      </td>
                      <td className="py-3 px-4 font-bold text-blue-600">
                        {s.rate}%
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900 mb-1">
              Source Distribution Chart
            </h2>
            <p className="text-xs text-slate-500 mb-4">
              Visual proportion of incoming inquiries by origin.
            </p>

            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={sourceStats.slice(0, 6)}
                  margin={{ top: 10, right: 10, left: -20, bottom: 20 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="source" fontSize={11} angle={-15} textAnchor="end" />
                  <YAxis fontSize={11} />
                  <Tooltip />
                  <Bar dataKey="total" name="Total Inquiries" fill="#3B82F6" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="converted" name="Converted" fill="#10B981" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TERRITORY DISTRIBUTION */}
      {activeReportTab === "territory" && (
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            Geographic Coverage by Territory
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            Total active customer accounts and prospective leads per territory.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 text-[11px] font-semibold uppercase text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Territory</th>
                  <th className="py-3 px-4">Customer Accounts</th>
                  <th className="py-3 px-4">Active Leads</th>
                  <th className="py-3 px-4">Total Records</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {territoryStats.map((t) => (
                  <tr key={t.territory} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-semibold text-slate-900">
                      {t.territory}
                    </td>
                    <td className="py-3 px-4 text-emerald-600 font-semibold">
                      {t.customers}
                    </td>
                    <td className="py-3 px-4 text-blue-600 font-semibold">
                      {t.leads}
                    </td>
                    <td className="py-3 px-4 font-bold text-slate-800">
                      {t.customers + t.leads}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
