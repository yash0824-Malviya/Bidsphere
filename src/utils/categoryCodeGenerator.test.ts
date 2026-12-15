import { describe, expect, it } from "vitest";
import {
  getCategoryPrefix,
  generateCategoryCode,
  getDepartmentCode,
} from "./categoryCodeGenerator";

describe("Category Code Generator", () => {
  describe("getCategoryPrefix", () => {
    it("maps standard categories to canonical 3-letter prefixes", () => {
      expect(getCategoryPrefix("Production")).toBe("PRD");
      expect(getCategoryPrefix("Engineering")).toBe("ENG");
      expect(getCategoryPrefix("Packaging")).toBe("PAC");
      expect(getCategoryPrefix("Tooling")).toBe("TOO");
      expect(getCategoryPrefix("Raw Material")).toBe("RAW");
      expect(getCategoryPrefix("Raw Materials")).toBe("RAW");
      expect(getCategoryPrefix("Electrical Equipment")).toBe("ELE");
      expect(getCategoryPrefix("Electrical")).toBe("ELE");
      expect(getCategoryPrefix("Mechanical Equipment")).toBe("MEC");
      expect(getCategoryPrefix("Mechanical")).toBe("MEC");
      expect(getCategoryPrefix("Safety Equipment")).toBe("SAF");
      expect(getCategoryPrefix("Safety")).toBe("SAF");
      expect(getCategoryPrefix("Assembly")).toBe("ASM");
      expect(getCategoryPrefix("Maintenance Materials")).toBe("MNT");
      expect(getCategoryPrefix("Building Materials")).toBe("BLD");
      expect(getCategoryPrefix("Office Supplies")).toBe("OFF");
    });

    it("falls back to CAT for empty strings", () => {
      expect(getCategoryPrefix("")).toBe("CAT");
      expect(getCategoryPrefix("   ")).toBe("CAT");
    });

    it("derives 3 uppercase characters for custom category names", () => {
      expect(getCategoryPrefix("Chemicals")).toBe("CHE");
      expect(getCategoryPrefix("Logistics")).toBe("LOG");
      expect(getCategoryPrefix("Robotics")).toBe("ROB");
    });
  });

  describe("generateCategoryCode", () => {
    it("generates exact codes matching specifications from prompt", () => {
      // Production → PRD-001
      expect(generateCategoryCode("Production")).toBe("PRD-001");

      // Engineering → ENG-001
      expect(generateCategoryCode("Engineering")).toBe("ENG-001");

      // Packaging → PAC-001
      expect(generateCategoryCode("Packaging")).toBe("PAC-001");

      // Tooling → TOO-001
      expect(generateCategoryCode("Tooling")).toBe("TOO-001");

      // Raw Material → RAW-001
      expect(generateCategoryCode("Raw Material")).toBe("RAW-001");

      // Electrical Equipment → ELE-001
      expect(generateCategoryCode("Electrical Equipment")).toBe("ELE-001");

      // Mechanical Equipment → MEC-001
      expect(generateCategoryCode("Mechanical Equipment")).toBe("MEC-001");

      // Safety Equipment → SAF-001
      expect(generateCategoryCode("Safety Equipment")).toBe("SAF-001");
    });

    it("increments sequence number based on existing category codes", () => {
      const existing = ["PRD-001"];
      expect(generateCategoryCode("Production", existing)).toBe("PRD-002");

      const existingMultiple = ["PRD-001", "PRD-002", "PRD-003"];
      expect(generateCategoryCode("Production", existingMultiple)).toBe("PRD-004");
    });

    it("ignores codes from other categories when incrementing sequence", () => {
      const otherCodes = [
        "ENG-001",
        "PAC-001",
        "TOO-001",
        "RAW-001",
        "ELE-001",
      ];
      expect(generateCategoryCode("Production", otherCodes)).toBe("PRD-001");
    });

    it("handles gaps in sequence by taking max + 1", () => {
      const gapped = ["PRD-001", "PRD-009"];
      expect(generateCategoryCode("Production", gapped)).toBe("PRD-010");
    });

    it("supports legacy arguments gracefully", () => {
      // Called with (dept, categoryName, existingCodes)
      expect(generateCategoryCode("Production", "Packaging", ["PAC-001"])).toBe("PAC-002");
    });
  });

  describe("getDepartmentCode (backward compatibility)", () => {
    it("resolves canonical shortcodes if referenced", () => {
      expect(getDepartmentCode("Production")).toBe("PRD");
      expect(getDepartmentCode("Engineering")).toBe("ENG");
      expect(getDepartmentCode("Warehouse")).toBe("WH");
    });
  });
});
