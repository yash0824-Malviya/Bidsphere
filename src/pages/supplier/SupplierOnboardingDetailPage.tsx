import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Circle,
  Clock,
  Download,
  Eye,
  FileCheck2,
  FileText,
  Loader2,
  MessageSquare,
  Shield,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import PageHeader from "../../components/PageHeader";
import {
  approveOnboardingStage,
  generateSupplierAccount,
  getOnboardingDetail,
  listSupplierGroups,
  rejectOnboarding,
  requestOnboardingChanges,
  verifyOnboardingDocument,
} from "../../api/supplierOnboarding";
import { getFullFileUrl } from "../../api/legalDocsStorage";
import { useAuthStore } from "../../store/authStore";
import { normalizeAppRole } from "../../config/roles";
import { queryClient } from "../../queryClient";
import { getOnboardingSteps } from "../../config/supplierOnboardingForm";
import {
  ONBOARDING_STAGE_DEFINITIONS,
  STAGE_OWNER_ROLE,
  canRoleActOnStage,
  getCurrentStage,
  getStageLabel,
  getStageOwnerLabel,
  isValidOnboardingStageKey,
  type OnboardingStageKey,
} from "../../config/supplierOnboardingStages";
import OnboardingDiscussionPanel from "../../components/supplier-onboarding/OnboardingDiscussionPanel";
import { ONB } from "../../components/supplier-onboarding/enterprise/onboardingUi";

const DOCUMENT_NOT_FOUND = "Document not found.";

/** Resolve stored ERPNext file_url and verify the file is reachable via the proxy. */
async function resolveAccessibleDocumentUrl(
  fileUrl?: string | null,
): Promise<string | null> {
  const raw = String(fileUrl ?? "").trim();
  if (!raw) return null;

  const url = getFullFileUrl(raw);
  if (!url) return null;

  try {
    const head = await fetch(url, { method: "HEAD", credentials: "same-origin" });
    if (head.status === 404 || head.status === 403) return null;
    if (head.ok || head.status === 405) return url;

    // Some proxies reject HEAD — probe with a tiny ranged GET.
    const probe = await fetch(url, {
      method: "GET",
      headers: { Range: "bytes=0-0" },
      credentials: "same-origin",
    });
    if (probe.status === 404 || probe.status === 403) return null;
    if (probe.ok || probe.status === 206) return url;
    return null;
  } catch {
    return null;
  }
}

function OnboardingDocumentRow({
  documentType,
  fileName,
  fileUrl,
  verificationStatus,
  verifiedBy,
  verifiedOn,
  rejectionReason,
  issueDate,
  expiryDate,
  canVerify,
  onVerify,
  onReject,
}: {
  documentType?: string;
  fileName?: string;
  fileUrl?: string;
  verificationStatus?: string;
  verifiedBy?: string;
  verifiedOn?: string;
  rejectionReason?: string;
  issueDate?: string;
  expiryDate?: string;
  canVerify?: boolean;
  onVerify?: () => void;
  onReject?: (reason: string) => void;
}) {
  const [busy, setBusy] = useState<"view" | "download" | "verify" | "reject" | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const label = documentType || "Document";
  const hasUrl = Boolean(String(fileUrl ?? "").trim());

  async function openDocument(mode: "view" | "download") {
    if (!hasUrl) {
      toast.error(DOCUMENT_NOT_FOUND);
      return;
    }
    setBusy(mode);
    try {
      const url = await resolveAccessibleDocumentUrl(fileUrl);
      if (!url) {
        toast.error(DOCUMENT_NOT_FOUND);
        return;
      }

      if (mode === "download") {
        const a = document.createElement("a");
        a.href = url;
        a.download = fileName || label;
        a.rel = "noopener noreferrer";
        a.target = "_blank";
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      // PDF / images open in a new tab; other types download or open via the browser.
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) {
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        document.body.appendChild(a);
        a.click();
        a.remove();
      }
    } finally {
      setBusy(null);
    }
  }

  return (
    <li className="flex flex-col gap-2.5 rounded-xl border border-slate-100 bg-white p-3 text-sm text-slate-700 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{label}</p>
          {fileName ? (
            <p className="truncate text-xs text-slate-500">{fileName}</p>
          ) : null}
          {(issueDate || expiryDate) && (
            <p className="mt-0.5 text-[11px] text-slate-400">
              {issueDate ? `Issued: ${issueDate}` : ""} {expiryDate ? `· Expires: ${expiryDate}` : ""}
            </p>
          )}
          {!hasUrl ? (
            <p className="mt-0.5 text-xs text-rose-600">{DOCUMENT_NOT_FOUND}</p>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              {verificationStatus === "Verified" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                  Verified {verifiedBy ? `(${verifiedBy})` : ""}
                </span>
              ) : verificationStatus === "Rejected" ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 ring-1 ring-inset ring-rose-600/20" title={rejectionReason}>
                  <X className="h-3 w-3 text-rose-600" />
                  Rejected {rejectionReason ? `· ${rejectionReason}` : ""}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                  <Clock className="h-3 w-3 text-amber-600" />
                  Pending Verification
                </span>
              )}
            </div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            disabled={!hasUrl || busy !== null}
            onClick={() => void openDocument("view")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "view" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Eye className="h-3.5 w-3.5" />
            )}
            View
          </button>
          <button
            type="button"
            disabled={!hasUrl || busy !== null}
            onClick={() => void openDocument("download")}
            className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy === "download" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            Download
          </button>
        </div>
      </div>

      {canVerify && hasUrl && verificationStatus !== "Verified" && (
        <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2">
          {!rejecting ? (
            <>
              <button
                type="button"
                disabled={busy !== null}
                onClick={async () => {
                  setBusy("verify");
                  try {
                    await onVerify?.();
                  } finally {
                    setBusy(null);
                  }
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {busy === "verify" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                Verify Document
              </button>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => setRejecting(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                <X className="h-3 w-3" />
                Reject
              </button>
            </>
          ) : (
            <div className="flex w-full items-center gap-2">
              <input
                type="text"
                placeholder="Rejection reason..."
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                className="h-7 flex-1 rounded border border-slate-200 px-2 text-xs focus:border-rose-400 focus:outline-none"
              />
              <button
                type="button"
                disabled={busy !== null || !rejectReason.trim()}
                onClick={async () => {
                  setBusy("reject");
                  try {
                    await onReject?.(rejectReason);
                    setRejecting(false);
                    setRejectReason("");
                  } finally {
                    setBusy(null);
                  }
                }}
                className="rounded bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Confirm Reject
              </button>
              <button
                type="button"
                onClick={() => setRejecting(false)}
                className="rounded border border-slate-200 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function SupplierOnboardingDetailPage() {
  const { id = "" } = useParams();
  const name = decodeURIComponent(id);
  const user = useAuthStore((s) => s.user);
  const userRole = normalizeAppRole(user?.role);
  const actor = user?.email || user?.full_name || "Procurement";

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [comments, setComments] = useState("");
  const [selectedSupplierGroup, setSelectedSupplierGroup] = useState("");
  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideRemarks, setOverrideRemarks] = useState("");
  const [changeSections, setChangeSections] = useState<string[]>([]);
  const [credentials, setCredentials] = useState<{
    username: string;
    temporary_password: string;
    login_url: string;
    set_password_link?: string;
  } | null>(null);

  const detailQuery = useQuery({
    queryKey: ["onboarding-detail", name],
    queryFn: () => getOnboardingDetail(name),
    enabled: !!name,
  });

  const record = detailQuery.data?.record;
  const formFields = detailQuery.data?.form_data_fields ?? {};
  const steps = useMemo(() => {
    if (!record) return [];
    return (
      detailQuery.data?.steps ??
      getOnboardingSteps(
        String(record.supplier_type || "Direct"),
        String(record.supplier_category || ""),
      )
    );
  }, [record, detailQuery.data?.steps]);

  const currentStageId = getCurrentStage(record);
  const isAuthorizedForCurrentStage = useMemo(() => {
    if (!currentStageId) return false;
    return canRoleActOnStage(userRole, currentStageId);
  }, [userRole, currentStageId]);

  const userStageCompleted = useMemo(() => {
    const approvals = record?.approvals ?? [];
    return approvals.some(
      (a) =>
        isValidOnboardingStageKey(String(a.stage ?? "")) &&
        STAGE_OWNER_ROLE[a.stage as OnboardingStageKey] === userRole &&
        a.status === "Approved",
    );
  }, [record?.approvals, userRole]);

  const stages1to3Approved = useMemo(() => {
    const approvals = record?.approvals ?? [];
    return (["procurement", "legal", "finance"] as const).every(
      (id) => approvals.find((a) => a.stage === id)?.status === "Approved",
    );
  }, [record?.approvals]);

  const supplierGroupsQuery = useQuery({
    queryKey: ["onboarding-supplier-groups"],
    queryFn: listSupplierGroups,
    enabled: userRole === "admin",
    staleTime: 5 * 60_000,
  });
  const supplierGroups = supplierGroupsQuery.data ?? [];

  const canVerifyDocs = useMemo(() => {
    return ["admin", "procurement", "legal", "finance"].includes(userRole);
  }, [userRole]);

  async function onVerifyDoc(documentType?: string, fileUrl?: string) {
    if (!name) return;
    try {
      await verifyOnboardingDocument({
        name,
        document_type: documentType,
        file_url: fileUrl,
        status: "Verified",
        actor,
      });
      toast.success(`${documentType || "Document"} verified`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Document verification failed");
    }
  }

  async function onRejectDoc(documentType?: string, fileUrl?: string, reason?: string) {
    if (!name) return;
    try {
      await verifyOnboardingDocument({
        name,
        document_type: documentType,
        file_url: fileUrl,
        status: "Rejected",
        rejection_reason: reason || "Rejected during compliance review",
        actor,
      });
      toast.success(`${documentType || "Document"} marked as rejected`);
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Document rejection failed");
    }
  }

  async function refresh() {
    await queryClient.invalidateQueries({ queryKey: ["onboarding-detail", name] });
    await queryClient.invalidateQueries({ queryKey: ["onboarding-list"] });
    await queryClient.invalidateQueries({ queryKey: ["onboarding-stats"] });
  }

  async function onApprove() {
    if (!currentStageId) return;
    if (currentStageId === "final" && supplierGroups.length > 0 && !selectedSupplierGroup) {
      const msg = "Select an ERP Supplier Group before final approval.";
      setActionError(msg);
      toast.error(msg);
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      const result = await approveOnboardingStage({
        name,
        stage: currentStageId,
        actor,
        comments,
        supplier_group: currentStageId === "final" ? selectedSupplierGroup || undefined : undefined,
        origin: window.location.origin,
      });
      if (result.finalized) {
        toast.success(
          `Approved. Supplier ${result.supplier_name || ""} created. Portal modules unlocked.`,
        );
      } else {
        toast.success("Stage approved");
      }
      setComments("");
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Approve failed.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function onAdminOverrideApprove() {
    if (!overrideRemarks.trim()) {
      setActionError("Mandatory remarks are required for Admin override.");
      return;
    }
    if (supplierGroups.length > 0 && !selectedSupplierGroup) {
      setActionError("Select an ERP Supplier Group before final activation.");
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      const result = await approveOnboardingStage({
        name,
        stage: "final",
        actor,
        comments: overrideRemarks.trim(),
        override: true,
        supplier_group: selectedSupplierGroup || undefined,
        origin: window.location.origin,
      });
      setOverrideOpen(false);
      setOverrideRemarks("");
      toast.success(
        `Admin override approved. Supplier ${result.supplier_name || ""} created.`,
      );
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Admin override failed.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function onReject() {
    if (!currentStageId) return;
    if (!comments.trim()) {
      const msg = "Remarks are required when rejecting.";
      setActionError(msg);
      toast.error(msg);
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await rejectOnboarding({ name, stage: currentStageId, actor, comments: comments.trim() });
      toast.success("Onboarding rejected");
      setComments("");
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Reject failed.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function onRequestChanges() {
    if (!currentStageId) return;
    if (changeSections.length === 0) {
      const msg = "Select at least one section for changes.";
      setActionError(msg);
      toast.error(msg);
      return;
    }
    if (!comments.trim()) {
      const msg = "Comments are required when requesting changes.";
      setActionError(msg);
      toast.error(msg);
      return;
    }
    setActionError(null);
    setBusy(true);
    try {
      await requestOnboardingChanges({
        name,
        stage: currentStageId,
        sections: changeSections,
        comments: comments.trim(),
        actor,
      });
      toast.success("Changes requested");
      setComments("");
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Request changes failed.";
      setActionError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  }

  async function onGenerateAccount() {
    setBusy(true);
    try {
      const created = await generateSupplierAccount({
        name,
        actor,
        origin: window.location.origin,
      });
      setCredentials({
        username: created.username,
        temporary_password: created.temporary_password,
        login_url: created.login_url,
        set_password_link: created.set_password_link,
      });
      toast.success("Supplier portal account generated");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate account.");
    } finally {
      setBusy(false);
    }
  }

  if (detailQuery.isLoading) {
    return (
      <div className="flex items-center gap-2 p-8 text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  if (!record) {
    return (
      <div className="p-8 text-sm text-rose-600">
        Onboarding not found.{" "}
        <Link to="/suppliers/onboarding" className="underline">
          Back to list
        </Link>
      </div>
    );
  }

  const canReview = ["Under Review", "Submitted"].includes(String(record.status));
  const canGenerateAccount = ["Draft", "Link Generated", "Expired"].includes(
    String(record.status),
  );
  const displayStatus =
    record.status === "Link Generated" || record.status === "Opened"
      ? "Onboarding Pending"
      : record.status;

  const statusCards = [
    {
      label: "Pending",
      active: ["Link Generated", "Opened", "In Progress", "Draft"].includes(
        String(record.status),
      ),
      tone: "bg-slate-50 text-slate-700 border-slate-200",
    },
    {
      label: "Submitted",
      active: ["Submitted", "Under Review"].includes(String(record.status)),
      tone: "bg-primary-50 text-primary-800 border-primary-200",
    },
    {
      label: "Approved",
      active: record.status === "Approved",
      tone: "bg-emerald-50 text-emerald-700 border-emerald-200",
    },
    {
      label: "Rejected",
      active: record.status === "Rejected" || record.status === "Changes Requested",
      tone: "bg-rose-50 text-rose-700 border-rose-200",
    },
  ];

  const timelineEvents = (record.timeline ?? []).slice().reverse();

  return (
    <div className="space-y-5" style={{ backgroundColor: ONB.bg }}>
      <PageHeader
        actions={
          <Link
            to="/suppliers/onboarding"
            className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <ArrowLeft className="h-4 w-4" />
            Back
          </Link>
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {statusCards.map((c) => (
          <div
            key={c.label}
            className={`rounded-2xl border px-4 py-3 shadow-sm transition ${c.active
                ? `${c.tone} shadow-md`
                : "border-slate-100 bg-white text-slate-400"
              }`}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider opacity-70">
              Status
            </p>
            <p className="mt-1 text-lg font-bold">{c.label}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Procurement Review
            </p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
              {record.company_name}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {record.name} · {record.supplier_type} · {record.supplier_category}
            </p>
          </div>
          <span
            className="rounded-full px-3 py-1 text-sm font-semibold text-white"
            style={{ backgroundColor: ONB.primary }}
          >
            {displayStatus}
          </span>
        </div>
        {record.linked_supplier && (
          <p className="mt-3 text-sm text-emerald-700">
            Supplier Master:{" "}
            <Link
              to={`/suppliers/${encodeURIComponent(String(record.linked_supplier))}`}
              className="underline"
            >
              {record.linked_supplier}
            </Link>
          </p>
        )}
        {record.portal_user && (
          <p className="mt-2 text-sm text-slate-600">Portal user: {record.portal_user}</p>
        )}
        {record.set_password_link && (
          <p className="mt-2 break-all text-sm text-slate-600">
            Supplier login: {record.set_password_link}
          </p>
        )}
        {credentials && (
          <div className="mt-3 space-y-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm">
            <p className="font-semibold text-emerald-900">Portal credentials</p>
            <p>
              Login URL: <span className="break-all">{credentials.login_url}</span>
            </p>
            <p>Username: {credentials.username}</p>
            <p>Temporary password: {credentials.temporary_password}</p>
            {credentials.set_password_link &&
              credentials.set_password_link !== credentials.login_url && (
                <p className="break-all">
                  Set password link: {credentials.set_password_link}
                </p>
              )}
            <button
              type="button"
              className="rounded bg-emerald-700 px-2 py-1 text-xs text-white"
              onClick={async () => {
                const text = [
                  `Login: ${credentials.login_url}`,
                  `Username: ${credentials.username}`,
                  `Temporary Password: ${credentials.temporary_password}`,
                  credentials.set_password_link &&
                    credentials.set_password_link !== credentials.login_url
                    ? `Set Password Link: ${credentials.set_password_link}`
                    : "",
                ]
                  .filter(Boolean)
                  .join("\n");
                await navigator.clipboard.writeText(text);
                toast.success("Credentials copied");
              }}
            >
              Copy Credentials
            </button>
          </div>
        )}
        {canGenerateAccount && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void onGenerateAccount()}
            className="mt-4 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm"
            style={{ backgroundColor: ONB.primary }}
          >
            Generate Supplier Account
          </button>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-5">
          {steps
            .filter((s) => s.id !== "review" && s.id !== "documents")
            .map((step) => (
              <Section key={step.id} title={step.label} icon={<FileText className="h-4 w-4" />}>
                <dl className="grid gap-3 sm:grid-cols-2">
                  {step.fields.map((f) => {
                    const raw =
                      f.storage === "form_data"
                        ? formFields[f.name]
                        : record[f.name];
                    const display =
                      f.kind === "checkbox"
                        ? raw === 1 || raw === true || raw === "1"
                          ? "Yes"
                          : "No"
                        : String(raw ?? "—");
                    return (
                      <div
                        key={f.name}
                        className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5"
                      >
                        <dt className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                          {f.label}
                        </dt>
                        <dd className="mt-0.5 whitespace-pre-wrap text-sm font-medium text-slate-800">
                          {display || "—"}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </Section>
            ))}

          <Section title="Documents" icon={<FileText className="h-4 w-4" />}>
            {(record.documents?.length ?? 0) === 0 && (
              <p className="text-sm text-slate-500">No documents uploaded.</p>
            )}
            <ul className="grid gap-2 sm:grid-cols-2">
              {(record.documents ?? []).map((d, i) => (
                <OnboardingDocumentRow
                  key={`${d.document_type ?? "doc"}-${d.file_url ?? i}-${i}`}
                  documentType={d.document_type}
                  fileName={d.file_name}
                  fileUrl={d.file_url}
                  verificationStatus={d.verification_status}
                  verifiedBy={d.verified_by}
                  verifiedOn={d.verified_on}
                  rejectionReason={d.rejection_reason}
                  issueDate={d.issue_date}
                  expiryDate={d.expiry_date}
                  canVerify={canVerifyDocs && canReview}
                  onVerify={() => onVerifyDoc(d.document_type, d.file_url)}
                  onReject={(reason) => onRejectDoc(d.document_type, d.file_url, reason)}
                />
              ))}
            </ul>
          </Section>

          <Section title="Messages" icon={<MessageSquare className="h-4 w-4" />}>
            <OnboardingDiscussionPanel
              viewer="procurement"
              name={name}
              actorName={actor}
            />
          </Section>
        </div>

        <div className="space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Section title="Multi-Stage Approval Pipeline" icon={<Clock className="h-4 w-4" />}>
            <div className="space-y-2.5">
              {ONBOARDING_STAGE_DEFINITIONS.map((stageDef) => {
                const approvalRow = (record.approvals || []).find((a) => a.stage === stageDef.id);
                const isApproved = approvalRow?.status === "Approved";
                const isRejected = approvalRow?.status === "Rejected";
                const isCurrent = currentStageId === stageDef.id && canReview;

                return (
                  <div
                    key={stageDef.id}
                    className={`rounded-xl border p-3 text-sm transition ${isCurrent
                        ? "border-blue-400 bg-blue-50/70 ring-1 ring-blue-300"
                        : isApproved
                          ? "border-emerald-200 bg-emerald-50/40"
                          : isRejected
                            ? "border-rose-200 bg-rose-50/40"
                            : "border-slate-100 bg-slate-50/50"
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900">
                        {isApproved ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                        ) : isRejected ? (
                          <X className="h-4 w-4 text-rose-600" />
                        ) : isCurrent ? (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-blue-600 text-[10px] font-bold text-white">
                            ▶
                          </span>
                        ) : (
                          <Circle className="h-4 w-4 text-slate-300" />
                        )}
                        {stageDef.order}. {stageDef.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${isApproved
                            ? "bg-emerald-100 text-emerald-800"
                            : isRejected
                              ? "bg-rose-100 text-rose-800"
                              : isCurrent
                                ? "bg-blue-200 text-blue-900 animate-pulse"
                                : "bg-slate-100 text-slate-500"
                          }`}
                      >
                        {isApproved
                          ? "Approved"
                          : isRejected
                            ? "Rejected"
                            : isCurrent
                              ? "In Progress"
                              : "Pending"}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Owner: <span className="font-medium text-slate-700">{stageDef.ownerLabel}</span>
                    </p>
                    {approvalRow?.acted_by && (
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {isApproved ? "Approved" : "Acted"} by {approvalRow.acted_by} {approvalRow.acted_on ? `on ${approvalRow.acted_on.slice(0, 10)}` : ""}
                      </p>
                    )}
                    {approvalRow?.comments && (
                      <p className="mt-1 rounded bg-white/80 p-1.5 text-xs italic text-slate-600">
                        &quot;{approvalRow.comments}&quot;
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>

          <Section title="Timeline" icon={<Clock className="h-4 w-4" />}>
            <ol className="relative space-y-0 border-l-2 border-slate-100 pl-4">
              {timelineEvents.length === 0 ? (
                <li className="text-sm text-slate-500">No timeline events yet.</li>
              ) : (
                timelineEvents.map((t, i) => (
                  <li key={`${t.event}-${i}`} className="relative pb-4 last:pb-0">
                    <span
                      className="absolute -left-[21px] top-1.5 h-3 w-3 rounded-full border-2 border-white shadow"
                      style={{ backgroundColor: i === 0 ? ONB.primary : ONB.success }}
                    />
                    <p className="text-sm font-semibold text-slate-800">{t.event}</p>
                    <p className="text-xs text-slate-500">
                      {t.event_on} · {t.actor}
                    </p>
                    {t.notes ? (
                      <p className="mt-0.5 text-xs text-slate-500">{t.notes}</p>
                    ) : null}
                  </li>
                ))
              )}
            </ol>
          </Section>

          {canReview && (
            <Section title="Review Actions" icon={<Check className="h-4 w-4" />}>
              {!isAuthorizedForCurrentStage ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                  {currentStageId && userStageCompleted ? (
                    <>
                      <p className="font-semibold">
                        Your review is complete. Now with {getStageOwnerLabel(currentStageId)}.
                      </p>
                      <p className="mt-0.5">
                        Current stage: {getStageLabel(currentStageId)}
                      </p>
                    </>
                  ) : currentStageId ? (
                    <>
                      <p className="font-semibold">
                        Current stage: {getStageLabel(currentStageId)}
                      </p>
                      <p className="mt-0.5">
                        This step requires review from {getStageOwnerLabel(currentStageId)}. Your current role is{" "}
                        <strong>{userRole}</strong>.
                      </p>
                    </>
                  ) : (
                    <p className="font-semibold">
                      Review completed ({record?.status || "Closed"}).
                    </p>
                  )}
                </div>
              ) : (
                <>
                  {actionError && (
                    <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                      {actionError}
                    </div>
                  )}
                  <textarea
                    value={comments}
                    onChange={(e) => {
                      setComments(e.target.value);
                      if (actionError) setActionError(null);
                    }}
                    rows={3}
                    placeholder={`Comments for ${currentStageId} review (required for rejection)`}
                    className="mb-3 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-100"
                  />
                  <div className="mb-4">
                    <p className="mb-2 text-xs font-semibold text-slate-600">
                      Request changes for sections
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {steps
                        .filter((s) => s.id !== "review")
                        .map((s) => {
                          const on = changeSections.includes(s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() =>
                                setChangeSections((prev) =>
                                  on ? prev.filter((x) => x !== s.id) : [...prev, s.id],
                                )
                              }
                              className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${on
                                  ? "border-transparent text-white"
                                  : "border-slate-200 text-slate-600 hover:bg-slate-50"
                                }`}
                              style={on ? { backgroundColor: ONB.primary } : undefined}
                            >
                              {s.label}
                            </button>
                          );
                        })}
                    </div>
                  </div>
                  {currentStageId === "final" && (
                    <div className="mb-3">
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        ERP Supplier Group {supplierGroups.length > 0 ? "*" : ""}
                      </label>
                      <select
                        value={selectedSupplierGroup}
                        onChange={(e) => {
                          setSelectedSupplierGroup(e.target.value);
                          if (actionError) setActionError(null);
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
                      >
                        <option value="">Select Supplier Group</option>
                        {supplierGroups.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={
                        busy ||
                        (currentStageId === "final" &&
                          (!stages1to3Approved ||
                            (supplierGroups.length > 0 && !selectedSupplierGroup)))
                      }
                      onClick={() => void onApprove()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
                      style={{ backgroundColor: ONB.success }}
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                      {currentStageId === "procurement"
                        ? "Approve Procurement Review"
                        : currentStageId === "legal"
                          ? "Approve Legal Review"
                          : currentStageId === "finance"
                            ? "Approve Finance Verification"
                            : "Final Approval & Activate Supplier"}
                    </button>
                    {userRole === "admin" && !stages1to3Approved && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setActionError(null);
                          setOverrideOpen(true);
                        }}
                        className="rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                      >
                        Admin Override & Finalize
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy || !comments.trim() || changeSections.length === 0}
                      onClick={() => void onRequestChanges()}
                      className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-semibold text-amber-900 hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {currentStageId === "legal"
                        ? "Request Legal Clarification"
                        : currentStageId === "finance"
                          ? "Request Finance Clarification"
                          : "Request Changes / Resubmission"}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !comments.trim()}
                      onClick={() => void onReject()}
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-sm font-semibold text-rose-800 hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <X className="h-4 w-4" />
                      Reject Onboarding
                    </button>
                  </div>
                </>
              )}
            </Section>
          )}
        </div>
      </div>

      {overrideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Confirm Admin Override
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Stages 1–3 are not all approved yet. Provide mandatory remarks to bypass pending stages and activate the supplier.
            </p>
            {actionError && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">
                {actionError}
              </div>
            )}
            {supplierGroups.length > 0 && (
              <div className="mt-3">
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  ERP Supplier Group *
                </label>
                <select
                  value={selectedSupplierGroup}
                  onChange={(e) => setSelectedSupplierGroup(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                >
                  <option value="">Select Supplier Group</option>
                  {supplierGroups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <textarea
              value={overrideRemarks}
              onChange={(e) => setOverrideRemarks(e.target.value)}
              rows={3}
              placeholder="Mandatory Admin override remarks..."
              className="mt-3 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            />
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOverrideOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy || !overrideRemarks.trim()}
                onClick={() => void onAdminOverrideApprove()}
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {busy ? "Finalizing…" : "Confirm Override & Activate"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({
  title,
  children,
  icon,
}: {
  title: string;
  children: React.ReactNode;
  icon?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-5 shadow-sm">
      <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
        {icon ? (
          <span
            className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-white"
            style={{ backgroundColor: ONB.primary }}
          >
            {icon}
          </span>
        ) : null}
        {title}
      </h2>
      {children}
    </div>
  );
}
