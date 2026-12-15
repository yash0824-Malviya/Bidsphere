import { useEffect, useMemo, useRef, useState } from "react";

import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";

import toast from "react-hot-toast";

import {
  ArrowLeft,
  Briefcase,
  ClipboardList,
  Factory,
  Loader2,
  Package,
  Plus,
  StickyNote,
} from "lucide-react";

import { fetchUserDepartment } from "../../api/auth";
import { COMPANY, erpnextClient, getApiErrorMessage, withoutNetworkRetry } from "../../api/erpnext";

import {
  ensureItemsExistForNewMode,
  fetchMaterialRequestWorkflow,
  submitMaterialRequestWorkflow,
} from "../../api/materialRequestWorkflow";
<<<<<<< HEAD
=======
import { lookupDefaultWarehouse } from "../../api/sourcing";
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
import {
  MR_PROCUREMENT_TYPE_FIELD,
  MR_PROCUREMENT_CATEGORY_FIELD,
  MR_REQUEST_MODE_FIELD,
  MR_WORKFLOW_FIELD,
} from "../../types/materialRequestWorkflow";
import { defaultProcurementTypeForDepartment } from "../../config/procurementType";
import {
  procurementCategoriesForType,
  type ProcurementCategory,
} from "../../config/procurementCategory";
import {
  listProcurementCategories,
  listItemGroupsByCategory,
} from "../../api/procurementCategoryService";

import type {
  MaterialRequestMode,
  MaterialRequestPriority,
  MaterialRequestProcurementType,
} from "../../types/materialRequestWorkflow";

import MaterialRequestItemLineRow, {
  type MaterialRequestDraftLine,
} from "../../components/material-requests/MaterialRequestItemLineRow";

import PageHeader from "../../components/PageHeader";

import { ErpNextDatePicker } from "../../components/ui";

import { useAuthStore } from "../../store/authStore";

import {
  canCreateMaterialRequest,
  canDeleteEngineeringAttachment,
  canEditDepartmentAttachmentsOnMr,
} from "../../config/materialRequestPermissions";

import { todayIso } from "../../utils/format";

import { generateId } from "../../utils/id";
import {
  resolveEngineeringAttachments,
} from "../../utils/materialRequestItemFiles";

function newDraftItem(requiredBy: string): MaterialRequestDraftLine {
  return {
    id: generateId(),

    item_group: "",

    item_code: "",

    item_name: "",

    description: "",

    qty: 1,

    uom: "Nos",

    schedule_date: requiredBy,

    remarks: "",

    part_name: "",
  };
}

function resolveDepartmentValue(value?: string | null): string {
  return value?.trim() || "Production";
}

export default function MaterialRequestCreatePage() {
  const navigate = useNavigate();
  const { t } = useTranslation();

  const queryClient = useQueryClient();

  const user = useAuthStore((s) => s.user);
  // Department users must never see warehouse inventory. Stock columns (and the
  // underlying stock fetch) are only shown to non-department creators (admin).
  const showStock = user?.role !== "department";

  const [searchParams] = useSearchParams();
  const editName = searchParams.get("edit");
  const isEditMode = Boolean(editName);

  const [requestDate, setRequestDate] = useState(todayIso());

  const [requiredDate, setRequiredDate] = useState(todayIso());

  const [department, setDepartment] = useState("Production");
  const [departmentTouched, setDepartmentTouched] = useState(false);

  const [procurementType, setProcurementType] =
    useState<MaterialRequestProcurementType>("Direct");
  const [procurementTypeTouched, setProcurementTypeTouched] = useState(false);
  const [procurementCategory, setProcurementCategory] =
    useState<ProcurementCategory | "">("");
  const [procurementCategoryTouched, setProcurementCategoryTouched] =
    useState(false);
  const [requestMode, setRequestMode] = useState<MaterialRequestMode>("Existing");
  const [requestModeTouched, setRequestModeTouched] = useState(false);

  const [priority, setPriority] = useState<MaterialRequestPriority>("Medium");

  const [purpose, setPurpose] = useState("Purchase");

  const [notes, setNotes] = useState("");

  const [showErrors, setShowErrors] = useState(false);

  const [hydrated, setHydrated] = useState(false);

  // Client-side idempotency key generated on form mount.
  // Persists across retry attempts so network failures don't generate duplicate backend records.
  const idempotencyKeyRef = useRef<string>(
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : generateId(),
  );

  // Synchronous re-entrancy lock. `saveMutation.isPending` only flips after a
  // re-render, so two fast clicks (or a click + Enter) can both call
  // `.mutate()` before the button is disabled — creating duplicate Material
  // Requests in ERPNext. This ref is set with a check-and-set BEFORE any other
  // work so the second click is rejected immediately.
  const submittingRef = useRef(false);
  // Local busy flag so the buttons disable on the same click that starts the
  // mutation (React Query's isPending lags by one render).
  const [isSubmitting, setIsSubmitting] = useState(false);
  // If create succeeded but a later step failed, reuse this draft on retry
  // instead of inserting a second Material Request.
  const createdDraftNameRef = useRef<string | null>(null);

  const [items, setItems] = useState<MaterialRequestDraftLine[]>([
    newDraftItem(todayIso()),
  ]);

  // Edit mode — load the existing draft and prefill the form once.
  const editQuery = useQuery({
    queryKey: ["material-request-workflow", editName],
    queryFn: () => fetchMaterialRequestWorkflow(editName as string),
    enabled: isEditMode,
  });

  // One-time hydration of the form from the loaded draft. This is a legitimate
  // "sync local form state from fetched server data on first load" effect; the
  // `hydrated` guard limits it to a single extra render.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const doc = editQuery.data;
    if (!doc || hydrated) return;

    if ((doc.docstatus ?? 0) !== 0) {
      toast.error("Only draft Material Requests can be edited.");
      navigate(`/material-requests/${encodeURIComponent(doc.name)}`, {
        replace: true,
      });
      return;
    }

    setRequestDate(doc.transaction_date || todayIso());
    setRequiredDate(doc.schedule_date || todayIso());
    if (doc.custom_department) {
      setDepartment(doc.custom_department);
      setDepartmentTouched(true);
    }
    if (doc[MR_PROCUREMENT_TYPE_FIELD]) {
      setProcurementType(
        doc[MR_PROCUREMENT_TYPE_FIELD] === "Indirect" ? "Indirect" : "Direct",
      );
      setProcurementTypeTouched(true);
    }
    if (doc[MR_PROCUREMENT_CATEGORY_FIELD]) {
      setProcurementCategory(doc[MR_PROCUREMENT_CATEGORY_FIELD] as ProcurementCategory);
      setProcurementCategoryTouched(true);
    }
    if (doc[MR_REQUEST_MODE_FIELD]) {
      setRequestMode(
        doc[MR_REQUEST_MODE_FIELD] === "New" ? "New" : "Existing",
      );
      setRequestModeTouched(true);
    } else {
      // Legacy draft without mode → Existing
      setRequestMode("Existing");
      setRequestModeTouched(true);
    }
    if (doc.custom_priority) setPriority(doc.custom_priority);
    setPurpose(doc.custom_purpose || "Purchase");
    // `remarks` carries the free-text notes when they differ from the intent
    // stored in `custom_purpose`; otherwise there are no separate notes.
    setNotes(
      doc.remarks && doc.remarks !== doc.custom_purpose ? doc.remarks : "",
    );

    const lines: MaterialRequestDraftLine[] = (doc.items ?? []).map((it) => ({
      id: generateId(),
      item_group: (it as { item_group?: string }).item_group ?? "",
      item_code: it.item_code ?? "",
      item_name: it.item_name ?? "",
      description: it.description ?? "",
      qty: Number(it.qty) || 1,
      uom: it.uom || "Nos",
      schedule_date:
        it.schedule_date || doc.schedule_date || todayIso(),
      remarks: "",
      warehouse: it.warehouse || undefined,
      is_stock_item: (it as { is_stock_item?: 0 | 1 }).is_stock_item,
      part_name: it.custom_part_name ?? "",
      attachments: resolveEngineeringAttachments(it),
      drawing_2d_url: it.custom_2d_drawing || undefined,
      pendingAttachments: [],
      attachmentsDirty: false,
    }));
    setItems(
      lines.length > 0
        ? lines
        : [newDraftItem(doc.schedule_date || todayIso())],
    );
    setHydrated(true);
  }, [editQuery.data, hydrated, navigate]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const userDepartmentQuery = useQuery({
    queryKey: ["user-department", user?.name],
    queryFn: () => fetchUserDepartment(user!.name),
    enabled: !!user?.name,
    staleTime: 5 * 60_000,
  });

  const fallbackDepartment = resolveDepartmentValue(
    userDepartmentQuery.data ?? user?.department,
  );
  const resolvedDepartment = resolveDepartmentValue(
    departmentTouched ? department : fallbackDepartment,
  );

  // Procurement type defaults from the department (Production → Direct, support
  // departments → Indirect) until the user explicitly overrides it.
  const resolvedProcurementType: MaterialRequestProcurementType =
    procurementTypeTouched
      ? procurementType
      : defaultProcurementTypeForDepartment(resolvedDepartment);

  const resolvedRequestMode: MaterialRequestMode = requestModeTouched
    ? requestMode
    : "Existing";

  const categoriesQuery = useQuery({
    queryKey: ["procurement-categories"],
    queryFn: listProcurementCategories,
    staleTime: 60_000,
  });

  const dynamicCategories = categoriesQuery.data ?? [];
  const categoryOptions = useMemo(() => {
    if (dynamicCategories.length > 0) {
      const active = dynamicCategories.filter((c) => c.status !== "Inactive");
      const forType = active.filter((c) => {
        if (!c.procurement_type || c.procurement_type === "Both") return true;
        return c.procurement_type === resolvedProcurementType;
      });
      if (forType.length > 0) {
        return forType.map((c) => c.category_name as ProcurementCategory);
      }
      return active.map((c) => c.category_name as ProcurementCategory);
    }
    return procurementCategoriesForType(resolvedProcurementType);
  }, [dynamicCategories, resolvedProcurementType]);

  async function handleCategoryChange(newCat: ProcurementCategory | "") {
    setProcurementCategoryTouched(true);
    setProcurementCategory(newCat);

    if (!newCat) {
      setItems((prev) =>
        prev.map((line) => ({
          ...line,
          item_group: "",
          item_code: "",
          item_name: "",
          description: "",
          uom: "Nos",
        })),
      );
      return;
    }

    try {
      const validGroups = await listItemGroupsByCategory(newCat);
      const validGroupNames = new Set(
        validGroups
          .map((g) => g.name.toLowerCase())
          .concat(validGroups.map((g) => (g.item_group_name || "").toLowerCase())),
      );

      setItems((prev) =>
        prev.map((line) => {
          if (!line.item_group) return line;
          const isStillValid = validGroupNames.has(line.item_group.toLowerCase());
          if (!isStillValid) {
            return {
              ...line,
              item_group: "",
              item_code: "",
              item_name: "",
              description: "",
              uom: "Nos",
            };
          }
          return line;
        }),
      );
    } catch {
      // keep existing lines if lookup fails
    }
  }

  const resolvedProcurementCategory: ProcurementCategory | "" =
    procurementCategoryTouched
      ? procurementCategory
      : categoryOptions.length === 1
        ? categoryOptions[0]
        : procurementCategory;

  const usedItemCodes = useMemo(() => {
    const set = new Set<string>();

    for (const line of items) {
      if (line.item_code) set.add(line.item_code);
    }

    return set;
  }, [items]);

  async function handleSubmit(submit: boolean) {
    if (submittingRef.current || isSubmitting) {
      if (import.meta.env.DEV) {
        console.warn("[MR Create] blocked duplicate submit", {
          submit,
          submittingRef: submittingRef.current,
          isSubmitting,
        });
      }
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setShowErrors(true);

    try {
      // A. Validate the form
      const validItems = items.filter((it) => it.item_code || it.qty > 0);
      if (!validItems.length) {
        throw new Error("Add at least one material item.");
      }

      for (const item of validItems) {
        if (!item.item_code) {
          throw new Error("Please select a material for every row.");
        }

        if (!Number.isFinite(Number(item.qty)) || Number(item.qty) <= 0) {
          throw new Error(
            `Invalid quantity for ${item.item_name || item.item_code}.`,
          );
        }

        if (!item.uom) {
          throw new Error(
            `UOM is required for ${item.item_name || item.item_code}.`,
          );
        }
      }

      // B. Get today's date
      const today = new Date().toISOString().slice(0, 10);
<<<<<<< HEAD
      const requesterName =
        user?.full_name?.trim() ||
        user?.email?.trim() ||
        user?.name?.trim() ||
        "Department User";

      // The server proxy supplies token auth; attach client idempotency key to prevent double-creation.
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKeyRef.current,
=======

      // The server proxy supplies token auth; do not couple submission to Desk's CSRF cookie.
      const headers = {
        "Content-Type": "application/json",
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      };

      const existingDraft = editName || createdDraftNameRef.current;
      let mrName = existingDraft;

      // New mode item master stub check
      if (resolvedRequestMode === "New") {
        try {
          await ensureItemsExistForNewMode(
            validItems.map((line) => ({
              item_code: line.item_code,
              item_name: line.item_name,
              description: line.description,
              item_group: line.item_group,
              qty: line.qty,
              uom: line.uom || "Nos",
            })),
            resolvedProcurementType,
          );
        } catch (stubErr) {
          console.warn("[MR] ensureItemsExistForNewMode notice:", stubErr);
        }
      }

<<<<<<< HEAD
=======
      // Resolve company warehouse for items to ensure stock items pass ERPNext validation
      const resolvedCompany = (COMPANY || "Netlink").trim();
      const defaultCompanyWarehouse = await lookupDefaultWarehouse(resolvedCompany);

      const itemsWithWarehouse = validItems.map((item, index) => {
        const itemWh = (item.warehouse?.trim() || defaultCompanyWarehouse).trim();
        const isStock =
          item.is_stock_item === 1 ||
          (item.is_stock_item === undefined && resolvedProcurementType === "Direct");
        if (submit && isStock && !itemWh) {
          throw new Error(
            `Row #${index + 1}: Warehouse is mandatory for stock Item ${item.item_code} (${item.item_name || item.item_code}). No warehouse is configured for company "${resolvedCompany}". Please configure a warehouse in ERPNext before submitting.`,
          );
        }
        return {
          ...item,
          warehouse: itemWh || undefined,
        };
      });

>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
      // Handle Save Draft (docstatus = 0)
      if (!submit) {
        const draftPayload = {
          doctype: "Material Request",
          material_request_type: "Material Issue",
          company: COMPANY,
          transaction_date: today,
          schedule_date:
            (validItems[0] as any)?.required_by ||
            validItems[0]?.schedule_date ||
            today,
          custom_department: resolvedDepartment,
<<<<<<< HEAD
          custom_requested_by: requesterName,
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          custom_priority: priority,
          custom_purpose: purpose,
          remarks: notes.trim() || purpose,
          docstatus: 0,
          [MR_WORKFLOW_FIELD]: "Draft",
<<<<<<< HEAD
          items: validItems.map((item, index) => ({
=======
          items: itemsWithWarehouse.map((item, index) => ({
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
            doctype: "Material Request Item",
            idx: index + 1,
            item_code: item.item_code,
            item_name: item.item_name || item.item_code,
            description:
              (item as any).reason ||
              item.description ||
              item.remarks ||
              item.item_name ||
              item.item_code,
            qty: Number(item.qty),
            uom: item.uom,
            stock_uom: item.uom,
            conversion_factor: 1,
            schedule_date:
              (item as any).required_by || item.schedule_date || today,
<<<<<<< HEAD
            warehouse: (item as any).warehouse || undefined,
=======
            warehouse: item.warehouse || undefined,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          })),
        };

        if (!mrName) {
          console.log("[MR] Creating Draft Material Request:", draftPayload);
          const createResponse = await erpnextClient.post(
            "/api/resource/Material Request",
            draftPayload,
            withoutNetworkRetry({ headers }),
          );
          const created =
            createResponse?.data?.data ||
            createResponse?.data ||
            createResponse;
          mrName = created?.name;
          if (!mrName) {
            console.error("[MR] Create response:", createResponse);
            throw new Error(
              "Material Request draft was not created. ERPNext returned no document name.",
            );
          }
          console.log("[MR] Draft created:", mrName);
          createdDraftNameRef.current = mrName;
        } else {
          const current = await fetchMaterialRequestWorkflow(mrName, { fresh: true, skipItemAttachmentHydration: true });
          if (current.docstatus !== 0 || current.custom_bidsphere_status && current.custom_bidsphere_status !== "Draft") {
            throw new Error(`Material Request ${mrName} is no longer a draft. Refresh the request before editing.`);
          }
          console.log("[MR] Updating Draft Material Request:", mrName, draftPayload);
          await erpnextClient.put(
            `/api/resource/Material Request/${encodeURIComponent(mrName)}`,
            { ...draftPayload, modified: current.modified },
            withoutNetworkRetry({ headers }),
          );
        }

        queryClient.invalidateQueries({
          queryKey: ["material-requests-workflow"],
        });
        toast.success(
          isEditMode
            ? `Material Request ${mrName} updated`
            : `Draft saved: ${mrName}`,
        );
        return;
      }

      // D. Create or update the Material Request as DRAFT for submission
      const payload = {
        doctype: "Material Request",
        material_request_type: "Material Issue",
        company: COMPANY,
        transaction_date: today,
        schedule_date:
          (validItems[0] as any)?.required_by ||
          validItems[0]?.schedule_date ||
          today,
        custom_department: resolvedDepartment,
<<<<<<< HEAD
        custom_requested_by: requesterName,
=======
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
        custom_priority: priority,
        custom_purpose: purpose,
        remarks: notes.trim() || purpose,

<<<<<<< HEAD
        items: validItems.map((item, index) => ({
=======
        items: itemsWithWarehouse.map((item, index) => ({
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          doctype: "Material Request Item",
          idx: index + 1,
          item_code: item.item_code,
          item_name: item.item_name || item.item_code,
          description:
            (item as any).reason ||
            item.description ||
            item.remarks ||
            item.item_name ||
            item.item_code,
          qty: Number(item.qty),
          uom: item.uom,
          stock_uom: item.uom,
          conversion_factor: 1,
          schedule_date:
            (item as any).required_by || item.schedule_date || today,
<<<<<<< HEAD
          warehouse: (item as any).warehouse || undefined,
=======
          warehouse: item.warehouse || undefined,
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
        })),
      };

      if (!mrName) {
        console.log("[MR] Creating Material Request:", payload);

        const createResponse = await erpnextClient.post(
          "/api/resource/Material Request",
          payload,
          withoutNetworkRetry({ headers }),
        );

        const created =
          createResponse?.data?.data ||
          createResponse?.data ||
          createResponse;

        mrName = created?.name;

        if (!mrName) {
          console.error("[MR] Create response:", createResponse);
          throw new Error(
            "Material Request was not created. ERPNext returned no document name.",
          );
        }

        console.log("[MR] Draft created:", mrName);
        createdDraftNameRef.current = mrName;
      } else {
        const current = await fetchMaterialRequestWorkflow(mrName, { fresh: true, skipItemAttachmentHydration: true });
        // A previous attempt may have committed before its response was lost.
        // Never rewrite submitted items or reset the existing business state.
        if (current.docstatus === 0) {
          await erpnextClient.put(
            `/api/resource/Material Request/${encodeURIComponent(mrName)}`,
            { ...payload, modified: current.modified },
            withoutNetworkRetry({ headers }),
          );
        }
      }

      // Same transition as the detail page: full ERP document, business status,
      // fresh read-back verification. Never retry a failure with another write.
      const verified = await submitMaterialRequestWorkflow(mrName, {
        email: user?.email,
        name: user?.name,
        full_name: user?.full_name,
      });
      queryClient.setQueryData(["material-request-workflow", mrName], verified);

      // 7. COMMENT SHOULD NOT BREAK SUBMISSION
      try {
        await erpnextClient.post(
          "/api/resource/Comment",
          {
            doctype: "Comment",
            comment_type: "Comment",
            reference_doctype: "Material Request",
            reference_name: mrName,
            content: `Department item request submitted | Priority: ${priority} | Notes: ${notes || "None"}`,
          },
          {
            headers,
          },
        );
      } catch (commentError) {
        console.warn("[MR] Comment failed:", commentError);
      }

      // 8. EMAIL MUST NOT BREAK SUBMISSION
      try {
        // Optional warehouse notification
      } catch (emailError) {
        console.warn("[MR] Warehouse email failed:", emailError);
      }

      // Invalidate queries
      queryClient.invalidateQueries({
        queryKey: ["material-requests-workflow"],
      });
      queryClient.invalidateQueries({
        queryKey: ["mr-warehouse-queue"],
      });
      queryClient.invalidateQueries({
        queryKey: ["mr-dashboard-counts"],
      });
      queryClient.invalidateQueries({
        queryKey: ["mr-dashboard-recent"],
      });
      queryClient.invalidateQueries({
        queryKey: ["mr-dashboard-rows"],
      });
      queryClient.invalidateQueries({ queryKey: ["warehouse"] });

      toast.success(`Material Request ${mrName} submitted to Warehouse.`);
      navigate("/dashboard");
    } catch (err: any) {
      const message = getApiErrorMessage(err);

      console.error("[MR] Material Request failed:", {
        message,
        status: err?.response?.status,
        data: err?.response?.data,
      });

      toast.error(`Material Request failed: ${message}`);
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  function updateItem(id: string, patch: Partial<MaterialRequestDraftLine>) {
    setItems((prev) =>
      prev.map((line) => (line.id === id ? { ...line, ...patch } : line)),
    );
  }

  // Switching Request Type / Mode reloads the item-entry UI, so clear lines.
  function handleProcurementTypeChange(next: MaterialRequestProcurementType) {
    setProcurementTypeTouched(true);
    setProcurementType(next);
    setProcurementCategory("");
    setProcurementCategoryTouched(false);
    setItems([newDraftItem(requiredDate)]);
  }

  function handleRequestModeChange(next: MaterialRequestMode) {
    setRequestModeTouched(true);
    setRequestMode(next);
    setItems([newDraftItem(requiredDate)]);
  }

  function handleSave(submit: boolean) {
    void handleSubmit(submit);
  }

  const busy = isSubmitting;

  const purposeError = showErrors && !purpose;

  const shouldScrollLineItems = items.length > 6;

  if (!canCreateMaterialRequest(user?.role)) {
    return <Navigate to="/dashboard" replace />;
  }

  if (isEditMode && editQuery.isLoading && !hydrated) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-8 w-8 animate-spin text-neutral-400" />
      </div>
    );
  }

  if (isEditMode && editQuery.isError) {
    return (
      <div className="py-16 text-center text-neutral-500">
        Material Request not found.
        <Link
          to="/material-requests/list"
          className="mt-2 block text-primary-600"
        >
          Back to Material Requests
        </Link>
      </div>
    );
  }

  const backTo =
    isEditMode && editName
      ? `/material-requests/${encodeURIComponent(editName)}`
      : "/dashboard";

  return (
    <div>
      <Link
        to={backTo}

        className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600 no-underline"
      >
        <ArrowLeft className="h-4 w-4" /> Back
      </Link>

      <PageHeader
        title={isEditMode ? "Edit Material Request" : "New Material Request"}

        description={
          isEditMode
            ? "Update this draft Material Request before submitting it for warehouse review."
            : "Request materials for warehouse review. The warehouse team will assign the issuing location."
        }
      />

      <div className="space-y-4">
        <section className="card p-5">
          <div className="mb-4 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <ClipboardList className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Request Details
              </h3>
              <p className="text-xs text-neutral-500">
                Tell the warehouse what you need and when it&apos;s required on
                the production floor.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Request Date" required>
              <ErpNextDatePicker
                value={requestDate}

                onChange={setRequestDate}

                disabled={busy}
              />
            </Field>

            <Field label="Required Date" required>
              <ErpNextDatePicker
                value={requiredDate}

                onChange={setRequiredDate}

                disabled={busy}
              />
            </Field>

            <Field label="Requested By">
              <input
                readOnly

                value={user?.full_name ?? user?.email ?? "—"}

                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600"
              />
            </Field>

            {/* Production portal: department is implied — keep value for save, hide UI. */}
            {user?.role !== "department" ? (
              <Field label="Department" required>
                <input
                  value={departmentTouched ? department : fallbackDepartment}
                  onChange={(e) => {
                    setDepartmentTouched(true);
                    setDepartment(e.target.value);
                  }}
                  onBlur={() => {
                    if (!department.trim()) {
                      setDepartment("");
                      setDepartmentTouched(false);
                    }
                  }}
                  disabled={busy}
                  className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
                />
              </Field>
            ) : null}

            <Field label={t("procurementType.label")} required>
              <ProcurementTypePicker
                value={resolvedProcurementType}
                onChange={handleProcurementTypeChange}
                disabled={busy}
                t={t}
              />
              <p className="mt-1 text-[11px] text-neutral-500">
                {t("procurementType.helpWarehouse")}
              </p>
            </Field>

            <Field label="Procurement Category" required>
              <select
                value={resolvedProcurementCategory}
                onChange={(e) =>
                  handleCategoryChange(e.target.value as ProcurementCategory)
                }
                disabled={busy}
                className="w-full rounded-lg border border-neutral-200 px-3 py-2 text-sm"
              >
                <option value="">Select category…</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[11px] text-neutral-500">
                Items and suppliers are filtered automatically from this category.
              </p>
            </Field>

            <Field label={t("requestMode.label")} required>
              <RequestModePicker
                value={resolvedRequestMode}
                onChange={handleRequestModeChange}
                disabled={busy}
                t={t}
              />
              <p className="mt-1 text-[11px] text-neutral-500">
                {resolvedRequestMode === "Existing"
                  ? t("requestMode.helpExisting")
                  : t("requestMode.helpNew")}
              </p>
            </Field>

            <Field label="Priority" required>
              <PriorityPicker
                value={priority}
                onChange={setPriority}
                disabled={busy}
              />
            </Field>

            <Field label="Status">
              <input
                readOnly

                value="Draft"

                className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600"
              />
            </Field>

            <Field label="Purpose" required>
              <select
                value={purpose}

                onChange={(e) => setPurpose(e.target.value)}

                disabled={busy}

                aria-invalid={purposeError}

                className={`w-full rounded-lg border px-3 py-2 text-sm ${purposeError ? "border-danger-400" : "border-neutral-200"
                  }`}
              >
                {(
                  [
                    "Purchase",
                    "Material Transfer",
                    "Material Issue",
                    "Manufacture",
                    "Subcontracting",
                    "Customer Provided",
                  ] as const
                ).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        </section>

        <section className="card">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-200 px-5 py-3">
            <div className="flex items-start gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
                <Package className="h-4 w-4" />
              </span>

              <div>
                <h3 className="text-sm font-bold text-neutral-900">
                  Items Required
                </h3>

                <p className="text-xs text-neutral-500">
                  {showStock
                    ? "Pick an item group, then the item — Description, UOM and stock are filled automatically. Optional Part Name and Attachments stay on each line."
                    : "Pick an item group, then the item — Description and UOM are filled automatically. Optional Part Name and Attachments stay on each line."}
                </p>
              </div>
            </div>

            <button
              type="button"

              onClick={() =>
                setItems((prev) => [...prev, newDraftItem(requiredDate)])
              }

              disabled={busy}

              className="inline-flex items-center gap-1 self-start rounded-lg border border-primary-200 bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-100 disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" /> Add Line
            </button>
          </div>

          <div
            className={
              shouldScrollLineItems
                ? "max-h-[392px] overflow-x-auto overflow-y-auto"
                : "overflow-x-auto overflow-y-visible"
            }
          >
            <table
              className={`${showStock ? "min-w-[2030px]" : "min-w-[1690px]"} w-full table-fixed text-sm`}
            >
              <colgroup>
                <col style={{ width: 40 }} />
                <col style={{ width: 260 }} />
                <col style={{ width: 320 }} />
                <col style={{ width: 340 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 90 }} />
                <col style={{ width: 180 }} />
                <col style={{ width: 160 }} />
                <col style={{ width: 160 }} />
                {showStock && (
                  <>
                    <col style={{ width: 110 }} />
                    <col style={{ width: 110 }} />
                    <col style={{ width: 120 }} />
                  </>
                )}
                <col style={{ width: 50 }} />
              </colgroup>

              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50/90 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-2 py-3 text-center`}
                  >
                    #
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                  >
                    Item Group <span className="text-danger-500">*</span>
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                  >
                    Item <span className="text-danger-500">*</span>
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                  >
                    Description
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3 text-center`}
                  >
                    UOM
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                  >
                    Qty <span className="text-danger-500">*</span>
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                  >
                    Part Name{" "}
                    <span className="font-normal normal-case text-neutral-400">
                      (Optional)
                    </span>
                  </th>

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} min-w-[240px] px-3 py-3`}
                  >
                    Attachments
                  </th>

                  {showStock && (
                    <>
                      <th
                        className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3 text-right`}
                      >
                        Current Stock
                      </th>

                      <th
                        className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3 text-right`}
                      >
                        Available Stock
                      </th>

                      <th
                        className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-3 py-3`}
                      >
                        Stock Status
                      </th>
                    </>
                  )}

                  <th
                    className={`${shouldScrollLineItems ? "sticky top-0 z-10 bg-neutral-50/95 backdrop-blur" : ""} px-2 py-3`}
                  />
                </tr>
              </thead>

              <tbody className="bg-white">
                {items.map((item, idx) => (
                  <MaterialRequestItemLineRow
                    key={item.id}

                    row={item}

                    rowNumber={idx + 1}

                    showErrors={showErrors}

                    showStock={showStock}

                    procurementType={resolvedProcurementType}

                    procurementCategory={resolvedProcurementCategory}

                    requestMode={resolvedRequestMode}

                    canRemove={items.length > 1}

                    usedItemCodes={
                      new Set(
                        [...usedItemCodes].filter((c) => c !== item.item_code),
                      )
                    }

                    attachmentsReadOnly={
                      !canEditDepartmentAttachmentsOnMr(user?.role, {
                        documentSubmitted: false,
                      })
                    }

                    canDeleteAttachment={(att) =>
                      canDeleteEngineeringAttachment(user?.role, att, {
                        documentSubmitted: false,
                      })
                    }

                    onChange={(patch) => updateItem(item.id, patch)}

                    onRemove={() =>
                      setItems((prev) => prev.filter((x) => x.id !== item.id))
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="card p-5">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <StickyNote className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-bold text-neutral-900">
                Additional Notes
              </h3>
              <p className="text-xs text-neutral-500">
                Optional — special instructions, urgency context, or acceptable
                alternatives for the warehouse team.
              </p>
            </div>
          </div>

          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={busy}
            rows={3}
            placeholder="e.g. Needed for the Line 2 engine assembly run; equivalent grade acceptable if exact item is out of stock."
            className="w-full resize-y rounded-lg border border-neutral-200 px-3 py-2 text-sm focus:border-primary-400 focus:outline-none disabled:opacity-50"
          />
        </section>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"

            disabled={busy}

            onClick={() => handleSave(false)}

            style={{ pointerEvents: busy ? "none" : "auto" }}

            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-4 py-2.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {isEditMode ? "Save Changes" : "Save Draft"}
          </button>

          <button
            type="button"

            disabled={busy}

            onClick={() => handleSave(true)}

            style={{ pointerEvents: busy ? "none" : "auto" }}

            className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Submitting Material Request...
              </>
            ) : isEditMode ? (
              "Save & Submit Material Request"
            ) : (
              "Submit Material Request"
            )}
          </button>

          <span className="text-xs text-neutral-400">
            <span className="text-red-500">*</span> Required fields
          </span>
        </div>
      </div>
    </div>
  );
}

const PRIORITY_META: Record<
  MaterialRequestPriority,
  { active: string; idle: string }
> = {
  Low: {
    active: "border-emerald-500 bg-emerald-50 text-emerald-700",
    idle: "border-neutral-200 bg-white text-neutral-500 hover:border-emerald-200",
  },
  Medium: {
    active: "border-amber-500 bg-amber-50 text-amber-700",
    idle: "border-neutral-200 bg-white text-neutral-500 hover:border-amber-200",
  },
  High: {
    active: "border-orange-500 bg-orange-50 text-orange-700",
    idle: "border-neutral-200 bg-white text-neutral-500 hover:border-orange-200",
  },
  Urgent: {
    active: "border-red-500 bg-red-50 text-red-700",
    idle: "border-neutral-200 bg-white text-neutral-500 hover:border-red-200",
  },
};

function ProcurementTypePicker({
  value,
  onChange,
  disabled,
  t,
}: {
  value: MaterialRequestProcurementType;
  onChange: (next: MaterialRequestProcurementType) => void;
  disabled?: boolean;
  t: (key: string) => string;
}) {
  const options: Array<{
    key: MaterialRequestProcurementType;
    label: string;
    Icon: typeof Factory;
    active: string;
  }> = [
      {
        key: "Direct",
        label: t("procurementType.direct"),
        Icon: Factory,
        active: "border-blue-500 bg-blue-50 text-blue-700",
      },
      {
        key: "Indirect",
        label: t("procurementType.indirect"),
        Icon: Briefcase,
        active: "border-orange-500 bg-orange-50 text-orange-700",
      },
    ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((opt) => {
        const active = value === opt.key;
        const { Icon } = opt;
        return (
          <button
            key={opt.key}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active
              ? opt.active
              : "border-neutral-200 bg-white text-neutral-500 hover:border-neutral-300"
              }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function RequestModePicker({
  value,
  onChange,
  disabled,
  t,
}: {
  value: MaterialRequestMode;
  onChange: (next: MaterialRequestMode) => void;
  disabled?: boolean;
  t: (key: string) => string;
}) {
  const options: Array<{
    key: MaterialRequestMode;
    label: string;
    active: string;
  }> = [
      {
        key: "Existing",
        label: t("requestMode.existing"),
        active: "border-emerald-500 bg-emerald-50 text-emerald-700",
      },
      {
        key: "New",
        label: t("requestMode.new"),
        active: "border-amber-500 bg-amber-50 text-amber-700",
      },
    ];
  return (
    <div className="grid grid-cols-2 gap-2">
      {options.map((opt) => {
        const active = value === opt.key;
        return (
          <button
            key={opt.key}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active
              ? opt.active
              : "border-neutral-200 bg-white text-neutral-500 hover:border-neutral-300"
              }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function PriorityPicker({
  value,
  onChange,
  disabled,
}: {
  value: MaterialRequestPriority;
  onChange: (next: MaterialRequestPriority) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {(["Low", "Medium", "High", "Urgent"] as const).map((p) => {
        const meta = PRIORITY_META[p];
        const active = value === p;
        return (
          <button
            key={p}
            type="button"
            disabled={disabled}
            aria-pressed={active}
            onClick={() => onChange(p)}
            className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${active ? meta.active : meta.idle
              }`}
          >
            {p}
          </button>
        );
      })}
    </div>
  );
}

function Field({
  label,

  required,

  children,
}: {
  label: string;

  required?: boolean;

  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-neutral-600">
        {label}

        {required && <span className="text-red-500"> *</span>}
      </label>

      {children}
    </div>
  );
}
