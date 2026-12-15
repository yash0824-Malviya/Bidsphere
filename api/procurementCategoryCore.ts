/**
 * Core business logic and persistence for Procurement Category, Item Group, and Item Master.
 */
import { readErpAdminConfig } from "./bomCore.js";

export interface ProcurementCategoryRecord {
  name: string;
  category_name: string;
  category_code: string;
  department?: string;
  description?: string;
  status: "Active" | "Inactive";
  mapped_item_groups: string[];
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

export class ProcurementCategoryError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number = 400) {
    super(message);
    this.name = "ProcurementCategoryError";
    this.statusCode = statusCode;
  }
}

export const INITIAL_PROCUREMENT_CATEGORIES: ProcurementCategoryRecord[] = [
  {
    name: "Production",
    category_name: "Production",
    category_code: "PRD-001",
    department: "Production",
    description: "Core direct production parts, assemblies, and manufactured components",
    status: "Active",
    mapped_item_groups: [
      "Auto Parts",
      "Brake Assembly",
      "Engine Parts",
      "Transmission Assembly",
      "Suspension System",
      "Products",
      "Mechanical",
    ],
  },
  {
    name: "Engineering",
    category_name: "Engineering",
    category_code: "ENG-001",
    department: "Engineering",
    description: "Electrical infrastructure, ignition components, wiring, and electronics",
    status: "Active",
    mapped_item_groups: [
      "Electrical Materials",
      "Ignition Components",
      "Electrical",
      "Electronics",
    ],
  },
  {
    name: "Packaging",
    category_name: "Packaging",
    category_code: "PAC-001",
    department: "Warehouse",
    description: "Packaging cartons, industrial wrapping, protective padding, and shipping containers",
    status: "Active",
    mapped_item_groups: ["Packaging", "Packaging Materials"],
  },
  {
    name: "Tooling",
    category_name: "Tooling",
    category_code: "TOO-001",
    department: "Production",
    description: "Molds, dies, jigs, precision cutting tools, and manufacturing tooling",
    status: "Active",
    mapped_item_groups: [
      "Tooling",
      "Tools & Accessories",
      "Hand Tools",
      "Power Tools",
    ],
  },
  {
    name: "Raw Material",
    category_name: "Raw Material",
    category_code: "RAW-001",
    department: "Production",
    description: "Sheet metals, ingots, raw plastics, polymers, and base feedstock",
    status: "Active",
    mapped_item_groups: ["Raw Material", "Raw Materials", "Metals"],
  },
  {
    name: "Electrical Equipment",
    category_name: "Electrical Equipment",
    category_code: "ELE-001",
    department: "Warehouse",
    description: "Electrical infrastructure, switchgear, cabling, fixtures, and power units",
    status: "Active",
    mapped_item_groups: [
      "Electrical Equipment",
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
    description: "Pumps, valves, mechanical actuators, compressors, and transmissions",
    status: "Active",
    mapped_item_groups: [
      "Mechanical Equipment",
      "Pumps & Compressors",
      "Valves & Actuators",
      "Bearings & Bushings",
    ],
  },
  {
    name: "Safety Equipment",
    category_name: "Safety Equipment",
    category_code: "SAF-001",
    department: "Warehouse",
    description: "PPE, fire protection, emergency supplies, and workplace safety compliance",
    status: "Active",
    mapped_item_groups: [
      "Safety Equipment",
      "PPE - Personal Protective Equipment",
      "Fire Extinguishers & Suppression",
    ],
  },
  {
    name: "Maintenance Materials",
    category_name: "Maintenance Materials",
    category_code: "MNT-001",
    department: "Maintenance",
    description: "Consumables, industrial lubricants, adhesives, filters, and plant supplies",
    status: "Active",
    mapped_item_groups: [
      "Maintenance Materials",
      "Lubricants & Industrial Oils",
      "Sealants, Gaskets & Adhesives",
    ],
  },
  {
    name: "Building Materials",
    category_name: "Building Materials",
    category_code: "BLD-001",
    department: "Facilities",
    description: "Structural items, concrete, insulation, architectural fittings, and roofing",
    status: "Active",
    mapped_item_groups: [
      "Building Materials",
      "Structural Steel & Sections",
      "Cement & Concrete",
    ],
  },
  {
    name: "Office Supplies",
    category_name: "Office Supplies",
    category_code: "OFF-001",
    department: "Administration",
    description: "Stationery, paper, printing supplies, and facility consumables",
    status: "Active",
    mapped_item_groups: ["Office Supplies", "Stationery", "Housekeeping"],
  },
  {
    name: "IT",
    category_name: "IT",
    category_code: "IT",
    department: "IT",
    description: "Hardware, computer peripherals, networking devices, and software licenses",
    status: "Active",
    mapped_item_groups: ["IT", "IT Equipment"],
  },
];

// In-process memory store for fast caching & offline fallback
let categoryMemoryStore: ProcurementCategoryRecord[] = [...INITIAL_PROCUREMENT_CATEGORIES];

export function getInMemoryCategories(): ProcurementCategoryRecord[] {
  return [...categoryMemoryStore];
}

export function setInMemoryCategories(categories: ProcurementCategoryRecord[]): void {
  categoryMemoryStore = [...categories];
}

export async function fetchErp<T>(
  path: string,
  options?: { method?: string; body?: unknown }
): Promise<T> {
  const cfg = readErpAdminConfig();
  const headers: Record<string, string> = {
    Authorization: `token ${cfg.key}:${cfg.secret}`,
    Accept: "application/json",
  };
  let body: BodyInit | undefined;
  if (options?.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(options.body);
  }

  const res = await fetch(`${cfg.baseUrl}${path}`, {
    method: options?.method || "GET",
    headers,
    body,
  });

  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const msg = data?.message || data?.exc_type || text || `ERP error ${res.status}`;
    throw new ProcurementCategoryError(msg, res.status);
  }

  return (data?.data ?? data) as T;
}

export async function listProcurementCategoriesCore(): Promise<ProcurementCategoryRecord[]> {
  try {
    const erpRows = await fetchErp<any[]>(
      `/api/resource/BidSphere Procurement Category?fields=["name","category_name","category_code","department","description","status","mapped_item_groups"]&limit_page_length=200`
    );

    if (Array.isArray(erpRows) && erpRows.length > 0) {
      const records: ProcurementCategoryRecord[] = erpRows.map((r) => {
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
      setInMemoryCategories(records);
      return records;
    }
  } catch {
    // If custom DocType not yet deployed in ERPNext, fallback to memory store
  }

  return getInMemoryCategories();
}

const KNOWN_DEPARTMENT_CODES: Record<string, string> = {
  production: "PRD",
  engineering: "ENG",
  warehouse: "WH",
  legal: "LEG",
  finance: "FIN",
  "human resources": "HR",
  hr: "HR",
  "quality assurance": "QA",
  quality: "QA",
  "it operations": "IT",
  it: "IT",
  packaging: "PAC",
  tooling: "TOO",
  "raw material": "RAW",
  "raw materials": "RAW",
  raw: "RAW",
  facilities: "FAC",
  maintenance: "MNT",
  administration: "ADM",
  admin: "ADM",
  logistics: "LOG",
  procurement: "PROC",
  sourcing: "SRC",
};

const KNOWN_CATEGORY_PREFIXES: Record<string, string> = {
  assembly: "ASM",
  electrical: "ELE",
  "safety equipment": "SAF",
  safety: "SAF",
  "contract management": "CON",
  contracts: "CON",
  payments: "PAY",
  payment: "PAY",
  recruitment: "REC",
  packaging: "PAC",
  tooling: "TOO",
  "raw material": "RAW",
  "raw materials": "RAW",
  raw: "RAW",
  mechanical: "MEC",
  "mechanical equipment": "MEC",
  "electrical equipment": "ELE",
  "maintenance materials": "MNT",
  "building materials": "BLD",
  "office supplies": "OFF",
  production: "PRD",
  engineering: "ENG",
};

export function getDepartmentCodeCore(department: string): string {
  const norm = department.trim().toLowerCase();
  if (!norm) return "GEN";
  if (KNOWN_DEPARTMENT_CODES[norm]) return KNOWN_DEPARTMENT_CODES[norm];
  const words = norm.replace(/[^a-z0-9\s]/gi, " ").split(/\s+/).filter(Boolean);
  if (words.length > 1) {
    return words.map((w) => w[0].toUpperCase()).join("").slice(0, 4);
  }
  const single = words[0] || "GEN";
  return single.slice(0, Math.min(4, Math.max(3, single.length))).toUpperCase();
}

export function getCategoryPrefixCore(categoryName: string): string {
  const norm = (categoryName || "").trim().toLowerCase();
  if (!norm) return "CAT";
  if (KNOWN_CATEGORY_PREFIXES[norm]) return KNOWN_CATEGORY_PREFIXES[norm];
  const words = norm.replace(/[^a-z0-9\s]/gi, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "CAT";
  const fullKey = words.join(" ");
  if (KNOWN_CATEGORY_PREFIXES[fullKey]) return KNOWN_CATEGORY_PREFIXES[fullKey];
  const primaryWord = words[0];
  if (KNOWN_CATEGORY_PREFIXES[primaryWord]) return KNOWN_CATEGORY_PREFIXES[primaryWord];
  const clean = primaryWord.replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (clean.length >= 3) return clean.slice(0, 3);
  return clean.padEnd(3, "X");
}

export function generateCategoryCodeCore(
  categoryNameOrDept: string,
  categoryNameOrExisting?: string | string[],
  maybeExisting?: string[]
): string {
  let categoryName = "";
  let existingCodes: string[] = [];

  if (Array.isArray(categoryNameOrExisting)) {
    categoryName = categoryNameOrDept || "";
    existingCodes = categoryNameOrExisting;
  } else if (typeof categoryNameOrExisting === "string") {
    categoryName = categoryNameOrExisting || categoryNameOrDept || "";
    existingCodes = maybeExisting || [];
  } else {
    categoryName = categoryNameOrDept || "";
    existingCodes = [];
  }

  const catPrefix = getCategoryPrefixCore(categoryName);
  const prefix = `${catPrefix}-`;

  let maxSeq = 0;
  for (const rawCode of existingCodes) {
    if (!rawCode) continue;
    const code = rawCode.trim().toUpperCase();
    if (code.startsWith(prefix)) {
      const remainder = code.slice(prefix.length);
      const num = parseInt(remainder, 10);
      if (!Number.isNaN(num) && num > maxSeq) {
        maxSeq = num;
      }
    }
  }

  const nextSeq = maxSeq + 1;
  const seqStr = String(nextSeq).padStart(3, "0");
  return `${prefix}${seqStr}`;
}

export async function createProcurementCategoryCore(payload: {
  category_name: string;
  category_code?: string;
  department?: string;
  description?: string;
  status?: "Active" | "Inactive";
  mapped_item_groups?: string[];
}): Promise<ProcurementCategoryRecord> {
  const name = payload.category_name.trim();
  if (!name) {
    throw new ProcurementCategoryError("Category Name is required", 400);
  }

  const existing = categoryMemoryStore.find(
    (c) => c.category_name.toLowerCase() === name.toLowerCase()
  );
  if (existing) {
    throw new ProcurementCategoryError(`Procurement Category "${name}" already exists`, 409);
  }

  const existingCodes = categoryMemoryStore.map((c) => c.category_code).filter(Boolean);

  let finalCode = payload.category_code?.trim();
  if (!finalCode) {
    finalCode = generateCategoryCodeCore(name, existingCodes);
  } else {
    // Validate uniqueness
    let counter = 1;
    let testCode = finalCode;
    while (existingCodes.includes(testCode)) {
      testCode = `${finalCode}-${String(counter++).padStart(2, "0")}`;
    }
    finalCode = testCode;
  }

  const newRecord: ProcurementCategoryRecord = {
    name,
    category_name: name,
    category_code: finalCode,
    department: payload.department?.trim() || undefined,
    description: payload.description?.trim() || "",
    status: payload.status || "Active",
    mapped_item_groups: payload.mapped_item_groups || [],
  };

  try {
    await fetchErp("/api/resource/BidSphere Procurement Category", {
      method: "POST",
      body: {
        doctype: "BidSphere Procurement Category",
        category_name: newRecord.category_name,
        category_code: newRecord.category_code,
        department: newRecord.department,
        description: newRecord.description,
        status: newRecord.status,
        mapped_item_groups: JSON.stringify(newRecord.mapped_item_groups),
      },
    });
  } catch {
    // Save in fallback store if ERP doc write fails
  }

  categoryMemoryStore.push(newRecord);
  return newRecord;
}

export async function updateProcurementCategoryCore(
  name: string,
  payload: Partial<ProcurementCategoryRecord>
): Promise<ProcurementCategoryRecord> {
  const list = getInMemoryCategories();
  const idx = list.findIndex(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.category_name.toLowerCase() === name.toLowerCase()
  );

  if (idx === -1) {
    throw new ProcurementCategoryError(`Category "${name}" not found`, 404);
  }

  const current = list[idx];
  // Requirement: "Never silently change an existing category code when its name changes."
  const categoryCode = payload.category_code !== undefined
    ? payload.category_code.trim()
    : current.category_code;

  const updated: ProcurementCategoryRecord = {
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
    await fetchErp(`/api/resource/BidSphere Procurement Category/${encodeURIComponent(current.name)}`, {
      method: "PUT",
      body: {
        category_name: updated.category_name,
        category_code: updated.category_code,
        department: updated.department,
        description: updated.description,
        status: updated.status,
        mapped_item_groups: JSON.stringify(updated.mapped_item_groups),
      },
    });
  } catch {
    // ERP write fallback
  }

  list[idx] = updated;
  setInMemoryCategories(list);
  return updated;
}

export async function listItemGroupsByCategoryCore(
  categoryName: string
): Promise<ItemGroupRecord[]> {
  const normCat = categoryName.trim().toLowerCase();
  const categories = await listProcurementCategoriesCore();
  const cat = categories.find(
    (c) => c.name.toLowerCase() === normCat || c.category_name.toLowerCase() === normCat
  );

  const rawMapped = cat?.mapped_item_groups || [];
  const mappedLower = new Set(rawMapped.map((m) => m.toLowerCase()));

  try {
    const allGroups = await fetchErp<ItemGroupRecord[]>(
      `/api/resource/Item Group?fields=["name","item_group_name","parent_item_group","is_group","description","disabled"]&limit_page_length=500&order_by=item_group_name asc`
    );

    const filtered = (allGroups || []).filter((g) => {
      const gName = g.name.toLowerCase();
      const gLabel = (g.item_group_name || "").toLowerCase();
      return mappedLower.has(gName) || mappedLower.has(gLabel);
    });

    if (filtered.length > 0) return filtered;
  } catch {
    // ignore
  }

  // If ERP groups cannot be fetched or no matches, return synthetic options from mapped names
  return rawMapped.map((name) => ({
    name,
    item_group_name: name,
    parent_item_group: "All Item Groups",
    is_group: 0,
    disabled: 0,
  }));
}

export async function listItemsByGroupCore(
  itemGroupName: string
): Promise<ItemMasterRecord[]> {
  const group = itemGroupName.trim();
  if (!group) return [];

  try {
    const items = await fetchErp<ItemMasterRecord[]>(
      `/api/resource/Item?filters=${encodeURIComponent(
        JSON.stringify([
          ["item_group", "=", group],
          ["disabled", "=", 0],
        ])
      )}&fields=["name","item_code","item_name","item_group","stock_uom","description","disabled","custom_procurement_category","custom_procurement_type"]&limit_page_length=500&order_by=item_name asc`
    );
    return items || [];
  } catch {
    return [];
  }
}

export async function getItemDetailsCore(
  itemCode: string
): Promise<ItemMasterRecord> {
  const code = itemCode.trim();
  if (!code) {
    throw new ProcurementCategoryError("Item Code is required", 400);
  }

  const item = await fetchErp<ItemMasterRecord>(
    `/api/resource/Item/${encodeURIComponent(code)}`
  );
  if (!item) {
    throw new ProcurementCategoryError(`Item "${code}" not found`, 404);
  }
  return item;
}

export async function createItemCore(payload: {
  item_code: string;
  item_name: string;
  item_group: string;
  stock_uom?: string;
  description?: string;
  procurement_category?: string;
  procurement_type?: string;
}): Promise<ItemMasterRecord> {
  const code = payload.item_code.trim();
  const name = payload.item_name.trim();
  const group = payload.item_group.trim();

  if (!code) throw new ProcurementCategoryError("Item Code is required", 400);
  if (!name) throw new ProcurementCategoryError("Item Name is required", 400);
  if (!group) throw new ProcurementCategoryError("Item Group is required", 400);

  const doc = {
    doctype: "Item",
    item_code: code,
    item_name: name,
    item_group: group,
    stock_uom: payload.stock_uom?.trim() || "Nos",
    description: payload.description?.trim() || name,
    is_stock_item: 1,
    custom_procurement_category: payload.procurement_category?.trim() || undefined,
    custom_procurement_type: payload.procurement_type?.trim() || "Direct",
  };

  const created = await fetchErp<ItemMasterRecord>("/api/resource/Item", {
    method: "POST",
    body: doc,
  });

  return created;
}
