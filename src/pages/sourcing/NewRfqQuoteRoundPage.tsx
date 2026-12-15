/**
 * Dedicated Full Page: Create & Launch RFQ Quote Round
 * Route: /sourcing/rfq/:rfqId/rounds/new
 */

import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  GitBranch,
  Info,
  Loader2,
  Rocket,
  Save,
  Search,
  X,
} from "lucide-react";

import {
  createNextRfqQuoteRound,
  listRfqQuoteRounds,
  RFQ_ROUND_REASON_CODES,
  RfqQuoteRoundApiError,
  type RfqQuoteRound,
  type RfqRoundReasonCode,
} from "../../api/rfqQuoteRound";
import { getRFQ, getSupplierQuotations } from "../../api/sourcing";
import { getRfqResponses } from "../../api/supplierRfqResponse";
import {
  canBypassSupplierCategoryFilter,
  fetchRecommendedSuppliers,
  type RecommendedSupplier,
} from "../../api/recommendSuppliers";
import {
  recordQuoteRoundCreated,
  recordQuoteRoundSupplierInvites,
  setRfqRoundNewlyAddedSuppliers,
} from "../../api/rfqRoundActivity";
import { markRfqAiStale } from "../../utils/rfqAiBaseline";
import { formatRfqRoundLabel } from "../../utils/rfqRoundTracking";
import { useAuthStore } from "../../store/authStore";
import { useDebounce } from "../../hooks/useDebounce";
import { Skeleton } from "../../components/Skeleton";
import { canManageRFQs } from "../../config/roles";

type SupplierSelectionItem = {
  supplier: string;
  supplier_name: string;
  email_id?: string;
  contact?: string;
  isPrevious: boolean;
  previousQuoteStatus?: "Quoted" | "Declined" | "Pending";
  supplier_group?: string;
};

export default function NewRfqQuoteRoundPage() {
  const { rfqId = "" } = useParams<{ rfqId: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const canManage = canManageRFQs(user?.role);
  const canBypassCategory = canBypassSupplierCategoryFilter(user?.role);

  // Form states
  const [reasonCode, setReasonCode] = useState<RfqRoundReasonCode>("Price Negotiation");
  const [remarks, setRemarks] = useState("");
  const [deadline, setDeadline] = useState("");
  const [documentNotes, setDocumentNotes] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const debouncedSearch = useDebounce(searchTerm, 250);
  const [filterTab, setFilterTab] = useState<"all" | "previous" | "new">("all");
  const [showAllInMaster, setShowAllInMaster] = useState(false);
  const [selectedSuppliers, setSelectedSuppliers] = useState<Map<string, SupplierSelectionItem>>(
    new Map()
  );
  const [submittingAction, setSubmittingAction] = useState<"draft" | "launch" | null>(null);

  // Fetch RFQ
  const rfqQuery = useQuery({
    queryKey: ["rfq", rfqId],
    enabled: !!rfqId,
    queryFn: () => getRFQ(rfqId),
  });
  const rfq = rfqQuery.data;

  // Fetch Existing Rounds
  const roundsQuery = useQuery<RfqQuoteRound[]>({
    queryKey: ["rfq-quote-rounds", rfqId],
    enabled: !!rfqId,
    queryFn: () => listRfqQuoteRounds(rfqId),
  });
  const rounds = roundsQuery.data ?? [];

  // Fetch Quotes to check previous quote participation
  const quotesQuery = useQuery({
    queryKey: ["rfq-quotes-all", rfqId],
    enabled: !!rfqId,
    queryFn: () => getSupplierQuotations(rfqId, { includeAllRounds: true }),
  });

  // Fetch Declines
  const declinesQuery = useQuery({
    queryKey: ["rfq-declines", rfqId],
    enabled: !!rfqId,
    queryFn: () => getRfqResponses(rfqId),
  });

  // Category and groups for recommendation
  const procurementCategory = rfq?.custom_procurement_category?.trim() ?? "";
  const itemGroups = useMemo(() => {
    const set = new Set<string>();
    for (const item of rfq?.items ?? []) {
      const g = (item as { item_group?: string }).item_group;
      if (g?.trim()) set.add(g.trim());
    }
    return [...set];
  }, [rfq?.items]);
  const commodity = itemGroups[0] ?? "";

  // Master / recommended suppliers query
  const suppliersQuery = useQuery({
    queryKey: [
      "recommend-suppliers-round-create",
      procurementCategory,
      commodity,
      itemGroups.join("|"),
      debouncedSearch,
      showAllInMaster,
    ],
    enabled: !!rfqId,
    staleTime: 30_000,
    queryFn: () =>
      fetchRecommendedSuppliers({
        procurement_category: procurementCategory || undefined,
        commodity: commodity || undefined,
        item_groups: itemGroups,
        search: debouncedSearch.trim() || undefined,
        show_all: showAllInMaster,
        limit: 100,
      }),
  });

  // Determine previous round suppliers and their participation
  const previousSuppliers = useMemo(() => {
    if (!rfq?.suppliers) return [];
    const quotedSuppliers = new Set(
      (quotesQuery.data ?? []).map((q) => (q.supplier ?? "").trim().toLowerCase())
    );
    const declinedSuppliers = new Set(
      (declinesQuery.data ?? []).map((d) => (d.supplier ?? "").trim().toLowerCase())
    );

    return rfq.suppliers.map((s) => {
      const id = String(s.supplier ?? "").trim();
      const normId = id.toLowerCase();
      let status: "Quoted" | "Declined" | "Pending" = "Pending";
      if (quotedSuppliers.has(normId)) status = "Quoted";
      else if (declinedSuppliers.has(normId)) status = "Declined";

      return {
        supplier: id,
        supplier_name: String(s.supplier_name ?? id),
        email_id: String(s.email_id ?? "") || undefined,
        contact: String(s.contact ?? "") || undefined,
        isPrevious: true,
        previousQuoteStatus: status,
      } as SupplierSelectionItem;
    });
  }, [rfq?.suppliers, quotesQuery.data, declinesQuery.data]);

  // Next round calculation
  const nextRoundNumber = useMemo(() => {
    if (!rounds.length) return 2;
    const maxNum = Math.max(...rounds.map((r) => r.round_number || 0));
    return maxNum + 1;
  }, [rounds]);

  const activeRound = useMemo(() => {
    return rounds.find((r) => r.status === "Active") ?? rounds[rounds.length - 1] ?? null;
  }, [rounds]);

  // Pre-populate with previous round suppliers on initial load if not populated
  const [prefilled, setPrefilled] = useState(false);
  if (!prefilled && previousSuppliers.length > 0 && selectedSuppliers.size === 0) {
    const map = new Map<string, SupplierSelectionItem>();
    for (const s of previousSuppliers) {
      map.set(s.supplier.toLowerCase(), s);
    }
    setSelectedSuppliers(map);
    setPrefilled(true);
  }

  // Combine previous suppliers with master suppliers
  const allAvailableSuppliers = useMemo(() => {
    const map = new Map<string, SupplierSelectionItem>();
    for (const p of previousSuppliers) {
      map.set(p.supplier.toLowerCase(), p);
    }

    const recs: RecommendedSupplier[] = [
      ...(suppliersQuery.data?.recommended ?? []),
      ...(suppliersQuery.data?.other_matching ?? []),
    ];

    for (const r of recs) {
      const norm = r.name.toLowerCase();
      if (!map.has(norm)) {
        map.set(norm, {
          supplier: r.name,
          supplier_name: r.supplier_name || r.name,
          email_id: r.email_id || undefined,
          isPrevious: false,
          supplier_group: r.supplier_group,
        });
      }
    }

    return Array.from(map.values());
  }, [previousSuppliers, suppliersQuery.data]);

  // Filtered suppliers for table display
  const displayedSuppliers = useMemo(() => {
    let list = allAvailableSuppliers;

    if (filterTab === "previous") {
      list = list.filter((s) => s.isPrevious);
    } else if (filterTab === "new") {
      list = list.filter((s) => !s.isPrevious);
    }

    if (searchTerm.trim()) {
      const lower = searchTerm.toLowerCase();
      list = list.filter(
        (s) =>
          s.supplier.toLowerCase().includes(lower) ||
          s.supplier_name.toLowerCase().includes(lower) ||
          (s.supplier_group && s.supplier_group.toLowerCase().includes(lower))
      );
    }

    return list;
  }, [allAvailableSuppliers, filterTab, searchTerm]);

  // Counts
  const selectedCount = selectedSuppliers.size;
  const previousSelectedCount = useMemo(
    () => Array.from(selectedSuppliers.values()).filter((s) => s.isPrevious).length,
    [selectedSuppliers]
  );
  const newSelectedCount = selectedCount - previousSelectedCount;

  // Toggle single supplier
  const toggleSupplier = (item: SupplierSelectionItem) => {
    setSelectedSuppliers((prev) => {
      const next = new Map(prev);
      const key = item.supplier.toLowerCase();
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.set(key, item);
      }
      return next;
    });
  };

  // Select all / Deselect all
  const selectAllDisplayed = () => {
    setSelectedSuppliers((prev) => {
      const next = new Map(prev);
      for (const item of displayedSuppliers) {
        next.set(item.supplier.toLowerCase(), item);
      }
      return next;
    });
  };

  const deselectAllDisplayed = () => {
    setSelectedSuppliers((prev) => {
      const next = new Map(prev);
      for (const item of displayedSuppliers) {
        next.delete(item.supplier.toLowerCase());
      }
      return next;
    });
  };

  // Quick preset deadline
  const setDeadlineDaysAhead = (days: number) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    setDeadline(d.toISOString().slice(0, 10));
  };

  // Submit Handler
  const handleSubmit = async (action: "draft" | "launch") => {
    if (!rfq) return;

    if (!canManage) {
      toast.error("You do not have permission to manage RFQ quote rounds.");
      return;
    }

    if (remarks.trim().length < 10) {
      toast.error("Please enter a valid round justification (at least 10 characters).");
      return;
    }

    if (action === "launch" && selectedCount === 0) {
      toast.error("Please select at least one supplier before launching this round.");
      return;
    }

    const roundLabel = formatRfqRoundLabel(nextRoundNumber);
    const toastId = toast.loading(
      action === "launch"
        ? `Launching Quote Round ${roundLabel}…`
        : `Saving Quote Round ${roundLabel} as Draft…`
    );

    setSubmittingAction(action);
    try {
      const chosenList = Array.from(selectedSuppliers.values());
      const newlyAddedSuppliers = chosenList.filter((s) => !s.isPrevious);

      const associateSuppliers = chosenList.map((s) => ({
        supplier: s.supplier,
        supplier_name: s.supplier_name,
        email_id: s.email_id,
      }));

      // Newly added suppliers must also be appended to RFQ
      const inviteSuppliers = newlyAddedSuppliers.map((s) => ({
        supplier: s.supplier,
        supplier_name: s.supplier_name,
        email_id: s.email_id,
      }));

      const fullRemarks = documentNotes.trim()
        ? `${remarks.trim()}\n\n[Document / Scope Revisions]: ${documentNotes.trim()}`
        : remarks.trim();

      const result = await createNextRfqQuoteRound({
        rfqName: rfq.name,
        reasonCode,
        remarks: fullRemarks,
        createdBy: user?.email || user?.name || "Procurement Manager",
        validTill: deadline || undefined,
        launchNow: action === "launch",
        status: action === "launch" ? "Active" : "Draft",
        associateSuppliers,
        inviteSuppliers: action === "launch" ? inviteSuppliers : undefined,
      });

      // Record activity and local meta
      const actor = user?.email || user?.name || "Procurement Manager";
      if (result.round?.name) {
        setRfqRoundNewlyAddedSuppliers(
          rfq.name,
          result.round.name,
          newlyAddedSuppliers.map((s) => ({
            supplier: s.supplier,
            supplier_name: s.supplier_name,
          }))
        );
      }

      recordQuoteRoundCreated({
        rfqName: rfq.name,
        roundName: result.round.name,
        roundNumber: result.round.round_number || nextRoundNumber,
        reasonCode,
        remarks,
        user: actor,
      });

      if (action === "launch" && inviteSuppliers.length > 0) {
        recordQuoteRoundSupplierInvites({
          rfqName: rfq.name,
          roundName: result.round.name,
          roundNumber: result.round.round_number || nextRoundNumber,
          reasonCode,
          user: actor,
          suppliers: inviteSuppliers.map((s) => ({
            supplier: s.supplier,
            supplier_name: s.supplier_name,
          })),
          emailStatus: result.emailWarning ? "failed" : "sent",
        });
      }

      if (action === "launch") {
        markRfqAiStale(
          rfq.name,
          `Quote Round ${roundLabel} was launched. Quotations and AI scoring have been reset for this round.`,
          "quotation"
        );
      }

      // Refresh queries
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["rfq", rfq.name] }),
        queryClient.invalidateQueries({ queryKey: ["rfq-quote-rounds", rfq.name] }),
        queryClient.invalidateQueries({ queryKey: ["rfq-quotes", rfq.name] }),
        queryClient.invalidateQueries({ queryKey: ["rfq-quotes-all", rfq.name] }),
      ]);

      toast.success(
        action === "launch"
          ? `Quote Round ${roundLabel} launched successfully! ${selectedCount} supplier(s) invited.`
          : `Quote Round ${roundLabel} saved as Draft.`,
        { id: toastId }
      );

      if (result.inviteWarning || result.emailWarning) {
        toast(result.inviteWarning || result.emailWarning || "", {
          icon: "⚠️",
          duration: 8000,
        });
      }

      navigate(`/sourcing/rfq/${encodeURIComponent(rfq.name)}`);
    } catch (err) {
      const message =
        err instanceof RfqQuoteRoundApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to create quote round.";
      toast.error(message, { id: toastId });
    } finally {
      setSubmittingAction(null);
    }
  };

  if (rfqQuery.isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-32 w-full rounded-xl" />
        <Skeleton className="h-64 w-full rounded-xl" />
      </div>
    );
  }

  if (rfqQuery.isError || !rfq) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-center">
        <AlertCircle className="mx-auto h-12 w-12 text-rose-500" />
        <h2 className="mt-4 text-lg font-semibold text-slate-900">RFQ Not Found</h2>
        <p className="mt-2 text-sm text-slate-600">
          The requested RFQ document could not be loaded.
        </p>
        <Link
          to="/sourcing/rfq"
          className="mt-6 inline-flex items-center gap-2 rounded-lg bg-[#1F3A6D] px-4 py-2 text-sm font-medium text-white"
        >
          <ArrowLeft className="h-4 w-4" /> Back to RFQs
        </Link>
      </div>
    );
  }

  const roundBadgeLabel = formatRfqRoundLabel(nextRoundNumber);
  const prevRoundLabel = activeRound ? formatRfqRoundLabel(activeRound.round_number) : "R01";

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24">
      {/* Top Breadcrumb & Navigation */}
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-3 sm:px-6">
          <div className="flex items-center justify-between">
            <nav className="flex items-center gap-2 text-[12px] text-[#64748B]">
              <Link to="/sourcing/rfq" className="hover:text-[#1F3A6D]">
                Sourcing
              </Link>
              <span>/</span>
              <Link
                to={`/sourcing/rfq/${encodeURIComponent(rfq.name)}`}
                className="hover:text-[#1F3A6D]"
              >
                {rfq.name}
              </Link>
              <span>/</span>
              <span className="font-semibold text-[#1E293B]">Create Quote Round</span>
            </nav>

            <Link
              to={`/sourcing/rfq/${encodeURIComponent(rfq.name)}`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#475569] transition hover:bg-[#F8FAFC]"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back to RFQ
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* RFQ Context Header */}
        <section className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF3FA] text-[#1F3A6D]">
                <GitBranch className="h-6 w-6" strokeWidth={1.8} />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-xl font-bold tracking-tight text-[#0F172A]">
                    Create Quote Round {roundBadgeLabel}
                  </h1>
                  <span className="inline-flex items-center rounded-md bg-[#EEF3FA] px-2.5 py-0.5 text-[12px] font-bold text-[#1F3A6D]">
                    {roundBadgeLabel}
                  </span>
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2.5 py-0.5 text-[12px] font-medium text-slate-700">
                    RFQ: {rfq.name}
                  </span>
                </div>
                <p className="mt-1 text-[13px] text-[#64748B]">
                  Open a new quotation round to negotiate terms, revise technical scope, or invite
                  additional suppliers. Previous round submissions are permanently preserved for audit.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2 text-[12px]">
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-[#64748B]">
                  Current Status
                </span>
                <span className="font-semibold text-[#1E293B]">
                  {activeRound ? `${formatRfqRoundLabel(activeRound.round_number)} · ${activeRound.status}` : "Draft"}
                </span>
              </div>
              <div className="h-6 w-px bg-[#E2E8F0]" />
              <div>
                <span className="block text-[11px] uppercase tracking-wider text-[#64748B]">
                  Company / Dept
                </span>
                <span className="font-semibold text-[#1E293B]">
                  {rfq.company || "Enterprise"} · {((rfq as unknown as Record<string, unknown>).department as string) || "Procurement"}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* Form Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left Column: Round Parameters */}
          <div className="space-y-6 lg:col-span-1">
            {/* Round Parameters Card */}
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <h2 className="text-sm font-bold uppercase tracking-wider text-[#334155]">
                Round Parameters
              </h2>

              <div className="mt-4 space-y-4">
                {/* Round Number */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155]">
                    Round Number
                  </label>
                  <div className="mt-1.5 flex items-center gap-2">
                    <input
                      type="text"
                      disabled
                      value={`${roundBadgeLabel} (Sequential)`}
                      className="w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[13px] font-semibold text-[#1E293B]"
                    />
                  </div>
                  <span className="mt-1 block text-[11px] text-[#64748B]">
                    Previous active round: {prevRoundLabel}
                  </span>
                </div>

                {/* Reason Code */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155]">
                    Reason Code <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={reasonCode}
                    onChange={(e) => setReasonCode(e.target.value as RfqRoundReasonCode)}
                    className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] font-medium text-[#1E293B] shadow-xs focus:border-[#1F3A6D] focus:ring-1 focus:ring-[#1F3A6D]"
                  >
                    {RFQ_ROUND_REASON_CODES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Response Deadline */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155]">
                    Response Deadline
                  </label>
                  <div className="relative mt-1.5">
                    <input
                      type="date"
                      value={deadline}
                      min={new Date().toISOString().slice(0, 10)}
                      onChange={(e) => setDeadline(e.target.value)}
                      className="w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#1E293B] shadow-xs focus:border-[#1F3A6D] focus:ring-1 focus:ring-[#1F3A6D]"
                    />
                  </div>
                  {/* Preset Pills */}
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[3, 5, 7, 14].map((days) => (
                      <button
                        key={days}
                        type="button"
                        onClick={() => setDeadlineDaysAhead(days)}
                        className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#475569] transition hover:bg-[#EEF3FA] hover:text-[#1F3A6D]"
                      >
                        +{days} Days
                      </button>
                    ))}
                  </div>
                </div>

                {/* Remarks & Justification */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155]">
                    Remarks & Justification <span className="text-rose-500">*</span>
                  </label>
                  <textarea
                    rows={4}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Provide details on reason for revision, negotiation expectations, or scope modifications..."
                    className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white p-3 text-[13px] text-[#1E293B] shadow-xs focus:border-[#1F3A6D] focus:ring-1 focus:ring-[#1F3A6D]"
                  />
                  <div className="mt-1 flex justify-between text-[11px] text-[#64748B]">
                    <span>Minimum 10 characters required</span>
                    <span className={remarks.trim().length >= 10 ? "text-emerald-600 font-semibold" : ""}>
                      {remarks.trim().length} chars
                    </span>
                  </div>
                </div>

                {/* Scope & Document Revisions */}
                <div>
                  <label className="block text-[12px] font-semibold text-[#334155]">
                    Scope / Document Revisions (Optional)
                  </label>
                  <input
                    type="text"
                    value={documentNotes}
                    onChange={(e) => setDocumentNotes(e.target.value)}
                    placeholder="e.g. Revised Drawing Rev-02, Spec sheet updated"
                    className="mt-1.5 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 py-2 text-[13px] text-[#1E293B] shadow-xs focus:border-[#1F3A6D] focus:ring-1 focus:ring-[#1F3A6D]"
                  />
                </div>
              </div>
            </div>

            {/* Governance & Audit Trail Card */}
            <div className="rounded-xl border border-[#DBEAFE] bg-[#EFF6FF] p-4 text-[#1E40AF]">
              <div className="flex items-start gap-2.5">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />
                <div className="text-[12px] leading-relaxed">
                  <h3 className="font-semibold text-[#1E3A8A]">Lifecycle Transition</h3>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4 text-[#1E40AF]">
                    <li>Round {prevRoundLabel} will transition to <strong>Closed</strong> (read-only audit).</li>
                    <li>Round {roundBadgeLabel} will become <strong>Active</strong>.</li>
                    <li>Selected suppliers will receive official invitation notifications.</li>
                    <li>Subsequent AI evaluations and comparison will track Round {roundBadgeLabel}.</li>
                  </ul>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Supplier Selection */}
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-xl border border-[#E2E8F0] bg-white p-5 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1F5F9] pb-4">
                <div>
                  <h2 className="text-base font-bold text-[#0F172A]">
                    Supplier Selection & Governance
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[#64748B]">
                    Choose which suppliers participate in Round {roundBadgeLabel}. You can invite all
                    previous bidders, shortlist a subset, or add new suppliers from Supplier Master.
                  </p>
                </div>

                {/* Counters */}
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center rounded-lg bg-[#EEF3FA] px-2.5 py-1 text-[12px] font-semibold text-[#1F3A6D]">
                    {selectedCount} Selected
                  </span>
                  <span className="inline-flex items-center rounded-lg bg-slate-100 px-2.5 py-1 text-[12px] font-medium text-slate-700">
                    {previousSelectedCount} Previous
                  </span>
                  {newSelectedCount > 0 && (
                    <span className="inline-flex items-center rounded-lg bg-emerald-50 px-2.5 py-1 text-[12px] font-semibold text-emerald-700">
                      +{newSelectedCount} New
                    </span>
                  )}
                </div>
              </div>

              {/* Filter Tabs & Search Bar */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-1 text-[12px]">
                  <button
                    type="button"
                    onClick={() => setFilterTab("all")}
                    className={`rounded-md px-3 py-1 font-medium transition ${
                      filterTab === "all"
                        ? "bg-white text-[#1F3A6D] shadow-xs"
                        : "text-[#64748B] hover:text-[#1E293B]"
                    }`}
                  >
                    All Available ({allAvailableSuppliers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("previous")}
                    className={`rounded-md px-3 py-1 font-medium transition ${
                      filterTab === "previous"
                        ? "bg-white text-[#1F3A6D] shadow-xs"
                        : "text-[#64748B] hover:text-[#1E293B]"
                    }`}
                  >
                    Previous Round ({previousSuppliers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterTab("new")}
                    className={`rounded-md px-3 py-1 font-medium transition ${
                      filterTab === "new"
                        ? "bg-white text-[#1F3A6D] shadow-xs"
                        : "text-[#64748B] hover:text-[#1E293B]"
                    }`}
                  >
                    Add from Master ({allAvailableSuppliers.length - previousSuppliers.length})
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={selectAllDisplayed}
                    className="text-[12px] font-semibold text-[#1F3A6D] hover:underline"
                  >
                    Select All
                  </button>
                  <span className="text-[#CBD5E1]">|</span>
                  <button
                    type="button"
                    onClick={deselectAllDisplayed}
                    className="text-[12px] font-semibold text-[#64748B] hover:underline"
                  >
                    Deselect All
                  </button>
                </div>
              </div>

              {/* Search & Show All Toggle */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[240px] flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#94A3B8]" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search by supplier name, code, group..."
                    className="w-full rounded-lg border border-[#CBD5E1] bg-white py-1.5 pl-9 pr-3 text-[13px] text-[#1E293B] shadow-xs focus:border-[#1F3A6D] focus:ring-1 focus:ring-[#1F3A6D]"
                  />
                  {searchTerm && (
                    <button
                      type="button"
                      onClick={() => setSearchTerm("")}
                      className="absolute right-2.5 top-2 text-[#94A3B8] hover:text-[#475569]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {canBypassCategory && (
                  <label className="flex items-center gap-2 text-[12px] font-medium text-[#475569]">
                    <input
                      type="checkbox"
                      checked={showAllInMaster}
                      onChange={(e) => setShowAllInMaster(e.target.checked)}
                      className="rounded border-[#CBD5E1] text-[#1F3A6D] focus:ring-[#1F3A6D]"
                    />
                    Include unranked master suppliers
                  </label>
                )}
              </div>

              {/* Supplier Selection Table */}
              <div className="mt-4 overflow-hidden rounded-xl border border-[#E2E8F0]">
                <div className="max-h-[460px] overflow-y-auto">
                  <table className="w-full border-separate border-spacing-0 text-left text-[13px]">
                    <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
                      <tr className="border-b border-[#E2E8F0] text-[11px] uppercase tracking-wider text-[#64748B]">
                        <th className="w-10 px-4 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={
                              displayedSuppliers.length > 0 &&
                              displayedSuppliers.every((s) =>
                                selectedSuppliers.has(s.supplier.toLowerCase())
                              )
                            }
                            onChange={(e) => {
                              if (e.target.checked) selectAllDisplayed();
                              else deselectAllDisplayed();
                            }}
                            className="rounded border-[#CBD5E1] text-[#1F3A6D] focus:ring-[#1F3A6D]"
                          />
                        </th>
                        <th className="px-3 py-2.5 font-semibold">Supplier Name / Code</th>
                        <th className="px-3 py-2.5 font-semibold">Source</th>
                        <th className="px-3 py-2.5 font-semibold">Previous Participation</th>
                        <th className="px-3 py-2.5 font-semibold">Email / Contact</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {displayedSuppliers.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-[13px] text-[#64748B]">
                            No suppliers match your search filter.
                          </td>
                        </tr>
                      ) : (
                        displayedSuppliers.map((item) => {
                          const isSelected = selectedSuppliers.has(item.supplier.toLowerCase());
                          return (
                            <tr
                              key={item.supplier}
                              onClick={() => toggleSupplier(item)}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? "bg-[#EEF3FA]/50" : "hover:bg-[#F8FAFC]"
                              }`}
                            >
                              <td
                                className="px-4 py-3 text-center"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => toggleSupplier(item)}
                                  className="rounded border-[#CBD5E1] text-[#1F3A6D] focus:ring-[#1F3A6D]"
                                />
                              </td>
                              <td className="px-3 py-3">
                                <div className="font-semibold text-[#1E293B]">
                                  {item.supplier_name}
                                </div>
                                <div className="text-[11px] text-[#64748B]">
                                  ID: {item.supplier}
                                  {item.supplier_group && ` · ${item.supplier_group}`}
                                </div>
                              </td>
                              <td className="px-3 py-3">
                                {item.isPrevious ? (
                                  <span className="inline-flex items-center rounded-md bg-[#EEF3FA] px-2 py-0.5 text-[11px] font-semibold text-[#1F3A6D]">
                                    Previous Bidder
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                    New Supplier
                                  </span>
                                )}
                              </td>
                              <td className="px-3 py-3">
                                {item.previousQuoteStatus === "Quoted" ? (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                                    <Check className="h-3.5 w-3.5" /> Quoted in {prevRoundLabel}
                                  </span>
                                ) : item.previousQuoteStatus === "Declined" ? (
                                  <span className="text-[11px] font-semibold text-rose-600">
                                    Declined ({prevRoundLabel})
                                  </span>
                                ) : item.isPrevious ? (
                                  <span className="text-[11px] text-slate-500">
                                    Pending in {prevRoundLabel}
                                  </span>
                                ) : (
                                  <span className="text-[11px] text-slate-400">—</span>
                                )}
                              </td>
                              <td className="px-3 py-3 text-[12px] text-[#475569]">
                                {item.email_id || item.contact || (
                                  <span className="text-slate-400 italic">No direct email</span>
                                )}
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Fixed Sticky Footer Actions */}
      <footer className="fixed bottom-0 left-0 right-0 z-30 border-t border-[#E2E8F0] bg-white/95 px-4 py-3.5 shadow-lg backdrop-blur-sm sm:px-6">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="flex items-center gap-2 text-[13px] text-[#475569]">
            <span className="font-semibold text-[#1E293B]">
              Ready to create {roundBadgeLabel}:
            </span>
            <span>{selectedCount} supplier(s) selected</span>
            {newSelectedCount > 0 && (
              <span className="text-emerald-700 font-medium">({newSelectedCount} newly invited)</span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <Link
              to={`/sourcing/rfq/${encodeURIComponent(rfq.name)}`}
              className="rounded-lg border border-[#E2E8F0] bg-white px-4 py-2 text-[13px] font-semibold text-[#475569] transition hover:bg-[#F8FAFC]"
            >
              Cancel
            </Link>

            <button
              type="button"
              disabled={submittingAction !== null || remarks.trim().length < 10}
              onClick={() => void handleSubmit("draft")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2 text-[13px] font-semibold text-[#1E293B] shadow-xs transition hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              {submittingAction === "draft" ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#1F3A6D]" />
              ) : (
                <Save className="h-4 w-4 text-[#64748B]" />
              )}
              Save as Draft
            </button>

            <button
              type="button"
              disabled={
                submittingAction !== null ||
                selectedCount === 0 ||
                remarks.trim().length < 10
              }
              onClick={() => void handleSubmit("launch")}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1F3A6D] px-5 py-2 text-[13px] font-semibold text-white shadow-xs transition hover:bg-[#17315D] disabled:opacity-50"
            >
              {submittingAction === "launch" ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Rocket className="h-4 w-4" />
              )}
              Launch Round {roundBadgeLabel}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
