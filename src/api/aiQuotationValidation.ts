/**
 * Pre-validation of Quotations and Quote Rounds for AI Supplier Evaluation.
 *
 * Verifies RFQ quotation completeness, submission status, item pricing,
 * and active quote round alignment before dispatching to the AI provider.
 */

import {
  AIEvaluationCategorizedError,
  type IncompleteQuotationFieldDetail,
} from "../types/aiEvaluationErrors";
import type { SubmittedQuote } from "../types/rfqQuoteRoundManagement";

export interface QuotationValidationOptions {
  rfqId: string;
  activeRoundId?: string | null;
  minimumQuotesRequired?: number;
}

export interface ValidatedQuotationSummary {
  eligibleQuotes: SubmittedQuote[];
  incompleteDetails: IncompleteQuotationFieldDetail[];
  totalQuotesExamined: number;
}

/**
 * Validates supplier quotations for an RFQ prior to running AI evaluation.
 * Throws AIEvaluationCategorizedError if quotations are insufficient, incomplete,
 * or mismatched with the active quote round.
 */
export function validateQuotationsForAIEvaluation(
  quotes: SubmittedQuote[],
  options: QuotationValidationOptions
): ValidatedQuotationSummary {
  const { rfqId, activeRoundId, minimumQuotesRequired = 2 } = options;

  if (!quotes || quotes.length === 0) {
    throw new AIEvaluationCategorizedError({
      category: "QUOTATION_DATA_INCOMPLETE",
      message: `No quotations submitted for RFQ ${rfqId}. At least ${minimumQuotesRequired} submitted quotations are required.`,
      userFacingMessage: `No supplier quotations have been received for RFQ ${rfqId}. At least ${minimumQuotesRequired} quotations are required for AI evaluation.`,
      statusCode: 422,
      retryable: false,
    });
  }

  // 1. Check Active Quote Round Mismatch
  if (activeRoundId && activeRoundId.trim()) {
    const roundNorm = activeRoundId.trim();
    const mismatchedQuotes = quotes.filter((q) => {
      const qRound = q.custom_rfq_round || (q as unknown as Record<string, unknown>).quote_round;
      return qRound && typeof qRound === "string" && qRound.trim() !== roundNorm;
    });

    if (mismatchedQuotes.length === quotes.length) {
      throw new AIEvaluationCategorizedError({
        category: "QUOTATION_ROUND_MISMATCH",
        message: `Quotation round mismatch: All submitted quotations belong to different quote rounds than active round ${roundNorm}.`,
        userFacingMessage: `Quotation round mismatch: The available quotations do not belong to active round ${roundNorm}. Please request quotations under the current round.`,
        statusCode: 422,
        retryable: false,
      });
    }
  }

  // 2. Check for Incomplete Quotation Data (Missing Pricing, Missing Items)
  const incompleteDetails: IncompleteQuotationFieldDetail[] = [];
  const validQuotes: SubmittedQuote[] = [];

  for (const q of quotes) {
    const missing: string[] = [];
    const suppName = q.supplier_name || q.supplier || "Unknown Supplier";

    // Grand total must be valid submitted amount
    const total = q.total;
    if (total === null || typeof total !== "number" || !Number.isFinite(total) || total <= 0) {
      missing.push("Total quotation amount (missing or 0)");
    }

    // Check item-level prices
    if (!q.byItem || q.byItem.size === 0) {
      missing.push("Item pricing breakdown");
    } else {
      let missingItemPrices = 0;
      for (const [, cell] of q.byItem.entries()) {
        if (cell.unit_price === null || cell.unit_price <= 0) {
          missingItemPrices++;
        }
      }
      if (missingItemPrices > 0) {
        missing.push(`${missingItemPrices} item(s) missing unit price`);
      }
    }

    if (missing.length > 0) {
      incompleteDetails.push({
        supplier_id: q.supplier,
        supplier_name: suppName,
        quotation_id: q.sqName,
        missing_fields: missing,
      });
    } else {
      validQuotes.push(q);
    }
  }

  // If after checking, eligible complete quotes are fewer than required:
  if (validQuotes.length < minimumQuotesRequired) {
    const detailSummary = incompleteDetails
      .map((d) => `• ${d.supplier_name} (${d.quotation_id || "Draft"}): ${d.missing_fields.join(", ")}`)
      .join("\n");

    throw new AIEvaluationCategorizedError({
      category: "QUOTATION_DATA_INCOMPLETE",
      message: `Incomplete quotation data: Only ${validQuotes.length} valid quotation(s) available. At least ${minimumQuotesRequired} complete quotations are required.\nIncomplete suppliers:\n${detailSummary}`,
      userFacingMessage: `Quotation data incomplete: At least ${minimumQuotesRequired} complete quotations are required. Found incomplete pricing on ${incompleteDetails.length} quotation(s).`,
      statusCode: 422,
      retryable: false,
      incompleteFields: incompleteDetails,
    });
  }

  return {
    eligibleQuotes: validQuotes,
    incompleteDetails,
    totalQuotesExamined: quotes.length,
  };
}

