import { describe, expect, it } from "vitest";
import { assertGrnMutable, validateGrnRejectionRows } from "./grnGuard";
import {
  applyReturnTransition,
  computeReturnableRows,
  derivePoStatusFromAcceptedQty,
  evaluateReturnSla,
  supplierOwnsReturn,
  validateReturnCreation,
  type PurchaseReturnMeta,
} from "./purchaseReturnCore";

describe("GRN Rejection & Purchase Return Workflow", () => {
  it("allows GRN with rejected qty when rejected_warehouse and rejection_reason are provided", () => {
    expect(() =>
      validateGrnRejectionRows({
        items: [
          {
            item_code: "DIR-STE-020",
            qty: 15,
            received_qty: 20,
            rejected_qty: 5,
            warehouse: "Stores - NSGAI",
            rejected_warehouse: "Rejected Goods - NSGAI",
            custom_rejection_reason: "Damaged",
          },
        ],
      }),
    ).not.toThrow();
  });

  it("blocks GRN with rejected qty when rejected_warehouse is missing", () => {
    expect(() =>
      validateGrnRejectionRows({
        items: [
          {
            item_code: "DIR-STE-020",
            qty: 15,
            received_qty: 20,
            rejected_qty: 5,
            warehouse: "Stores - NSGAI",
            custom_rejection_reason: "Damaged",
          },
        ],
      }),
    ).toThrow(/Row #1: Rejected Warehouse is mandatory for the rejected Item DIR-STE-020/);
  });

  it("does not require rejected_warehouse when rejected_qty is 0 (no regression)", () => {
    expect(() =>
      validateGrnRejectionRows({
        items: [
          {
            item_code: "DIR-STE-020",
            qty: 20,
            received_qty: 20,
            rejected_qty: 0,
            warehouse: "Stores - NSGAI",
          },
        ],
      }),
    ).not.toThrow();
  });

  it("blocks GRN when accepted + rejected !== received", () => {
    expect(() =>
      validateGrnRejectionRows({
        items: [
          {
            item_code: "DIR-STE-020",
            qty: 16,
            received_qty: 20,
            rejected_qty: 5,
            warehouse: "Stores - NSGAI",
            rejected_warehouse: "Rejected Goods - NSGAI",
            custom_rejection_reason: "Damaged",
          },
        ],
      }),
    ).toThrow(/Accepted \(16\) \+ Rejected \(5\) must equal Received \(20\)/);
  });

  it("blocks editing a finalized GRN (docstatus === 1)", () => {
    expect(() =>
      assertGrnMutable(
        { name: "MAT-PRE-2026-00010", docstatus: 1 },
        { remarks: "Tampered" },
      ),
    ).toThrow(/already finalized and locked/);
  });

  it("computes returnable qty and allows partial & full return while blocking over-return", () => {
    const grn = {
      name: "MAT-PRE-2026-00010",
      docstatus: 1,
      rejected_warehouse: "Rejected Goods - NSGAI",
      items: [
        {
          name: "ROW-1",
          item_code: "DIR-STE-020",
          rejected_qty: 5,
          rate: 100,
          rejected_warehouse: "Rejected Goods - NSGAI",
          custom_rejection_reason: "Damaged",
        },
      ],
    };

    // Partial return of 2
    const partialReturnable = computeReturnableRows(grn, []);
    expect(partialReturnable[0].remaining_returnable_qty).toBe(5);
    expect(() =>
      validateReturnCreation(grn, partialReturnable, [
        {
          item_code: "DIR-STE-020",
          return_qty: 2,
          rate: 100,
          source_warehouse: "Rejected Goods - NSGAI",
          purchase_receipt_item: "ROW-1",
        },
      ]),
    ).not.toThrow();

    // Remaining 3 after 2 returned
    const afterPartial = computeReturnableRows(grn, [
      {
        docstatus: 1,
        items: [{ item_code: "DIR-STE-020", qty: -2, purchase_receipt_item: "ROW-1" }],
      },
    ]);
    expect(afterPartial[0].already_returned_qty).toBe(2);
    expect(afterPartial[0].remaining_returnable_qty).toBe(3);

    // Over-return of 4 should be blocked
    expect(() =>
      validateReturnCreation(grn, afterPartial, [
        {
          item_code: "DIR-STE-020",
          return_qty: 4,
          rate: 100,
          source_warehouse: "Rejected Goods - NSGAI",
          purchase_receipt_item: "ROW-1",
        },
      ]),
    ).toThrow(/only 3 remaining returnable/);

    // Full remaining return of 3 succeeds
    expect(() =>
      validateReturnCreation(grn, afterPartial, [
        {
          item_code: "DIR-STE-020",
          return_qty: 3,
          rate: 100,
          source_warehouse: "Rejected Goods - NSGAI",
          purchase_receipt_item: "ROW-1",
        },
      ]),
    ).not.toThrow();
  });

  it("blocks creating a Purchase Return from a non-finalized GRN", () => {
    const draftGrn = {
      name: "MAT-PRE-2026-00011",
      docstatus: 0,
      items: [
        {
          name: "ROW-1",
          item_code: "DIR-STE-020",
          rejected_qty: 5,
          rejected_warehouse: "Rejected Goods - NSGAI",
        },
      ],
    };
    const rows = computeReturnableRows(draftGrn, []);
    expect(() =>
      validateReturnCreation(draftGrn, rows, [
        {
          item_code: "DIR-STE-020",
          return_qty: 5,
          rate: 100,
          source_warehouse: "Rejected Goods - NSGAI",
        },
      ]),
    ).toThrow(/must be signed and finalized/);
  });

  it("updates PO status based on accepted qty only (To Receive and Bill -> Partially Received -> Completed)", () => {
    expect(derivePoStatusFromAcceptedQty([{ qty: 20, received_qty: 0 }])).toBe("To Receive and Bill");
    expect(derivePoStatusFromAcceptedQty([{ qty: 20, received_qty: 15 }])).toBe("Partially Received");
    expect(derivePoStatusFromAcceptedQty([{ qty: 20, received_qty: 20 }])).toBe("Completed");
  });

  it("handles supplier accept_replace, blocks over-qty, and closes on replacement GRN", () => {
    const baseMeta = (): PurchaseReturnMeta => ({
      id: "RET-001",
      status: "Supplier Review",
      grn_name: "GRN-001",
      po_name: "PO-001",
      supplier: '"Blue Ridge Manufacturing Inc"',
      items: [{ item_code: "DIR-STE-020", return_qty: 5, rate: 100, source_warehouse: "Rejected Goods - NSGAI" }],
      response_due_date: "2026-12-05",
      audit_trail: [],
    });

    // Over replacement qty blocked
    expect(() =>
      applyReturnTransition(baseMeta(), {
        actor: "Blue Ridge",
        role: "supplier",
        action: "accept_replace",
        replacement_qty: 6,
        replacement_date: "2026-12-10",
      }),
    ).toThrow(/must be between 1 and 5/);

    // Valid accept_replace -> no debit note created
    const res1 = applyReturnTransition(baseMeta(), {
      actor: "Blue Ridge",
      role: "supplier",
      action: "accept_replace",
      replacement_qty: 5,
      replacement_date: "2026-12-10",
    });
    expect(res1.nextMeta.status).toBe("Accepted-Replace");
    expect(res1.shouldCreateDebitNote).toBe(false);

    // Warehouse marks dispatched -> Return Dispatched (stock leaves rejected warehouse)
    const res2 = applyReturnTransition(res1.nextMeta, {
      actor: "warehouse@netlink.com",
      role: "warehouse",
      action: "mark_dispatched",
      dispatch_info: { date: "2026-12-03", transporter: "FedEx", tracking_number: "FX-123" },
    });
    expect(res2.nextMeta.status).toBe("Return Dispatched");
    expect(res2.shouldSubmitReturnStock).toBe(true);

    // Supplier confirms received back -> Replacement Pending
    const res3 = applyReturnTransition(res2.nextMeta, {
      actor: "Blue Ridge",
      role: "supplier",
      action: "confirm_received",
    });
    expect(res3.nextMeta.status).toBe("Replacement Pending");

    // Replacement GRN closes return
    const res4 = applyReturnTransition(res3.nextMeta, {
      actor: "warehouse@netlink.com",
      role: "warehouse",
      action: "complete_replacement",
      replacement_grn_name: "GRN-002",
      accepted_qty: 5,
    });
    expect(res4.nextMeta.status).toBe("Closed");
  });

  it("creates Debit Note only on accept_refund or buyer-favored dispute rejection", () => {
    const meta: PurchaseReturnMeta = {
      id: "RET-002",
      status: "Supplier Review",
      grn_name: "GRN-001",
      po_name: "PO-001",
      supplier: "Apex Fasteners Ltd",
      items: [{ item_code: "DIR-STE-020", return_qty: 5, rate: 100, source_warehouse: "Rejected Goods - NSGAI" }],
      response_due_date: "2026-12-05",
      audit_trail: [],
    };

    // ask_info keeps Supplier Review and creates no Debit Note
    const infoRes = applyReturnTransition({ ...meta, audit_trail: [] }, {
      actor: "Apex",
      role: "supplier",
      action: "ask_info",
      comment: "Please share clearer photo.",
    });
    expect(infoRes.nextMeta.status).toBe("Supplier Review");
    expect(infoRes.shouldCreateDebitNote).toBe(false);

    // accept_refund triggers Debit Note creation
    const refundRes = applyReturnTransition({ ...meta, audit_trail: [] }, {
      actor: "Apex",
      role: "supplier",
      action: "accept_refund",
    });
    expect(refundRes.nextMeta.status).toBe("Accepted-Refund");
    expect(refundRes.shouldCreateDebitNote).toBe(true);

    // dispute requires attachment and creates no Debit Note until buyer rejects dispute
    const disputeRes = applyReturnTransition({ ...meta, audit_trail: [] }, {
      actor: "Apex",
      role: "supplier",
      action: "dispute",
      dispute_reason: "Passed QC before dispatch",
      dispute_attachments: [{ name: "qc.pdf", file_url: "/files/qc.pdf" }],
    });
    expect(disputeRes.nextMeta.status).toBe("Disputed");
    expect(disputeRes.shouldCreateDebitNote).toBe(false);

    // Invalid transition from Disputed -> accept_refund directly is blocked
    expect(() =>
      applyReturnTransition(disputeRes.nextMeta, {
        actor: "Apex",
        role: "supplier",
        action: "accept_refund",
      }),
    ).toThrow(/Cannot accept refund/);

    // Buyer rejects dispute -> Accepted-Refund + Debit Note created
    const rejectDisputeRes = applyReturnTransition(disputeRes.nextMeta, {
      actor: "buyer@netlink.com",
      role: "procurement",
      action: "reject_dispute",
    });
    expect(rejectDisputeRes.nextMeta.status).toBe("Accepted-Refund");
    expect(rejectDisputeRes.shouldCreateDebitNote).toBe(true);
  });

  it("enforces supplier ownership and evaluates SLA reminder/overdue thresholds", () => {
    expect(
      supplierOwnsReturn(
        { typ: "supplier", supplier: '"Blue Ridge Manufacturing Inc"' } as never,
        '"Blue Ridge Manufacturing Inc"',
      ),
    ).toBe(true);
    expect(
      supplierOwnsReturn(
        { typ: "supplier", supplier: "Apex Fasteners Ltd" } as never,
        '"Blue Ridge Manufacturing Inc"',
      ),
    ).toBe(false);

    const due = "2026-12-05T12:00:00Z";
    expect(evaluateReturnSla({ status: "Supplier Review", response_due_date: due }, new Date("2026-12-03T12:00:00Z")).state).toBe("on_track");
    expect(evaluateReturnSla({ status: "Supplier Review", response_due_date: due }, new Date("2026-12-05T00:00:00Z")).state).toBe("reminder_due");
    expect(evaluateReturnSla({ status: "Supplier Review", response_due_date: due }, new Date("2026-12-06T00:00:00Z")).state).toBe("overdue");
  });
});
