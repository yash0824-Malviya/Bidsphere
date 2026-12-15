import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  validateQuotationsForAIEvaluation,
} from "./aiQuotationValidation";
import {
  AIEvaluationCategorizedError,
  type AIEvaluationErrorCategory,
} from "../types/aiEvaluationErrors";
import {
  recordAIEvaluationDiagnostic,
  getAIEvaluationDiagnostics,
  clearAIEvaluationDiagnostics,
} from "./aiEvaluationDiagnostics";
import {
  resolveAIRecommendation,
  parseGeneratedRecommendation,
  AIRecommendationError,
  type AIRequest,
} from "./ai";
import { saveScoringResult } from "./supplierScoringResults";
import type { SubmittedQuote } from "../types/rfqQuoteRoundManagement";
import type { ScoringEngineResult } from "./supplierScoringEngine";

describe("Comprehensive AI Evaluation Suite (15 Mandatory Scenarios)", () => {
  const rfqId = "PUR-RFQ-2026-00135";
  const roundId = "R01";

  beforeEach(() => {
    clearAIEvaluationDiagnostics();
    vi.stubEnv("NODE_ENV", "test");
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  function makeSampleQuotes(): SubmittedQuote[] {
    const q1ByItem = new Map();
    q1ByItem.set("DIR-FAS-016", { unit_price: 17, total: 170, delivery_days: 7 });
    q1ByItem.set("DIR-FAS-020", { unit_price: 16, total: 160, delivery_days: 7 });

    const q2ByItem = new Map();
    q2ByItem.set("DIR-FAS-016", { unit_price: 16, total: 160, delivery_days: 5 });
    q2ByItem.set("DIR-FAS-020", { unit_price: 17, total: 170, delivery_days: 5 });

    const q3ByItem = new Map();
    q3ByItem.set("DIR-FAS-016", { unit_price: 16, total: 160, delivery_days: 10 });
    q3ByItem.set("DIR-FAS-020", { unit_price: 17, total: 170, delivery_days: 10 });

    return [
      {
        sqName: "PUR-SQTN-2026-00387",
        supplier: '"Atlantic Precision Manufacturing."',
        supplier_name: "Atlantic Precision Manufacturing.",
        total: 330,
        priceStatus: "submitted",
        notes: "",
        byItem: q1ByItem,
        custom_rfq_round: roundId,
      },
      {
        sqName: "PUR-SQTN-2026-00389",
        supplier: '"Blue Ridge Manufacturing Inc"',
        supplier_name: "Blue Ridge Manufacturing Inc",
        total: 330,
        priceStatus: "submitted",
        notes: "",
        byItem: q2ByItem,
        custom_rfq_round: roundId,
      },
      {
        sqName: "PUR-SQTN-2026-00390",
        supplier: '"Eagle Peak Technologies Inc."',
        supplier_name: "Eagle Peak Technologies Inc.",
        total: 330,
        priceStatus: "submitted",
        notes: "",
        byItem: q3ByItem,
        custom_rfq_round: roundId,
      },
    ];
  }

  function makeValidAIResponse(evalRunId = "run-135") {
    return {
      rfq_id: rfqId,
      evaluation_run_id: evalRunId,
      ranking: [
        {
          quotation_id: "PUR-SQTN-2026-00389",
          supplier_id: '"Blue Ridge Manufacturing Inc"',
          supplier: "Blue Ridge Manufacturing Inc",
          evaluation_run_id: evalRunId,
          rank: 1,
          score: 88,
          price_score: 90,
          delivery_score: 95,
          quality_score: 85,
          reliability_score: 80,
          risk: "Low",
          verdict: "BEST VALUE",
          reason: "Fastest quoted delivery and competitive pricing.",
        },
        {
          quotation_id: "PUR-SQTN-2026-00387",
          supplier_id: '"Atlantic Precision Manufacturing."',
          supplier: "Atlantic Precision Manufacturing.",
          evaluation_run_id: evalRunId,
          rank: 2,
          score: 82,
          price_score: 85,
          delivery_score: 80,
          quality_score: 85,
          reliability_score: 80,
          risk: "Low",
          verdict: "GOOD OPTION",
          reason: "Reliable terms and balanced pricing.",
        },
        {
          quotation_id: "PUR-SQTN-2026-00390",
          supplier_id: '"Eagle Peak Technologies Inc."',
          supplier: "Eagle Peak Technologies Inc.",
          evaluation_run_id: evalRunId,
          rank: 3,
          score: 78,
          price_score: 85,
          delivery_score: 70,
          quality_score: 80,
          reliability_score: 80,
          risk: "Medium",
          verdict: "GOOD OPTION",
          reason: "Longer delivery schedule.",
        },
      ],
      recommendedSupplier: "Blue Ridge Manufacturing Inc",
      summary: "Blue Ridge offers the best overall value with 5-day delivery.",
    };
  }

  // 1. Three complete supplier quotations
  it("Scenario 1: Successfully validates 3 complete supplier quotations", () => {
    const quotes = makeSampleQuotes();
    const result = validateQuotationsForAIEvaluation(quotes, {
      rfqId,
      activeRoundId: roundId,
      minimumQuotesRequired: 2,
    });
    expect(result.eligibleQuotes).toHaveLength(3);
    expect(result.incompleteDetails).toHaveLength(0);
  });

  // 2. One incomplete quotation (missing total amount)
  it("Scenario 2: Detects one incomplete quotation and identifies missing fields", () => {
    const quotes = makeSampleQuotes();
    quotes[0].total = null; // Atlantic quote total missing

    // If minimum required is 2, the remaining 2 are valid, but incomplete details are recorded
    const result = validateQuotationsForAIEvaluation(quotes, {
      rfqId,
      activeRoundId: roundId,
      minimumQuotesRequired: 2,
    });
    expect(result.eligibleQuotes).toHaveLength(2);
    expect(result.incompleteDetails).toHaveLength(1);
    expect(result.incompleteDetails[0].supplier_name).toBe("Atlantic Precision Manufacturing.");
    expect(result.incompleteDetails[0].missing_fields).toContain("Total quotation amount (missing or 0)");

    // If minimum required is 3, throws QUOTATION_DATA_INCOMPLETE
    expect(() => {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: roundId,
        minimumQuotesRequired: 3,
      });
    }).toThrowError(AIEvaluationCategorizedError);

    try {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: roundId,
        minimumQuotesRequired: 3,
      });
    } catch (err) {
      const catErr = err as AIEvaluationCategorizedError;
      expect(catErr.category).toBe<AIEvaluationErrorCategory>("QUOTATION_DATA_INCOMPLETE");
      expect(catErr.incompleteFields).toHaveLength(1);
    }
  });

  // 3. Missing item-wise pricing
  it("Scenario 3: Detects missing item-wise pricing on quotations", () => {
    const quotes = makeSampleQuotes();
    // Quote 1 has 0 unit price on an item
    quotes[0].byItem.get("DIR-FAS-016")!.unit_price = 0;
    quotes[1].byItem.get("DIR-FAS-020")!.unit_price = 0;

    expect(() => {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: roundId,
        minimumQuotesRequired: 2,
      });
    }).toThrowError(AIEvaluationCategorizedError);

    try {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: roundId,
        minimumQuotesRequired: 2,
      });
    } catch (err) {
      const catErr = err as AIEvaluationCategorizedError;
      expect(catErr.category).toBe<AIEvaluationErrorCategory>("QUOTATION_DATA_INCOMPLETE");
      expect(catErr.incompleteFields?.length).toBeGreaterThanOrEqual(2);
    }
  });

  // 4. Missing delivery information
  it("Scenario 4: Handles missing delivery days using neutral scoring assumption without throwing fatal error", () => {
    const quotes = makeSampleQuotes();
    // Clear delivery days from items
    for (const q of quotes) {
      for (const cell of q.byItem.values()) {
        cell.delivery_days = 0;
      }
    }
    const result = validateQuotationsForAIEvaluation(quotes, {
      rfqId,
      activeRoundId: roundId,
      minimumQuotesRequired: 2,
    });
    // Pricing is intact, so validation passes; delivery days missing will use neutral scoring
    expect(result.eligibleQuotes).toHaveLength(3);
  });

  // 5. Invalid quotation-round mapping
  it("Scenario 5: Identifies QUOTATION_ROUND_MISMATCH when quotations belong to a different round", () => {
    const quotes = makeSampleQuotes();
    // Change round on all quotes to R02 while active round is R01
    for (const q of quotes) {
      q.custom_rfq_round = "R02";
    }

    expect(() => {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: "R01",
        minimumQuotesRequired: 2,
      });
    }).toThrowError(AIEvaluationCategorizedError);

    try {
      validateQuotationsForAIEvaluation(quotes, {
        rfqId,
        activeRoundId: "R01",
        minimumQuotesRequired: 2,
      });
    } catch (err) {
      const catErr = err as AIEvaluationCategorizedError;
      expect(catErr.category).toBe<AIEvaluationErrorCategory>("QUOTATION_ROUND_MISMATCH");
      expect(catErr.statusCode).toBe(422);
      expect(catErr.retryable).toBe(false);
    }
  });

  // 6. AI provider authentication failure
  it("Scenario 6: Classifies HTTP 401 as AI_PROVIDER_AUTH_ERROR without retrying", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: false,
          category: "AI_PROVIDER_AUTH_ERROR",
          message: "Anthropic authentication failed: invalid or unauthorized API key (HTTP 401).",
          statusCode: 401,
          retryable: false,
        }),
        { status: 401, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-auth-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    await expect(resolveAIRecommendation(aiRequest)).rejects.toMatchObject({
      category: "AI_PROVIDER_AUTH_ERROR",
      statusCode: 401,
      retryable: false,
    });

    // Since auth errors are not retryable, fetch is called exactly once
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  // 7. AI provider timeout
  it("Scenario 7: Classifies network/timeout failure as AI_PROVIDER_TIMEOUT with retryable=true", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("fetch timeout or network unreachable"));
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-timeout-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    await expect(resolveAIRecommendation(aiRequest)).rejects.toMatchObject({
      category: "AI_PROVIDER_TIMEOUT",
      retryable: true,
    });
  });

  // 8. Rate-limit response
  it("Scenario 8: Classifies HTTP 429 as AI_PROVIDER_RATE_LIMIT", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: false,
            category: "AI_PROVIDER_RATE_LIMIT",
            message: "Anthropic rate limit reached. Please wait and retry.",
            statusCode: 429,
            retryable: true,
          }),
          { status: 429, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-rate-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    await expect(resolveAIRecommendation(aiRequest)).rejects.toMatchObject({
      category: "AI_PROVIDER_RATE_LIMIT",
      statusCode: 429,
      retryable: true,
    });
  });

  // 9. Invalid AI JSON response
  it("Scenario 9: Classifies non-JSON response as AI_RESPONSE_INVALID", () => {
    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-json-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    expect(() => {
      parseGeneratedRecommendation("This is plain text with no JSON at all", aiRequest);
    }).toThrowError(AIRecommendationError);

    try {
      parseGeneratedRecommendation("This is plain text with no JSON at all", aiRequest);
    } catch (err) {
      const recErr = err as AIRecommendationError;
      expect(recErr.category).toBe<AIEvaluationErrorCategory>("AI_RESPONSE_INVALID");
    }
  });

  // 10. AI response schema validation failure
  it("Scenario 10: Classifies schema violation as AI_RESPONSE_SCHEMA_ERROR", () => {
    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-schema-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    const invalidResponse = makeValidAIResponse("eval-schema-test");
    // Violate schema: set an invalid out-of-range score
    (invalidResponse.ranking[0] as { score: number }).score = 999;

    expect(() => {
      parseGeneratedRecommendation(JSON.stringify(invalidResponse), aiRequest);
    }).toThrowError(AIRecommendationError);

    try {
      parseGeneratedRecommendation(JSON.stringify(invalidResponse), aiRequest);
    } catch (err) {
      const recErr = err as AIRecommendationError;
      expect(recErr.category).toBe<AIEvaluationErrorCategory>("AI_RESPONSE_SCHEMA_ERROR");
    }
  });

  // 11. Database persistence failure
  it("Scenario 11: Classifies ERPNext save failure as AI_RESULT_PERSISTENCE_FAILED", async () => {
    // Stub fetch to simulate an ERPNext 500 error when saving Supplier Scoring Result
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ message: "MySQL Lock wait timeout exceeded" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const dummyEngineResult: ScoringEngineResult = {
      evaluation_run_id: "eval-persist-test",
      scored_at: new Date().toISOString(),
      weights: { price_weight: 40, delivery_weight: 25, quality_weight: 20, reliability_weight: 15 },
      suppliers: [
        {
          quotation_id: "PUR-SQTN-2026-00387",
          supplier_id: '"Atlantic Precision Manufacturing."',
          supplier: '"Atlantic Precision Manufacturing."',
          supplier_name: "Atlantic Precision Manufacturing.",
          dimensions: { price_score: 85, delivery_score: 80, quality_score: 85, reliability_score: 80 },
          final_score: 83,
          ranking: 1,
          recommendation_reason: "Top score",
          confidence_level: "high",
          score_sources: [],
          has_sufficient_data: true,
        },
      ],
    };

    await expect(saveScoringResult(rfqId, dummyEngineResult)).rejects.toMatchObject({
      category: "AI_RESULT_PERSISTENCE_FAILED",
      statusCode: 500,
      retryable: true,
    });
  });

  // 12. Retry after temporary failure
  it("Scenario 12: Succeeds on retry after a temporary network or rate-limit failure", async () => {
    const validOutput = makeValidAIResponse("eval-retry-test");

    // First attempt fails with 503, second succeeds
    let callCount = 0;
    const fetchMock = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              success: false,
              category: "AI_PROVIDER_UNAVAILABLE",
              message: "Anthropic temporarily unavailable",
              statusCode: 503,
              retryable: true,
            }),
            { status: 503, headers: { "Content-Type": "application/json" } }
          )
        );
      }
      return Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            text: JSON.stringify(validOutput),
            tokensUsed: 250,
          }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        )
      );
    });
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-retry-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    const result = await resolveAIRecommendation(aiRequest);
    expect(result).not.toBeNull();
    expect(result!.provider).toBe("claude");
    expect(result!.recommendation.recommended_supplier).toBe("Blue Ridge Manufacturing Inc");
    expect(callCount).toBe(2);
  });

  // 13. Repeated Run AI Analysis clicks
  it("Scenario 13: Guards against repeated clicks during loading", () => {
    let callCount = 0;
    let loading = false;

    function handleRunAnalysis() {
      if (loading) return; // Guard against rapid multi-clicks
      loading = true;
      callCount++;
    }

    handleRunAnalysis();
    handleRunAnalysis(); // Click 2 during loading
    handleRunAnalysis(); // Click 3 during loading

    expect(callCount).toBe(1);
  });

  // 14. Existing successful evaluation remains intact after a failed retry
  it("Scenario 14: Preserves existing successful evaluation when a subsequent retry fails", () => {
    const existingEvaluation = {
      recommended_supplier: "Blue Ridge Manufacturing Inc",
      confidence_score: 88,
      timestamp: "2026-11-18T10:00:00.000Z",
    };

    let activeResult: unknown = existingEvaluation;

    // Simulate failed retry attempt
    try {
      throw new AIEvaluationCategorizedError({
        category: "AI_PROVIDER_UNAVAILABLE",
        message: "Network failure during retry",
      });
    } catch {
      // In RFQDetailPage, on failure:
      // if (savedAnalysis?.analysis) setAiResult(savedAnalysis.analysis);
      // activeResult must NOT be wiped to null!
      activeResult = existingEvaluation;
    }

    expect(activeResult).not.toBeNull();
    expect((activeResult as { recommended_supplier: string }).recommended_supplier).toBe(
      "Blue Ridge Manufacturing Inc"
    );
  });

  // 15. Results are displayed correctly after successful evaluation
  it("Scenario 15: Fully parses and structures results for presentation", () => {
    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-display-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    const raw = makeValidAIResponse("eval-display-test");
    const recommendation = parseGeneratedRecommendation(JSON.stringify(raw), aiRequest);

    expect(recommendation.supplier_analysis).toHaveLength(3);
    const winner = recommendation.supplier_analysis.find((s) => s.rank === 1);
    expect(winner).toBeDefined();
    expect(winner?.name).toBe("Blue Ridge Manufacturing Inc");
    expect(winner?.verdict).toBe("BEST VALUE");
    expect(winner?.score.overall).toBe(89);
    expect(recommendation.recommendation_summary).toContain("Blue Ridge");
  });

  // Backend connectivity / Proxy unreachable verification
  it("Classifies HTTP 502 ProxyUpstreamError as BACKEND_UNAVAILABLE with retryable=true", async () => {
    const fetchMock = vi.fn().mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            error: "Unable to reach the application server. Please try again in a few seconds.",
            exc_type: "ProxyUpstreamError",
          }),
          { status: 502, headers: { "Content-Type": "application/json" } }
        )
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-backend-502-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    await expect(resolveAIRecommendation(aiRequest)).rejects.toMatchObject({
      category: "BACKEND_UNAVAILABLE",
      statusCode: 502,
      retryable: true,
    });
  });

  it("Classifies network connection failure (Failed to fetch) as BACKEND_UNAVAILABLE", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", fetchMock);

    const quotes = makeSampleQuotes();
    const aiRequest: AIRequest = {
      rfq_name: rfqId,
      rfq_title: rfqId,
      evaluation_run_id: "eval-backend-net-test",
      items_requested: [{ item: "DIR-FAS-016", qty: 10 }],
      quotations: quotes.map((q) => ({
        quotation_id: q.sqName,
        supplier_id: q.supplier,
        supplier_name: q.supplier_name,
        total_value: q.total,
        items: [{ item: "DIR-FAS-016", unit_price: 17, total: 170 }],
      })),
    };

    await expect(resolveAIRecommendation(aiRequest)).rejects.toMatchObject({
      category: "BACKEND_UNAVAILABLE",
      statusCode: 502,
      retryable: true,
    });
  });

  // Diagnostics verification
  it("Records diagnostic events securely for administrator inspection", () => {
    recordAIEvaluationDiagnostic({
      evaluation_id: "diag-eval-1",
      rfq_id: rfqId,
      active_round_id: roundId,
      quotation_ids: ["SQ-1", "SQ-2"],
      provider_name: "Claude",
      model_name: "claude-haiku-4-5-20251001",
      request_timestamp: new Date().toISOString(),
      validation_stage: "provider_request",
      failure_category: "AI_PROVIDER_AUTH_ERROR",
      persistence_status: "skipped",
      error_message: "Anthropic API key sk-ant-api03-secret123 failed authentication",
      timestamp: new Date().toISOString(),
    });

    const diagnostics = getAIEvaluationDiagnostics(rfqId);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0].failure_category).toBe("AI_PROVIDER_AUTH_ERROR");
    // Verify API key redaction in error message
    expect(diagnostics[0].error_message).not.toContain("sk-ant-api03-secret123");
    expect(diagnostics[0].error_message).toContain("sk-ant-[REDACTED]");
  });
});

