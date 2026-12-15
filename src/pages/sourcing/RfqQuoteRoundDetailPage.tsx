/**
 * Dedicated Full Page: RFQ Quote Round Detail & Supplier Invitation Control Centre
 * Route: /sourcing/rfq/:rfqId/rounds/:roundId
 */

import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Clock,
  GitBranch,
  Loader2,
  Lock,
  Mail,
  Plus,
  Printer,
  Rocket,
  XCircle,
} from "lucide-react";

import {
  activateRfqQuoteRound,
  closeRfqQuoteRound,
  listRfqQuoteRounds,
  type RfqQuoteRound,
} from "../../api/rfqQuoteRound";
import { getRFQ, getSupplierQuotations } from "../../api/sourcing";
import { getRfqResponses, type SupplierRfqResponse } from "../../api/supplierRfqResponse";
import {
  readRfqInviteAudit,
  ensureInitialRoundInvitations,
  type RfqSupplierInviteAuditEntry,
} from "../../api/rfqSupplierInviteAudit";
import { readRfqRoundActivity, type RfqRoundActivityEntry } from "../../api/rfqRoundActivity";
import { formatRfqRoundLabel } from "../../utils/rfqRoundTracking";
import { isSubmittedQuoteAmount } from "../../utils/quotePrice";
import { formatDate } from "../../utils/format";
import { canManageRFQs } from "../../config/roles";
import { useAuthStore } from "../../store/authStore";
import { Skeleton } from "../../components/Skeleton";
import type { SupplierQuotation } from "../../types/erpnext";

const STATUS_TONE: Record<string, { bg: string; text: string; ring: string; dot: string }> = {
  Draft: {
    bg: "bg-amber-50",
    text: "text-amber-700",
    ring: "ring-amber-200",
    dot: "bg-amber-500",
  },
  Active: {
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    ring: "ring-emerald-200",
    dot: "bg-emerald-500",
  },
  Closed: {
    bg: "bg-neutral-100",
    text: "text-neutral-700",
    ring: "ring-neutral-200",
    dot: "bg-neutral-400",
  },
  Cancelled: {
    bg: "bg-rose-50",
    text: "text-rose-700",
    ring: "ring-rose-200",
    dot: "bg-rose-500",
  },
};

export default function RfqQuoteRoundDetailPage() {
  const { rfqId = "", roundId = "" } = useParams<{ rfqId: string; roundId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const canManage = canManageRFQs(user?.role);
  const [actionLoading, setActionLoading] = useState<"launch" | "close" | null>(null);

  // Fetch RFQ
  const rfqQuery = useQuery({
    queryKey: ["rfq", rfqId],
    enabled: !!rfqId,
    queryFn: () => getRFQ(rfqId),
  });
  const rfq = rfqQuery.data;

  // Fetch Quote Rounds
  const roundsQuery = useQuery({
    queryKey: ["rfq-quote-rounds", rfqId],
    enabled: !!rfqId,
    queryFn: () => listRfqQuoteRounds(rfqId),
  });
  const rounds = roundsQuery.data ?? [];

  // Identify matching round
  const currentRound: RfqQuoteRound | null = useMemo(() => {
    if (!rounds.length) return null;
    const cleanId = roundId.trim().toLowerCase();

    // Match by tracking id suffix or round number
    const num = Number(cleanId.replace(/^r0*/i, ""));
    if (Number.isFinite(num) && num > 0) {
      const match = rounds.find((r) => r.round_number === num);
      if (match) return match;
    }

    // Match by document name or tracking_id
    return (
      rounds.find(
        (r) =>
          r.name.toLowerCase() === cleanId ||
          r.tracking_id?.toLowerCase() === cleanId
      ) ??
      rounds[0] ??
      null
    );
  }, [rounds, roundId]);

  // Fetch All Quotes for this RFQ
  const quotesQuery = useQuery({
    queryKey: ["rfq-quotes-all", rfqId],
    enabled: !!rfqId,
    queryFn: () => getSupplierQuotations(rfqId, { includeAllRounds: true }),
    staleTime: 30_000,
  });

  // Fetch Responses / Declines
  const declinesQuery = useQuery({
    queryKey: ["rfq-declines", rfqId],
    enabled: !!rfqId,
    queryFn: () => getRfqResponses(rfqId),
  });

  // Ensure initial round audit records if R01
  useMemo(() => {
    if (!rfq || !rfqId || (rfq.suppliers ?? []).length === 0) return;
    ensureInitialRoundInvitations({
      rfqName: rfqId,
      suppliers: (rfq.suppliers ?? []).map((s) => ({
        supplier: s.supplier,
        supplier_name: s.supplier_name || s.supplier,
        email_id: s.email_id,
      })),
      invitedBy: rfq.owner || "Procurement",
      invitedAt: rfq.transaction_date || rfq.creation,
    });
  }, [rfq, rfqId]);

  // Read invite audit and round activity
  const inviteAuditEntries: RfqSupplierInviteAuditEntry[] = useMemo(() => {
    return rfqId ? readRfqInviteAudit(rfqId) : [];
  }, [rfqId]);

  const roundActivityEntries: RfqRoundActivityEntry[] = useMemo(() => {
    if (!rfqId || !currentRound) return [];
    return readRfqRoundActivity(rfqId).filter(
      (a) =>
        a.round_name === currentRound.name ||
        a.round_number === currentRound.round_number
    );
  }, [rfqId, currentRound]);

  // Compute Suppliers for this round
  const roundSuppliers = useMemo(() => {
    if (!currentRound) return [];
    if (currentRound.suppliers && currentRound.suppliers.length > 0) {
      return currentRound.suppliers;
    }
    // Fallback for Round 1 to initial RFQ suppliers
    if (currentRound.round_number === 1 && rfq?.suppliers && rfq.suppliers.length > 0) {
      return rfq.suppliers.map((s) => ({
        supplier: s.supplier,
        supplier_name: s.supplier_name || s.supplier,
        email_id: s.email_id,
        contact: s.contact,
        quote_status: "Pending" as const,
      }));
    }
    return [];
  }, [currentRound, rfq?.suppliers]);

  // Quotations linked to this specific round
  const roundQuotes: SupplierQuotation[] = useMemo(() => {
    if (!quotesQuery.data || !currentRound) return [];
    return quotesQuery.data.filter((q) => {
      const qRound = q.custom_rfq_round?.trim();
      if (qRound) {
        return (
          qRound === currentRound.name ||
          qRound === currentRound.tracking_id ||
          qRound === formatRfqRoundLabel(currentRound.round_number)
        );
      }
      // If round is R01 and quotation lacks round tag, it belongs to R01
      return currentRound.round_number === 1;
    });
  }, [quotesQuery.data, currentRound]);

  // Map of quotes by supplier ID
  const quoteBySupplier = useMemo(() => {
    const map = new Map<string, SupplierQuotation>();
    for (const q of roundQuotes) {
      const key = (q.supplier ?? "").trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, q);
    }
    return map;
  }, [roundQuotes]);

  // Declines by supplier
  const declineBySupplier = useMemo(() => {
    const map = new Map<string, SupplierRfqResponse>();
    for (const d of declinesQuery.data ?? []) {
      const key = (d.supplier ?? "").trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, d);
    }
    return map;
  }, [declinesQuery.data]);

  // Per-supplier audit status lookup
  const auditBySupplier = useMemo(() => {
    const map = new Map<string, RfqSupplierInviteAuditEntry>();
    for (const a of inviteAuditEntries) {
      if (a.invitation_round === currentRound?.round_number) {
        const key = a.supplier.trim().toLowerCase();
        if (key && !map.has(key)) map.set(key, a);
      }
    }
    return map;
  }, [inviteAuditEntries, currentRound]);

  // Metric counts
  const totalInvitedCount = roundSuppliers.length;
  const quotedCount = roundQuotes.length;
  const declinedCount = useMemo(() => {
    let count = 0;
    for (const s of roundSuppliers) {
      const key = s.supplier.trim().toLowerCase();
      if (declineBySupplier.has(key) && !quoteBySupplier.has(key)) count++;
    }
    return count;
  }, [roundSuppliers, declineBySupplier, quoteBySupplier]);

  const pendingCount = Math.max(0, totalInvitedCount - quotedCount - declinedCount);
  const responseRate = totalInvitedCount > 0 ? Math.round(((quotedCount + declinedCount) / totalInvitedCount) * 100) : 0;

  // Actions
  const handleLaunchRound = async () => {
    if (!currentRound || !canManage) return;
    setActionLoading("launch");
    try {
      await activateRfqQuoteRound(currentRound.name, user?.email || user?.name);
      toast.success(`Quote Round ${formatRfqRoundLabel(currentRound.round_number)} launched successfully.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["rfq-quote-rounds", rfqId] }),
        queryClient.invalidateQueries({ queryKey: ["rfq", rfqId] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to launch quote round.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleCloseRound = async () => {
    if (!currentRound || !canManage) return;
    setActionLoading("close");
    try {
      await closeRfqQuoteRound(currentRound.name, user?.email || user?.name);
      toast.success(`Quote Round ${formatRfqRoundLabel(currentRound.round_number)} closed.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["rfq-quote-rounds", rfqId] }),
        queryClient.invalidateQueries({ queryKey: ["rfq", rfqId] }),
      ]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to close quote round.");
    } finally {
      setActionLoading(null);
    }
  };

  if (rfqQuery.isLoading || roundsQuery.isLoading) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-28 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!rfq || !currentRound) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-500" />
        <h2 className="mt-3 text-lg font-bold text-neutral-900">Quote Round Not Found</h2>
        <p className="mt-1 text-sm text-neutral-600">
          The requested quote round could not be found for RFQ {rfqId}.
        </p>
        <Link
          to={`/sourcing/rfq/${encodeURIComponent(rfqId)}`}
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#1F3A6D] px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-[#17315D]"
        >
          <ArrowLeft className="h-4 w-4" /> Back to RFQ
        </Link>
      </div>
    );
  }

  const roundNumLabel = formatRfqRoundLabel(currentRound.round_number);
  const roundFriendlyTitle =
    currentRound.round_number === 1
      ? "Initial RFQ Round"
      : currentRound.reason_code === "New Supplier Added"
        ? "Additional Supplier Round"
        : currentRound.reason_code === "Price Negotiation"
          ? "Revised Quotation Round"
          : `${currentRound.reason_code} Round`;

  const tone = STATUS_TONE[currentRound.status] ?? STATUS_TONE.Draft;
  const deadlineDisplay = currentRound.valid_till
    ? formatDate(currentRound.valid_till)
    : rfq.valid_till
      ? formatDate(rfq.valid_till)
      : "—";

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 text-neutral-900 sm:px-6">
      {/* ── Breadcrumb ── */}
      <nav className="flex items-center gap-2 text-xs text-neutral-500">
        <Link to="/sourcing/rfq" className="hover:text-neutral-700 hover:underline">
          Smart RFQs
        </Link>
        <span>/</span>
        <Link to={`/sourcing/rfq/${encodeURIComponent(rfqId)}`} className="hover:text-neutral-700 hover:underline">
          {rfqId}
        </Link>
        <span>/</span>
        <span className="font-semibold text-neutral-800">
          Quote Round {roundNumLabel}
        </span>
      </nav>

      {/* ── Main Control Centre Header ── */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                to={`/sourcing/rfq/${encodeURIComponent(rfqId)}`}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-semibold text-neutral-700 hover:bg-neutral-100"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to RFQ
              </Link>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EEF3FA] px-3 py-0.5 text-xs font-bold text-[#1F3A6D]">
                <GitBranch className="h-3.5 w-3.5" />
                Quote Round {roundNumLabel}
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-semibold ring-1 ring-inset ${tone.bg} ${tone.text} ${tone.ring}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${tone.dot}`} />
                {currentRound.status}
              </span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-neutral-900 sm:text-2xl">
              Round {roundNumLabel} — {roundFriendlyTitle}
            </h1>
            <p className="text-xs text-neutral-500">
              Tracking ID: <span className="font-mono font-medium text-neutral-700">{currentRound.tracking_id || currentRound.name}</span>
              {" • "}RFQ: <span className="font-medium text-neutral-700">{rfqId}</span>
              {" • "}Created by: <span className="font-medium text-neutral-700">{currentRound.created_by_user || currentRound.created_by || "Procurement"}</span>
            </p>
          </div>

          {/* Action Bar */}
          <div className="flex flex-wrap items-center gap-2 pt-2 md:pt-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-semibold text-neutral-700 shadow-xs transition hover:bg-neutral-50"
            >
              <Printer className="h-3.5 w-3.5" />
              Print Summary
            </button>

            {currentRound.status === "Draft" && canManage && (
              <button
                type="button"
                onClick={handleLaunchRound}
                disabled={actionLoading === "launch"}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F3A6D] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#17315D] disabled:opacity-50"
              >
                {actionLoading === "launch" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Rocket className="h-3.5 w-3.5" />
                )}
                Launch Round
              </button>
            )}

            {currentRound.status === "Active" && canManage && (
              <>
                <button
                  type="button"
                  onClick={handleCloseRound}
                  disabled={actionLoading === "close"}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-200 bg-white px-3 py-2 text-xs font-medium text-neutral-700 shadow-xs transition hover:bg-neutral-50 disabled:opacity-50"
                >
                  {actionLoading === "close" ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Lock className="h-3.5 w-3.5 text-neutral-500" />
                  )}
                  Close Round
                </button>
                <button
                  type="button"
                  onClick={() => navigate(`/sourcing/rfq/${encodeURIComponent(rfqId)}/rounds/new`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F3A6D] px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#17315D]"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Create New Round
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Round Key Metrics Grid ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Round Reason
          </span>
          <p className="mt-1 font-semibold text-neutral-900 truncate" title={currentRound.reason_code}>
            {currentRound.reason_code}
          </p>
          <span className="text-[10px] text-neutral-500">Lifecycle trigger</span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Invited Suppliers
          </span>
          <p className="mt-1 text-xl font-bold text-neutral-900">
            {totalInvitedCount}
          </p>
          <span className="text-[10px] text-neutral-500">Associated to round</span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Delivery Status
          </span>
          <div className="mt-1 flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <p className="font-semibold text-emerald-800 text-sm">
              {rfq.docstatus === 1 ? "100% Delivered" : "Pending Submit"}
            </p>
          </div>
          <span className="text-[10px] text-neutral-500">Direct portal / email</span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Quotes Received
          </span>
          <p className="mt-1 text-xl font-bold text-emerald-700">
            {quotedCount} <span className="text-xs font-normal text-neutral-500">({responseRate}%)</span>
          </p>
          <span className="text-[10px] text-neutral-500">Submitted quotations</span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Pending Responses
          </span>
          <p className="mt-1 text-xl font-bold text-amber-600">
            {pendingCount}
          </p>
          <span className="text-[10px] text-neutral-500">Awaiting supplier quote</span>
        </div>

        <div className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-xs">
          <span className="text-[11px] font-semibold tracking-wider text-neutral-500 uppercase">
            Response Deadline
          </span>
          <p className="mt-1 text-sm font-semibold text-neutral-900 whitespace-nowrap">
            {deadlineDisplay}
          </p>
          <span className="text-[10px] text-neutral-500">Validity period</span>
        </div>
      </div>

      {/* ── Round Remarks & Commercial Scope ── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs lg:col-span-2">
          <h2 className="text-sm font-bold text-neutral-900">
            Round Justification & Remarks
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Audit reason recorded by Procurement for opening this round.
          </p>
          <div className="mt-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs leading-relaxed text-neutral-800 whitespace-pre-wrap">
            {currentRound.remarks?.trim() || "Initial RFQ round created upon publication."}
          </div>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-neutral-900">
            Supplier Invitation Policy
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Enterprise sourcing governance.
          </p>
          <div className="mt-3 space-y-2 text-xs text-neutral-600">
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>All supplier invitations are permanently isolated to their specific round.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>Additional suppliers must be invited through a new versioned Quote Round.</span>
            </div>
            <div className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 text-emerald-600 shrink-0" />
              <span>Historic quotations remain immutable for audit and round-over-round analysis.</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Supplier Invitations & Response Tracking Table ── */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-sm font-bold text-neutral-900">
              Invited Suppliers & Response Tracking ({totalInvitedCount})
            </h2>
            <p className="text-xs text-neutral-500">
              Track delivery confirmation, quotation submissions, and declines for this round.
            </p>
          </div>
          {currentRound.status === "Active" && canManage && (
            <button
              type="button"
              onClick={() => navigate(`/sourcing/rfq/${encodeURIComponent(rfqId)}/rounds/new`)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1F3A6D] hover:underline"
            >
              <Plus className="h-3.5 w-3.5" /> Need to invite more suppliers? Open New Round →
            </button>
          )}
        </div>

        {roundSuppliers.length === 0 ? (
          <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50 p-8 text-center text-xs text-neutral-500">
            No suppliers associated with this round.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-neutral-200">
            <table className="w-full min-w-[760px] border-separate border-spacing-0 text-left text-xs">
              <thead>
                <tr className="bg-neutral-50 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  <th className="px-4 py-3">Supplier Name & ID</th>
                  <th className="px-3.5 py-3">Contact / Email</th>
                  <th className="px-3.5 py-3">Invitation Status</th>
                  <th className="px-3.5 py-3">Response Status</th>
                  <th className="px-3.5 py-3">Quotation Details</th>
                  <th className="px-4 py-3 text-right">Response Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {roundSuppliers.map((s, idx) => {
                  const key = s.supplier.trim().toLowerCase();
                  const quote = quoteBySupplier.get(key);
                  const decline = declineBySupplier.get(key);
                  const audit = auditBySupplier.get(key);

                  // Compute Invitation Delivery Status
                  const deliveryStatus =
                    rfq.docstatus === 1 ? "Delivered" : "Pending RFQ Submit";
                  const deliveryTime = audit?.invited_at || rfq.transaction_date || rfq.creation || "—";

                  // Response Status
                  let responseBadge: React.ReactNode = null;
                  let quotationInfo: React.ReactNode = <span className="text-neutral-400">—</span>;
                  let responseTime = "Awaiting";

                  if (quote) {
                    const amt = quote.total ?? 0;
                    responseBadge = (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-inset ring-emerald-200">
                        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                        Quoted
                      </span>
                    );
                    quotationInfo = (
                      <div>
                        <span className="font-semibold text-neutral-900">
                          {isSubmittedQuoteAmount(amt) ? `₹${amt.toLocaleString()}` : "Submitted"}
                        </span>
                        <span className="block text-[10px] text-neutral-500 font-mono">
                          {quote.name}
                        </span>
                      </div>
                    );
                    responseTime = quote.transaction_date ? formatDate(quote.transaction_date) : "Submitted";
                  } else if (decline) {
                    responseBadge = (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800 ring-1 ring-inset ring-rose-200">
                        <XCircle className="h-3 w-3 text-rose-600" />
                        Declined
                      </span>
                    );
                    quotationInfo = (
                      <span className="text-[11px] text-rose-700 italic truncate max-w-[140px] block" title={decline.reason}>
                        {decline.reason || "Supplier declined"}
                      </span>
                    );
                    responseTime = decline.creation ? formatDate(decline.creation) : "Declined";
                  } else {
                    responseBadge = (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-200">
                        <Clock className="h-3 w-3 text-amber-600" />
                        Awaiting Response
                      </span>
                    );
                  }

                  return (
                    <tr key={s.supplier || idx} className="hover:bg-neutral-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600">
                            <Building2 className="h-3.5 w-3.5" />
                          </span>
                          <div>
                            <span className="font-semibold text-neutral-900">
                              {s.supplier_name || s.supplier}
                            </span>
                            <span className="block text-[10px] text-neutral-500 font-mono">
                              {s.supplier}
                            </span>
                          </div>
                        </div>
                      </td>

                      <td className="px-3.5 py-3 text-neutral-600">
                        <span>{s.email_id || s.contact || "—"}</span>
                      </td>

                      <td className="px-3.5 py-3">
                        <div className="flex items-center gap-1.5">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                          <span className="font-medium text-emerald-800">{deliveryStatus}</span>
                        </div>
                        {deliveryTime !== "—" && (
                          <span className="block text-[10px] text-neutral-400">
                            {formatDate(deliveryTime)}
                          </span>
                        )}
                      </td>

                      <td className="px-3.5 py-3">
                        {responseBadge}
                      </td>

                      <td className="px-3.5 py-3">
                        {quotationInfo}
                      </td>

                      <td className="px-4 py-3 text-right font-medium text-neutral-700">
                        {responseTime}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* ── Round Activity Trail ── */}
      {roundActivityEntries.length > 0 && (
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-neutral-900">
            Round Activity Trail ({roundActivityEntries.length})
          </h2>
          <p className="text-xs text-neutral-500">
            Chronological audit log for Quote Round {roundNumLabel}.
          </p>
          <div className="mt-4 space-y-3">
            {roundActivityEntries.map((act) => (
              <div
                key={act.id}
                className="flex items-start gap-3 rounded-xl border border-neutral-200 bg-neutral-50 p-3 text-xs"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#EEF3FA] text-[#1F3A6D]">
                  <Mail className="h-3.5 w-3.5" />
                </span>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-neutral-900">{act.message}</span>
                    <span className="text-[10px] text-neutral-500 whitespace-nowrap">
                      {act.timestamp ? formatDate(act.timestamp) : ""}
                    </span>
                  </div>
                  {act.detail && (
                    <p className="mt-0.5 text-neutral-600 text-[11px] truncate">
                      {act.detail}
                    </p>
                  )}
                  <span className="mt-1 block text-[10px] text-neutral-400">
                    By {act.user}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

