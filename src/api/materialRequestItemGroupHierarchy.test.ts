import { describe, it, expect, beforeEach, vi } from "vitest";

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
  DEFAULT_PROCUREMENT_CATEGORIES,
  listProcurementCategories,
  listItemGroupsByCategory,
} from "./procurementCategoryService";
import {
  itemGroupMatchesCategory,
} from "../utils/procurementCategoryMatch";
import * as erpnext from "./erpnext";

describe("Material Request - Item Group Dropdown & Cascading Hierarchy", () => {
  beforeEach(() => {
    localStorageMock.clear();
    vi.restoreAllMocks();
  });

  describe("1. Complete Item Groups Availability", () => {
    it("should include key groups such as Spare Parts, Fasteners, Door Systems in Production category", () => {
      const prod = DEFAULT_PROCUREMENT_CATEGORIES.find(
        (c) => c.category_name === "Production"
      );
      expect(prod).toBeDefined();
      expect(prod?.mapped_item_groups).toContain("Spare Parts");
      expect(prod?.mapped_item_groups).toContain("Fasteners");
      expect(prod?.mapped_item_groups).toContain("Door Systems");
      expect(prod?.mapped_item_groups).toContain("Bearings");
      expect(prod?.mapped_item_groups).toContain("Auto Parts");
      expect(prod?.mapped_item_groups).toContain("Brake Assembly");
      expect(prod?.mapped_item_groups.length).toBeGreaterThan(15);
    });

    it("should include Stationery in Office Supplies category", () => {
      const off = DEFAULT_PROCUREMENT_CATEGORIES.find(
        (c) => c.category_name === "Office Supplies"
      );
      expect(off).toBeDefined();
      expect(off?.mapped_item_groups).toContain("Stationery");
      expect(off?.mapped_item_groups).toContain("Housekeeping");
      expect(off?.mapped_item_groups).toContain("Furniture");
    });

    it("should include Aluminium and Steel in Raw Material category", () => {
      const raw = DEFAULT_PROCUREMENT_CATEGORIES.find(
        (c) => c.category_name === "Raw Material"
      );
      expect(raw).toBeDefined();
      expect(raw?.mapped_item_groups).toContain("Aluminium");
      expect(raw?.mapped_item_groups).toContain("Steel");
      expect(raw?.mapped_item_groups).toContain("Metals");
    });

    it("should include Corrugated in Packaging category", () => {
      const pack = DEFAULT_PROCUREMENT_CATEGORIES.find(
        (c) => c.category_name === "Packaging"
      );
      expect(pack).toBeDefined();
      expect(pack?.mapped_item_groups).toContain("Corrugated");
      expect(pack?.mapped_item_groups).toContain("Packaging Materials");
    });
  });

  describe("2. Hierarchical Item Group Resolution", () => {
    it("should resolve child item groups recursively when parent group is mapped", async () => {
      const mockGroups = [
        {
          name: "All Item Groups",
          item_group_name: "All Item Groups",
          parent_item_group: null,
          is_group: 1,
          disabled: 0,
        },
        {
          name: "Direct Procurement",
          item_group_name: "Direct Procurement",
          parent_item_group: "All Item Groups",
          is_group: 1,
          disabled: 0,
        },
        {
          name: "Spare Parts",
          item_group_name: "Spare Parts",
          parent_item_group: "Direct Procurement",
          is_group: 0,
          disabled: 0,
        },
        {
          name: "Fasteners",
          item_group_name: "Fasteners",
          parent_item_group: "All Item Groups",
          is_group: 0,
          disabled: 0,
        },
        {
          name: "Engine Parts",
          item_group_name: "Engine Parts",
          parent_item_group: "Direct Procurement",
          is_group: 0,
          disabled: 0,
        },
      ];

      vi.spyOn(erpnext, "apiGet").mockImplementation(async (url: string) => {
        if (url.includes("Item%20Group")) {
          return mockGroups;
        }
        throw new Error("404");
      });

      const productionGroups = await listItemGroupsByCategory("Production");
      const groupNames = productionGroups.map((g) => g.name);

      expect(groupNames).toContain("Spare Parts");
      expect(groupNames).toContain("Fasteners");
      expect(groupNames).toContain("Engine Parts");
      expect(groupNames).not.toContain("All Item Groups");
      expect(productionGroups.length).toBeGreaterThanOrEqual(3);
    });

    it("should never return disabled groups", async () => {
      const mockGroups = [
        {
          name: "Active Group",
          item_group_name: "Active Group",
          parent_item_group: "All Item Groups",
          is_group: 0,
          disabled: 0,
        },
        {
          name: "Disabled Group",
          item_group_name: "Disabled Group",
          parent_item_group: "All Item Groups",
          is_group: 0,
          disabled: 1,
        },
      ];

      vi.spyOn(erpnext, "apiGet").mockImplementation(async (url: string) => {
        if (url.includes("Item%20Group")) {
          return mockGroups;
        }
        throw new Error("404");
      });

      const customCategory = {
        name: "Test Cat",
        category_name: "Test Cat",
        category_code: "TST-001",
        department: "General",
        status: "Active" as const,
        mapped_item_groups: ["Active Group", "Disabled Group"],
      };
      localStorageMock.setItem(
        "bidsphere_dynamic_procurement_categories_v4",
        JSON.stringify([customCategory])
      );

      const resolved = await listItemGroupsByCategory("Test Cat");
      expect(resolved.map((g) => g.name)).toContain("Active Group");
      expect(resolved.map((g) => g.name)).not.toContain("Disabled Group");
    });
  });

  describe("3. Keyword Matching Fallback", () => {
    it("should match Spare Parts and Fasteners under Production keywords", () => {
      expect(itemGroupMatchesCategory("Spare Parts", "Production")).toBe(true);
      expect(itemGroupMatchesCategory("Fasteners", "Production")).toBe(true);
      expect(itemGroupMatchesCategory("Door Systems", "Production")).toBe(true);
      expect(itemGroupMatchesCategory("Auto Parts", "Production")).toBe(true);
    });

    it("should match Aluminium (British spelling) under Raw Material keywords", () => {
      expect(itemGroupMatchesCategory("Aluminium", "Raw Material")).toBe(true);
      expect(itemGroupMatchesCategory("Aluminum", "Raw Material")).toBe(true);
      expect(itemGroupMatchesCategory("Steel", "Raw Material")).toBe(true);
    });

    it("should match Stationery under Office Supplies keywords", () => {
      expect(itemGroupMatchesCategory("Stationery", "Office Supplies")).toBe(true);
      expect(itemGroupMatchesCategory("Office Supplies", "Office Supplies")).toBe(true);
    });

    it("should match Corrugated under Packaging keywords", () => {
      expect(itemGroupMatchesCategory("Corrugated", "Packaging")).toBe(true);
    });
  });

  describe("4. Storage Key Migration & Integrity", () => {
    it("should migrate legacy v3 stored categories while incorporating new default groups", async () => {
      const legacyV3 = [
        {
          name: "Production",
          category_name: "Production",
          category_code: "PRD-001",
          department: "Production",
          status: "Active",
          mapped_item_groups: ["Auto Parts", "Brake Assembly"],
        },
        {
          name: "Custom Category",
          category_name: "Custom Category",
          category_code: "CUS-001",
          department: "Custom",
          status: "Active",
          mapped_item_groups: ["Custom Group 1"],
        },
      ];
      localStorageMock.setItem(
        "bidsphere_dynamic_procurement_categories_v3",
        JSON.stringify(legacyV3)
      );

      vi.spyOn(erpnext, "apiGet").mockRejectedValue(new Error("404"));

      const cats = await listProcurementCategories();
      const prod = cats.find((c) => c.category_name === "Production");
      const custom = cats.find((c) => c.category_name === "Custom Category");

      expect(prod?.mapped_item_groups).toContain("Spare Parts");
      expect(prod?.mapped_item_groups).toContain("Fasteners");
      expect(prod?.mapped_item_groups).toContain("Auto Parts");

      expect(custom).toBeDefined();
      expect(custom?.mapped_item_groups).toContain("Custom Group 1");

      const v4Raw = localStorageMock.getItem("bidsphere_dynamic_procurement_categories_v4");
      expect(v4Raw).not.toBeNull();
    });
  });
});
