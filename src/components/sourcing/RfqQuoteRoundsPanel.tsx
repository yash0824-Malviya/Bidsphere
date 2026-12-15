/**
 * Quote Rounds timeline — enterprise RFQ versioning panel.
 */

import { memo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ExternalLink,
  Eye,
  GitBranch,
  Loader2,
  Lock,
  Plus,
  Rocket,
  X,
} from "lucide-react";

import type { RfqQuoteRound } from "../../api/rfqQuoteRound";
import { formatRfqRoundLabel } from "../../utils/rfqRoundTracking";
import { Skeleton } from "../Skeleton";

const STATUS_TONE: Record<string, string> = {
  Draft: "bg-amber-50 text-amber-700 ring-1 ring-amber-200",
  Active: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  Closed: "bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200",
  Cancelled: "bg-rose-50 text-rose-700 ring-1 ring-rose-200",
};

export interface RfqQuoteRoundsPanelProps {
  rfqName?: string;
  rounds: RfqQuoteRound[];
  activeRoundName?: string | null;
  rfqSuppliers?: Array<{ supplier: string; supplier_name?: string; email_id?: string }>;
  rfqSuppliersCount?: number;
  quotesCountByRound?: Record<string, number>;
  loading?: boolean;
  errorMessage?: string | null;
  onRetry?: () => void;
  canCreateRound?: boolean;
  createDisabledReason?: string;
  creatingRound?: boolean;
  /** Map of round name → newly added supplier count for that round. */
  newlyAddedByRound?: Record<string, number>;
  onCreateRound?: () => void;
  onSelectRound?: (round: RfqQuoteRound) => void;
  onViewRoundDetails?: (round: RfqQuoteRound) => void;
  onLaunchRound?: (round: RfqQuoteRound) => void;
  onCloseRound?: (round: RfqQuoteRound) => void;
  launchingRoundName?: string | null;
  closingRoundName?: string | null;
}

function RfqQuoteRoundsPanel({
  rfqName,
  rounds,
  activeRoundName,
  rfqSuppliers,
  rfqSuppliersCount,
  quotesCountByRound = {},
  loading,
  errorMessage,
  onRetry,
  canCreateRound,
  createDisabledReason,
  creatingRound,
  newlyAddedByRound = {},
  onCreateRound,
  onSelectRound,
  onViewRoundDetails,
  onLaunchRound,
  onCloseRound,
  launchingRoundName,
  closingRoundName,
}: RfqQuoteRoundsPanelProps) {
  const navigate = useNavigate();
  const [inspectRound, setInspectRound] = useState<RfqQuoteRound | null>(null);

  const handleViewDetails = (round: RfqQuoteRound) => {
    if (onViewRoundDetails) {
      onViewRoundDetails(round);
    } else if (rfqName) {
      navigate(`/sourcing/rfq/${encodeURIComponent(rfqName)}/rounds/${round.round_number}`);
    } else {
      setInspectRound(round);
      onSelectRound?.(round);
    }
  };

  if (loading) {
    return (
      <section className="rfq-card overflow-hidden p-4 md:p-5">
        <Skeleton className="mb-3 h-6 w-40" />
        <Skeleton className="h-32 w-full rounded-lg" />
      </section>
    );
  }

  if (errorMessage) {
    return (
      <section className="rfq-card overflow-hidden p-4 md:p-5">
        <div className="mb-4 flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEE2E2] text-[#DC2626]">
            <GitBranch className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="rfq-section-title">Quote Round History</h2>
            <p className="mt-2 text-[13px] leading-relaxed text-[#B91C1C]">
              {errorMessage}
            </p>
            {onRetry ? (
              <button
                type="button"
                onClick={onRetry}
                className="mt-3 text-[13px] font-semibold text-[#1F3A6D] underline"
              >
                Retry loading quote rounds
              </button>
            ) : null}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="rfq-card overflow-hidden p-4 md:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FA] text-[#1F3A6D]">
            <GitBranch className="h-5 w-5" strokeWidth={1.75} />
          </span>
          <div>
            <h2 className="rfq-section-title">Quote Round History</h2>
            <p className="mt-0.5 text-[12px] text-[#64748B]">
              Round progression, supplier invitations, deadlines, and response status
            </p>
          </div>
        </div>
        {onCreateRound ? (
          <button
            type="button"
            disabled={!canCreateRound || creatingRound}
            title={!canCreateRound ? createDisabledReason : undefined}
            onClick={onCreateRound}
            className="inline-flex items-center gap-2 rounded-lg bg-[#1F3A6D] px-3.5 py-2 text-[13px] font-semibold text-white transition hover:bg-[#17315D] disabled:cursor-not-allowed disabled:opacity-45 shadow-xs"
          >
            {creatingRound ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Create New Round
          </button>
        ) : null}
      </div>

      {rounds.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-4 py-8 text-center text-[13px] text-[#64748B]">
          No quote rounds recorded yet. The initial round is created automatically
          when the RFQ is opened.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#E5E7EB]">
          <table className="w-full min-w-[840px] border-separate border-spacing-0 text-left text-[13px]">
            <thead>
              <tr className="bg-[#F8FAFC] text-[11px] uppercase tracking-wide text-[#64748B]">
                <th className="px-3.5 py-2.5 font-semibold">Round</th>
                <th className="px-3 py-2.5 font-semibold">Reason & Remarks</th>
                <th className="px-3 py-2.5 font-semibold text-center">Newly Added</th>
                <th className="px-3 py-2.5 font-semibold text-center">Total Invited</th>
                <th className="px-3 py-2.5 font-semibold text-center">Quotes Received</th>
                <th className="px-3 py-2.5 font-semibold">Deadline</th>
                <th className="px-3 py-2.5 font-semibold">Created By</th>
                <th className="px-3 py-2.5 font-semibold">Status</th>
                <th className="px-3.5 py-2.5 font-semibold text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {rounds.map((round) => {
                const isActive = round.name === activeRoundName;
                const isDraft = round.status === "Draft";

                // Fix Newly Added for R01: if R01, show total initial suppliers, not '—'
                let newlyAddedDisplay: number | string = "—";
                if (round.round_number === 1) {
                  newlyAddedDisplay =
                    newlyAddedByRound[round.name] ??
                    round.suppliers?.length ??
                    rfqSuppliersCount ??
                    0;
                } else if (newlyAddedByRound[round.name] != null) {
                  newlyAddedDisplay = newlyAddedByRound[round.name];
                } else if (round.reason_code === "New Supplier Added") {
                  newlyAddedDisplay = round.suppliers?.length ?? 0;
                } else {
                  newlyAddedDisplay = 0;
                }

                const totalInvited =
                  round.suppliers?.length ??
                  (round.round_number === 1 ? rfqSuppliersCount ?? 0 : "—");

                const quotesCount = quotesCountByRound[round.name] ?? (isActive ? Object.values(quotesCountByRound).reduce((a, b) => a + b, 0) || 0 : 0);

                const deadlineDisplay = round.valid_till
                  ? new Date(round.valid_till).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })
                  : "—";

                const creator = round.created_by_user || round.created_by || "Procurement";
                const dateDisplay = round.creation
                  ? new Date(round.creation).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                    })
                  : "";

                return (
                  <tr
                    key={round.name}
                    className={`border-t border-[#F1F5F9] transition-colors ${
                      isActive ? "bg-[#EEF3FA]/50" : "hover:bg-[#F8FAFC]"
                    }`}
                  >
                    {/* Round Number */}
                    <td className="px-3.5 py-3 font-semibold text-[#1E293B]">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleViewDetails(round)}
                          className="font-semibold text-[#1F3A6D] hover:underline"
                          title="Open dedicated round details page"
                        >
                          {formatRfqRoundLabel(round.round_number)}
                        </button>
                        {isActive && (
                          <span className="rounded-full bg-emerald-100 px-1.5 py-0.2 text-[10px] font-bold text-emerald-800">
                            Active
                          </span>
                        )}
                        {isDraft && (
                          <span className="rounded-full bg-amber-100 px-1.5 py-0.2 text-[10px] font-bold text-amber-800">
                            Draft
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Reason & Remarks */}
                    <td className="max-w-[200px] px-3 py-3">
                      <span
                        className="block truncate font-medium text-[#334155]"
                        title={round.reason_code}
                      >
                        {round.reason_code}
                      </span>
                      {round.remarks ? (
                        <span
                          className="mt-0.5 block truncate text-[11px] text-[#64748B]"
                          title={round.remarks}
                        >
                          {round.remarks}
                        </span>
                      ) : null}
                    </td>

                    {/* Newly Added */}
                    <td className="px-3 py-3 text-center">
                      <span className="font-semibold text-[#1E293B]">
                        {newlyAddedDisplay}
                      </span>
                    </td>

                    {/* Total Invited */}
                    <td className="px-3 py-3 text-center text-[#475569]">
                      <span className="font-medium">{totalInvited}</span>
                    </td>

                    {/* Quotes Received */}
                    <td className="px-3 py-3 text-center">
                      <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                        {quotesCount}
                      </span>
                    </td>

                    {/* Deadline */}
                    <td className="px-3 py-3 text-[#475569] whitespace-nowrap">
                      {deadlineDisplay}
                    </td>

                    {/* Created By & Date */}
                    <td className="px-3 py-3 text-[12px] text-[#475569]">
                      <div className="font-medium text-[#1E293B] truncate max-w-[120px]" title={creator}>
                        {creator}
                      </div>
                      {dateDisplay && (
                        <div className="text-[11px] text-[#94A3B8]">{dateDisplay}</div>
                      )}
                    </td>

                    {/* Status */}
                    <td className="px-3 py-3">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          STATUS_TONE[round.status] ?? STATUS_TONE.Draft
                        }`}
                      >
                        {round.status}
                      </span>
                    </td>

                    {/* Actions */}
                    <td className="px-3.5 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {isDraft && onLaunchRound && (
                          <button
                            type="button"
                            onClick={() => onLaunchRound(round)}
                            disabled={launchingRoundName === round.name}
                            className="inline-flex items-center gap-1 rounded-md bg-[#1F3A6D] px-2.5 py-1 text-[11px] font-semibold text-white shadow-xs transition hover:bg-[#17315D] disabled:opacity-50"
                          >
                            {launchingRoundName === round.name ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Rocket className="h-3 w-3" />
                            )}
                            Launch
                          </button>
                        )}

                        {isActive && onCloseRound && (
                          <button
                            type="button"
                            onClick={() => onCloseRound(round)}
                            disabled={closingRoundName === round.name}
                            title="Close this round manually"
                            className="inline-flex items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-[11px] font-medium text-[#475569] transition hover:bg-[#F1F5F9] disabled:opacity-50"
                          >
                            {closingRoundName === round.name ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Lock className="h-3 w-3 text-slate-500" />
                            )}
                            Close
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleViewDetails(round)}
                          title="View round audit and supplier details"
                          className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2 py-1 text-[11px] font-medium text-[#475569] transition hover:bg-[#F8FAFC]"
                        >
                          <Eye className="h-3 w-3 text-slate-500" /> Details
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {activeRoundName ? (
        <p className="mt-3 text-[12px] text-[#64748B]">
          Active round drives supplier invitations, quotations, AI analysis, reverse
          bidding, and award. Previous rounds remain frozen for audit and round-over-round comparison.
        </p>
      ) : null}

      {/* Inspect Round Detail Modal */}
      {inspectRound && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
          onClick={() => setInspectRound(null)}
        >
          <div
            className="w-full max-w-xl rounded-xl border border-[#E2E8F0] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between border-b border-[#F1F5F9] pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EEF3FA] text-[#1F3A6D]">
                  <GitBranch className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-bold text-[#0F172A]">
                    Quote Round {formatRfqRoundLabel(inspectRound.round_number)} Details
                  </h3>
                  <p className="text-[12px] text-[#64748B]">
                    Tracking ID: {inspectRound.tracking_id || inspectRound.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setInspectRound(null)}
                className="rounded-md p-1 text-[#94A3B8] hover:text-[#475569]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5 text-[13px]">
              <div className="grid grid-cols-2 gap-3 rounded-lg bg-[#F8FAFC] p-3 text-[12px]">
                <div>
                  <span className="text-[#64748B]">Status:</span>
                  <span className="ml-1.5 font-semibold text-[#1E293B]">
                    {inspectRound.status}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B]">Reason Code:</span>
                  <span className="ml-1.5 font-semibold text-[#1E293B]">
                    {inspectRound.reason_code}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B]">Response Deadline:</span>
                  <span className="ml-1.5 font-semibold text-[#1E293B]">
                    {inspectRound.valid_till || "Not specified"}
                  </span>
                </div>
                <div>
                  <span className="text-[#64748B]">Created By:</span>
                  <span className="ml-1.5 font-semibold text-[#1E293B]">
                    {inspectRound.created_by_user || inspectRound.created_by || "Procurement"}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Round Remarks / Justification
                </label>
                <div className="mt-1 rounded-lg border border-[#E2E8F0] bg-white p-3 text-[13px] text-[#334155] whitespace-pre-wrap">
                  {inspectRound.remarks || "No remarks provided."}
                </div>
              </div>

              {(() => {
                const suppliersToShow =
                  inspectRound.suppliers && inspectRound.suppliers.length > 0
                    ? inspectRound.suppliers
                    : inspectRound.round_number === 1 && rfqSuppliers && rfqSuppliers.length > 0
                      ? rfqSuppliers
                      : [];
                if (suppliersToShow.length === 0) return null;
                return (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Invited Suppliers ({suppliersToShow.length})
                    </label>
                    <div className="mt-1 max-h-36 overflow-y-auto rounded-lg border border-[#E2E8F0] p-2 space-y-1">
                      {suppliersToShow.map((s, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between text-[12px] py-1 px-2 rounded-md bg-[#F8FAFC]"
                        >
                          <span className="font-medium text-[#1E293B]">
                            {s.supplier_name || s.supplier}
                          </span>
                          <span className="text-[11px] text-[#64748B]">{s.email_id || s.supplier}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="mt-6 flex items-center justify-between border-t border-[#F1F5F9] pt-3">
              {rfqName ? (
                <button
                  type="button"
                  onClick={() => {
                    setInspectRound(null);
                    navigate(
                      `/sourcing/rfq/${encodeURIComponent(rfqName)}/rounds/${inspectRound.round_number}`
                    );
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#1F3A6D] bg-white px-3.5 py-1.5 text-[13px] font-semibold text-[#1F3A6D] transition hover:bg-[#EEF3FA]"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Dedicated Round Page
                </button>
              ) : <div />}
              <button
                type="button"
                onClick={() => setInspectRound(null)}
                className="rounded-lg bg-[#1F3A6D] px-4 py-1.5 text-[13px] font-semibold text-white transition hover:bg-[#17315D]"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

export default memo(RfqQuoteRoundsPanel);
