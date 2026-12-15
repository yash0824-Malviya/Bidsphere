/**
 * Rule-based, explainable AI scoring and ranking for RFQ Supplier Selection.
 *
 * DOCUMENTED WEIGHTS:
 * -------------------
 * 1. 35% - Category fit to MR items + AI Match %
 * 2. 25% - Past performance (past PO count & on-time delivery if available)
 * 3. 20% - Supplier rating (normalized to 0–100%)
 * 4. 10% - Location (same country as plant)
 * 5. 10% - Price history if available (redistributed proportionally across others if not)
 *
 * Weight Redistribution when price history is unavailable:
 * - Base sum = 35 + 25 + 20 + 10 = 90
 * - Category fit + AI Match : 35 / 90 ≈ 38.89%
 * - Past performance        : 25 / 90 ≈ 27.78%
 * - Supplier rating         : 20 / 90 ≈ 22.22%
 * - Location                : 10 / 90 ≈ 11.11%
 * - Total                   : 100.00%
 */

export interface SupplierRecommendationScoreInput {
  name: string;
  supplier_name: string;
  supplier_group?: string;
  country?: string;
  procurement_type?: "Direct" | "Indirect" | "Both";
  ai_match_pct?: number;
  score?: number;
  po_count?: number;
  on_time_delivery_pct?: number;
  rating?: number;
  has_price_history?: boolean;
}

export interface RecommendationContext {
  plantCountry?: string;
  mrCategory?: string;
  mrItemGroups?: string[];
}

export interface RecommendationScoreResult {
  score: number;
  reason: string;
  breakdown: {
    categoryAiMatch: { score: number; weight: number; contribution: number };
    pastPerformance: { score: number; weight: number; contribution: number };
    supplierRating: { score: number; weight: number; contribution: number };
    location: { score: number; weight: number; contribution: number };
    priceHistory?: { score: number; weight: number; contribution: number };
  };
}

/** Format the one-line reason (e.g., "Raw Material · 9 past POs · 68% match · United States") */
export function formatRecommendationReason(
  supplier: {
    supplier_group?: string;
    po_count?: number;
    ai_match_pct?: number;
    score?: number;
    country?: string;
  },
  fallbackMatchPct?: number,
): string {
  const category = supplier.supplier_group?.trim() || "General";
  const pos = `${supplier.po_count ?? 0} past POs`;
  const matchPct = Math.round(
    supplier.ai_match_pct ?? supplier.score ?? fallbackMatchPct ?? 0,
  );
  const match = `${matchPct}% match`;
  const country = supplier.country?.trim() || "Global";
  return `${category} · ${pos} · ${match} · ${country}`;
}

/**
 * Single explainable scoring function with documented weights.
 */
export function computeSupplierRecommendationScore(
  supplier: SupplierRecommendationScoreInput,
  context: RecommendationContext = {},
): RecommendationScoreResult {
  // 1. Category fit to MR items + AI Match % (Base Weight: 35%)
  const rawMatch = Number(supplier.ai_match_pct ?? supplier.score ?? 50);
  const sGroup = (supplier.supplier_group ?? "").trim().toLowerCase();
  const mrCat = (context.mrCategory ?? "").trim().toLowerCase();
  const mrGroups = (context.mrItemGroups ?? []).map((g) => g.trim().toLowerCase());
  
  const matchesGroupOrCat =
    (sGroup && mrCat && (sGroup === mrCat || sGroup.includes(mrCat) || mrCat.includes(sGroup))) ||
    (sGroup && mrGroups.some((g) => g === sGroup || sGroup.includes(g) || g.includes(sGroup)));

  const categoryScore = matchesGroupOrCat
    ? Math.min(100, Math.max(rawMatch, 70))
    : Math.min(100, Math.max(0, rawMatch));

  // 2. Past performance (Base Weight: 25%)
  const poCount = Math.max(0, Number(supplier.po_count) || 0);
  let performanceScore: number;
  if (supplier.on_time_delivery_pct != null && Number.isFinite(supplier.on_time_delivery_pct)) {
    const otd = Math.min(100, Math.max(0, Number(supplier.on_time_delivery_pct)));
    const poPart = Math.min(100, poCount * 12.5); // 8 POs = 100
    performanceScore = Math.round(poPart * 0.5 + otd * 0.5);
  } else {
    performanceScore = poCount === 0
      ? 30
      : Math.min(100, 40 + Math.min(60, poCount * 8)); // 1 PO = 48, 5 POs = 80, 8+ POs = 100
  }

  // 3. Supplier rating (Base Weight: 20%)
  let ratingScore: number;
  if (supplier.rating != null && Number.isFinite(supplier.rating)) {
    if (supplier.rating <= 5) {
      ratingScore = Math.min(100, Math.max(0, Math.round((supplier.rating / 5) * 100)));
    } else {
      ratingScore = Math.min(100, Math.max(0, Math.round(supplier.rating)));
    }
  } else {
    const derivedStars = Math.max(3, Math.min(5, Math.round((categoryScore / 20) * 10) / 10));
    ratingScore = Math.round((derivedStars / 5) * 100);
  }

  // 4. Location: same country as plant (Base Weight: 10%)
  const sCountry = (supplier.country ?? "").trim().toLowerCase();
  const plantCountry = (context.plantCountry ?? "United States").trim().toLowerCase();
  let locationScore: number;
  if (sCountry && plantCountry && sCountry === plantCountry) {
    locationScore = 100;
  } else if (sCountry) {
    locationScore = 40;
  } else {
    locationScore = 50;
  }

  // 5. Price history (Base Weight: 10%, redistributed if not available)
  const priceHistoryAvailable = supplier.has_price_history !== undefined && supplier.has_price_history !== null;
  let priceScore = 0;
  let wCategory: number;
  let wPerformance: number;
  let wRating: number;
  let wLocation: number;
  let wPriceHistory: number;

  if (priceHistoryAvailable) {
    priceScore = supplier.has_price_history ? 100 : 30;
    wCategory = 35;
    wPerformance = 25;
    wRating = 20;
    wLocation = 10;
    wPriceHistory = 10;
  } else {
    // Redistribute 10% weight proportionally across other 4 (35 + 25 + 20 + 10 = 90)
    wCategory = (35 / 90) * 100;
    wPerformance = (25 / 90) * 100;
    wRating = (20 / 90) * 100;
    wLocation = (10 / 90) * 100;
    wPriceHistory = 0;
  }

  const categoryContrib = (categoryScore * wCategory) / 100;
  const perfContrib = (performanceScore * wPerformance) / 100;
  const ratingContrib = (ratingScore * wRating) / 100;
  const locationContrib = (locationScore * wLocation) / 100;
  const priceContrib = (priceScore * wPriceHistory) / 100;

  const totalScore = Math.min(
    100,
    Math.max(
      0,
      Math.round(categoryContrib + perfContrib + ratingContrib + locationContrib + priceContrib),
    ),
  );

  const reason = formatRecommendationReason(supplier, totalScore);

  return {
    score: totalScore,
    reason,
    breakdown: {
      categoryAiMatch: { score: categoryScore, weight: Math.round(wCategory * 10) / 10, contribution: Math.round(categoryContrib * 10) / 10 },
      pastPerformance: { score: performanceScore, weight: Math.round(wPerformance * 10) / 10, contribution: Math.round(perfContrib * 10) / 10 },
      supplierRating: { score: ratingScore, weight: Math.round(wRating * 10) / 10, contribution: Math.round(ratingContrib * 10) / 10 },
      location: { score: locationScore, weight: Math.round(wLocation * 10) / 10, contribution: Math.round(locationContrib * 10) / 10 },
      ...(priceHistoryAvailable
        ? { priceHistory: { score: priceScore, weight: wPriceHistory, contribution: Math.round(priceContrib * 10) / 10 } }
        : {}),
    },
  };
}

/**
 * Score, sort, and partition active suppliers into top 3 "Recommended" and "Other Matching".
 */
export function partitionRecommendedSuppliers<T extends SupplierRecommendationScoreInput>(
  filteredSuppliers: T[],
  context: RecommendationContext = {},
): {
  recommended: Array<T & { recommendation_score: number; recommendation_reason: string; is_best_match: boolean }>;
  other_matching: Array<T & { recommendation_score: number; recommendation_reason: string }>;
} {
  const scored = filteredSuppliers.map((supplier) => {
    const res = computeSupplierRecommendationScore(supplier, context);
    return {
      ...supplier,
      recommendation_score: res.score,
      recommendation_reason: res.reason,
    };
  });

  // Sort by recommendation_score descending, tie-break with PO count desc, then supplier_name asc
  scored.sort((a, b) => {
    if (b.recommendation_score !== a.recommendation_score) {
      return b.recommendation_score - a.recommendation_score;
    }
    const bPo = b.po_count ?? 0;
    const aPo = a.po_count ?? 0;
    if (bPo !== aPo) return bPo - aPo;
    return (a.supplier_name || a.name).localeCompare(b.supplier_name || b.name);
  });

  const recommended = scored.slice(0, 3).map((s, idx) => ({
    ...s,
    is_best_match: idx === 0,
  }));
  const other_matching = scored.slice(3);

  return {
    recommended,
    other_matching,
  };
}
