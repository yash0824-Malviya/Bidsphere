import { describe, it, expect, beforeEach } from "vitest";

const store = new Map<string, string>();
const localStorageMock = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, val: string) => store.set(key, String(val)),
  removeItem: (key: string) => store.delete(key),
  clear: () => store.clear(),
};
Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  writable: true,
});

import {
  fetchActiveDepartments,
  createDepartment,
  getDepartmentName,
  searchDepartments,
  DEFAULT_ACTIVE_DEPARTMENTS,
} from "./departmentService";

describe("Department Service", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("returns active departments with generated codes", async () => {
    const depts = await fetchActiveDepartments();
    expect(depts.length).toBeGreaterThanOrEqual(DEFAULT_ACTIVE_DEPARTMENTS.length);

    const prd = depts.find((d) => d.name === "Production");
    expect(prd).toBeDefined();
    expect(prd?.code).toBe("PRD");

    const eng = depts.find((d) => d.name === "Engineering");
    expect(eng).toBeDefined();
    expect(eng?.code).toBe("ENG");

    const wh = depts.find((d) => d.name === "Warehouse");
    expect(wh).toBeDefined();
    expect(wh?.code).toBe("WH");
  });

  it("creates a new custom department and stores code", async () => {
    const created = await createDepartment({
      department_name: "Research Development",
    });

    expect(created.name).toBe("Research Development");
    expect(created.code).toBe("RD");

    const all = await fetchActiveDepartments();
    const found = all.find((d) => d.name === "Research Development");
    expect(found).toBeDefined();
    expect(found?.code).toBe("RD");
  });

  it("searches departments by name or code", async () => {
    const results = await searchDepartments("ware");
    expect(results.some((r) => r.name === "Warehouse")).toBe(true);

    const byCode = await searchDepartments("ENG");
    expect(byCode.some((r) => r.code === "ENG")).toBe(true);
  });

  it("resolves department name safely", () => {
    expect(getDepartmentName("Production")).toBe("Production");
    expect(getDepartmentName(undefined)).toBe("");
  });
});

