import { describe, expect, it } from "vitest";
import {
  extractLinkedShortfallPurchaseMrName,
  extractSourceDepartmentMrName,
  type MaterialRequestWorkflowRecord,
} from "./materialRequestWorkflow";
import { consolidateForwardedMaterialRequests } from "./forwardedMaterialRequests";

describe("Material Request Consolidation & Deduplication", () => {
  it("extracts linked shortfall Purchase MR name from remarks", () => {
    const mr = {
      custom_warehouse_remarks:
        "Purchase MR for shortfall: MAT-MR-2026-00143\n[BidSphere:Forwarded:Warehouse Manager|2026-11-17 15:07:20]",
    };
    expect(extractLinkedShortfallPurchaseMrName(mr)).toBe("MAT-MR-2026-00143");
  });

  it("extracts source Department MR name from remarks and item descriptions", () => {
    const mrWithRemarks = {
      custom_warehouse_remarks:
        "Created from warehouse decision on MAT-MR-2026-00142. Items requiring procurement sourcing.",
    };
    expect(extractSourceDepartmentMrName(mrWithRemarks)).toBe("MAT-MR-2026-00142");

    const mrWithItemDesc = {
      items: [
        { description: "Allen Bolt 6 [Shortfall from MAT-MR-2026-00142]" },
      ],
    };
    expect(extractSourceDepartmentMrName(mrWithItemDesc)).toBe("MAT-MR-2026-00142");
  });

  it("consolidates parent Department MR and child shortfall Purchase MR into a single entry", () => {
    const parentMr = {
      name: "MAT-MR-2026-00142",
      material_request_type: "Material Issue",
      custom_department: "Production",
      custom_requested_by: "Department User",
      custom_warehouse_remarks:
        "Purchase MR for shortfall: MAT-MR-2026-00143\n[BidSphere:ForwardedItems:[...]]",
      custom_bidsphere_status: "Forwarded to Procurement",
      items: [
        { item_code: "DIR-FAS-016", qty: 10 },
        { item_code: "DIR-FAS-020", qty: 10 },
      ],
    } as unknown as MaterialRequestWorkflowRecord;

    const childMr = {
      name: "MAT-MR-2026-00143",
      material_request_type: "Purchase",
      custom_department: "Production",
      custom_requested_by: "Administrator",
      custom_warehouse_remarks:
        "Created from warehouse decision on MAT-MR-2026-00142. Items requiring procurement sourcing.",
      custom_bidsphere_status: "Forwarded to Procurement",
      items: [
        { item_code: "DIR-FAS-016", qty: 10, description: "Allen Bolt 6 [Shortfall from MAT-MR-2026-00142]" },
        { item_code: "DIR-FAS-020", qty: 10, description: "Allen Bolt 10 [Shortfall from MAT-MR-2026-00142]" },
      ],
    } as unknown as MaterialRequestWorkflowRecord;

    const rawList = [parentMr, childMr];
    const consolidated = consolidateForwardedMaterialRequests(rawList);

    // Exactly one row returned (parent MR)
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0].name).toBe("MAT-MR-2026-00142");
    expect(consolidated[0].custom_requested_by).toBe("Department User");
    expect(consolidated[0].custom_linked_purchase_mr).toBe("MAT-MR-2026-00143");
  });

  it("propagates active RFQ between parent and child when child has linked RFQ", () => {
    const parentMr = {
      name: "MAT-MR-2026-00142",
      custom_warehouse_remarks: "Purchase MR for shortfall: MAT-MR-2026-00143",
      custom_bidsphere_status: "Forwarded to Procurement",
    } as unknown as MaterialRequestWorkflowRecord;

    const childMr = {
      name: "MAT-MR-2026-00143",
      custom_warehouse_remarks: "Created from warehouse decision on MAT-MR-2026-00142",
      custom_linked_rfq: "RFQ-2026-00088",
      custom_bidsphere_status: "RFQ Created",
    } as unknown as MaterialRequestWorkflowRecord;

    const consolidated = consolidateForwardedMaterialRequests([parentMr, childMr]);
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0].name).toBe("MAT-MR-2026-00142");
    expect(consolidated[0].custom_linked_rfq).toBe("RFQ-2026-00088");
  });

  it("retains standalone Purchase MR when source Department MR is not in list", () => {
    const childMr = {
      name: "MAT-MR-2026-00143",
      material_request_type: "Purchase",
      custom_warehouse_remarks: "Created from warehouse decision on MAT-MR-2026-00099",
      custom_bidsphere_status: "Forwarded to Procurement",
    } as unknown as MaterialRequestWorkflowRecord;

    const consolidated = consolidateForwardedMaterialRequests([childMr]);
    expect(consolidated).toHaveLength(1);
    expect(consolidated[0].name).toBe("MAT-MR-2026-00143");
  });
});

