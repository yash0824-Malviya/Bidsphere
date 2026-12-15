import {
  apiGet,
  apiPost,
  apiPut,
  buildResourceUrl,
  withSilent,
} from "./erpnext";

export interface ItemGroupRecord {
  name: string;
  item_group_name: string;
  parent_item_group?: string | null;
  is_group: number;
  description?: string | null;
  custom_department?: string | null;
  disabled?: number;
  item_count?: number;
}

export interface CategoryTreeItem extends ItemGroupRecord {
  department: string;
  subcategories: ItemGroupRecord[];
}

export interface CreateCategoryPayload {
  item_group_name: string;
  parent_item_group?: string;
  is_group?: boolean;
  description?: string;
  department?: string;
}

export interface UpdateCategoryPayload {
  item_group_name?: string;
  parent_item_group?: string;
  is_group?: boolean;
  description?: string;
  department?: string;
  disabled?: number;
}

const DEPT_CATEGORY_MAP_KEY = "bidsphere_department_categories_v2";

/** Standard Warehouse Categories and Subcategories required by specification */
export const STANDARD_WAREHOUSE_CATEGORIES: Array<{
  name: string;
  description: string;
  subcategories: string[];
}> = [
  {
    name: "Electrical Equipment",
    description: "Electrical infrastructure, switchgear, cabling, fixtures, and power units",
    subcategories: [
      "Cables & Wiring",
      "Switchgear & Circuit Breakers",
      "Lighting & Fixtures",
      "Transformers & Power Panels",
      "Motors & Drives (Electrical)",
    ],
  },
  {
    name: "Mechanical Equipment",
    description: "Pumps, valves, mechanical actuators, compressors, and transmissions",
    subcategories: [
      "Pumps & Compressors",
      "Valves & Actuators",
      "Bearings & Bushings",
      "Gears & Transmissions",
      "Pneumatic & Hydraulic Parts",
    ],
  },
  {
    name: "Safety Equipment",
    description: "PPE, fire protection, emergency supplies, and workplace safety compliance",
    subcategories: [
      "PPE - Personal Protective Equipment",
      "Fire Extinguishers & Suppression",
      "Safety Signage & Barriers",
      "First Aid & Emergency Response",
      "Gas Detectors & Monitors",
    ],
  },
  {
    name: "Tools & Accessories",
    description: "Hand tools, power machinery, precision instruments, and hardware accessories",
    subcategories: [
      "Hand Tools",
      "Power Tools",
      "Measurement & Calibration",
      "Fasteners, Bolts & Screws",
      "Tool Storage & Workbenches",
    ],
  },
  {
    name: "Maintenance Materials",
    description: "Consumables, industrial lubricants, adhesives, filters, and plant supplies",
    subcategories: [
      "Lubricants & Industrial Oils",
      "Sealants, Gaskets & Adhesives",
      "Filters & Filter Cartridges",
      "Industrial Cleaning Supplies",
      "Paints & Protective Coatings",
    ],
  },
  {
    name: "Building Materials",
    description: "Structural items, concrete, insulation, architectural fittings, and roofing",
    subcategories: [
      "Structural Steel & Sections",
      "Cement & Concrete",
      "Insulation & Waterproofing",
      "Roofing & Cladding",
      "Pipes & Plumbing Fittings",
    ],
  },
];

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage !== "undefined") {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/** Read department-to-category associations */
export function getDepartmentCategoryMap(): Record<string, string> {
  const storage = getLocalStorage();
  try {
    const raw = storage ? storage.getItem(DEPT_CATEGORY_MAP_KEY) : null;
    const stored = raw ? JSON.parse(raw) : {};

    // Ensure standard Warehouse categories default to Warehouse
    for (const cat of STANDARD_WAREHOUSE_CATEGORIES) {
      if (!stored[cat.name]) {
        stored[cat.name] = "Warehouse";
      }
      for (const sub of cat.subcategories) {
        if (!stored[sub]) {
          stored[sub] = "Warehouse";
        }
      }
    }
    return stored;
  } catch {
    const defaults: Record<string, string> = {};
    for (const cat of STANDARD_WAREHOUSE_CATEGORIES) {
      defaults[cat.name] = "Warehouse";
      for (const sub of cat.subcategories) {
        defaults[sub] = "Warehouse";
      }
    }
    return defaults;
  }
}

/** Save department assignment for a category */
export function setDepartmentForCategory(categoryName: string, department: string): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    const map = getDepartmentCategoryMap();
    map[categoryName] = department;
    storage.setItem(DEPT_CATEGORY_MAP_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

/** Record change in Audit Trail */
export async function recordCategoryAuditLog(
  action: "Create" | "Update" | "Status Change",
  categoryName: string,
  details: string
): Promise<void> {
  try {
    await apiPost(
      buildResourceUrl("Activity Log"),
      {
        doctype: "Activity Log",
        subject: `Category ${action}: ${categoryName}`,
        content: details,
        reference_doctype: "Item Group",
        reference_name: categoryName,
        operation: action === "Create" ? "Insert" : "Update",
      },
      withSilent()
    );
  } catch {
    // fallback if Activity Log direct write is restricted
  }
}

/**
 * Fetch usage count per item_group across the Item master in ERPNext.
 */
export async function getCategoryItemUsage(): Promise<Record<string, number>> {
  try {
    const rows = await apiGet<Array<{ item_group?: string }>>(
      buildResourceUrl("Item"),
      {
        params: {
          fields: JSON.stringify(["item_group"]),
          limit_page_length: 2000,
        },
        ...withSilent(),
      }
    );

    const usage: Record<string, number> = {};
    for (const r of rows ?? []) {
      if (r.item_group) {
        usage[r.item_group] = (usage[r.item_group] || 0) + 1;
      }
    }
    return usage;
  } catch (error) {
    console.error("[CategoryManagement] Failed to fetch item usage:", error);
    return {};
  }
}

function unwrap<T>(value: unknown, fallback: T): T {
  if (Array.isArray(value)) return value as T;
  if (value && typeof value === "object") {
    const env = value as { data?: unknown; message?: unknown };
    if (Array.isArray(env.data)) return env.data as T;
    if (Array.isArray(env.message)) return env.message as T;
  }
  return fallback;
}

/**
 * Fetch all ERPNext Item Groups and structure them into Category / Subcategory hierarchy with department mappings.
 */
export async function getCategoryHierarchy(departmentFilter?: string): Promise<CategoryTreeItem[]> {
  try {
    const [rawGroups, usageMap] = await Promise.all([
      apiGet<unknown>(
        buildResourceUrl("Item Group"),
        {
          params: {
            fields: JSON.stringify([
              "name",
              "item_group_name",
              "parent_item_group",
              "is_group",
            ]),
            limit_page_length: 500,
            order_by: "item_group_name asc",
          },
        }
      ),
      getCategoryItemUsage().catch(() => ({} as Record<string, number>)),
    ]);

    const groups = unwrap<ItemGroupRecord[]>(rawGroups, []);
    const deptMap = getDepartmentCategoryMap();
    const usage = (usageMap || {}) as Record<string, number>;

    // Map ERP groups to records with usage count
    const enrichedGroups: ItemGroupRecord[] = groups.map((g) => ({
      ...g,
      item_count: usage[g.name] || usage[g.item_group_name] || 0,
      custom_department: deptMap[g.name] || deptMap[g.item_group_name] || (g.name.toLowerCase().includes("warehouse") ? "Warehouse" : "General"),
    }));

    // Separate into root categories and subcategories
    const rootCategories: CategoryTreeItem[] = [];
    const childrenMap = new Map<string, ItemGroupRecord[]>();

    for (const g of enrichedGroups) {
      if (g.name === "All Item Groups") continue;
      const parent = g.parent_item_group;
      if (!parent || parent === "All Item Groups") {
        rootCategories.push({
          ...g,
          department: g.custom_department || "General",
          subcategories: [],
        });
      } else {
        const existing = childrenMap.get(parent) || [];
        existing.push(g);
        childrenMap.set(parent, existing);
      }
    }

    // Attach children to parents
    for (const root of rootCategories) {
      root.subcategories = childrenMap.get(root.name) || [];
      // If root category has subcategories, update department of subcategories if not set
      for (const sub of root.subcategories) {
        if (!deptMap[sub.name]) {
          sub.custom_department = root.department;
        }
      }
    }

    // For any orphaned subcategories whose parent isn't in rootCategories, add them
    const rootNames = new Set(rootCategories.map((r) => r.name));
    for (const [parentName, children] of childrenMap.entries()) {
      if (!rootNames.has(parentName)) {
        for (const child of children) {
          rootCategories.push({
            ...child,
            department: child.custom_department || "General",
            subcategories: [],
          });
        }
      }
    }

    // Filter by department if specified
    if (departmentFilter && departmentFilter !== "all") {
      return rootCategories.filter(
        (c) =>
          c.department.toLowerCase() === departmentFilter.toLowerCase() ||
          c.subcategories.some(
            (sub) =>
              (sub.custom_department || "").toLowerCase() === departmentFilter.toLowerCase()
          )
      );
    }

    return rootCategories;
  } catch (error) {
    console.error("[CategoryManagement] Failed to fetch item groups:", error);
    return [];
  }
}

/**
 * Fetch Warehouse specific categories and their subcategories.
 */
export async function getWarehouseCategories(): Promise<CategoryTreeItem[]> {
  const all = await getCategoryHierarchy();
  const warehouseList = all.filter((c) => c.department.toLowerCase() === "warehouse");

  // If no warehouse categories exist in ERP yet, return standard warehouse structure
  if (warehouseList.length === 0) {
    return STANDARD_WAREHOUSE_CATEGORIES.map((std) => ({
      name: std.name,
      item_group_name: std.name,
      parent_item_group: "All Item Groups",
      is_group: 1,
      description: std.description,
      department: "Warehouse",
      custom_department: "Warehouse",
      disabled: 0,
      item_count: 0,
      subcategories: std.subcategories.map((sub) => ({
        name: sub,
        item_group_name: sub,
        parent_item_group: std.name,
        is_group: 0,
        description: `${std.name} subcategory`,
        custom_department: "Warehouse",
        disabled: 0,
        item_count: 0,
      })),
    }));
  }

  return warehouseList;
}

/**
 * Create a new Item Group (Category or Subcategory) and associate to department.
 */
export async function createCategory(
  payload: CreateCategoryPayload
): Promise<ItemGroupRecord> {
  const isGroup = payload.is_group ? 1 : 0;
  const parent = payload.parent_item_group?.trim() || "All Item Groups";
  const dept = payload.department?.trim() || "Warehouse";

  const doc = {
    doctype: "Item Group",
    item_group_name: payload.item_group_name.trim(),
    parent_item_group: parent,
    is_group: isGroup,
    description: payload.description?.trim() || "",
  };

  const response = await apiPost<ItemGroupRecord>(
    buildResourceUrl("Item Group"),
    doc
  );

  const finalName = response.name || payload.item_group_name.trim();
  setDepartmentForCategory(finalName, dept);

  await recordCategoryAuditLog(
    "Create",
    finalName,
    `Created category "${finalName}" under parent "${parent}" assigned to Department "${dept}"`
  );

  return response;
}

/**
 * Update an existing Item Group and department association.
 */
export async function updateCategory(
  name: string,
  payload: UpdateCategoryPayload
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

  const response = await apiPut<ItemGroupRecord>(
    buildResourceUrl("Item Group", name),
    updates
  );

  if (payload.department !== undefined) {
    setDepartmentForCategory(name, payload.department.trim());
  }

  await recordCategoryAuditLog(
    "Update",
    name,
    `Updated category "${name}" details and department assignments.`
  );

  return response;
}

/**
 * Activate or deactivate an Item Group.
 */
export async function setCategoryStatus(
  name: string,
  active: boolean
): Promise<ItemGroupRecord> {
  const result = await updateCategory(name, { disabled: active ? 0 : 1 });
  await recordCategoryAuditLog(
    "Status Change",
    name,
    `Category "${name}" ${active ? "activated" : "deactivated"} by Administrator`
  );
  return result;
}

/**
 * Auto-seed standard Warehouse categories and subcategories into ERPNext.
 */
export async function seedStandardWarehouseCategories(): Promise<number> {
  let createdCount = 0;

  for (const cat of STANDARD_WAREHOUSE_CATEGORIES) {
    try {
      await createCategory({
        item_group_name: cat.name,
        parent_item_group: "All Item Groups",
        is_group: true,
        description: cat.description,
        department: "Warehouse",
      });
      createdCount++;
    } catch {
      // Category may already exist; update department mapping
      setDepartmentForCategory(cat.name, "Warehouse");
    }

    for (const sub of cat.subcategories) {
      try {
        await createCategory({
          item_group_name: sub,
          parent_item_group: cat.name,
          is_group: false,
          description: `${cat.name} subcategory`,
          department: "Warehouse",
        });
        createdCount++;
      } catch {
        setDepartmentForCategory(sub, "Warehouse");
      }
    }
  }

  return createdCount;
}
