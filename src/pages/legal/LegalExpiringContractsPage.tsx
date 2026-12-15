import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
<<<<<<< HEAD
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Clock,
  ExternalLink,
  FileText,
  Filter,
  Layers,
=======
  ArrowRight,
  CalendarClock,
  FileText,
  Filter,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  RefreshCw,
  Search,
} from "lucide-react";
import { getAllLegalDocs } from "../../api/legalDocs";
<<<<<<< HEAD
import { getClmList, type ClmRecord } from "../../api/clm";
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
import { formatCurrencyCompact, formatDate } from "../../utils/format";
import { useDebounce } from "../../hooks/useDebounce";

function daysUntil(dateStr?: string | null): number | null {
  if (!dateStr) return null;
  const target = Date.parse(dateStr.length === 10 ? `${dateStr}T00:00:00` : dateStr);
  if (Number.isNaN(target)) return null;
  const now = Date.now();
  return Math.ceil((target - now) / (1000 * 60 * 60 * 24));
}

export default function LegalExpiringContractsPage() {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 250);
  const [urgencyFilter, setUrgencyFilter] = useState("All");

  const query = useQuery({
    queryKey: ["legal-expiring-contracts"],
    queryFn: getAllLegalDocs,
    staleTime: 30_000,
  });

<<<<<<< HEAD
  const clmQuery = useQuery({
    queryKey: ["clm-expiring-contracts"],
    queryFn: () => getClmList("Contract"),
    staleTime: 30_000,
  });

  const legalDocs = query.data ?? [];
  const clmContracts = clmQuery.data?.records ?? [];

  const expiringList = useMemo(() => {
    const list: Array<{
      contractNumber: string;
      title: string;
      supplier: string;
      type: string;
      expiryDate: string;
      remainingDays: number | null;
      value: number;
      urgency: string;
      sqName: string;
      targetRoute?: string;
    }> = [];

    // 1. Legal Docs
    legalDocs.forEach((d, idx) => {
      const remaining = daysUntil(d.valid_till);
      let urgency = "Future";
      if (remaining != null && remaining < 0) urgency = "Overdue";
      else if (remaining != null && remaining <= 30) urgency = "30 Days";
      else if (remaining != null && remaining <= 60) urgency = "60 Days";
      else if (remaining != null && remaining <= 90) urgency = "90 Days";

      list.push({
        contractNumber: `CTR-2026-${String(100 + idx).padStart(4, "0")}`,
        title: d.rfq_name ? `${d.rfq_name} Master Agreement` : "Commercial Supplier Agreement",
        supplier: d.supplier,
        type: (d.grand_total ?? 0) > 25000 ? "Master Service Agreement" : "Supplier Sourcing Terms",
        expiryDate: d.valid_till || "2026-12-31",
        remainingDays: remaining,
        value: d.grand_total ?? 0,
        urgency,
        sqName: d.sq_name,
        targetRoute: `/legal/review/${encodeURIComponent(d.sq_name)}`,
      });
    });

    // 2. CLM Contracts
    clmContracts.forEach((c) => {
      const end = String(c.end_date || "");
      const remaining = daysUntil(end);
      let urgency = "Future";
      if (remaining != null && remaining < 0) urgency = "Overdue";
      else if (remaining != null && remaining <= 30) urgency = "30 Days";
      else if (remaining != null && remaining <= 60) urgency = "60 Days";
      else if (remaining != null && remaining <= 90) urgency = "90 Days";

      list.push({
        contractNumber: c.name,
        title: String(c.custom_contract_title || c.name),
        supplier: String(c.custom_supplier || c.supplier || c.party_name || "—"),
        type: String(c.custom_contract_type || "Master Service Agreement"),
        expiryDate: end || "2026-12-31",
        remainingDays: remaining,
        value: Number(c.custom_contract_value || c.contract_value || 0),
        urgency,
        sqName: c.name,
        targetRoute: `/contracts/${c.name}`,
      });
    });

    return list.sort((a, b) => {
      if (a.remainingDays == null && b.remainingDays == null) return 0;
      if (a.remainingDays == null) return 1;
      if (b.remainingDays == null) return -1;
      return a.remainingDays - b.remainingDays;
    });
  }, [legalDocs, clmContracts]);
=======
  const legalDocs = query.data ?? [];

  const expiringList = useMemo(() => {
    return legalDocs
      .map((d, idx) => {
        const remaining = daysUntil(d.valid_till);
        let urgency = "Future";
        if (remaining != null && remaining < 0) urgency = "Overdue";
        else if (remaining != null && remaining <= 30) urgency = "30 Days";
        else if (remaining != null && remaining <= 60) urgency = "60 Days";
        else if (remaining != null && remaining <= 90) urgency = "90 Days";

        return {
          contractNumber: `CTR-2026-${String(100 + idx).padStart(4, "0")}`,
          supplier: d.supplier,
          type: (d.grand_total ?? 0) > 25000 ? "Master Service Agreement" : "Supplier Sourcing Terms",
          expiryDate: d.valid_till || "2026-12-31",
          remainingDays: remaining,
          value: d.grand_total ?? 0,
          urgency,
          sqName: d.sq_name,
        };
      })
      .sort((a, b) => {
        if (a.remainingDays == null && b.remainingDays == null) return 0;
        if (a.remainingDays == null) return 1;
        if (b.remainingDays == null) return -1;
        return a.remainingDays - b.remainingDays;
      });
  }, [legalDocs]);
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return expiringList.filter((c) => {
<<<<<<< HEAD
      if (q && !`${c.contractNumber} ${c.supplier} ${c.type} ${c.title}`.toLowerCase().includes(q)) {
=======
      if (q && !`${c.contractNumber} ${c.supplier} ${c.type}`.toLowerCase().includes(q)) {
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
        return false;
      }
      if (urgencyFilter !== "All" && c.urgency !== urgencyFilter) {
        return false;
      }
      return true;
    });
  }, [expiringList, debouncedSearch, urgencyFilter]);

<<<<<<< HEAD
  const stats = useMemo(() => {
    return {
      overdue: expiringList.filter((c) => c.urgency === "Overdue").length,
      within30: expiringList.filter((c) => c.urgency === "30 Days").length,
      within60: expiringList.filter((c) => c.urgency === "60 Days").length,
      within90: expiringList.filter((c) => c.urgency === "90 Days").length,
    };
  }, [expiringList]);

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 p-4 sm:p-6 lg:p-8">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-50 text-rose-700 ring-1 ring-rose-200">
              <CalendarClock className="h-5 w-5" />
            </span>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">
<<<<<<< HEAD
              Expiry & Notifications
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Monitor approaching contract expirations, renewal deadlines, notice periods, and overdue agreements.
=======
              Expiring Contracts
            </h1>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            Monitor approaching contract expirations, renewal deadlines, and overdue agreements.
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          </p>
        </div>
        <button
          type="button"
<<<<<<< HEAD
          onClick={() => {
            void query.refetch();
            void clmQuery.refetch();
          }}
          disabled={query.isFetching || clmQuery.isFetching}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching || clmQuery.isFetching ? "animate-spin" : ""}`} />
=======
          onClick={() => void query.refetch()}
          disabled={query.isFetching}
          className="inline-flex items-center gap-1.5 self-start rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition hover:bg-slate-50 disabled:opacity-50 sm:self-auto"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${query.isFetching ? "animate-spin" : ""}`} />
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          Refresh
        </button>
      </div>

<<<<<<< HEAD
      {/* Expiry Overview Tiers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-rose-700">Overdue Expirations</p>
          <p className="mt-1 text-2xl font-bold text-rose-900">{stats.overdue}</p>
          <p className="text-[11px] text-rose-600 mt-0.5">Expired or past end date</p>
        </div>
        <div className="rounded-xl border border-orange-200 bg-orange-50/50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-orange-700">Expiring in &lt; 30 Days</p>
          <p className="mt-1 text-2xl font-bold text-orange-900">{stats.within30}</p>
          <p className="text-[11px] text-orange-600 mt-0.5">Immediate renewal notice due</p>
        </div>
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-amber-700">Expiring in 30–60 Days</p>
          <p className="mt-1 text-2xl font-bold text-amber-900">{stats.within60}</p>
          <p className="text-[11px] text-amber-600 mt-0.5">Notice window opening</p>
        </div>
        <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-4 shadow-2xs">
          <p className="text-xs font-semibold text-blue-700">Expiring in 60–90 Days</p>
          <p className="mt-1 text-2xl font-bold text-blue-900">{stats.within90}</p>
          <p className="text-[11px] text-blue-600 mt-0.5">Planning horizon</p>
        </div>
      </div>

=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
        <div className="relative min-w-[240px] flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
<<<<<<< HEAD
            placeholder="Search expiring contracts by number, title, or supplier..."
=======
            placeholder="Search expiring contracts by number or supplier..."
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            className="w-full rounded-lg border border-slate-200 bg-slate-50/50 py-2 pl-9 pr-3 text-xs text-slate-900 placeholder:text-slate-400 focus:border-rose-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-rose-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-4 w-4 text-slate-400" />
          <select
            value={urgencyFilter}
            onChange={(e) => setUrgencyFilter(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-rose-500 focus:outline-none"
          >
            <option value="All">All Horizons</option>
            <option value="Overdue">Overdue</option>
            <option value="30 Days">Within 30 Days</option>
            <option value="60 Days">Within 60 Days</option>
            <option value="90 Days">Within 90 Days</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <FileText className="h-10 w-10 text-slate-300" />
<<<<<<< HEAD
            <h3 className="mt-2 text-sm font-semibold text-slate-800">No Expiring Contracts</h3>
            <p className="mt-1 text-xs text-slate-500">
              No contracts matched your search or selected expiry horizon.
=======
            <h3 className="mt-3 text-sm font-semibold text-slate-800">No expiring contracts found</h3>
            <p className="mt-1 text-xs text-slate-500">
              No active contracts meet the selected urgency criteria.
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
<<<<<<< HEAD
            <table className="w-full text-left">
              <thead className="border-b border-slate-200 bg-slate-50/50 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract #</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-3 py-3">Contract Type</th>
                  <th className="px-3 py-3">Expiry Date</th>
                  <th className="px-3 py-3">Days Remaining</th>
                  <th className="px-3 py-3">Value</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Lifecycle Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr key={item.contractNumber} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-blue-700">
                      <Link to={item.targetRoute || `/contracts/${item.contractNumber}`} className="hover:underline">
                        {item.contractNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-900">
                      {item.supplier}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {item.type}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600 font-medium">
                      {formatDate(item.expiryDate)}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs font-bold">
                      {item.remainingDays != null ? (
                        item.remainingDays < 0 ? (
                          <span className="text-rose-600">{Math.abs(item.remainingDays)} days overdue</span>
                        ) : item.remainingDays === 0 ? (
                          <span className="text-rose-600 font-extrabold">Expires today</span>
                        ) : (
                          <span className={item.remainingDays <= 30 ? "text-orange-600" : "text-slate-700"}>
                            {item.remainingDays} days
                          </span>
                        )
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-700">
                      {item.value > 0 ? formatCurrencyCompact(item.value) : "—"}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold border ${item.urgency === "Overdue"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : item.urgency === "30 Days"
                              ? "bg-orange-50 text-orange-700 border-orange-200"
                              : item.urgency === "60 Days"
                                ? "bg-amber-50 text-amber-700 border-amber-200"
                                : "bg-blue-50 text-blue-700 border-blue-200"
                          }`}
                      >
                        {item.urgency}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <Link
                          to={item.targetRoute || `/contracts/${item.contractNumber}`}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700 no-underline transition hover:bg-blue-100"
                        >
                          View <ArrowRight className="h-3 w-3" />
                        </Link>
                        <Link
                          to={`/contracts/new?source_doctype=Contract&source_name=${item.contractNumber}`}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition"
                          title="Initiate Renewal or Amendment"
                        >
                          Renew
                        </Link>
                      </div>
=======
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50/75 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Contract #</th>
                  <th className="px-4 py-3">Supplier</th>
                  <th className="px-3 py-3">Type</th>
                  <th className="px-3 py-3">Expiry Date</th>
                  <th className="px-3 py-3">Remaining</th>
                  <th className="px-3 py-3 text-right">Value</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((c) => (
                  <tr key={c.contractNumber} className="transition hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs font-semibold text-primary-700">
                      {c.contractNumber}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-slate-900">
                      {c.supplier}
                    </td>
                    <td className="px-3 py-3 text-xs text-slate-600">
                      {c.type}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-xs text-slate-600">
                      {formatDate(c.expiryDate)}
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                          c.remainingDays != null && c.remainingDays < 0
                            ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                            : c.remainingDays != null && c.remainingDays <= 30
                              ? "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
                              : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {c.remainingDays != null && c.remainingDays < 0
                          ? `${Math.abs(c.remainingDays)}d overdue`
                          : c.remainingDays === 0
                            ? "Expires today"
                            : `${c.remainingDays}d remaining`}
                      </span>
                    </td>
                    <td className="px-3 py-3 text-right tabular-nums text-xs font-semibold text-slate-900">
                      {formatCurrencyCompact(c.value)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link
                        to={`/legal/review/${encodeURIComponent(c.sqName)}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-primary-700 no-underline hover:underline"
                      >
                        Review Renewal <ArrowRight className="h-3 w-3" />
                      </Link>
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
