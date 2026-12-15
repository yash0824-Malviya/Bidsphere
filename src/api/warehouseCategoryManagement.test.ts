import { describe, it, expect, beforeEach } from "vitest";

const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value.toString();
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  writable: true,
});

import {
  STANDARD_WAREHOUSE_CATEGORIES,
  getDepartmentCategoryMap,
  setDepartmentForCategory,
} from "./categoryManagement";

describe("Dynamic Warehouse Category Management", () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  it("defines the 6 required standard Warehouse categories", () => {
    const requiredCategories = [
      "Electrical Equipment",
      "Mechanical Equipment",
      "Safety Equipment",
      "Tools & Accessories",
      "Maintenance Materials",
      "Building Materials",
    ];

    const categoryNames = STANDARD_WAREHOUSE_CATEGORIES.map((c) => c.name);

    for (const req of requiredCategories) {
      expect(categoryNames).toContain(req);
    }
  });

  it("contains configurable subcategories under each category", () => {
    for (const cat of STANDARD_WAREHOUSE_CATEGORIES) {
      expect(cat.subcategories.length).toBeGreaterThan(0);
      expect(typeof cat.description).toBe("string");
      expect(cat.description.length).toBeGreaterThan(0);
    }

    const electrical = STANDARD_WAREHOUSE_CATEGORIES.find(
      (c) => c.name === "Electrical Equipment"
    );
    expect(electrical?.subcategories).toContain("Cables & Wiring");
    expect(electrical?.subcategories).toContain("Switchgear & Circuit Breakers");

    const safety = STANDARD_WAREHOUSE_CATEGORIES.find(
      (c) => c.name === "Safety Equipment"
    );
    expect(safety?.subcategories).toContain("PPE - Personal Protective Equipment");
    expect(safety?.subcategories).toContain("Fire Extinguishers & Suppression");
  });

  it("defaults standard categories to Warehouse department in mapping", () => {
    const map = getDepartmentCategoryMap();
    expect(map["Electrical Equipment"]).toBe("Warehouse");
    expect(map["Mechanical Equipment"]).toBe("Warehouse");
    expect(map["Safety Equipment"]).toBe("Warehouse");
    expect(map["Cables & Wiring"]).toBe("Warehouse");
  });

  it("allows setting custom department assignments dynamically", () => {
    setDepartmentForCategory("Custom Test Category", "Warehouse");
    const updated = getDepartmentCategoryMap();
    expect(updated["Custom Test Category"]).toBe("Warehouse");

    setDepartmentForCategory("Custom Test Category", "Procurement");
    const updatedAgain = getDepartmentCategoryMap();
    expect(updatedAgain["Custom Test Category"]).toBe("Procurement");
  });
});
