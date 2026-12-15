import { describe, it, expect } from "vitest";
import {
  computeSupplierRecommendationScore,
  formatRecommendationReason,
  partitionRecommendedSuppliers,
} from "./rfqSupplierRecommendation";

describe("rfqSupplierRecommendation", () => {
  it("formats one-line reason correctly", () => {
    const reason = formatRecommendationReason({
      supplier_group: "Raw Material",
      po_count: 9,
      ai_match_pct: 68,
      country: "United States",
    });
    expect(reason).toBe("Raw Material · 9 past POs · 68% match · United States");
  });

  it("calculates score with price history (100% total base weights)", () => {
    const res = computeSupplierRecommendationScore(
      {
        name: "SUP-001",
        supplier_name: "Acme Steel",
        supplier_group: "Raw Material",
        country: "United States",
        ai_match_pct: 90,
        po_count: 5,
        rating: 4.5,
        has_price_history: true,
      },
      {
        plantCountry: "United States",
        mrCategory: "Raw Material",
      },
    );

    expect(res.score).toBeGreaterThan(70);
    expect(res.breakdown.priceHistory).toBeDefined();
    expect(res.breakdown.categoryAiMatch.weight).toBe(35);
    expect(res.breakdown.pastPerformance.weight).toBe(25);
    expect(res.breakdown.supplierRating.weight).toBe(20);
    expect(res.breakdown.location.weight).toBe(10);
    expect(res.breakdown.priceHistory?.weight).toBe(10);
  });

  it("redistributes 10% weight when price history is not available", () => {
    const res = computeSupplierRecommendationScore(
      {
        name: "SUP-002",
        supplier_name: "Apex Fasteners",
        supplier_group: "Raw Material",
        country: "United States",
        ai_match_pct: 80,
        po_count: 2,
        rating: 4.0,
      },
      {
        plantCountry: "United States",
      },
    );

    expect(res.breakdown.priceHistory).toBeUndefined();
    // Weights sum to 100%
    const totalWeights =
      res.breakdown.categoryAiMatch.weight +
      res.breakdown.pastPerformance.weight +
      res.breakdown.supplierRating.weight +
      res.breakdown.location.weight;
    expect(Math.round(totalWeights)).toBe(100);
  });

  it("partitions top 3 as recommended with #1 having Best Match badge", () => {
    const suppliers = [
      { name: "S1", supplier_name: "Sup 1", ai_match_pct: 60, po_count: 1 },
      { name: "S2", supplier_name: "Sup 2", ai_match_pct: 95, po_count: 10, country: "United States" },
      { name: "S3", supplier_name: "Sup 3", ai_match_pct: 85, po_count: 4, country: "United States" },
      { name: "S4", supplier_name: "Sup 4", ai_match_pct: 75, po_count: 2 },
      { name: "S5", supplier_name: "Sup 5", ai_match_pct: 90, po_count: 6, country: "United States" },
    ];

    const partitioned = partitionRecommendedSuppliers(suppliers, { plantCountry: "United States" });
    expect(partitioned.recommended.length).toBe(3);
    expect(partitioned.other_matching.length).toBe(2);

    expect(partitioned.recommended[0].is_best_match).toBe(true);
    expect(partitioned.recommended[1].is_best_match).toBe(false);
    expect(partitioned.recommended[2].is_best_match).toBe(false);

    // #1 should be the highest scored
    expect(partitioned.recommended[0].name).toBe("S2");
  });
});
