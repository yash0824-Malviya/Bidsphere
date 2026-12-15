import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  ArrowRight,
  Boxes,
  Briefcase,
  Building2,
  Check,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Factory,
  Layers,
  LayoutTemplate,
  Loader2,
  Lock,
  Package,
  PenLine,
  Plus,
  Search,
  Send,
  Users,
  Wallet,
  Warehouse,
  X,
} from "lucide-react";

import { apiGet, ENV_DEFAULTS } from "../../api/erpnext";
import { queryClient } from "../../queryClient";
import { createRFQ, getItemGroups, updateRFQ } from "../../api/sourcing";
import { persistRfqTargetPricing } from "../../api/rfqTargetPricingPersist";
import type { RfqContractRequired } from "../../api/rfqContractRequirement";
import RfqContractRequirementField from "../../components/sourcing/RfqContractRequirementField";
import {
  ActiveRfqExistsError,
  buildRFQPrefillFromMaterialRequest,
  createRFQFromMaterialRequest,
} from "../../api/createRFQFromMaterialRequest";
import {
  ensureItemsExistForNewMode,
  fetchMaterialRequestWorkflow,
} from "../../api/materialRequestWorkflow";
import { findActiveRfqForMaterialRequest } from "../../api/mrRfqAction";
import { getRFQTemplates, getRFQTemplate, createRFQTemplate } from "../../api/rfqTemplates";
import { incrementLocalTemplateUsage } from "../../api/rfqTemplateStorage";
import {
  buildManualCreationMeta,
  buildMetaFromTemplate,
  formatRequiredDocumentsList,
  stashRFQCreationMeta,
} from "../../api/rfqCreationMeta";
import type { RFQTemplate, RFQTemplateCategory } from "../../types/erpnext";
import {
  DEFAULT_REQUIRED_DOCUMENTS,
  DEFAULT_WORKFLOW_RULES,
} from "../../types/erpnext";
import PageHeader from "../../components/PageHeader";
import RFQItemLineRow, {
  type RFQItemLine,
} from "../../components/RFQItemLineRow";
import StatusBadge from "../../components/StatusBadge";
import { ErpNextDatePicker } from "../../components/ui";
import { useDebounce } from "../../hooks/useDebounce";
import { formatRfqOwnerLabel } from "../../config/roles";
import {
  procurementCategoriesForType,
  procurementCategoryBelongsToType,
  procurementTypeForCategory,
} from "../../config/procurementCategory";
import { useAuthStore } from "../../store/authStore";
import type { Supplier } from "../../types/erpnext";
import {
  type MaterialRequestMode,
  type MaterialRequestProcurementType,
} from "../../types/materialRequestWorkflow";
import {
  canBypassSupplierCategoryFilter,
  fetchRecommendedSuppliers,
  type RecommendedSupplier,
} from "../../api/recommendSuppliers";
import { partitionRecommendedSuppliers } from "../../utils/rfqSupplierRecommendation";
import { isInheritedMrRfqLine } from "../../utils/rfqItemEditRules";
import { hasItemMasterUom } from "../../utils/itemMasterUom";
import { isoDateOffset, todayIso, formatCurrency } from "../../utils/format";
import { assertERPNextDate } from "../../utils/erpNextDate";
import { generateId } from "../../utils/id";
import { pickEngineeringDocs } from "../../utils/materialRequestItemFiles";

type ItemRow = RFQItemLine;

interface SupplierWithMeta extends Supplier {
  po_count?: number;
  ai_match_pct?: number;
  score?: number;
  preferred?: boolean;
  tier?: "recommended" | "other";
  procurement_type?: "Direct" | "Indirect" | "Both";
  rating?: number;
  on_time_delivery_pct?: number;
  has_price_history?: boolean;
  recommendation_score?: number;
  recommendation_reason?: string;
  is_best_match?: boolean;
}

function mapRecommendedToSupplier(row: RecommendedSupplier): SupplierWithMeta {
  return {
    name: row.name,
    supplier_name: row.supplier_name,
    supplier_group: row.supplier_group,
    country: row.country,
    email_id: row.email_id,
    po_count: row.past_po_count,
    ai_match_pct: row.ai_match_pct,
    score: row.score,
    preferred: row.preferred,
    tier: row.tier,
    procurement_type: row.procurement_type ?? "Both",
    rating: row.rating,
    on_time_delivery_pct: row.on_time_delivery_pct,
    has_price_history: row.has_price_history,
  };
}

function aiMatchStars(pct: number): string {
  const stars = Math.max(1, Math.min(5, Math.round(pct / 20)));
  return "★".repeat(stars) + "☆".repeat(5 - stars);
}

const STEPS = [
  { id: 1, label: "RFQ Details" },
  { id: 2, label: "Add Items" },
  { id: 3, label: "Select Suppliers" },
  { id: 4, label: "Review & Submit" },
] as const;

type WizardStep = 1 | 2 | 3 | 4;

/** Read-only Material Request context captured when creating from an MR. */
interface MrContext {
  material_request: string;
  department: string;
  company: string;
  priority: string;
  procurement_owner: string;
  warehouse_remarks: string;
}

const newItemRow = (requiredBy?: string): ItemRow => ({
  id: generateId(),
  item_group: "",
  item_code: "",
  item_name: "",
  description: "",
  qty: 1,
  uom: "Nos",
  target_price: null,
  show_to_supplier: false,
  required_by: requiredBy ?? "",
});

function buildTemplateTermsBlock(template: RFQTemplate): string {
  const lines: string[] = [];
  if (template.description?.trim()) lines.push(template.description.trim());
  if (template.rfq_type) lines.push(`RFQ Type: ${template.rfq_type}`);
  const docs = formatRequiredDocumentsList(template.required_documents);
  if (docs) lines.push(`Required Documents: ${docs}`);
  return lines.join("\n\n");
}

type CreationMode = "scratch" | "template" | null;

export default function NewRFQPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const user = useAuthStore((s) => s.user);

  const [step, setStep] = useState<WizardStep>(1);
  const [submitting, setSubmitting] = useState(false);

  // ── Creation mode (template vs scratch) ──────────────────────────────
  const [creationMode, setCreationMode] = useState<CreationMode>(null);
  const [appliedTemplate, setAppliedTemplate] = useState<RFQTemplate | null>(null);
  const [applyingTemplate, setApplyingTemplate] = useState(false);
  const autoAppliedRef = useRef(false);
  const mrAppliedRef = useRef(false);

  const mrParam = searchParams.get("mr");
  const ecrParam = searchParams.get("ecr");
  const [title, setTitle] = useState("");
  const [validTill, setValidTill] = useState(isoDateOffset(7));
  // Supplier-facing Terms & Conditions (goes into message_for_supplier).
  const [supplierTerms, setSupplierTerms] = useState("");
  const [requireCostBreakdown, setRequireCostBreakdown] = useState(false);
  const [contractRequired, setContractRequired] = useState<RfqContractRequired | "">("");
  // Internal procurement notes — never sent to suppliers.
  const [internalNotes, setInternalNotes] = useState("");
  // Optional ECR Reference document.
  const [ecrReference, setEcrReference] = useState(ecrParam || "");
  // Read-only Material Request context (only when created from an MR).
  const [mrContext, setMrContext] = useState<MrContext | null>(null);
  const [procurementType, setProcurementType] =
    useState<MaterialRequestProcurementType>("Direct");
  const [procurementCategory, setProcurementCategory] = useState("");
  const [requestMode, setRequestMode] = useState<MaterialRequestMode>("Existing");
  const [showAllSuppliers, setShowAllSuppliers] = useState(false);

  const isFromMaterialRequest = Boolean(mrContext || mrParam);
  const isDirectRfq = !isFromMaterialRequest;
  const directProcurementReady =
    !!procurementType &&
    !!procurementCategory.trim() &&
    !!requestMode;
  const canShowAllSuppliers = canBypassSupplierCategoryFilter(user?.role);

  // Step 2
  const [items, setItems] = useState<ItemRow[]>([newItemRow()]);
  const [showItemErrors, setShowItemErrors] = useState(false);

  // Step 3
  const [supplierSearch, setSupplierSearch] = useState("");
  const debouncedSearch = useDebounce(supplierSearch, 300);
  const [selectedSuppliers, setSelectedSuppliers] = useState<SupplierWithMeta[]>(
    []
  );

  /* ---------- Template data ---------- */

  const templatesQuery = useQuery<RFQTemplate[]>({
    queryKey: ["rfq-templates-active"],
    enabled: creationMode === "template",
    staleTime: 5 * 60_000,
    queryFn: () => getRFQTemplates({ filters: [["status", "=", "Active"]] }),
  });

  async function applyTemplate(template: RFQTemplate) {
    setApplyingTemplate(true);
    try {
      setTitle(template.template_name);

      const targetProcurementType =
        template.procurement_type ||
        (template.category ? procurementTypeForCategory(template.category) : "") ||
        "Direct";
      setProcurementType(targetProcurementType);

      const rawCategory = template.category?.trim();
      if (!rawCategory) {
        setProcurementCategory("");
        toast.error(
          `Template "${template.template_name}" is missing a Procurement Category. Please select a valid category.`,
          { duration: 6000 }
        );
      } else if (!procurementCategoryBelongsToType(rawCategory, targetProcurementType)) {
        setProcurementCategory("");
        toast.error(
          `Procurement Category "${rawCategory}" from template "${template.template_name}" is not valid for ${targetProcurementType} items. Please select a valid category.`,
          { duration: 6000 }
        );
      } else {
        setProcurementCategory(rawCategory);
      }

      if (template.cost_breakdown_required !== undefined) {
        setRequireCostBreakdown(template.cost_breakdown_required);
      }
      if (template.contract_required !== undefined) {
        setContractRequired(template.contract_required ? "Yes" : "No");
      }
      if (template.supplier_terms?.trim()) {
        setSupplierTerms(template.supplier_terms.trim());
      } else {
        setSupplierTerms(buildTemplateTermsBlock(template));
      }

      // Requirement 6: Require the user to set a fresh Valid Till date for the new RFQ
      setValidTill("");

      // Resolve items — fetch item_group from Item master for each item_code
      if (template.items?.length) {
        const itemCodes = template.items.map((i) => i.item_code);
        let itemDetails: Array<{
          name: string;
          item_code?: string;
          item_name?: string;
          item_group?: string;
          stock_uom?: string;
          description?: string;
        }> = [];
        try {
          itemDetails = await apiGet(
            "/api/resource/Item",
            {
              params: {
                filters: JSON.stringify([
                  ["disabled", "=", 0],
                  ["item_code", "in", itemCodes],
                ]),
                fields: JSON.stringify([
                  "name",
                  "item_code",
                  "item_name",
                  "item_group",
                  "stock_uom",
                  "description",
                  "disabled",
                ]),
                limit_page_length: 100,
              },
            }
          );
        } catch {
          /* proceed with template data only */
        }

        const detailMap = new Map(
          (itemDetails ?? []).map((d) => [d.item_code ?? d.name, d])
        );

        const itemRows: ItemRow[] = template.items.map((tplItem) => {
          const detail = detailMap.get(tplItem.item_code);
          const spec = tplItem.specification?.trim();
          const baseDesc =
            spec ||
            detail?.description ||
            tplItem.description ||
            tplItem.item_name ||
            "";
          const tplTarget = Number(tplItem.target_price);
          const rawDeliveryDate =
            tplItem.schedule_date ||
            tplItem.delivery_date ||
            tplItem.required_by ||
            "";
          return {
            id: generateId(),
            item_group: detail?.item_group ?? "",
            item_code: tplItem.item_code,
            item_name: detail?.item_name ?? tplItem.item_name ?? tplItem.item_code,
            description: baseDesc,
            qty: tplItem.qty ?? 1,
            uom: detail?.stock_uom ?? tplItem.uom ?? "Nos",
            target_price:
              Number.isFinite(tplTarget) && tplTarget > 0 ? tplTarget : null,
            show_to_supplier: false,
            required_by: String(rawDeliveryDate ?? "").trim(),
          };
        });

        setItems(itemRows.length > 0 ? itemRows : [newItemRow("")]);
      } else {
        setItems([newItemRow("")]);
      }

      // Resolve suppliers — fetch full Supplier records for the template's defaults
      if (template.suppliers?.length) {
        const supplierNames = template.suppliers.map((s) => s.supplier);
        let supplierDetails: Supplier[] = [];
        try {
          supplierDetails = await apiGet(
            "/api/resource/Supplier",
            {
              params: {
                filters: JSON.stringify([["name", "in", supplierNames]]),
                fields: JSON.stringify([
                  "name",
                  "supplier_name",
                  "supplier_group",
                  "country",
                  "disabled",
                ]),
                limit_page_length: 100,
              },
            }
          );
        } catch {
          /* proceed without pre-filling suppliers */
        }

        const activeSuppliers = (supplierDetails ?? []).filter(
          (s) => !s.disabled
        );
        setSelectedSuppliers(activeSuppliers);
      }

      setAppliedTemplate(template);
      toast.success(
        `Template "${template.template_name}" applied. Please set a fresh Valid Till date.`
      );
    } catch (err) {
      // eslint-disable-next-line no-console
      console.warn("[NewRFQ] Error applying template — proceeding with available data:", err);
      setAppliedTemplate(template);
    } finally {
      setApplyingTemplate(false);
    }
  }

  async function handleSaveAsTemplate() {
    if (!title.trim()) {
      toast.error("Please enter a title for the RFQ to name the template.");
      return;
    }
    const validItems = items.filter((i) => i.item_code?.trim());
    try {
      await createRFQTemplate({
        template_name: `${title.trim()} Template`,
        category: (procurementCategory || "General Procurement") as RFQTemplateCategory,
        procurement_type: procurementType,
        rfq_type: "Standard RFQ",
        description: internalNotes || supplierTerms || `Reusable template saved from ${title}`,
        status: "Active",
        cost_breakdown_required: requireCostBreakdown,
        contract_required: contractRequired === "Yes",
        supplier_terms: supplierTerms,
        items: validItems.map((i) => ({
          item_code: i.item_code,
          item_name: i.item_name || i.item_code,
          description: i.description,
          qty: i.qty,
          uom: i.uom,
          target_price: i.target_price ?? 0,
        })),
        suppliers: selectedSuppliers.map((s) => ({
          supplier: s.name,
          supplier_name: s.supplier_name || s.name,
        })),
      });
      toast.success(`Saved "${title.trim()} Template" to Template Library!`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save template");
    }
  }

  // Auto-apply Material Request from ?mr=NAME query param
  useEffect(() => {
    if (!mrParam || mrAppliedRef.current) return;
    mrAppliedRef.current = true;
    setCreationMode("scratch");

    (async () => {
      try {
        // One MR → one active RFQ. Cancelled / Rejected do not redirect.
        const mrDoc = await fetchMaterialRequestWorkflow(mrParam);
        const existing = await findActiveRfqForMaterialRequest(
          mrParam,
          mrDoc,
        );
        if (existing) {
          toast.error(
            `An RFQ already exists for this Material Request (${existing}).`,
          );
          navigate(`/sourcing/rfq/${encodeURIComponent(existing)}`, {
            replace: true,
          });
          return;
        }

        const prefill = await buildRFQPrefillFromMaterialRequest(mrParam);
        const dept = prefill.department?.trim() || "";
        // Professional title — no "RFQ from MAT-MR-xxxx".
        setTitle(dept ? `Procurement RFQ – ${dept}` : "Procurement RFQ");
        setSupplierTerms(prefill.message_for_supplier);
        setMrContext({
          material_request: prefill.material_request,
          department: dept,
          company: prefill.company || ENV_DEFAULTS.company || "—",
          priority: prefill.priority?.trim() || "Medium",
          procurement_owner: formatRfqOwnerLabel(user?.email ?? user?.name),
          warehouse_remarks: prefill.warehouse_remarks?.trim() || "",
        });
        setProcurementType(prefill.procurement_type ?? "Direct");
        setProcurementCategory(prefill.procurement_category?.trim() || "");
        if (prefill.items.length > 0) {
          setItems(
            prefill.items.map((row) => {
              const docs = pickEngineeringDocs({
                ...row,
                attachments: row.attachments,
              });
              const first = docs.attachments[0];
              return {
                id: generateId(),
                item_group: row.item_group || "Unknown",
                item_code: row.item_code,
                item_name: row.item_name ?? row.item_code,
                description: row.description ?? "",
                qty: row.qty,
                uom: row.uom ?? "Nos",
                target_price: null,
                show_to_supplier: false,
                required_by: validTill || "",
                inherited_from_mr: true,
                material_request: row.material_request ?? prefill.material_request,
                material_request_item: row.material_request_item,
                part_name: docs.part_name ?? row.custom_part_name,
                drawing_2d_url: docs.drawing_2d_url ?? row.custom_2d_drawing,
                attachments: docs.attachments,
                attachment_name:
                  row.attachment_name ?? first?.fileName,
                attachment_url: row.attachment_url ?? first?.fileUrl,
                attachment_type:
                  row.attachment_type ?? first?.fileType,
              };
            }),
          );
        }
        toast.success(`Items loaded from Material Request ${mrParam}`);
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : "Failed to load Material Request"
        );
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mrParam]);

  // Auto-apply template from ?template=NAME query param
  const templateParam = searchParams.get("template");
  useEffect(() => {
    if (!templateParam || autoAppliedRef.current || appliedTemplate) return;
    autoAppliedRef.current = true;
    setCreationMode("template");

    (async () => {
      try {
        const tpl = await getRFQTemplate(templateParam);
        if (tpl) {
          await applyTemplate(tpl);
          return;
        }
      } catch (err) {
        // eslint-disable-next-line no-console
        console.warn("[NewRFQ] Backend template fetch failed, trying local list:", err);
      }

      // Fallback: look up the template from the already-cached list query
      try {
        const allTemplates = await getRFQTemplates({ filters: [["status", "=", "Active"]] });
        const localMatch = allTemplates.find(
          (t) => t.name === templateParam || t.template_name === templateParam
        );
        if (localMatch) {
          await applyTemplate(localMatch);
          return;
        }
      } catch (listErr) {
        // eslint-disable-next-line no-console
        console.warn("[NewRFQ] Template list fallback also failed:", listErr);
      }

      // Final fallback: open blank RFQ form (never block navigation)
      // eslint-disable-next-line no-console
      console.warn("[NewRFQ] No template data available — opening blank RFQ form");
      setCreationMode("scratch");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateParam]);

  /* ---------- Validation ---------- */

  function lineUomValid(row: ItemRow): boolean {
    if (
      isDirectRfq &&
      requestMode === "New" &&
      !isInheritedMrRfqLine(row)
    ) {
      return !!String(row.uom || "").trim();
    }
    return hasItemMasterUom(row.uom);
  }

  function lineNameValid(row: ItemRow): boolean {
    if (
      isDirectRfq &&
      requestMode === "New" &&
      !isInheritedMrRfqLine(row)
    ) {
      return !!String(row.item_name || "").trim();
    }
    return true;
  }

  const step1Valid =
    title.trim().length > 0 &&
    !!validTill &&
    (isFromMaterialRequest || directProcurementReady);
  const step2Valid =
    (isFromMaterialRequest || directProcurementReady) &&
    items.length > 0 &&
    items.every(
      (i) =>
        i.item_group &&
        i.item_code &&
        i.qty > 0 &&
        lineUomValid(i) &&
        lineNameValid(i),
    );
  const step3Valid =
    selectedSuppliers.length >= 2 &&
    (isFromMaterialRequest || directProcurementReady);

  // Compact RFQ summary figures (live, derived from the current form state).
  const totalItems = items.filter((i) => i.item_code).length || items.length;
  const totalQty = items.reduce((sum, i) => sum + (Number(i.qty) || 0), 0);

  /* ---------- Step 3 data ---------- */

  const itemGroupsForMatch = useMemo(
    () =>
      Array.from(
        new Set(items.map((i) => i.item_group?.trim()).filter(Boolean) as string[]),
      ),
    [items],
  );

  const commodityForMatch = itemGroupsForMatch[0] ?? "";

  const recommendQuery = useQuery({
    queryKey: [
      "rfq-recommend-suppliers",
      procurementType,
      procurementCategory,
      commodityForMatch,
      itemGroupsForMatch.join("|"),
      debouncedSearch,
      showAllSuppliers,
    ],
    enabled: step === 3 && (isFromMaterialRequest || directProcurementReady),
    staleTime: 30_000,
    queryFn: () =>
      fetchRecommendedSuppliers({
        procurement_type: procurementType,
        procurement_category: procurementCategory || undefined,
        commodity: commodityForMatch || undefined,
        item_groups: itemGroupsForMatch,
        search: debouncedSearch.trim() || undefined,
        show_all: showAllSuppliers,
        limit: 100,
      }),
  });

  const recommendedSuppliers: SupplierWithMeta[] = useMemo(
    () =>
      (recommendQuery.data?.recommended ?? []).map(mapRecommendedToSupplier),
    [recommendQuery.data?.recommended],
  );

  const otherMatchingSuppliers: SupplierWithMeta[] = useMemo(
    () =>
      (recommendQuery.data?.other_matching ?? []).map(mapRecommendedToSupplier),
    [recommendQuery.data?.other_matching],
  );

  const visibleSuppliers: SupplierWithMeta[] = useMemo(
    () => [...recommendedSuppliers, ...otherMatchingSuppliers],
    [recommendedSuppliers, otherMatchingSuppliers],
  );

  /* ---------- Handlers ---------- */

  function handleProcurementTypeChange(
    next: MaterialRequestProcurementType,
  ) {
    setProcurementType(next);
    if (
      procurementCategory &&
      !procurementCategoryBelongsToType(procurementCategory, next)
    ) {
      setProcurementCategory("");
    }
    if (isDirectRfq) setItems([newItemRow(validTill)]);
  }

  function handleProcurementCategoryChange(value: string) {
    setProcurementCategory(value);
    if (isDirectRfq) setItems([newItemRow(validTill)]);
  }

  function handleRequestModeChange(next: MaterialRequestMode) {
    setRequestMode(next);
    if (isDirectRfq) setItems([newItemRow(validTill)]);
  }

  function addItemRow() {
    setItems((rows) => [...rows, newItemRow(validTill)]);
  }

  function removeItemRow(id: string) {
    setItems((rows) => {
      const target = rows.find((r) => r.id === id);
      if (target && isInheritedMrRfqLine(target)) {
        toast.error(
          "Items forwarded from the Material Request cannot be removed.",
        );
        return rows;
      }
      return rows.length === 1 ? rows : rows.filter((r) => r.id !== id);
    });
  }

  function updateItemRow(id: string, patch: Partial<ItemRow>) {
    setItems((rows) =>
      rows.map((r) => (r.id === id ? { ...r, ...patch } : r))
    );
  }

  function toggleSupplier(supplier: SupplierWithMeta) {
    setSelectedSuppliers((prev) => {
      if (prev.some((p) => p.name === supplier.name)) {
        return prev.filter((p) => p.name !== supplier.name);
      }
      return [...prev, supplier];
    });
  }

  function removeSelected(name: string) {
    setSelectedSuppliers((prev) => prev.filter((s) => s.name !== name));
  }

  async function handleSubmit() {
    if (contractRequired !== "Yes" && contractRequired !== "No") {
      toast.error("Select Yes or No for Contract Required before creating the RFQ.");
      return;
    }
<<<<<<< HEAD
=======
    if (isDirectRfq) {
      if (!procurementCategory.trim()) {
        toast.error("Procurement Category is required.");
        return;
      }
      if (!procurementCategoryBelongsToType(procurementCategory, procurementType)) {
        toast.error(
          `Procurement Category "${procurementCategory}" is not valid for ${procurementType} items.`
        );
        return;
      }
    }
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
    if (!step1Valid || !step2Valid || !step3Valid) {
      toast.error("Please complete all steps.");
      return;
    }

    setSubmitting(true);
    try {
      if (isDirectRfq && requestMode === "New") {
        await ensureItemsExistForNewMode(
          items
            .filter((r) => r.item_code)
            .map((r) => ({
              item_code: r.item_code,
              item_name: r.item_name,
              item_group: r.item_group,
              description: r.description,
              uom: r.uom,
              qty: r.qty,
            })),
          procurementType,
        );
      }

      // ERPNext's standard RFQ schema doesn't have `valid_till` or `title`,
      // so we embed them at the top of message_for_supplier where the
      // supplier's quotation form will display them. The detail page
      // parses `Valid Till:` back out for the AI panel.
      const lines: string[] = [];
      if (title.trim()) lines.push(`Title: ${title.trim()}`);
      if (validTill) {
        lines.push(`Valid Till: ${assertERPNextDate(validTill, "valid_till")}`);
      }
      if (appliedTemplate?.rfq_type && !supplierTerms.includes("RFQ Type:")) {
        lines.push(`RFQ Type: ${appliedTemplate.rfq_type}`);
      }
      if (appliedTemplate?.required_documents) {
        const docLine = formatRequiredDocumentsList(appliedTemplate.required_documents);
        if (docLine && !supplierTerms.includes("Required Documents:")) {
          lines.push(`Required Documents: ${docLine}`);
        }
      }
      // Only the supplier-facing Terms & Conditions are embedded in the message.
      // Internal Procurement Notes are intentionally excluded here so nothing
      // internal ever reaches suppliers.
      if (supplierTerms.trim()) {
        if (lines.length > 0) lines.push("");
        lines.push(supplierTerms.trim());
      }
      const message = lines.join("\n");

      const fallbackSchedule = validTill
        ? assertERPNextDate(validTill, "schedule_date")
        : undefined;
      const anyShowToSupplier = items.some((r) => !!r.show_to_supplier);

      const rfqPayload = {
        contract_required: contractRequired === "Yes",
        transaction_date: todayIso(),
        message_for_supplier: message,
        company: ENV_DEFAULTS.company || undefined,
        custom_show_target_price_to_supplier: anyShowToSupplier
          ? (1 as const)
          : (0 as const),
        items: items.map((row) => ({
          item_code: row.item_code,
          item_name: row.item_name,
          description: row.description || row.item_name || row.item_code,
          qty: row.qty,
          uom: row.uom,
          schedule_date: row.required_by
            ? assertERPNextDate(row.required_by, "schedule_date")
            : fallbackSchedule,
          custom_target_price:
            row.target_price != null &&
              Number.isFinite(Number(row.target_price)) &&
              Number(row.target_price) > 0
              ? Number(row.target_price)
              : null,
          custom_show_target_price_to_supplier: row.show_to_supplier
            ? (1 as const)
            : (0 as const),
        })),
        suppliers: selectedSuppliers.map((s) => ({
          supplier: s.name,
          supplier_name: s.supplier_name,
        })),
      };

      // eslint-disable-next-line no-console
      console.log("Final API Payload", rfqPayload);

      const created = mrParam
        ? await createRFQFromMaterialRequest({
<<<<<<< HEAD
          material_request: mrParam,
          contract_required: rfqPayload.contract_required,
          transaction_date: rfqPayload.transaction_date,
          message_for_supplier: message,
          company: rfqPayload.company,
          suppliers: rfqPayload.suppliers,
          item_target_pricing: rfqPayload.items.map(({ item_code, custom_target_price, custom_show_target_price_to_supplier }) => ({ item_code, custom_target_price, custom_show_target_price_to_supplier })),
          // Internal notes persist to the MR (custom_procurement_remarks),
          // never to the supplier message.
          procurement_remarks: internalNotes.trim() || undefined,
        })
        : await createRFQ({
          ...rfqPayload,
          custom_procurement_type: procurementType,
          custom_procurement_category: procurementCategory || undefined,
          custom_request_mode: requestMode,
          custom_ecr: ecrReference.trim() || undefined,
        });
=======
            material_request: mrParam,
            contract_required: rfqPayload.contract_required,
            transaction_date: rfqPayload.transaction_date,
            message_for_supplier: message,
            company: rfqPayload.company,
            suppliers: rfqPayload.suppliers,
            item_target_pricing: rfqPayload.items.map(({ item_code, custom_target_price, custom_show_target_price_to_supplier }) => ({ item_code, custom_target_price, custom_show_target_price_to_supplier })),
            // Internal notes persist to the MR (custom_procurement_remarks),
            // never to the supplier message.
            procurement_remarks: internalNotes.trim() || undefined,
          })
        : await createRFQ({
            ...rfqPayload,
            custom_procurement_type: procurementType,
            custom_procurement_category: procurementCategory || undefined,
            custom_request_mode: requestMode,
            custom_ecr: ecrReference.trim() || undefined,
          });
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18

      const creationMeta = appliedTemplate
        ? buildMetaFromTemplate(appliedTemplate)
        : creationMode === "scratch"
          ? buildManualCreationMeta({
<<<<<<< HEAD
            required_documents: { ...DEFAULT_REQUIRED_DOCUMENTS },
            workflow_rules: { ...DEFAULT_WORKFLOW_RULES },
            created_by: formatRfqOwnerLabel(user?.email ?? user?.name),
            internal_notes: internalNotes.trim() || undefined,
            ecr_reference: ecrReference.trim() || undefined,
          })
=======
              required_documents: { ...DEFAULT_REQUIRED_DOCUMENTS },
              workflow_rules: { ...DEFAULT_WORKFLOW_RULES },
              created_by: formatRfqOwnerLabel(user?.email ?? user?.name),
              internal_notes: internalNotes.trim() || undefined,
              ecr_reference: ecrReference.trim() || undefined,
            })
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
          : null;

      if (creationMeta) {
        stashRFQCreationMeta(created.name, creationMeta);
      }
      if (appliedTemplate) {
        incrementLocalTemplateUsage(appliedTemplate.name);
      }

      // Preserve the existing independent cost-breakdown flag update.
      if (requireCostBreakdown) {
        try {
          await updateRFQ(created.name, { custom_require_cost_breakdown: 1 });
        } catch (flagErr) {
          // eslint-disable-next-line no-console
          console.warn(
            "[RFQ] Could not set custom_require_cost_breakdown:",
            flagErr,
          );
        }
      }

      /* Verify per-line targets from the initial insert, saving only missing differences. */
      let targetPricingWarning = "";
      let contractRoutingWarning = created.contractRequirementWarning;
      try {
        const pricing = await persistRfqTargetPricing({
          rfqName: created.name,
          lines: rfqPayload.items.map(row => ({ item_code: row.item_code, target_price: row.custom_target_price, show_to_supplier: row.custom_show_target_price_to_supplier === 1 })),
          audit: true,
        });
        if (pricing?.contractRequirementWarning) contractRoutingWarning = pricing.contractRequirementWarning;
      } catch (tpErr) {
        // eslint-disable-next-line no-console
        console.warn("[RFQ] Could not persist Target Pricing:", tpErr);
        targetPricingWarning = `RFQ ${created.name} was saved, but Target Pricing could not be verified. ${tpErr instanceof Error ? tpErr.message : "Re-open the RFQ and confirm line Target Prices."}`;
        toast.error(targetPricingWarning, { duration: 10000 });
      }

      if (contractRoutingWarning) toast.error(contractRoutingWarning, { duration: 10000 });
      else if (!targetPricingWarning) toast.success(`RFQ ${created.name} created`);
      // Creating an RFQ (especially from a forwarded MR) moves the request out
      // of "awaiting RFQ" — keep the Warehouse & procurement dashboards live.
      void queryClient.invalidateQueries({ queryKey: ["mr-procurement-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["mr-forwarded-history"] });
      void queryClient.invalidateQueries({ queryKey: ["warehouse"] });
      void queryClient.invalidateQueries({ queryKey: ["material-requests-workflow"] });
      void queryClient.invalidateQueries({ queryKey: ["clm", "list", "Contract Request"] });
      navigate(`/sourcing/rfq/${encodeURIComponent(created.name)}`);
    } catch (err) {
      if (err instanceof ActiveRfqExistsError) {
        toast.error(err.message);
        navigate(`/sourcing/rfq/${encodeURIComponent(err.rfqName)}`, {
          replace: true,
        });
        return;
      }
      // The axios interceptor already raises a toast and logs detail to
      // the console — re-emit a contextual error here in case the error
      // came from our payload validation rather than the network.
      if (err instanceof Error && !/[Rr]equest failed/.test(err.message)) {
        toast.error(err.message);
      }
    } finally {
      setSubmitting(false);
    }
  }

  /* ---------- Render ---------- */

  // Mode not yet chosen — show the selector (skip when creating from MR)
  if (creationMode === null && !mrParam) {
    return (
      <div>
        <Link
          to="/sourcing/rfq"
          className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to RFQs
        </Link>

        <PageHeader
          title="Create RFQ"
          description="Choose how you'd like to create your Request for Quotation."
        />

        <div className="mt-2 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => setCreationMode("scratch")}
            className="group flex flex-col items-center gap-4 rounded-2xl border-2 border-neutral-200 bg-white p-8 text-center transition-all hover:border-primary-400 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-200"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50 text-primary transition-colors group-hover:bg-primary-100">
              <PenLine className="h-7 w-7" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-900">
                Create from Scratch
              </h3>
              <p className="mt-1 text-sm text-neutral-500">
                Build a new RFQ step by step with full control over items, suppliers, and terms.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setCreationMode("template")}
            className="group flex flex-col items-center gap-4 rounded-2xl border-2 border-neutral-200 bg-white p-8 text-center transition-all hover:border-primary-400 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-200"
          >
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-accent-50 text-accent-600 transition-colors group-hover:bg-accent-100">
              <LayoutTemplate className="h-7 w-7" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-neutral-900">
                Use Template
              </h3>
              <p className="mt-1 text-sm text-neutral-500">
                Start from a saved template with pre-filled items, suppliers, and terms.
              </p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // Template mode — but template not yet selected
  if (creationMode === "template" && !appliedTemplate) {
    return (
      <div>
        <Link
          to="/sourcing/rfq"
          className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to RFQs
        </Link>

        <PageHeader
          title="Select a Template"
          description="Choose a template to pre-fill your RFQ."
          actions={
            <button
              type="button"
              onClick={() => setCreationMode(null)}
              className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back
            </button>
          }
        />

        {applyingTemplate && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-neutral-600">Applying template…</span>
          </div>
        )}

        {!applyingTemplate && templatesQuery.isLoading && (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="mr-2 h-5 w-5 animate-spin text-primary" />
            <span className="text-sm text-neutral-600">Loading templates…</span>
          </div>
        )}

        {!applyingTemplate && !templatesQuery.isLoading && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(templatesQuery.data ?? []).length === 0 ? (
              <div className="col-span-full flex flex-col items-center gap-2 py-16 text-center">
                <LayoutTemplate className="h-8 w-8 text-neutral-300" />
                <p className="text-sm font-medium text-neutral-600">
                  No active templates found
                </p>
                <p className="text-xs text-neutral-500">
                  Create one from Sourcing &gt; RFQ Template Library.
                </p>
                <button
                  type="button"
                  onClick={() => setCreationMode("scratch")}
                  className="mt-3 inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700"
                >
                  Create from Scratch
                </button>
              </div>
            ) : (
              (templatesQuery.data ?? []).map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  disabled={applyingTemplate}
                  className="group flex flex-col items-start gap-2 rounded-xl border border-neutral-200 bg-white p-4 text-left transition-all hover:border-primary-400 hover:shadow-md disabled:opacity-60"
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary-50 text-primary">
                      <FileText className="h-5 w-5" />
                    </div>
                    <TemplateBadge type={tpl.category} />
                  </div>
                  <h4 className="text-sm font-semibold text-neutral-900 group-hover:text-primary">
                    {tpl.template_name}
                  </h4>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-neutral-500">
                    <span>{tpl.items?.length ?? 0} items</span>
                    <span>{tpl.suppliers?.length ?? 0} suppliers</span>
                    {tpl.estimated_value ? (
                      <span>Est. {formatCurrency(tpl.estimated_value)}</span>
                    ) : null}
                    {(tpl.usage_count ?? 0) > 0 && (
                      <span>Used {tpl.usage_count}×</span>
                    )}
                  </div>
                  {tpl.description && (
                    <p className="line-clamp-2 text-xs text-neutral-400">
                      {tpl.description}
                    </p>
                  )}
                </button>
              ))
            )}
          </div>
        )}
      </div>
    );
  }

  // ─── Main wizard (scratch or template applied) ─────────────────────────

  return (
    <div>
      <Link
        to="/sourcing/rfq"
        className="mb-3 inline-flex items-center gap-1 text-sm text-neutral-500 hover:text-primary-600"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to RFQs
      </Link>

      <PageHeader
        title="Create RFQ"
        description="Issue a quote request to multiple suppliers in four steps."
        actions={
          <button
            type="button"
            onClick={handleSaveAsTemplate}
            className="inline-flex items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50 shadow-sm"
          >
            <LayoutTemplate className="h-4 w-4 text-primary-600" />
            Save as Template
          </button>
        }
      />

      {mrContext && <MrContextBanner ctx={mrContext} />}

      <RfqSummaryCard
        materialRequest={mrContext?.material_request}
        totalItems={totalItems}
        totalQty={totalQty}
        priority={mrContext?.priority}
      />

      <div className="mt-4">
        <Stepper step={step} />
      </div>

      <div className="mt-6 card">
        {appliedTemplate && !validTill && (
          <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
            Template &quot;{appliedTemplate.template_name}&quot; applied. Please select a fresh <strong>Valid Till</strong> date below to proceed.
          </div>
        )}
        {step === 1 && (
          <Step1
            title={title}
            setTitle={setTitle}
            validTill={validTill}
            setValidTill={setValidTill}
            supplierTerms={supplierTerms}
            setSupplierTerms={setSupplierTerms}
            internalNotes={internalNotes}
            setInternalNotes={setInternalNotes}
            ecrReference={ecrReference}
            setEcrReference={setEcrReference}
            warehouseRemarks={mrContext?.warehouse_remarks ?? ""}
            isFromMaterialRequest={isFromMaterialRequest}
            procurementType={procurementType}
            onProcurementTypeChange={handleProcurementTypeChange}
            procurementCategory={procurementCategory}
            onProcurementCategoryChange={handleProcurementCategoryChange}
            requestMode={requestMode}
            onRequestModeChange={handleRequestModeChange}
            requireCostBreakdown={requireCostBreakdown}
            setRequireCostBreakdown={setRequireCostBreakdown}
          />
        )}

        {step === 2 && (
          <Step2
            items={items}
            showErrors={showItemErrors}
            fromMaterialRequest={isFromMaterialRequest}
            isDirectRfq={isDirectRfq}
            directProcurementReady={directProcurementReady}
            procurementType={isDirectRfq ? procurementType : undefined}
            procurementCategory={isDirectRfq ? procurementCategory : undefined}
            requestMode={isDirectRfq ? requestMode : undefined}
            addItemRow={addItemRow}
            removeItemRow={removeItemRow}
            updateItemRow={updateItemRow}
          />
        )}

        {step === 3 && (
          <Step3
            search={supplierSearch}
            setSearch={setSupplierSearch}
            procurementType={procurementType}
            procurementCategory={procurementCategory}
            isFromMaterialRequest={isFromMaterialRequest}
            isLoading={recommendQuery.isLoading || recommendQuery.isFetching}
            loadError={
              recommendQuery.error instanceof Error
                ? recommendQuery.error.message
                : null
            }
            allSuppliers={visibleSuppliers}
            selectedSuppliers={selectedSuppliers}
            toggleSupplier={toggleSupplier}
            removeSelected={removeSelected}
            canShowAllSuppliers={canShowAllSuppliers}
            showAllSuppliers={showAllSuppliers}
            onShowAllSuppliersChange={setShowAllSuppliers}
            plantCountry="United States"
            mrItemGroups={itemGroupsForMatch}
          />
        )}

        {step === 4 && (
          <><Step4
            title={title}
            validTill={validTill}
            supplierTerms={supplierTerms}
            internalNotes={internalNotes}
            ecrReference={ecrReference}
            items={items}
            selectedSuppliers={selectedSuppliers}
            totalItems={totalItems}
            totalQty={totalQty}
            mrContext={mrContext}
            requireCostBreakdown={requireCostBreakdown}
            contractRequired={contractRequired}
          />
<<<<<<< HEAD
            <section aria-labelledby="rfq-contract-management-heading" className="space-y-3 px-5 pb-5">
              <h3 id="rfq-contract-management-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-800">Contract Management</h3>
              <RfqContractRequirementField value={contractRequired} onChange={setContractRequired} disabled={submitting} />
            </section></>
=======
          <section aria-labelledby="rfq-contract-management-heading" className="space-y-3 px-5 pb-5">
            <h3 id="rfq-contract-management-heading" className="text-sm font-semibold uppercase tracking-wide text-neutral-800">Contract Management</h3>
            <RfqContractRequirementField value={contractRequired} onChange={setContractRequired} disabled={submitting} />
          </section></>
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
        )}

        <div className="flex items-center justify-between gap-3 border-t border-neutral-200 px-5 py-3">
          <button
            type="button"
            onClick={() => setStep((s) => (s > 1 ? ((s - 1) as WizardStep) : s))}
            disabled={step === 1}
            className="inline-flex items-center gap-1 rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-sm font-medium text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Previous
          </button>
          {step < 4 ? (
            <button
              type="button"
              onClick={() => {
                if (step === 1 && !step1Valid) {
                  if (!title.trim() || !validTill) {
                    toast.error("Title and Valid Till are required.");
                  } else if (isDirectRfq && !directProcurementReady) {
                    toast.error(
                      "Procurement Type, Category, and Request Mode are required.",
                    );
                  }
                  return;
                }
                if (step === 2 && !step2Valid) {
                  setShowItemErrors(true);
                  if (isDirectRfq && !directProcurementReady) {
                    toast.error(
                      "Complete Procurement Type and Category on Step 1 before adding items.",
                    );
                    return;
                  }
                  toast.error(
                    requestMode === "New" && isDirectRfq
                      ? "Each line needs Item Group, Code, Name, Quantity > 0, and UOM."
                      : "Each line needs Item Group, Item, Quantity > 0, and a valid UOM.",
                  );
                  return;
                }
                if (step === 3 && !step3Valid) {
                  if (isDirectRfq && !directProcurementReady) {
                    toast.error(
                      "Complete Procurement Type and Category on Step 1 before selecting suppliers.",
                    );
                    return;
                  }
                  toast.error("Select at least 2 suppliers to continue.");
                  return;
                }
                setShowItemErrors(false);
                setStep((s) => (s + 1) as WizardStep);
              }}
              className="inline-flex items-center gap-1 rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-700"
            >
              Next
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !step1Valid || !step2Valid || !step3Valid}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-4 py-1.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-700 disabled:opacity-60"
            >
              {submitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Send className="h-3.5 w-3.5" />
              )}
              {submitting ? "Creating…" : "Create RFQ"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * Stepper
 * ========================================================================== */

function Stepper({ step }: { step: number }) {
  return (
    <ol className="flex items-center gap-2 text-sm">
      {STEPS.map((s, idx) => {
        const isComplete = step > s.id;
        const isCurrent = step === s.id;
        return (
          <li key={s.id} className="flex items-center gap-2">
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-full ring-1 ring-inset ${isCurrent
                  ? "bg-primary text-white ring-primary"
                  : isComplete
                    ? "bg-accent-50 text-accent-700 ring-accent-200"
                    : "bg-neutral-100 text-neutral-500 ring-neutral-200"
                }`}
            >
              {isComplete ? <Check className="h-3.5 w-3.5" /> : s.id}
            </div>
            <span
              className={`text-sm ${isCurrent
                  ? "font-semibold text-neutral-900"
                  : "text-neutral-500"
                }`}
            >
              {s.label}
            </span>
            {idx < STEPS.length - 1 && (
              <ChevronDown className="mx-1 h-3.5 w-3.5 -rotate-90 text-neutral-300" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ============================================================================
 * Step 1 — RFQ Details
 * ========================================================================== */

interface Step1Props {
  title: string;
  setTitle: (v: string) => void;
  validTill: string;
  setValidTill: (v: string) => void;
  supplierTerms: string;
  setSupplierTerms: (v: string) => void;
  internalNotes: string;
  setInternalNotes: (v: string) => void;
  ecrReference: string;
  setEcrReference: (v: string) => void;
  warehouseRemarks: string;
  isFromMaterialRequest: boolean;
  procurementType: MaterialRequestProcurementType;
  onProcurementTypeChange: (v: MaterialRequestProcurementType) => void;
  procurementCategory: string;
  onProcurementCategoryChange: (v: string) => void;
  requestMode: MaterialRequestMode;
  onRequestModeChange: (v: MaterialRequestMode) => void;
  requireCostBreakdown: boolean;
  setRequireCostBreakdown: (v: boolean) => void;
}

const FIELD_CLASS =
  "w-full rounded-md border border-neutral-300 bg-white px-3 py-2 text-sm focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-500/20";

function Step1({
  title,
  setTitle,
  validTill,
  setValidTill,
  supplierTerms,
  setSupplierTerms,
  internalNotes,
  setInternalNotes,
  ecrReference,
  setEcrReference,
  warehouseRemarks,
  isFromMaterialRequest,
  procurementType,
  onProcurementTypeChange,
  procurementCategory,
  onProcurementCategoryChange,
  requestMode,
  onRequestModeChange,
  requireCostBreakdown,
  setRequireCostBreakdown,
}: Step1Props) {
  const baseCategoryOptions = procurementCategoriesForType(procurementType);
  const categoryOptions = useMemo(() => {
    if (
      procurementCategory &&
      procurementCategoryBelongsToType(procurementCategory, procurementType) &&
      !baseCategoryOptions.includes(procurementCategory as any)
    ) {
      return [procurementCategory, ...baseCategoryOptions];
    }
    return baseCategoryOptions;
  }, [baseCategoryOptions, procurementCategory, procurementType]);

  return (
    <div className="space-y-5 p-5">
      {/* Responsive two-column grid for the core fields */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor="rfq-title"
            className="mb-1.5 block text-sm font-medium text-neutral-700"
          >
            RFQ Title <span className="text-danger-600">*</span>
          </label>
          <input
            id="rfq-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Q3 Precision Machined Fasteners Supply"
            className={FIELD_CLASS}
          />
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-medium text-neutral-700">
            Valid Till <span className="text-danger-600">*</span>
          </label>
          <ErpNextDatePicker
            value={validTill}
            onChange={setValidTill}
            className={FIELD_CLASS}
          />
          <p className="mt-1 text-xs text-neutral-500">
            Deadline for suppliers to submit their quotations.
          </p>
        </div>

        <div>
          <label
            htmlFor="rfq-ecr-reference"
            className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-neutral-700"
          >
            <Factory className="h-3.5 w-3.5 text-neutral-400" />
            ECR Reference
            <span className="text-xs font-normal text-neutral-400">(optional)</span>
          </label>
          <input
            id="rfq-ecr-reference"
            type="text"
            value={ecrReference}
            onChange={(e) => setEcrReference(e.target.value)}
            placeholder="e.g. ECR-2026-100006"
            className={FIELD_CLASS}
          />
          <p className="mt-1 text-xs text-neutral-500">
            Engineering Change Request providing reference requirements.
          </p>
        </div>

        {/* Direct-RFQ categorization */}
        {!isFromMaterialRequest && (
          <>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-neutral-700">
                Procurement Type <span className="text-danger-600">*</span>
              </label>
              <RfqProcurementTypePicker
                value={procurementType}
                onChange={onProcurementTypeChange}
              />
            </div>
            <div>
              <label
                htmlFor="rfq-procurement-category"
                className="mb-1.5 block text-sm font-medium text-neutral-700"
              >
                Category <span className="text-danger-600">*</span>
              </label>
              <select
                id="rfq-procurement-category"
                value={procurementCategory}
                onChange={(e) => onProcurementCategoryChange(e.target.value)}
                className={FIELD_CLASS}
              >
                <option value="">Select category…</option>
                {categoryOptions.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1.5 block text-sm font-medium text-neutral-700">
                Request Mode <span className="text-danger-600">*</span>
              </label>
              <RfqRequestModePicker
                value={requestMode}
                onChange={onRequestModeChange}
              />
              <p className="mt-1 text-xs text-neutral-500">
                {requestMode === "Existing"
                  ? "Pick items from Item Master filtered by category."
                  : "Enter new items manually — stubs are created on submit."}
              </p>
            </div>
          </>
        )}
      </div>

      {/* Warehouse Remarks — read-only context from the Material Request */}
      {warehouseRemarks && (
        <div>
          <label className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-neutral-700">
            <Warehouse className="h-3.5 w-3.5 text-neutral-400" />
            Warehouse Remarks
            <span className="text-xs font-normal text-neutral-400">(read-only)</span>
          </label>
          <div className="whitespace-pre-line rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm text-neutral-600">
            {warehouseRemarks}
          </div>
        </div>
      )}

      {/* Supplier-facing Terms & Conditions */}
      <div>
        <label
          htmlFor="rfq-supplier-terms"
          className="mb-1.5 block text-sm font-medium text-neutral-700"
        >
          Supplier Terms &amp; Conditions
        </label>
        <textarea
          id="rfq-supplier-terms"
          rows={5}
          value={supplierTerms}
          onChange={(e) => setSupplierTerms(e.target.value)}
          placeholder="Payment terms, delivery expectations, quality requirements…"
          className={FIELD_CLASS}
        />
        <p className="mt-1 text-xs text-neutral-500">
          Shared with suppliers in the quotation request.
        </p>
      </div>

      {/* Cost Breakdown requirement — supplier quotation module */}
      <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-neutral-200 bg-neutral-50/60 px-3.5 py-3">
        <input
          type="checkbox"
          checked={requireCostBreakdown}
          onChange={(e) => setRequireCostBreakdown(e.target.checked)}
          className="mt-0.5 h-4 w-4 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
        />
        <span>
          <span className="block text-sm font-medium text-neutral-800">
            Require Cost Breakdown
          </span>
          <span className="mt-0.5 block text-xs text-neutral-500">
            Invited suppliers must provide a cost breakdown (manual or Excel)
            with their quotation. Hidden when disabled.
          </span>
        </span>
      </label>

      {/* Internal Procurement Notes — never sent to suppliers */}
      <div>
        <label
          htmlFor="rfq-internal-notes"
          className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-neutral-700"
        >
          <Lock className="h-3.5 w-3.5 text-neutral-400" />
          Internal Procurement Notes
        </label>
        <textarea
          id="rfq-internal-notes"
          rows={3}
          value={internalNotes}
          onChange={(e) => setInternalNotes(e.target.value)}
          placeholder="Notes for your procurement team only…"
          className={FIELD_CLASS}
        />
        <p className="mt-1 text-xs text-neutral-500">
          Internal only — never shared with suppliers.
        </p>
      </div>
    </div>
  );
}

/* ============================================================================
 * Material Request context banner + compact RFQ summary
 * ========================================================================== */

function MrContextBanner({ ctx }: { ctx: MrContext }) {
  const cells: Array<{ icon: typeof Building2; label: string; value: string }> = [
    { icon: FileText, label: "Material Request", value: ctx.material_request },
    { icon: Layers, label: "Department", value: ctx.department },
    { icon: Building2, label: "Company", value: ctx.company },
    { icon: ClipboardCheck, label: "Priority", value: ctx.priority },
    { icon: Users, label: "Procurement Owner", value: ctx.procurement_owner },
  ];
  return (
    <div className="mt-2 rounded-xl border border-primary-100 bg-primary-50/50 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-primary-700">
        Created from Material Request
      </p>
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-5">
        {cells.map((c) => (
          <div key={c.label} className="min-w-0">
            <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              <c.icon className="h-3 w-3" />
              {c.label}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-neutral-900" title={c.value}>
              {c.value || "—"}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function RfqSummaryCard({
  materialRequest,
  totalItems,
  totalQty,
  priority,
}: {
  materialRequest?: string;
  totalItems: number;
  totalQty: number;
  priority?: string;
}) {
  const cells = [
    { icon: FileText, label: "Material Request", value: materialRequest ?? "—" },
    { icon: Boxes, label: "Total Items", value: String(totalItems) },
    { icon: Layers, label: "Total Quantity", value: String(totalQty) },
    { icon: Wallet, label: "Budget Status", value: "Check on RFQ page" },
    { icon: ClipboardCheck, label: "Priority", value: priority ?? "Medium" },
  ];
  return (
    <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cells.map((c) => (
        <div
          key={c.label}
          className="rounded-xl border border-neutral-200 bg-white px-3 py-2.5 shadow-sm"
        >
          <p className="flex items-center gap-1 text-[11px] font-medium uppercase tracking-wide text-neutral-500">
            <c.icon className="h-3 w-3" />
            {c.label}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-neutral-900" title={c.value}>
            {c.value}
          </p>
        </div>
      ))}
    </div>
  );
}

/* ============================================================================
 * Step 2 — Add Items
 * ========================================================================== */

interface Step2Props {
  items: ItemRow[];
  showErrors: boolean;
  fromMaterialRequest: boolean;
  isDirectRfq: boolean;
  directProcurementReady: boolean;
  procurementType?: MaterialRequestProcurementType;
  procurementCategory?: string;
  requestMode?: MaterialRequestMode;
  addItemRow: () => void;
  removeItemRow: (id: string) => void;
  updateItemRow: (id: string, patch: Partial<ItemRow>) => void;
}

function Step2({
  items,
  showErrors,
  fromMaterialRequest,
  isDirectRfq,
  directProcurementReady,
  procurementType,
  procurementCategory,
  requestMode,
  addItemRow,
  removeItemRow,
  updateItemRow,
}: Step2Props) {
  const groupsQuery = useQuery({
    queryKey: ["item-groups"],
    queryFn: () => getItemGroups(),
    staleTime: 5 * 60_000,
  });

  const itemGroups = groupsQuery.data ?? [];

  return (
    <div className="p-5">
      <div className="mb-4 flex items-start gap-3 rounded-xl border border-primary-100 bg-primary-50/40 px-4 py-3">
        <Package className="mt-0.5 h-5 w-5 flex-shrink-0 text-primary-600" />
        <div>
          <p className="text-sm font-semibold text-neutral-900">
            Requested Line Items
          </p>
          <p className="mt-0.5 text-xs text-neutral-600">
            Set Target Price and Show-to-Supplier per line during creation.
            {fromMaterialRequest
              ? " Forwarded Material Request lines are locked."
              : requestMode === "New"
                ? " New mode: enter proposed items manually."
                : " Existing mode: items are filtered by procurement category."}
          </p>
        </div>
      </div>

      {isDirectRfq && !directProcurementReady ? (
        <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Complete Procurement Type, Category, and Request Mode on Step 1 before
          adding items.
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border border-neutral-200 shadow-sm">
        <div className="overflow-x-auto">
          <table className="rfq-line-items-table w-full min-w-[1180px] table-fixed text-sm">
            <colgroup>
              <col style={{ width: 44 }} />
              <col style={{ width: 150 }} />
              <col style={{ width: 200 }} />
              <col style={{ width: 80 }} />
              <col style={{ width: 90 }} />
              <col style={{ width: 140 }} />
              <col style={{ width: 120 }} />
              <col style={{ width: 110 }} />
              <col style={{ width: 140 }} />
              <col style={{ width: 88 }} />
            </colgroup>
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50/90 text-left text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                <th className="px-2 py-3 text-center">#</th>
                <th className="px-2 py-3">
                  Item Group <span className="text-danger-500">*</span>
                </th>
                <th className="px-2 py-3">
                  Item <span className="text-danger-500">*</span>
                </th>
                <th className="px-2 py-3 text-right">
                  Qty <span className="text-danger-500">*</span>
                </th>
                <th className="px-2 py-3 text-center">UOM</th>
                <th className="px-2 py-3">Required By</th>
                <th className="px-2 py-3 text-right">Target Price</th>
                <th className="px-2 py-3 text-center">Show to Supplier</th>
                <th className="px-2 py-3">Part Name</th>
                <th className="px-2 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row, idx) => (
                <RFQItemLineRow
                  key={row.id}
                  row={row}
                  rowNumber={idx + 1}
                  itemGroups={itemGroups}
                  groupsLoading={groupsQuery.isLoading}
                  showErrors={showErrors}
                  canRemove={
                    !isInheritedMrRfqLine(row) && items.length > 1
                  }
                  procurementType={procurementType}
                  procurementCategory={procurementCategory}
                  requestMode={requestMode}
                  onChange={(patch) => updateItemRow(row.id, patch)}
                  onRemove={() => removeItemRow(row.id)}
                />
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={addItemRow}
          disabled={isDirectRfq && !directProcurementReady}
          className="inline-flex items-center gap-2 rounded-lg border border-dashed border-primary-300 bg-white px-4 py-2 text-sm font-semibold text-primary-700 shadow-sm transition hover:border-primary-400 hover:bg-primary-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add Line Item
        </button>
        <p className="text-xs text-neutral-500">
          {items.length} line{items.length === 1 ? "" : "s"} · Item codes are
          stored automatically
        </p>
      </div>
    </div>
  );
}

/* ============================================================================
 * Step 3 — Select Suppliers
 * ========================================================================== */

interface Step3Props {
  search: string;
  setSearch: (v: string) => void;
  procurementType: MaterialRequestProcurementType;
  procurementCategory: string;
  isFromMaterialRequest: boolean;
  isLoading: boolean;
  loadError: string | null;
  allSuppliers: SupplierWithMeta[];
  selectedSuppliers: SupplierWithMeta[];
  toggleSupplier: (s: SupplierWithMeta) => void;
  removeSelected: (name: string) => void;
  canShowAllSuppliers: boolean;
  showAllSuppliers: boolean;
  onShowAllSuppliersChange: (v: boolean) => void;
  plantCountry?: string;
  mrItemGroups?: string[];
}

function Step3({
  search,
  setSearch,
  procurementType,
  procurementCategory,
  isFromMaterialRequest,
  isLoading,
  loadError,
  allSuppliers,
  selectedSuppliers,
  toggleSupplier,
  removeSelected,
  canShowAllSuppliers,
  showAllSuppliers,
  onShowAllSuppliersChange,
  plantCountry = "United States",
  mrItemGroups = [],
}: Step3Props) {
  // Filter States
  const [supplierTypeOverride, setSupplierTypeOverride] = useState<"All" | "Direct" | "Indirect" | null>(null);
  const supplierTypeFilter =
    supplierTypeOverride ?? (procurementType === "Indirect" ? "Indirect" : "Direct");
  const [locationFilter, setLocationFilter] = useState<string>("All locations");
  const [sameCountryOnly, setSameCountryOnly] = useState<boolean>(false);
  const [categoryFilter, setCategoryFilter] = useState<string>("All categories");
  const [minAiMatch, setMinAiMatch] = useState<number>(30);
  const [sortBy, setSortBy] = useState<"ai_match" | "past_pos" | "rating">("ai_match");

  // Countries built dynamically from suppliers
  const countries = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSuppliers) {
      if (s.country?.trim()) set.add(s.country.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allSuppliers]);

  // Categories built dynamically from suppliers
  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const s of allSuppliers) {
      if (s.supplier_group?.trim()) set.add(s.supplier_group.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allSuppliers]);

  // Combined AND filtering
  const filteredSuppliers = useMemo(() => {
    return allSuppliers.filter((s) => {
      // 1. Supplier Type Filter (showAllSuppliers overrides this restriction)
      if (!showAllSuppliers && supplierTypeFilter !== "All") {
        const sType = s.procurement_type || "Both";
        if (sType !== "Both" && sType !== supplierTypeFilter) {
          return false;
        }
      }

      // 2. Location Filter
      if (locationFilter !== "All locations") {
        if (!s.country || s.country.trim().toLowerCase() !== locationFilter.trim().toLowerCase()) {
          return false;
        }
      }

      // Quick toggle: Same country as plant
      if (sameCountryOnly && plantCountry) {
        if (!s.country || s.country.trim().toLowerCase() !== plantCountry.trim().toLowerCase()) {
          return false;
        }
      }

      // 3. Category Filter
      if (categoryFilter !== "All categories") {
        if (!s.supplier_group || s.supplier_group.trim().toLowerCase() !== categoryFilter.trim().toLowerCase()) {
          return false;
        }
      }

      // 4. Minimum AI Match %
      const matchPct = s.ai_match_pct ?? s.score ?? 0;
      if (matchPct < minAiMatch) {
        return false;
      }

      // 5. Name search
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const matchesName =
          (s.supplier_name || "").toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q);
        const matchesGroup = (s.supplier_group || "").toLowerCase().includes(q);
        const matchesCountry = (s.country || "").toLowerCase().includes(q);
        if (!matchesName && !matchesGroup && !matchesCountry) {
          return false;
        }
      }

      return true;
    });
  }, [
    allSuppliers,
    showAllSuppliers,
    supplierTypeFilter,
    locationFilter,
    sameCountryOnly,
    plantCountry,
    categoryFilter,
    minAiMatch,
    search,
  ]);

  // AI Recommendation partitioning (Top 3) & Sorting
  const { recommended, other_matching } = useMemo(() => {
    const partitioned = partitionRecommendedSuppliers(filteredSuppliers, {
      plantCountry,
      mrCategory: procurementCategory,
      mrItemGroups,
    });

    if (sortBy === "past_pos") {
      partitioned.recommended.sort((a, b) => (b.po_count ?? 0) - (a.po_count ?? 0));
      partitioned.other_matching.sort((a, b) => (b.po_count ?? 0) - (a.po_count ?? 0));
    } else if (sortBy === "rating") {
      partitioned.recommended.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
      partitioned.other_matching.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    }

    return partitioned;
  }, [filteredSuppliers, plantCountry, procurementCategory, mrItemGroups, sortBy]);

  function handleClearFilters() {
    setSupplierTypeOverride(null);
    setLocationFilter("All locations");
    setSameCountryOnly(false);
    setCategoryFilter("All categories");
    setMinAiMatch(30);
    setSortBy("ai_match");
    setSearch("");
  }

  return (
    <div className="p-5">
      {procurementCategory ? (
        <div className="mb-4 rounded-lg border border-primary-100 bg-primary-50/50 px-4 py-3 text-sm text-primary-900">
          AI supplier recommendations use{" "}
          <span className="font-semibold">{procurementType}</span> procurement,{" "}
          category{" "}
          <span className="font-semibold">{procurementCategory}</span>, plus item
          group and commodity signals from your RFQ lines
          {isFromMaterialRequest
            ? " (inherited from the Material Request)."
            : "."}
        </div>
      ) : null}

      {/* Showing Chip & Show All Suppliers override */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          {!showAllSuppliers && supplierTypeFilter !== "All" ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-100/70 border border-primary-200 px-3 py-1 text-xs font-semibold text-primary-800">
              Showing: {supplierTypeFilter} suppliers
            </span>
          ) : showAllSuppliers ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100/80 border border-amber-300 px-3 py-1 text-xs font-semibold text-amber-900">
              Showing: All suppliers (Bypass active)
            </span>
          ) : null}
        </div>

        {canShowAllSuppliers ? (
          <label className="flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
            <input
              type="checkbox"
              checked={showAllSuppliers}
              onChange={(e) => onShowAllSuppliersChange(e.target.checked)}
              className="rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
            />
            Show All Suppliers
          </label>
        ) : null}
      </div>

      {loadError ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {loadError}
        </div>
      ) : null}

      {/* Selected Suppliers Chip Bar */}
      {selectedSuppliers.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 rounded-lg bg-accent-50/60 p-3 ring-1 ring-inset ring-accent-200">
          <span className="self-center text-xs font-medium uppercase tracking-wide text-accent-700">
            {selectedSuppliers.length} selected:
          </span>
          {selectedSuppliers.map((s) => (
            <span
              key={s.name}
              className="inline-flex items-center gap-1 rounded-full bg-accent-500 px-2.5 py-1 text-xs font-medium text-white"
            >
              {s.supplier_name || s.name}
              <button
                type="button"
                onClick={() => removeSelected(s.name)}
                className="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-white/20"
                aria-label={`Remove ${s.supplier_name || s.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Filter Bar */}
      <div className="mb-5 rounded-xl border border-neutral-200 bg-neutral-50/80 p-3.5 space-y-3 shadow-sm">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Name search */}
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Search Suppliers
            </label>
            <div className="relative">
              <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-2.5 text-neutral-400">
                <Search className="h-3.5 w-3.5" />
              </span>
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search suppliers by name…"
                className="w-full rounded-md border border-neutral-300 bg-white pl-8 pr-2.5 py-1.5 text-xs text-neutral-900 placeholder-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>
          </div>

          {/* Supplier Type */}
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Supplier Type
            </label>
            <select
              value={supplierTypeFilter}
              onChange={(e) =>
                setSupplierTypeOverride(e.target.value as "All" | "Direct" | "Indirect")
              }
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="All">All types</option>
              <option value="Direct">Direct</option>
              <option value="Indirect">Indirect</option>
            </select>
          </div>

          {/* Category */}
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Category
            </label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="All categories">All categories</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Location */}
          <div>
            <label className="block text-xs font-medium text-neutral-600 mb-1">
              Location
            </label>
            <select
              value={locationFilter}
              onChange={(e) => setLocationFilter(e.target.value)}
              className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-1.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="All locations">All locations</option>
              {countries.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Sub-row: Plant toggle, Min Match slider, Sort by, Result Count, Clear */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2.5 border-t border-neutral-200 text-xs">
          <div className="flex flex-wrap items-center gap-4">
            {plantCountry && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer text-neutral-700 font-medium">
                <input
                  type="checkbox"
                  checked={sameCountryOnly}
                  onChange={(e) => setSameCountryOnly(e.target.checked)}
                  className="rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                />
                Same country as plant ({plantCountry})
              </label>
            )}

            <div className="flex items-center gap-2">
              <span className="text-neutral-600 font-medium">Min Match:</span>
              <input
                type="range"
                min="0"
                max="100"
                step="5"
                value={minAiMatch}
                onChange={(e) => setMinAiMatch(Number(e.target.value))}
                className="w-24 accent-primary-600 h-1.5 bg-neutral-200 rounded-lg cursor-pointer"
              />
              <span className="font-semibold text-neutral-800 w-8">{minAiMatch}%</span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-neutral-600 font-medium">Sort by:</span>
              <select
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as "ai_match" | "past_pos" | "rating")
                }
                className="rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              >
                <option value="ai_match">AI Match</option>
                <option value="past_pos">Past POs</option>
                <option value="rating">Rating</option>
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="text-neutral-600 font-medium">
              Showing <span className="font-semibold text-neutral-900">{filteredSuppliers.length}</span> of{" "}
              <span className="font-semibold text-neutral-900">{allSuppliers.length}</span> suppliers
            </span>
            <button
              type="button"
              onClick={handleClearFilters}
              className="text-primary-600 hover:text-primary-800 font-medium hover:underline text-xs"
            >
              Clear filters
            </button>
          </div>
        </div>
      </div>

      {selectedSuppliers.length < 2 && (
        <p className="mb-3 text-xs text-warning-700">
          Select at least 2 suppliers to issue this RFQ.
        </p>
      )}

      {/* Supplier Grid or Empty State */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {isLoading && allSuppliers.length === 0 ? (
          <div className="col-span-full flex items-center justify-center py-12 text-sm text-neutral-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            Loading suppliers…
          </div>
        ) : filteredSuppliers.length === 0 ? (
          <div className="col-span-full flex flex-col items-center justify-center gap-3 py-12 text-center rounded-xl border border-dashed border-neutral-300 bg-neutral-50/50">
            <Users className="h-8 w-8 text-neutral-400" />
            <p className="text-sm font-medium text-neutral-700">No suppliers match your filters</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearFilters}
                className="rounded-md border border-neutral-300 bg-white px-3 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50 shadow-sm transition-colors"
              >
                Clear filters
              </button>
              {canShowAllSuppliers && (
                <button
                  type="button"
                  onClick={() => {
                    onShowAllSuppliersChange(true);
                    setSupplierTypeOverride("All");
                  }}
                  className="rounded-md bg-primary-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-primary-700 shadow-sm transition-colors"
                >
                  Show all suppliers
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Recommended Top 3 */}
            {recommended.length > 0 && (
              <div className="col-span-full">
                <div className="mb-2 flex items-center gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-primary-700">
                    Recommended
                  </p>
                  <span className="rounded-full bg-primary-100 px-1.5 py-0.2 text-[10px] font-bold text-primary-800">
                    Top {recommended.length}
                  </span>
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {recommended.map((s) => (
                    <SupplierPickCard
                      key={s.name}
                      supplier={s}
                      isSelected={selectedSuppliers.some((x) => x.name === s.name)}
                      onToggle={() => toggleSupplier(s)}
                      isRecommended
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Other Matching */}
            {other_matching.length > 0 && (
              <div className="col-span-full mt-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Other matching ({other_matching.length})
                </p>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {other_matching.map((s) => (
                    <SupplierPickCard
                      key={s.name}
                      supplier={s}
                      isSelected={selectedSuppliers.some((x) => x.name === s.name)}
                      onToggle={() => toggleSupplier(s)}
                    />
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function SupplierPickCard({
  supplier,
  isSelected,
  onToggle,
  isRecommended,
}: {
  supplier: SupplierWithMeta;
  isSelected: boolean;
  onToggle: () => void;
  isRecommended?: boolean;
}) {
  const matchPct = Math.round(supplier.ai_match_pct ?? supplier.score ?? 0);
  const rating =
    supplier.rating ??
    Math.min(5, Math.max(3, Math.round(((matchPct || 70) / 20) * 10) / 10));

  return (
    <button
      type="button"
      onClick={onToggle}
      className={`group relative flex flex-col items-start gap-1.5 rounded-xl border p-3.5 text-left transition-all ${isSelected
          ? "border-accent-500 bg-accent-50/80 ring-2 ring-accent-300"
          : "border-neutral-200 bg-white hover:border-primary-300 hover:bg-neutral-50/80 hover:shadow-sm"
        }`}
    >
      <div className="flex w-full items-start justify-between gap-2">
        <div className="flex flex-col min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="truncate text-sm font-semibold text-neutral-900">
              {supplier.supplier_name || supplier.name}
            </span>
            {supplier.is_best_match && (
              <span className="inline-flex items-center gap-0.5 rounded-full bg-emerald-100 border border-emerald-300 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                ★ Best Match
              </span>
            )}
          </div>
          {supplier.procurement_type && (
            <span className="text-[10px] text-neutral-500">
              Type: {supplier.procurement_type}
            </span>
          )}
        </div>
        {isSelected ? (
          <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-accent-500 text-white">
            <Check className="h-3 w-3" />
          </span>
        ) : (
          <span className="h-5 w-5 rounded-full border border-neutral-300 group-hover:border-primary-400" />
        )}
      </div>

      <div className="flex items-center gap-2 text-xs font-medium">
        <span className="text-amber-500 tracking-tighter">{aiMatchStars(matchPct)}</span>
        <span className="text-neutral-600 font-normal">({rating.toFixed(1)})</span>
        {matchPct > 0 && (
          <span className="text-primary-700 font-semibold ml-1">AI Match {matchPct}%</span>
        )}
      </div>

      <div className="text-xs text-neutral-600">
        <span className="font-medium text-neutral-700">
          {supplier.supplier_group || "General"}
        </span>
        {supplier.country && <> &middot; {supplier.country}</>}
      </div>

      <div className="flex items-center gap-2 text-xs mt-0.5">
        <span className="text-neutral-500">
          Past POs:{" "}
          <span className="font-semibold text-neutral-800">
            {supplier.po_count ?? 0}
          </span>
        </span>
        {supplier.preferred ? (
          <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
            Preferred
          </span>
        ) : null}
        {supplier.disabled === 1 && (
          <StatusBadge status="Disabled" tone="danger" />
        )}
      </div>

      {isRecommended && supplier.recommendation_reason && (
        <div className="mt-1 w-full rounded bg-primary-50/70 border border-primary-100 px-2 py-1 text-[11px] text-primary-900 font-medium line-clamp-1">
          {supplier.recommendation_reason}
        </div>
      )}
    </button>
  );
}

/* ============================================================================
 * Step 4 — Review & Submit
 * ========================================================================== */

interface Step4Props {
  contractRequired: RfqContractRequired | "";
  title: string;
  validTill: string;
  supplierTerms: string;
  internalNotes: string;
  ecrReference: string;
  items: ItemRow[];
  selectedSuppliers: SupplierWithMeta[];
  totalItems: number;
  totalQty: number;
  mrContext: MrContext | null;
  requireCostBreakdown: boolean;
}

function Step4({
  contractRequired,
  title,
  validTill,
  supplierTerms,
  internalNotes,
  ecrReference,
  items,
  selectedSuppliers,
  totalItems,
  totalQty,
  mrContext,
  requireCostBreakdown,
}: Step4Props) {
  const shownLines = items.filter((r) => !!r.show_to_supplier).length;
  const detailRows: Array<{ label: string; value: string }> = [
    { label: "RFQ Title", value: title || "—" },
    { label: "Contract Required", value: contractRequired || "Not selected" },
    { label: "Valid Till", value: validTill || "—" },
    { label: "Total Items", value: String(totalItems) },
    { label: "Total Quantity", value: String(totalQty) },
    { label: "Suppliers Invited", value: String(selectedSuppliers.length) },
    {
      label: "Cost Breakdown",
      value: requireCostBreakdown ? "Required" : "Not required",
    },
    {
      label: "Target Price to Supplier",
      value:
        shownLines > 0
          ? `${shownLines} of ${items.length} line(s) visible`
          : "Hidden on all lines",
    },
  ];
  if (ecrReference.trim()) {
    detailRows.splice(2, 0, {
      label: "ECR Reference",
      value: ecrReference.trim(),
    });
  }
  if (mrContext) {
    detailRows.splice(
      2,
      0,
      { label: "Material Request", value: mrContext.material_request },
      { label: "Department", value: mrContext.department || "—" },
      { label: "Priority", value: mrContext.priority },
    );
  }

  return (
    <div className="space-y-5 p-5">
      <div className="flex items-center gap-2">
        <ClipboardCheck className="h-5 w-5 text-primary-600" />
        <h3 className="text-base font-semibold text-neutral-900">
          Review before submitting
        </h3>
      </div>

      {/* Key details */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {detailRows.map((row) => (
          <div key={row.label} className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-neutral-500">
              {row.label}
            </p>
            <p className="mt-0.5 truncate text-sm font-semibold text-neutral-900" title={row.value}>
              {row.value}
            </p>
          </div>
        ))}
      </div>

      {/* Items */}
      <div>
        <h4 className="mb-2 text-sm font-semibold text-neutral-800">Items</h4>
        <div className="overflow-x-auto rounded-xl border border-neutral-200">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-neutral-200 bg-neutral-50 text-left text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                <th className="px-3 py-2">Item</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2 text-center">UOM</th>
                <th className="px-3 py-2 text-right">Target Price</th>
                <th className="px-3 py-2 text-center">Show to Supplier</th>
                <th className="px-3 py-2">Required By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {items.map((row) => (
                <tr key={row.id}>
                  <td className="px-3 py-2">
                    <p className="font-medium text-neutral-900">
                      {row.item_name || row.item_code || "—"}
                    </p>
                    {row.item_code && (
                      <p className="text-xs text-neutral-400">{row.item_code}</p>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{row.qty}</td>
                  <td className="px-3 py-2 text-center text-neutral-600">{row.uom}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-neutral-700">
                    {row.target_price != null && Number.isFinite(row.target_price)
                      ? row.target_price.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })
                      : "—"}
                  </td>
                  <td className="px-3 py-2 text-center text-neutral-700">
                    {row.show_to_supplier ? "Yes" : "No"}
                  </td>
                  <td className="px-3 py-2 text-neutral-600">
                    {row.required_by || validTill || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Suppliers */}
      <div>
        <h4 className="mb-2 text-sm font-semibold text-neutral-800">
          Suppliers ({selectedSuppliers.length})
        </h4>
        <div className="flex flex-wrap gap-2">
          {selectedSuppliers.map((s) => (
            <span
              key={s.name}
              className="inline-flex items-center gap-1 rounded-full bg-accent-50 px-2.5 py-1 text-xs font-medium text-accent-700 ring-1 ring-inset ring-accent-200"
            >
              {s.supplier_name}
            </span>
          ))}
        </div>
      </div>

      {/* Supplier terms */}
      {supplierTerms.trim() && (
        <div>
          <h4 className="mb-1.5 text-sm font-semibold text-neutral-800">
            Supplier Terms &amp; Conditions
          </h4>
          <p className="whitespace-pre-line rounded-xl border border-neutral-200 bg-white px-3 py-2 text-sm text-neutral-600">
            {supplierTerms.trim()}
          </p>
        </div>
      )}

      {/* Internal notes */}
      {internalNotes.trim() && (
        <div>
          <h4 className="mb-1.5 flex items-center gap-1.5 text-sm font-semibold text-neutral-800">
            <Lock className="h-3.5 w-3.5 text-neutral-400" />
            Internal Procurement Notes
          </h4>
          <p className="whitespace-pre-line rounded-xl border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm text-neutral-700">
            {internalNotes.trim()}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Internal only — not included in the supplier request.
          </p>
        </div>
      )}
    </div>
  );
}

/* ============================================================================
 * Template type badge (used in template picker)
 * ========================================================================== */

const TEMPLATE_TYPE_COLORS: Record<string, string> = {
  "Raw Materials": "bg-blue-100 text-blue-700",
  "Manufacturing Components": "bg-violet-100 text-violet-700",
  "Electrical Components": "bg-amber-100 text-amber-700",
  "Packaging Materials": "bg-emerald-100 text-emerald-700",
  "MRO Supplies": "bg-cyan-100 text-cyan-700",
  "Warehouse Consumables": "bg-orange-100 text-orange-700",
  "IT Equipment": "bg-indigo-100 text-indigo-700",
  "Logistics & Transportation": "bg-rose-100 text-rose-700",
};

function TemplateBadge({ type }: { type?: string }) {
  const label = type || "—";
  const classes = TEMPLATE_TYPE_COLORS[label] ?? "bg-neutral-100 text-neutral-600";
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium ${classes}`}
    >
      {label}
    </span>
  );
}

function RfqProcurementTypePicker({
  value,
  onChange,
}: {
  value: MaterialRequestProcurementType;
  onChange: (next: MaterialRequestProcurementType) => void;
}) {
  const options: Array<{
    key: MaterialRequestProcurementType;
    label: string;
    Icon: typeof Factory;
    active: string;
  }> = [
      {
        key: "Direct",
        label: "Direct",
        Icon: Factory,
        active: "border-blue-500 bg-blue-50 text-blue-700",
      },
      {
        key: "Indirect",
        label: "Indirect",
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
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${active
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

function RfqRequestModePicker({
  value,
  onChange,
}: {
  value: MaterialRequestMode;
  onChange: (next: MaterialRequestMode) => void;
}) {
  const options: Array<{
    key: MaterialRequestMode;
    label: string;
    active: string;
  }> = [
      {
        key: "Existing",
        label: "Existing",
        active: "border-emerald-500 bg-emerald-50 text-emerald-700",
      },
      {
        key: "New",
        label: "New",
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
            aria-pressed={active}
            onClick={() => onChange(opt.key)}
            className={`rounded-lg border px-2 py-2 text-xs font-semibold transition-colors ${active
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
