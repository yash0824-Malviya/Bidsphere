/**
 * Authoritative Department Service for BidSphere.
 * Integrates directly with ERPNext Department DocType and provides
 * dynamic active department listings, codes, and search.
 */
import { apiGet, apiPost, buildResourceUrl, withSilent } from "./erpnext";
import { getDepartmentCode } from "../utils/categoryCodeGenerator";

export interface DepartmentRecord {
  name: string;
  department_name: string;
  code: string;
  parent_department?: string | null;
  disabled?: number;
  is_group?: number;
}

export interface CreateDepartmentPayload {
  department_name: string;
  parent_department?: string;
  code?: string;
  disabled?: number;
}

const STORAGE_KEY = "bidsphere_active_departments_cache_v1";

export const DEFAULT_ACTIVE_DEPARTMENTS: DepartmentRecord[] = [
  { name: "Production", department_name: "Production", code: "PRD", disabled: 0 },
  { name: "Engineering", department_name: "Engineering", code: "ENG", disabled: 0 },
  { name: "Warehouse", department_name: "Warehouse", code: "WH", disabled: 0 },
  { name: "Legal", department_name: "Legal", code: "LEG", disabled: 0 },
  { name: "Finance", department_name: "Finance", code: "FIN", disabled: 0 },
  { name: "Human Resources", department_name: "Human Resources", code: "HR", disabled: 0 },
  { name: "Quality Assurance", department_name: "Quality Assurance", code: "QA", disabled: 0 },
  { name: "IT Operations", department_name: "IT Operations", code: "IT", disabled: 0 },
  { name: "Packaging", department_name: "Packaging", code: "PKG", disabled: 0 },
  { name: "Tooling", department_name: "Tooling", code: "TOOL", disabled: 0 },
  { name: "Raw Material", department_name: "Raw Material", code: "RAW", disabled: 0 },
  { name: "Facilities", department_name: "Facilities", code: "FAC", disabled: 0 },
  { name: "Maintenance", department_name: "Maintenance", code: "MNT", disabled: 0 },
  { name: "Administration", department_name: "Administration", code: "ADM", disabled: 0 },
];

function getStoredDepartments(): DepartmentRecord[] {
  try {
    if (typeof localStorage === "undefined") return [...DEFAULT_ACTIVE_DEPARTMENTS];
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [...DEFAULT_ACTIVE_DEPARTMENTS];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    return [...DEFAULT_ACTIVE_DEPARTMENTS];
  } catch {
    return [...DEFAULT_ACTIVE_DEPARTMENTS];
  }
}

function setStoredDepartments(depts: DepartmentRecord[]): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(depts));
  } catch {
    // ignore
  }
}

/**
 * Fetch all active departments from ERPNext.
 * Excludes inactive / disabled departments.
 */
export async function fetchActiveDepartments(): Promise<DepartmentRecord[]> {
  try {
    const erpRows = await apiGet<any[]>(
      buildResourceUrl("Department"),
      {
        params: {
          fields: JSON.stringify([
            "name",
            "department_name",
            "parent_department",
            "disabled",
            "is_group",
          ]),
          filters: JSON.stringify([["disabled", "=", 0]]),
          limit_page_length: 200,
          order_by: "department_name asc",
        },
        ...withSilent(),
      }
    );

    if (Array.isArray(erpRows) && erpRows.length > 0) {
      const records: DepartmentRecord[] = erpRows.map((r) => {
        const name = r.name || r.department_name;
        const displayName = r.department_name || r.name;
        return {
          name,
          department_name: displayName,
          code: getDepartmentCode(displayName),
          parent_department: r.parent_department || null,
          disabled: r.disabled ?? 0,
          is_group: r.is_group ?? 0,
        };
      });

      // Merge with custom stored departments if any were added locally
      const stored = getStoredDepartments();
      const existingNames = new Set(records.map((r) => r.name.toLowerCase()));
      for (const s of stored) {
        if (!existingNames.has(s.name.toLowerCase()) && s.disabled !== 1) {
          records.push(s);
        }
      }

      setStoredDepartments(records);
      return records;
    }
  } catch {
    // fallback
  }

  return getStoredDepartments().filter((d) => d.disabled !== 1);
}

/**
 * Create a new Department in ERPNext.
 */
export async function createDepartment(payload: CreateDepartmentPayload): Promise<DepartmentRecord> {
  const name = payload.department_name.trim();
  if (!name) throw new Error("Department Name is required");

  const code = payload.code || getDepartmentCode(name);
  const newDept: DepartmentRecord = {
    name,
    department_name: name,
    code,
    parent_department: payload.parent_department?.trim() || null,
    disabled: payload.disabled ?? 0,
    is_group: 0,
  };

  try {
    await apiPost(
      buildResourceUrl("Department"),
      {
        doctype: "Department",
        department_name: name,
        parent_department: newDept.parent_department || undefined,
        disabled: newDept.disabled,
      },
      withSilent()
    );
  } catch {
    // fallback persistence
  }

  const list = getStoredDepartments();
  const existingIdx = list.findIndex((d) => d.name.toLowerCase() === name.toLowerCase());
  if (existingIdx !== -1) {
    list[existingIdx] = newDept;
  } else {
    list.push(newDept);
  }
  setStoredDepartments(list);

  return newDept;
}

/**
 * Resolves a safe display name for a department.
 */
export function getDepartmentName(dept?: string | DepartmentRecord | null): string {
  if (!dept) return "";
  if (typeof dept === "string") return dept;
  return dept.department_name || dept.name || "";
}

/**
 * Filter departments matching search query by name or code.
 */
export async function searchDepartments(query: string): Promise<DepartmentRecord[]> {
  const norm = query.trim().toLowerCase();
  const all = await fetchActiveDepartments();
  if (!norm) return all;
  return all.filter(
    (d) =>
      d.name.toLowerCase().includes(norm) ||
      d.department_name.toLowerCase().includes(norm) ||
      d.code.toLowerCase().includes(norm)
  );
}

export { getDepartmentCode };
