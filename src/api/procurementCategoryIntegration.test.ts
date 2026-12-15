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
  listProcurementCategories,
  createProcurementCategory,
  updateProcurementCategory,
  listItemGroupsByCategory,
  getDescendantGroupNames,
  createItem,
  DEFAULT_PROCUREMENT_CATEGORIES,
} from "./procurementCategoryService";
import {
  listProcurementCategoriesCore,
  createProcurementCategoryCore,
  listItemGroupsByCategoryCore,
  setInMemoryCategories,
} from "../../api/procurementCategoryCore";

describe("Procurement Category -> Item Group -> Item Master Integration", () => {
  beforeEach(() => {
    // Reset local memory stores
    localStorage.clear();
    setInMemoryCategories(DEFAULT_PROCUREMENT_CATEGORIES as any);
  });

  describe("Procurement Category Master Operations", () => {
    it("should list default procurement categories correctly with sequential codes", async () => {
      const categories = await listProcurementCategories();
      expect(categories.length).toBeGreaterThanOrEqual(10);

      const categoryNames = categories.map((c) => c.category_name);
      expect(categoryNames).toContain("Production");
      expect(categoryNames).toContain("Engineering");
      expect(categoryNames).toContain("Packaging");
      expect(categoryNames).toContain("Tooling");
      expect(categoryNames).toContain("Raw Material");
      expect(categoryNames).toContain("Electrical Equipment");
      expect(categoryNames).toContain("Mechanical Equipment");
      expect(categoryNames).toContain("Safety Equipment");

      const prd = categories.find((c) => c.category_name === "Production");
      expect(prd?.category_code).toBe("PRD-001");

      const pac = categories.find((c) => c.category_name === "Packaging");
      expect(pac?.category_code).toBe("PAC-001");
    });

    it("should create a new custom procurement category with mapped item groups", async () => {
      const created = await createProcurementCategory({
        category_name: "Automation Robotics",
        description: "Robotics actuators, servo controllers, and PLCs",
        status: "Active",
        mapped_item_groups: ["Robotics", "Servo Motors", "PLC Controllers"],
      });

      expect(created.name).toBe("Automation Robotics");
      expect(created.category_code).toMatch(/^AUT-\d{3}$/);
      expect(created.mapped_item_groups).toEqual([
        "Robotics",
        "Servo Motors",
        "PLC Controllers",
      ]);

      const all = await listProcurementCategories();
      const match = all.find((c) => c.category_name === "Automation Robotics");
      expect(match).toBeDefined();
      expect(match?.mapped_item_groups).toContain("Robotics");
    });

    it("should reject creating duplicate category names", async () => {
      await expect(
        createProcurementCategory({
          category_name: "Production",
        })
      ).rejects.toThrow('Category "Production" already exists');
    });

    it("should update procurement category details and mappings without altering code", async () => {
      const updated = await updateProcurementCategory("Packaging", {
        description: "Updated packaging supplies and crates",
        mapped_item_groups: [
          "Packaging",
          "Packaging Materials",
          "Wooden Crates",
        ],
      });

      expect(updated.category_code).toBe("PAC-001");
      expect(updated.description).toBe("Updated packaging supplies and crates");
      expect(updated.mapped_item_groups).toContain("Wooden Crates");
    });
  });

  describe("Dependent Cascade: Category -> Item Group", () => {
    it("should return only item groups mapped to the selected category", async () => {
      const electricalGroups = await listItemGroupsByCategory("Electrical Equipment");
      const groupNames = electricalGroups.map((g) => g.name || g.item_group_name);

      expect(groupNames).toContain("Electrical Equipment");
      expect(groupNames).toContain("Cables & Wiring");
      expect(groupNames).toContain("Switchgear & Circuit Breakers");
      // Should NOT contain unrelated groups like Packaging or Raw Material
      expect(groupNames).not.toContain("Packaging Materials");
      expect(groupNames).not.toContain("Raw Materials");
    });

    it("should return empty list when no category is selected", async () => {
      const groups = await listItemGroupsByCategory("");
      expect(groups).toEqual([]);
    });

    it("should reflect newly mapped item groups for dynamic category", async () => {
      await createProcurementCategory({
        category_name: "Laboratory & Testing",
        mapped_item_groups: ["Spectrometers", "Calibration Standards"],
      });

      const labGroups = await listItemGroupsByCategory("Laboratory & Testing");
      const names = labGroups.map((g) => g.name || g.item_group_name);
      expect(names).toEqual(["Spectrometers", "Calibration Standards"]);
    });
  });

  describe("Core API Layer & RBAC Endpoints", () => {
    it("should list categories via core module", async () => {
      const coreCats = await listProcurementCategoriesCore();
      expect(coreCats.length).toBeGreaterThanOrEqual(10);
    });

    it("should list item groups by category in core module", async () => {
      const mechanicalGroups = await listItemGroupsByCategoryCore("Mechanical Equipment");
      const names = mechanicalGroups.map((g) => g.name);
      expect(names).toContain("Mechanical Equipment");
      expect(names).toContain("Pumps & Compressors");
      expect(names).toContain("Valves & Actuators");
    });

    it("should create category in core module and handle duplicate errors", async () => {
      await createProcurementCategoryCore({
        category_name: "HVAC Systems",
        mapped_item_groups: ["Air Conditioners", "Ventilation Ducts"],
      });

      await expect(
        createProcurementCategoryCore({
          category_name: "HVAC Systems",
        })
      ).rejects.toThrow('Category "HVAC Systems" already exists');
    });
  });

  describe("ERPNext Item Group Management & Circular Hierarchy Prevention", () => {
    const mockGroups = [
      { name: "All Item Groups", item_group_name: "All Item Groups", parent_item_group: null },
      { name: "Electrical Equipment", item_group_name: "Electrical Equipment", parent_item_group: "All Item Groups" },
      { name: "Switchgear", item_group_name: "Switchgear", parent_item_group: "Electrical Equipment" },
      { name: "Circuit Breakers", item_group_name: "Circuit Breakers", parent_item_group: "Switchgear" },
      { name: "Air Circuit Breakers", item_group_name: "Air Circuit Breakers", parent_item_group: "Circuit Breakers" },
      { name: "Mechanical Equipment", item_group_name: "Mechanical Equipment", parent_item_group: "All Item Groups" },
      { name: "Pumps", item_group_name: "Pumps", parent_item_group: "Mechanical Equipment" },
    ];

    it("should identify all recursive descendants of a group to prevent circular hierarchy", () => {
      const descendantsOfElectrical = getDescendantGroupNames("Electrical Equipment", mockGroups);
      expect(descendantsOfElectrical.has("switchgear")).toBe(true);
      expect(descendantsOfElectrical.has("circuit breakers")).toBe(true);
      expect(descendantsOfElectrical.has("air circuit breakers")).toBe(true);
      // Unrelated groups must NOT be included
      expect(descendantsOfElectrical.has("mechanical equipment")).toBe(false);
      expect(descendantsOfElectrical.has("pumps")).toBe(false);
    });

    it("should correctly identify leaf group descendants as empty set", () => {
      const leafDescendants = getDescendantGroupNames("Air Circuit Breakers", mockGroups);
      expect(leafDescendants.size).toBe(0);
    });

    it("should handle intermediate level groups correctly", () => {
      const descendantsOfSwitchgear = getDescendantGroupNames("Switchgear", mockGroups);
      expect(descendantsOfSwitchgear.has("circuit breakers")).toBe(true);
      expect(descendantsOfSwitchgear.has("air circuit breakers")).toBe(true);
      expect(descendantsOfSwitchgear.has("electrical equipment")).toBe(false);
    });
  });

  describe("Item Master Direct Creation & Category Cascade Validation", () => {
    it("should reject item creation if required fields are missing", async () => {
      await expect(
        createItem({
          item_code: "",
          item_name: "Test Relay",
          item_group: "Switchgear",
        })
      ).rejects.toThrow("Item Code is required");

      await expect(
        createItem({
          item_code: "REL-001",
          item_name: "",
          item_group: "Switchgear",
        })
      ).rejects.toThrow("Item Name is required");

      await expect(
        createItem({
          item_code: "REL-001",
          item_name: "Test Relay",
          item_group: "",
        })
      ).rejects.toThrow("Item Group is required");
    });

    it("should validate that chosen Item Group is mapped to the selected category", async () => {
      const categories = await listProcurementCategories();
      const electricalCat = categories.find((c) => c.category_name === "Electrical Equipment");
      expect(electricalCat).toBeDefined();

      // "Switchgear & Circuit Breakers" is mapped to Electrical Equipment
      const isMapped = electricalCat?.mapped_item_groups.includes("Switchgear & Circuit Breakers");
      expect(isMapped).toBe(true);

      // "Wooden Crates" is NOT mapped to Electrical Equipment
      const isUnrelatedMapped = electricalCat?.mapped_item_groups.includes("Wooden Crates");
      expect(isUnrelatedMapped).toBe(false);
    });
  });

  describe("Item Group Hierarchy & Circular Reference Prevention", () => {
    const mockGroups = [
      { name: "All Item Groups", item_group_name: "All Item Groups", parent_item_group: null },
      { name: "Electrical", item_group_name: "Electrical", parent_item_group: "All Item Groups" },
      { name: "Lighting", item_group_name: "Lighting", parent_item_group: "Electrical" },
      { name: "LED Fixtures", item_group_name: "LED Fixtures", parent_item_group: "Lighting" },
      { name: "Smart LED Bulbs", item_group_name: "Smart LED Bulbs", parent_item_group: "LED Fixtures" },
      { name: "Mechanical", item_group_name: "Mechanical", parent_item_group: "All Item Groups" },
      { name: "Pumps", item_group_name: "Pumps", parent_item_group: "Mechanical" },
    ];

    it("should identify all recursive descendants of a group node", () => {
      const descendants = getDescendantGroupNames("Electrical", mockGroups);
      expect(descendants.has("lighting")).toBe(true);
      expect(descendants.has("led fixtures")).toBe(true);
      expect(descendants.has("smart led bulbs")).toBe(true);
      // Unrelated groups should not be included
      expect(descendants.has("mechanical")).toBe(false);
      expect(descendants.has("pumps")).toBe(false);
    });

    it("should return empty set for leaf groups with no children", () => {
      const descendants = getDescendantGroupNames("Smart LED Bulbs", mockGroups);
      expect(descendants.size).toBe(0);
    });

    it("should prevent circular hierarchy where parent is child of itself", () => {
      const descendants = getDescendantGroupNames("Lighting", mockGroups);
      // Attempting to set "LED Fixtures" as parent of "Lighting" would be circular
      const proposedParent = "LED Fixtures";
      const isCircular = descendants.has(proposedParent.toLowerCase());
      expect(isCircular).toBe(true);
    });
  });
});
