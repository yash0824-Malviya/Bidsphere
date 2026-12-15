/**
 * Client service for Procurement Category, Item Group, and Item Master management.
 * Integrates directly with ERPNext doctypes and the BidSphere API layer.
 */
import {
  apiGet,
  apiPost,
  apiPut,
  buildResourceUrl,
  withSilent,
} from "./erpnext";
import { recordCategoryAuditLog } from "./categoryManagement";
import { generateCategoryCode } from "../utils/categoryCodeGenerator";

export interface ProcurementCategory {
  name: string; // ID / Name in ERP
  category_name: string;
  category_code: string;
  department: string;
  description?: string;
  status: "Active" | "Inactive";
  mapped_item_groups: string[];
  item_count?: number;
  procurement_type?: "Direct" | "Indirect" | "Both";
}

export interface ItemGroupRecord {
  name: string;
  item_group_name: string;
  parent_item_group?: string | null;
  is_group: number;
  description?: string | null;
  disabled?: number;
  custom_department?: string | null;
  custom_procurement_category?: string | null;
  item_count?: number;
}

export interface ItemMasterRecord {
  name: string;
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom: string;
  description?: string;
  custom_procurement_category?: string;
  custom_procurement_type?: string;
  disabled?: number;
}

export interface CreateCategoryPayload {
  category_name: string;
  category_code?: string;
  department?: string;
  description?: string;
  status?: "Active" | "Inactive";
  mapped_item_groups?: string[];
}

export interface UpdateCategoryPayload {
  category_name?: string;
  category_code?: string;
  department?: string;
  description?: string;
  status?: "Active" | "Inactive";
  mapped_item_groups?: string[];
}

export interface CreateItemPayload {
  item_code: string;
  item_name?: string;
  item_group: string;
  stock_uom?: string;
  description?: string;
  procurement_category?: string;
  procurement_type?: string;
  is_stock_item?: boolean;
  is_fixed_asset?: boolean;
  standard_rate?: number;
  brand?: string;
  manufacturer?: string;
  reorder_level?: number;
  min_order_qty?: number;
  max_stock?: number;
  default_warehouse?: string;
}

const STORAGE_KEY = "bidsphere_dynamic_procurement_categories_v4";
const LEGACY_STORAGE_KEY = "bidsphere_dynamic_procurement_categories_v3";

export const DEFAULT_PROCUREMENT_CATEGORIES: ProcurementCategory[] = [
  {
    name: "Production",
    category_name: "Production",
    category_code: "PRD-001",
    department: "Production",
    description: "Core direct production parts, assemblies, automotive components, and manufactured items",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Direct Procurement",
      "Auto Parts",
      "Brake Assembly",
      "Brake System",
      "Engine Parts",
      "Internal Engine Components",
      "Fuel System Components",
      "Spare Parts",
      "Fasteners",
      "Door Systems",
      "Bearings",
      "Products",
      "Finished Products",
      "Steering Assembly",
      "Steering System",
      "Suspension System",
      "Transmission Assembly",
      "Sub Assemblies",
      "Plastic Components",
      "Rubber Components",
      "Hardware",
    ],
  },
  {
    name: "Engineering",
    category_name: "Engineering",
    category_code: "ENG-001",
    department: "Engineering",
    description: "Electrical infrastructure, ignition components, wiring, electronics, and technical hardware",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Electrical Materials",
      "Ignition Components",
      "Electrical",
      "Electronics",
      "Fasteners",
      "Hardware",
      "Bearings",
    ],
  },
  {
    name: "Packaging",
    category_name: "Packaging",
    category_code: "PAC-001",
    department: "Warehouse",
    description: "Packaging cartons, industrial wrapping, corrugated boxes, and shipping containers",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Packaging",
      "Packaging Materials",
      "Corrugated",
    ],
  },
  {
    name: "Tooling",
    category_name: "Tooling",
    category_code: "TOO-001",
    department: "Production",
    description: "Molds, dies, jigs, precision cutting tools, fasteners, and manufacturing tooling",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Tooling",
      "Tools & Accessories",
      "Hand Tools",
      "Power Tools",
      "Fasteners",
      "Hardware",
    ],
  },
  {
    name: "Raw Material",
    category_name: "Raw Material",
    category_code: "RAW-001",
    department: "Production",
    description: "Sheet metals, ingots, raw plastics, polymers, steel, aluminium, and base feedstock",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Raw Material",
      "Raw Materials",
      "Metals",
      "Steel",
      "Aluminium",
    ],
  },
  {
    name: "Electrical Equipment",
    category_name: "Electrical Equipment",
    category_code: "ELE-001",
    department: "Warehouse",
    description: "Electrical infrastructure, switchgear, cabling, fixtures, and power units",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Electrical Equipment",
      "Electrical Materials",
      "Ignition Components",
      "Cables & Wiring",
      "Switchgear & Circuit Breakers",
      "Lighting & Fixtures",
      "Transformers & Power Panels",
    ],
  },
  {
    name: "Mechanical Equipment",
    category_name: "Mechanical Equipment",
    category_code: "MEC-001",
    department: "Warehouse",
    description: "Pumps, valves, mechanical actuators, bearings, door systems, compressors, and transmissions",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Mechanical Equipment",
      "Bearings",
      "Door Systems",
      "Pumps & Compressors",
      "Valves & Actuators",
      "Bearings & Bushings",
      "Spare Parts",
    ],
  },
  {
    name: "Safety Equipment",
    category_name: "Safety Equipment",
    category_code: "SAF-001",
    department: "Warehouse",
    description: "PPE, fire protection, emergency supplies, and workplace safety compliance",
    status: "Active",
    procurement_type: "Indirect",
    mapped_item_groups: [
      "Safety Equipment",
      "PPE - Personal Protective Equipment",
      "Fire Extinguishers & Suppression",
    ],
  },
  {
    name: "Maintenance Materials",
    category_name: "Maintenance Materials",
    category_code: "MNT",
    department: "Maintenance",
    description: "Plant maintenance, industrial lubricants, fluids, spare parts, and plant supplies",
    status: "Active",
    procurement_type: "Indirect",
    mapped_item_groups: [
      "Indirect Procurement",
      "Maintenance Materials",
      "Maintenance Supplies",
      "Maintenance Services",
      "Lubricants",
      "Lubricants & Industrial Oils",
      "Fluids",
      "Consumable",
      "Spare Parts",
    ],
  },
  {
    name: "Building Materials",
    category_name: "Building Materials",
    category_code: "BLD",
    department: "Facilities",
    description: "Structural items, concrete, insulation, architectural fittings, steel, and roofing",
    status: "Active",
    procurement_type: "Direct",
    mapped_item_groups: [
      "Building Materials",
      "Structural Steel & Sections",
      "Cement & Concrete",
      "Steel",
    ],
  },
  {
    name: "Office Supplies",
    category_name: "Office Supplies",
    category_code: "OFF",
    department: "Administration",
    description: "Stationery, paper, printing supplies, furniture, and facility consumables",
    status: "Active",
    procurement_type: "Indirect",
    mapped_item_groups: [
      "Office Supplies",
      "Stationery",
      "Housekeeping",
      "Furniture",
    ],
  },
  {
    name: "IT",
    category_name: "IT",
    category_code: "IT",
    department: "IT",
    description: "Hardware, computer peripherals, networking devices, and software licenses",
    status: "Active",
    procurement_type: "Indirect",
    mapped_item_groups: [
      "IT",
      "IT Equipment",
    ],
  },
  {
    name: "Services",
    category_name: "Services",
    category_code: "SRV-001",
    department: "Administration",
    description: "Professional services, inspection, logistics, and maintenance contracts",
    status: "Active",
    procurement_type: "Indirect",
    mapped_item_groups: [
      "Services",
      "Inspection Services",
      "Logistics Services",
      "Maintenance Services",
    ],
  },
];

function getStoredCategories(): ProcurementCategory[] {
  try {
    if (typeof localStorage === "undefined") return [...DEFAULT_PROCUREMENT_CATEGORIES];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }

    // Auto-migrate legacy cache while preserving custom categories/mappings
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (legacyRaw) {
      try {
        const legacyParsed = JSON.parse(legacyRaw);
        if (Array.isArray(legacyParsed) && legacyParsed.length > 0) {
          const merged: ProcurementCategory[] = DEFAULT_PROCUREMENT_CATEGORIES.map((defCat) => {
            const leg = legacyParsed.find(
              (l: ProcurementCategory) => l.name?.toLowerCase() === defCat.name.toLowerCase()
            );
            if (!leg) return defCat;
            const unionGroups = Array.from(
              new Set([...(defCat.mapped_item_groups || []), ...(leg.mapped_item_groups || [])])
            );
            return {
              ...defCat,
              ...leg,
              mapped_item_groups: unionGroups,
            };
          });

          for (const leg of legacyParsed) {
            if (!merged.some((m) => m.name.toLowerCase() === leg.name?.toLowerCase())) {
              merged.push(leg);
            }
          }

          localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
          return merged;
        }
      } catch {
        // ignore legacy parse errors
      }
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_PROCUREMENT_CATEGORIES));
    return [...DEFAULT_PROCUREMENT_CATEGORIES];
  } catch {
    return [...DEFAULT_PROCUREMENT_CATEGORIES];
  }
}

function setStoredCategories(cats: ProcurementCategory[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cats));
  } catch {
    // ignore
  }
}

/**
 * 1. List Procurement Categories
 */
export async function listProcurementCategories(): Promise<ProcurementCategory[]> {
  try {
    const erpRows = await apiGet<any[]>(
      buildResourceUrl("BidSphere Procurement Category"),
      {
        params: {
          fields: JSON.stringify([
            "name",
            "category_name",
            "category_code",
            "department",
            "description",
            "status",
            "mapped_item_groups",
          ]),
          limit_page_length: 200,
        },
        ...withSilent(),
      }
    );

    if (Array.isArray(erpRows) && erpRows.length > 0) {
      const records: ProcurementCategory[] = erpRows.map((r) => {
        let mapped: string[] = [];
        if (typeof r.mapped_item_groups === "string" && r.mapped_item_groups.trim()) {
          try {
            const parsed = JSON.parse(r.mapped_item_groups);
            if (Array.isArray(parsed)) mapped = parsed;
          } catch {
            mapped = r.mapped_item_groups.split(",").map((s: string) => s.trim()).filter(Boolean);
          }
        }
        return {
          name: r.name || r.category_name,
          category_name: r.category_name || r.name,
          category_code: r.category_code || "",
          department: r.department || "General",
          description: r.description || "",
          status: r.status === "Inactive" ? "Inactive" : "Active",
          mapped_item_groups: mapped,
        };
      });
      setStoredCategories(records);
      return records;
    }
  } catch {
    // fallback if custom doctype is not yet created in ERP
  }

  return getStoredCategories();
}

/**
 * 2. Create Procurement Category
 */
export async function createProcurementCategory(
  payload: CreateCategoryPayload
): Promise<ProcurementCategory> {
  const name = payload.category_name.trim();
  if (!name) throw new Error("Category Name is required");

  const list = getStoredCategories();
  if (list.some((c) => c.category_name.toLowerCase() === name.toLowerCase())) {
    throw new Error(`Category "${name}" already exists`);
  }

  const existingCodes = list.map((c) => c.category_code).filter(Boolean);
  const dept = payload.department?.trim() || "General";

  let finalCode = payload.category_code?.trim();
  if (!finalCode) {
    finalCode = generateCategoryCode(dept, name, existingCodes);
  } else {
    // If manual code collides, ensure uniqueness
    let counter = 1;
    let testCode = finalCode;
    while (existingCodes.includes(testCode)) {
      testCode = `${finalCode}-${String(counter++).padStart(2, "0")}`;
    }
    finalCode = testCode;
  }

  const newCat: ProcurementCategory = {
    name,
    category_name: name,
    category_code: finalCode,
    department: dept,
    description: payload.description?.trim() || "",
    status: payload.status || "Active",
    mapped_item_groups: payload.mapped_item_groups || [],
  };

  try {
    await apiPost(
      buildResourceUrl("BidSphere Procurement Category"),
      {
        doctype: "BidSphere Procurement Category",
        category_name: newCat.category_name,
        category_code: newCat.category_code,
        department: newCat.department,
        description: newCat.description,
        status: newCat.status,
        mapped_item_groups: JSON.stringify(newCat.mapped_item_groups),
      },
      withSilent()
    );
  } catch {
    // fallback persistence
  }

  list.push(newCat);
  setStoredCategories(list);

  await recordCategoryAuditLog(
    "Create",
    name,
    `Created Procurement Category "${name}" (${newCat.category_code}) mapped to ${newCat.mapped_item_groups.length} Item Groups.`
  );

  return newCat;
}

/**
 * 3. Update Procurement Category
 */
export async function updateProcurementCategory(
  name: string,
  payload: UpdateCategoryPayload
): Promise<ProcurementCategory> {
  const list = getStoredCategories();
  const idx = list.findIndex(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.category_name.toLowerCase() === name.toLowerCase()
  );
  if (idx === -1) throw new Error(`Category "${name}" not found`);

  const current = list[idx];
  // Requirement: "Never silently change an existing category code when its name changes."
  const categoryCode = payload.category_code !== undefined
    ? payload.category_code.trim()
    : current.category_code;

  const updated: ProcurementCategory = {
    ...current,
    ...payload,
    name: current.name,
    category_name: payload.category_name?.trim() || current.category_name,
    category_code: categoryCode,
    department: payload.department?.trim() || current.department,
    description: payload.description !== undefined ? payload.description.trim() : current.description,
    status: payload.status || current.status,
    mapped_item_groups: payload.mapped_item_groups ?? current.mapped_item_groups,
  };

  try {
    await apiPut(
      buildResourceUrl("BidSphere Procurement Category", current.name),
      {
        category_name: updated.category_name,
        category_code: updated.category_code,
        department: updated.department,
        description: updated.description,
        status: updated.status,
        mapped_item_groups: JSON.stringify(updated.mapped_item_groups),
      },
      withSilent()
    );
  } catch {
    // fallback persistence
  }

  list[idx] = updated;
  setStoredCategories(list);

  await recordCategoryAuditLog(
    "Update",
    name,
    `Updated Procurement Category "${name}" details and item group mappings.`
  );

  return updated;
}

/**
 * Recalculate Category Code Preview without reserving sequence
 */
export async function getCategoryCodePreview(
  categoryName: string
): Promise<string> {
  const list = await listProcurementCategories();
  const existingCodes = list.map((c) => c.category_code).filter(Boolean);
  return generateCategoryCode(categoryName, existingCodes);
}

/**
 * Map an Item Group to a Category
 */
export async function mapItemGroupToCategory(
  categoryName: string,
  itemGroupName: string
): Promise<ProcurementCategory> {
  const list = await listProcurementCategories();
  const cat = list.find(
    (c) => c.name.toLowerCase() === categoryName.toLowerCase() || c.category_name.toLowerCase() === categoryName.toLowerCase()
  );
  if (!cat) throw new Error(`Category "${categoryName}" not found`);
  if (!cat.mapped_item_groups.includes(itemGroupName)) {
    return updateProcurementCategory(cat.name, {
      mapped_item_groups: [...cat.mapped_item_groups, itemGroupName],
    });
  }
  return cat;
}

/**
 * Remove an Item Group mapping from a Category
 */
export async function removeItemGroupMapping(
  categoryName: string,
  itemGroupName: string
): Promise<ProcurementCategory> {
  const list = await listProcurementCategories();
  const cat = list.find(
    (c) => c.name.toLowerCase() === categoryName.toLowerCase() || c.category_name.toLowerCase() === categoryName.toLowerCase()
  );
  if (!cat) throw new Error(`Category "${categoryName}" not found`);
  return updateProcurementCategory(cat.name, {
    mapped_item_groups: cat.mapped_item_groups.filter((g) => g !== itemGroupName),
  });
}

function unwrapResponse<T>(payload: unknown, fallback: T): T {
  if (!payload) return fallback;
  if (Array.isArray(payload)) return payload as unknown as T;
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.data)) return obj.data as unknown as T;
    if (Array.isArray(obj.message)) return obj.message as unknown as T;
  }
  return fallback;
}

/**
 * List all Item Groups directly from the ERPNext Item Group DocType.
 * Guaranteed safe fields only: name, item_group_name, parent_item_group, is_group.
 * Supports pagination across large master catalogs.
 */
export async function listAllItemGroups(): Promise<ItemGroupRecord[]> {
  try {
    let allRows: any[] = [];
    let start = 0;
    const pageLength = 500;

    while (true) {
      const raw = await apiGet<unknown>(buildResourceUrl("Item Group"), {
        params: {
          fields: JSON.stringify([
            "name",
            "item_group_name",
            "parent_item_group",
            "is_group",
          ]),
          limit_start: start,
          limit_page_length: pageLength,
          order_by: "item_group_name asc",
        },
      });

      const rows = unwrapResponse<any[]>(raw, []);
      if (!Array.isArray(rows) || rows.length === 0) break;
      allRows = allRows.concat(rows);
      if (rows.length < pageLength) break;
      start += pageLength;
      if (start > 5000) break;
    }

    return allRows.map((g) => ({
      name: g.name,
      item_group_name: g.item_group_name || g.name,
      parent_item_group:
        g.parent_item_group ||
        (g.name === "All Item Groups" ? null : "All Item Groups"),
      is_group: Number(g.is_group) || 0,
      description: g.description || null,
      disabled: Number(g.disabled) || 0,
    }));
  } catch (err) {
    console.error("[procurementCategoryService] Failed to list Item Groups:", err);
    throw err;
  }
}

/**
 * 4. List Item Groups Mapped to a Category
 * Resolves both direct mappings and hierarchical child item groups.
 */
export async function listItemGroupsByCategory(categoryName: string): Promise<ItemGroupRecord[]> {
  if (!categoryName || !categoryName.trim()) return [];
  const categories = await listProcurementCategories();
  const norm = categoryName.trim().toLowerCase();
  const cat = categories.find(
    (c) =>
      c.name.toLowerCase() === norm ||
      c.category_name.toLowerCase() === norm ||
      (c.category_code && c.category_code.toLowerCase() === norm)
  );

  const mappedNames = new Set(
    (cat?.mapped_item_groups || []).map((m) => m.trim().toLowerCase())
  );

  try {
    const allGroups = await listAllItemGroups();

    // Recursive descendant resolution:
    // When a parent group (e.g. "Direct Procurement", "Packaging", "Tools & Accessories")
    // is mapped to a Category, recursively include all its child groups in the tree.
    const targetGroupNames = new Set<string>(mappedNames);
    let addedMore = true;
    while (addedMore) {
      addedMore = false;
      for (const g of allGroups) {
        if (g.parent_item_group) {
          const parentNorm = g.parent_item_group.trim().toLowerCase();
          if (targetGroupNames.has(parentNorm)) {
            const gName = g.name.trim().toLowerCase();
            if (!targetGroupNames.has(gName)) {
              targetGroupNames.add(gName);
              if (g.item_group_name) {
                targetGroupNames.add(g.item_group_name.trim().toLowerCase());
              }
              addedMore = true;
            }
          }
        }
      }
    }

    const filtered = allGroups.filter((g) => {
      if (g.disabled === 1) return false;
      const gName = g.name.trim().toLowerCase();
      const gLabel = (g.item_group_name || "").trim().toLowerCase();
      const isMapped = targetGroupNames.has(gName) || targetGroupNames.has(gLabel);
      if (!isMapped) return false;
      // In ERPNext, items are assigned to non-root, selectable item groups.
      // "All Item Groups" is a system root node and not an item selector.
      if (g.name === "All Item Groups") return false;
      return true;
    });

    if (filtered.length > 0) return filtered;
  } catch (err) {
    console.warn("[listItemGroupsByCategory] Failed to query ERPNext, checking category mappings:", err);
  }

  if (cat && cat.mapped_item_groups.length > 0) {
    return cat.mapped_item_groups
      .filter((m) => m !== "All Item Groups")
      .map((m) => ({
        name: m,
        item_group_name: m,
        parent_item_group: "All Item Groups",
        is_group: 0,
        disabled: 0,
      }));
  }

  return [];
}

/**
 * 5. Create Item Group in ERPNext
 */
export async function createItemGroup(payload: {
  item_group_name: string;
  parent_item_group?: string;
  is_group?: boolean;
  description?: string;
  category_mapping?: string;
}): Promise<ItemGroupRecord> {
  const name = payload.item_group_name.trim();
  if (!name) throw new Error("Item Group Name is required");

  const doc = {
    doctype: "Item Group",
    item_group_name: name,
    parent_item_group: payload.parent_item_group?.trim() || "All Item Groups",
    is_group: payload.is_group ? 1 : 0,
    description: payload.description?.trim() || "",
  };

  const created = await apiPost<any>(
    buildResourceUrl("Item Group"),
    doc
  );

  const raw = (created as any)?.data || created;
  const record: ItemGroupRecord = {
    name: raw?.name || name,
    item_group_name: raw?.item_group_name || name,
    parent_item_group: raw?.parent_item_group || doc.parent_item_group,
    is_group: Number(raw?.is_group ?? doc.is_group),
    description: raw?.description || doc.description,
    disabled: Number(raw?.disabled ?? 0),
  };

  // If a category mapping was specified, update category's mapped_item_groups
  if (payload.category_mapping) {
    const categories = await listProcurementCategories();
    const cat = categories.find(
      (c) => c.name.toLowerCase() === payload.category_mapping!.toLowerCase() ||
        c.category_name.toLowerCase() === payload.category_mapping!.toLowerCase()
    );
    if (cat && !cat.mapped_item_groups.includes(name)) {
      await updateProcurementCategory(cat.name, {
        mapped_item_groups: [...cat.mapped_item_groups, name],
      });
    }
  }

  await recordCategoryAuditLog(
    "Create",
    name,
    `Created Item Group "${name}" under parent "${doc.parent_item_group}".`
  );

  return record;
}

/**
 * Prevent circular hierarchy: returns all descendant group names recursively.
 */
export function getDescendantGroupNames(
  groupName: string,
  allGroups: Array<{ name: string; item_group_name?: string; parent_item_group?: string | null }>
): Set<string> {
  const descendants = new Set<string>();
  const queue = [groupName.trim().toLowerCase()];
  while (queue.length > 0) {
    const current = queue.shift()!;
    for (const g of allGroups) {
      const parent = (g.parent_item_group || "").trim().toLowerCase();
      const gName = g.name.trim().toLowerCase();
      if (parent === current && !descendants.has(gName)) {
        descendants.add(gName);
        if (g.item_group_name) {
          descendants.add(g.item_group_name.trim().toLowerCase());
        }
        queue.push(gName);
      }
    }
  }
  return descendants;
}

/**
 * Update an existing ERPNext Item Group.
 */
export async function updateItemGroup(
  name: string,
  payload: {
    item_group_name?: string;
    parent_item_group?: string;
    is_group?: boolean;
    description?: string;
    disabled?: number;
    category_mapping?: string;
  }
): Promise<ItemGroupRecord> {
  const updates: Record<string, unknown> = {};
  if (payload.item_group_name !== undefined) {
    updates.item_group_name = payload.item_group_name.trim();
  }
  if (payload.parent_item_group !== undefined) {
    updates.parent_item_group = payload.parent_item_group.trim() || "All Item Groups";
  }
  if (payload.is_group !== undefined) {
    updates.is_group = payload.is_group ? 1 : 0;
  }
  if (payload.description !== undefined) {
    updates.description = payload.description.trim();
  }
  if (payload.disabled !== undefined) {
    updates.disabled = payload.disabled;
  }

  const updated = await apiPut<any>(
    buildResourceUrl("Item Group", name),
    updates
  );

  const raw = (updated as any)?.data || updated;
  const record: ItemGroupRecord = {
    name: raw?.name || name,
    item_group_name: raw?.item_group_name || updates.item_group_name || name,
    parent_item_group: raw?.parent_item_group || updates.parent_item_group || null,
    is_group: Number(raw?.is_group ?? updates.is_group ?? 0),
    description: raw?.description || updates.description || null,
    disabled: Number(raw?.disabled ?? updates.disabled ?? 0),
  };

  if (payload.category_mapping) {
    await mapItemGroupToCategory(payload.category_mapping, name);
  }

  await recordCategoryAuditLog(
    "Update",
    name,
    `Updated Item Group "${name}" properties in ERPNext.`
  );

  return record;
}

/**
 * 6. List Items belonging to an Item Group
 */
export async function listItemsByGroup(itemGroupName: string): Promise<ItemMasterRecord[]> {
  const group = itemGroupName.trim();
  if (!group) return [];

  try {
    const items = await apiGet<ItemMasterRecord[]>(
      buildResourceUrl("Item"),
      {
        params: {
          filters: JSON.stringify([
            ["item_group", "=", group],
            ["disabled", "=", 0],
          ]),
          fields: JSON.stringify([
            "name",
            "item_code",
            "item_name",
            "item_group",
            "stock_uom",
            "description",
            "disabled",
            "custom_procurement_category",
            "custom_procurement_type",
          ]),
          limit_page_length: 1000,
          order_by: "item_name asc",
        },
        ...withSilent(),
      }
    );
    return items || [];
  } catch {
    return [];
  }
}

/**
 * 7. Get Item Details
 */
export async function getItemDetails(itemCode: string): Promise<ItemMasterRecord> {
  const code = itemCode.trim();
  if (!code) throw new Error("Item Code is required");

  const item = await apiGet<ItemMasterRecord>(
    buildResourceUrl("Item", code)
  );
  return item;
}

/**
 * 8. Create Item in ERPNext
 */
export async function createItem(payload: CreateItemPayload): Promise<ItemMasterRecord> {
  const code = (payload.item_code || "").trim();
  if (!code) throw new Error("Item Code is required");

  if (payload.item_name !== undefined && !payload.item_name.trim()) {
    throw new Error("Item Name is required");
  }
  const name = payload.item_name?.trim() || code;
  if (!name) throw new Error("Item Name is required");

  const group = (payload.item_group || "").trim();
  if (!group) throw new Error("Item Group is required");

  const doc: Record<string, unknown> = {
    doctype: "Item",
    item_code: code,
    item_name: name,
    item_group: group,
    stock_uom: payload.stock_uom?.trim() || "Nos",
    description: payload.description?.trim() || name,
    is_stock_item: payload.is_stock_item !== false ? 1 : 0,
    is_fixed_asset: payload.is_fixed_asset ? 1 : 0,
  };

  if (payload.procurement_category?.trim()) {
    doc.custom_procurement_category = payload.procurement_category.trim();
  }
  if (payload.procurement_type?.trim()) {
    doc.custom_procurement_type = payload.procurement_type.trim();
  }
  if (payload.standard_rate !== undefined && !isNaN(payload.standard_rate)) {
    doc.standard_rate = payload.standard_rate;
  }
  if (payload.brand?.trim()) {
    doc.brand = payload.brand.trim();
  }
  if (payload.manufacturer?.trim()) {
    doc.manufacturer = payload.manufacturer.trim();
  }
  if (payload.reorder_level !== undefined && !isNaN(payload.reorder_level)) {
    doc.safety_stock = payload.reorder_level;
  }
  if (payload.min_order_qty !== undefined && !isNaN(payload.min_order_qty)) {
    doc.min_order_qty = payload.min_order_qty;
  }
  if (payload.default_warehouse?.trim()) {
    doc.default_warehouse = payload.default_warehouse.trim();
  }

  try {
    const created = await apiPost<any>(
      buildResourceUrl("Item"),
      doc
    );
    const raw = (created as any)?.data || created;
    return raw as ItemMasterRecord;
  } catch (err) {
    // If custom fields fail, retry with core ERPNext Item schema
    if (doc.custom_procurement_category || doc.custom_procurement_type) {
      delete doc.custom_procurement_category;
      delete doc.custom_procurement_type;
      const created = await apiPost<any>(
        buildResourceUrl("Item"),
        doc
      );
      const raw = (created as any)?.data || created;
      return raw as ItemMasterRecord;
    }
    throw err;
  }
}
