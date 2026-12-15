/**
 * Standardized AI Evaluation Error Categories and Types.
 *
 * Requirements:
 * - QUOTATION_DATA_INCOMPLETE
 * - QUOTATION_ROUND_MISMATCH
 * - AI_PROVIDER_AUTH_ERROR
 * - AI_PROVIDER_RATE_LIMIT
 * - AI_PROVIDER_TIMEOUT
 * - AI_PROVIDER_UNAVAILABLE
 * - AI_RESPONSE_INVALID
 * - AI_RESPONSE_SCHEMA_ERROR
 * - AI_RESULT_PERSISTENCE_FAILED
 */

export const AI_EVALUATION_ERROR_CATEGORIES = [
  "QUOTATION_DATA_INCOMPLETE",
  "QUOTATION_ROUND_MISMATCH",
  "AI_PROVIDER_AUTH_ERROR",
  "AI_PROVIDER_RATE_LIMIT",
  "AI_PROVIDER_TIMEOUT",
  "AI_PROVIDER_UNAVAILABLE",
  "AI_RESPONSE_INVALID",
  "AI_RESPONSE_SCHEMA_ERROR",
  "AI_RESULT_PERSISTENCE_FAILED",
  "BACKEND_UNAVAILABLE",
] as const;

export type AIEvaluationErrorCategory =
  (typeof AI_EVALUATION_ERROR_CATEGORIES)[number];

export interface IncompleteQuotationFieldDetail {
  supplier_id?: string;
  supplier_name?: string;
  quotation_id?: string;
  missing_fields: string[];
}

export interface AIEvaluationErrorDetails {
  category: AIEvaluationErrorCategory;
  message: string;
  userFacingMessage: string;
  technicalDetails?: string;
  statusCode?: number;
  retryable: boolean;
  incompleteFields?: IncompleteQuotationFieldDetail[];
  timestamp: string;
}

export class AIEvaluationCategorizedError extends Error {
  readonly category: AIEvaluationErrorCategory;
  readonly statusCode: number;
  readonly retryable: boolean;
  readonly technicalDetails?: string;
  readonly incompleteFields?: IncompleteQuotationFieldDetail[];
  readonly userFacingMessage: string;

  constructor(details: {
    category: AIEvaluationErrorCategory;
    message: string;
    userFacingMessage?: string;
    statusCode?: number;
    retryable?: boolean;
    technicalDetails?: string;
    incompleteFields?: IncompleteQuotationFieldDetail[];
  }) {
    super(details.message);
    this.name = "AIEvaluationCategorizedError";
    this.category = details.category;
    this.statusCode = details.statusCode ?? defaultStatusCodeForCategory(details.category);
    this.retryable = details.retryable ?? isCategoryRetryable(details.category);
    this.technicalDetails = details.technicalDetails;
    this.incompleteFields = details.incompleteFields;
    this.userFacingMessage = details.userFacingMessage || defaultUserFacingMessage(details.category, details.message);
  }

  toJSON(): AIEvaluationErrorDetails {
    return {
      category: this.category,
      message: this.message,
      userFacingMessage: this.userFacingMessage,
      technicalDetails: this.technicalDetails,
      statusCode: this.statusCode,
      retryable: this.retryable,
      incompleteFields: this.incompleteFields,
      timestamp: new Date().toISOString(),
    };
  }
}

export function defaultStatusCodeForCategory(category: AIEvaluationErrorCategory): number {
  switch (category) {
    case "AI_PROVIDER_AUTH_ERROR":
      return 401;
    case "QUOTATION_DATA_INCOMPLETE":
    case "QUOTATION_ROUND_MISMATCH":
    case "AI_RESPONSE_SCHEMA_ERROR":
    case "AI_RESPONSE_INVALID":
      return 422;
    case "AI_PROVIDER_RATE_LIMIT":
      return 429;
    case "BACKEND_UNAVAILABLE":
      return 502;
    case "AI_PROVIDER_TIMEOUT":
      return 504;
    case "AI_PROVIDER_UNAVAILABLE":
      return 503;
    case "AI_RESULT_PERSISTENCE_FAILED":
      return 500;
    default:
      return 500;
  }
}

export function isCategoryRetryable(category: AIEvaluationErrorCategory): boolean {
  switch (category) {
    case "AI_PROVIDER_RATE_LIMIT":
    case "AI_PROVIDER_TIMEOUT":
    case "AI_PROVIDER_UNAVAILABLE":
    case "BACKEND_UNAVAILABLE":
      return true;
    case "AI_PROVIDER_AUTH_ERROR":
    case "QUOTATION_DATA_INCOMPLETE":
    case "QUOTATION_ROUND_MISMATCH":
    case "AI_RESPONSE_INVALID":
    case "AI_RESPONSE_SCHEMA_ERROR":
    case "AI_RESULT_PERSISTENCE_FAILED":
    default:
      return false;
  }
}

export function defaultUserFacingMessage(
  category: AIEvaluationErrorCategory,
  fallbackMessage?: string
): string {
  switch (category) {
    case "BACKEND_UNAVAILABLE":
      return "Application Server Unreachable: Unable to reach the application server. Please try again in a few seconds.";
    case "QUOTATION_DATA_INCOMPLETE":
      return "Supplier quotation data is incomplete. One or more quotations are missing required item pricing or specifications.";
    case "QUOTATION_ROUND_MISMATCH":
      return "Quotation round mismatch: The quotations evaluated do not belong to the current active quotation round.";
    case "AI_PROVIDER_AUTH_ERROR":
      return "AI Provider Authentication Failure: The configured AI service credentials are invalid or unauthorized. Please contact your administrator to verify ANTHROPIC_API_KEY.";
    case "AI_PROVIDER_RATE_LIMIT":
      return "AI Provider Rate Limit Exceeded: The AI service is currently busy. Please wait a moment and retry.";
    case "AI_PROVIDER_TIMEOUT":
      return "AI Provider Timeout: The AI service took too long to respond. Please retry the evaluation.";
    case "AI_PROVIDER_UNAVAILABLE":
      return "AI Provider Unavailable: Unable to reach the AI service. Please check your network connection and retry.";
    case "AI_RESPONSE_INVALID":
      return "AI Response Invalid: The AI service returned an unparseable or corrupted response.";
    case "AI_RESPONSE_SCHEMA_ERROR":
      return "AI Response Validation Error: The evaluation result returned by the AI service did not conform to the required procurement schema.";
    case "AI_RESULT_PERSISTENCE_FAILED":
      return "Database Persistence Failed: The AI evaluation was completed, but the result could not be saved to ERPNext records.";
    default:
      return fallbackMessage || "AI evaluation could not be completed.";
  }
}

