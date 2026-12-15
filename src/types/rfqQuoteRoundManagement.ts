import type { QuotePriceStatus } from "./erpnext";

export interface SubmittedQuote {
  /** Supplier Quotation docname — needed to open the "View Quotation" modal. */
  sqName: string;
  supplier: string;
  supplier_name: string;
  total: number | null;
  priceStatus: QuotePriceStatus;
  notes: string;
  payment_terms?: string;
  warrantyCertificate?: boolean;
  termsCondition?: boolean;
  insuranceCertificate?: boolean;
  custom_rfq_round?: string;
  /**
   * Unit price, total and delivery_days per item_code. Stored locally so
   * the comparison table reflects in-flight submissions even before the
   * `getSupplierQuotations` query refetches.
   */
  byItem: Map<
    string,
    { unit_price: number | null; total: number | null; delivery_days: number }
  >;
}

