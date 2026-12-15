import { describe, expect, it } from "vitest";
import type { AccessPrincipal } from "./rbacAuth.js";
import {
  createWarehouse,
  deleteOrDeactivateWarehouse,
  formatReadableFrappeError,
  listWarehousesPaged,
  updateWarehouse,
  type WarehouseRecord,
  type WarehouseStore,
} from "./warehousesCore.js";
import {
  completeStockTransfer,
  createStockTransfer,
  formatStockTransferErpError,
  listStockTransfersPaged,
  updateOrCancelStockTransfer,
  withSortedLocks,
  type StockBalanceRecord,
  type StockLedgerEntryRecord,
  type StockTransferRecord,
  type StockTransferStore,
  type StockTransferTxContext,
} from "./stockTransferCore.js";
import { formatWarehouseOptionLabel } from "../src/api/bom";
import { aggregateBinsByItem } from "../src/api/itemMaster";
import { getStockStatus } from "../src/utils/reorderPlanning";

const warehouseManager: AccessPrincipal = {
  typ: "internal",
  sub: "wm@netlink.test",
  email: "wm@netlink.test",
  role: "warehouse",
  exp: Date.now() + 60_000,
  iat: Date.now(),
};

const viewerUser: AccessPrincipal = {
  typ: "internal",
  sub: "dept@netlink.test",
  email: "dept@netlink.test",
  role: "department",
  exp: Date.now() + 60_000,
  iat: Date.now(),
};

function makeInMemoryWarehouseStore(
  initial: WarehouseRecord[] = [],
  warehouseTypes: string[] = ["Transit"],
): WarehouseStore {
  const rows = new Map(initial.map((w) => [w.id, { ...w }]));
  return {
    async listWarehouseTypes() {
      return [...warehouseTypes];
    },
    async listWarehouses() {
      return [...rows.values()].map((r) => ({ ...r }));
    },
    async getWarehouse(id) {
      const r = rows.get(id);
      return r ? { ...r } : null;
    },
    async createWarehouse(input) {
      const id = `${input.name} - NSGAI`;
      const rec: WarehouseRecord = {
        id,
        code: input.code,
        name: input.name,
        type: input.type,
        address: input.address,
        status: input.status,
        company: input.company,
        total_stock: 0,
      };
      rows.set(id, rec);
      return { ...rec };
    },
    async updateWarehouse(id, patch) {
      const cur = rows.get(id)!;
      const next = { ...cur, ...patch, id };
      rows.set(id, next);
      return { ...next };
    },
    async hasStockOrTransactions(id) {
      const cur = rows.get(id);
      return {
        hasStock: (cur?.total_stock ?? 0) > 0,
        hasTransactions: Boolean(cur?.has_transactions),
      };
    },
    async deleteWarehouse(id) {
      rows.delete(id);
    },
  };
}

function makeInMemoryTransferStore(opts: {
  warehouses: Array<{ id: string; active: boolean; company?: string }>;
  balances: StockBalanceRecord[];
  failOnSave?: boolean;
}) {
  const whMap = new Map(opts.warehouses.map((w) => [w.id, w.active]));
  const companyMap = new Map(
    opts.warehouses.map((w) => [w.id, w.company ?? "Netlink"]),
  );
  const balances = new Map(
    opts.balances.map((b) => [`${b.warehouse_id}::${b.item_id}`, { ...b }]),
  );
  const transfers = new Map<string, StockTransferRecord>();
  const ledger: StockLedgerEntryRecord[] = [];

  const store: StockTransferStore = {
    async listTransfers() {
      return [...transfers.values()].map((t) => ({ ...t }));
    },
    async getTransfer(id) {
      const t = transfers.get(id);
      return t ? { ...t, items: [...t.items], audit_trail: [...t.audit_trail] } : null;
    },
    async isWarehouseActive(id) {
      return whMap.get(id) === true;
    },
    async getWarehouseCompany(id) {
      return companyMap.get(id) ?? null;
    },
    async getBalance(warehouseId, itemId) {
      return (
        balances.get(`${warehouseId}::${itemId}`) ?? {
          warehouse_id: warehouseId,
          item_id: itemId,
          current_stock: 0,
          reserved_qty: 0,
        }
      );
    },
    async createDraft(transfer) {
      transfers.set(transfer.id, transfer);
      return transfer;
    },
    async updateDraft(transfer) {
      transfers.set(transfer.id, transfer);
      return transfer;
    },
    async deleteDraft(id) {
      transfers.delete(id);
    },
    async runInTransaction<T>(
      lockKeys: string[],
      fn: (tx: StockTransferTxContext) => Promise<T>,
    ): Promise<T> {
      return withSortedLocks(lockKeys, async () => {
        // Snapshot for atomic rollback
        const balSnapshot = new Map(
          [...balances.entries()].map(([k, v]) => [k, { ...v }]),
        );
        const ledgerLen = ledger.length;
        const transferSnapshot = new Map(
          [...transfers.entries()].map(([k, v]) => [k, { ...v }]),
        );

        const tx: StockTransferTxContext = {
          async getBalance(warehouseId, itemId) {
            return (
              balances.get(`${warehouseId}::${itemId}`) ?? {
                warehouse_id: warehouseId,
                item_id: itemId,
                current_stock: 0,
                reserved_qty: 0,
              }
            );
          },
          async adjustBalance(warehouseId, itemId, deltaQty) {
            const key = `${warehouseId}::${itemId}`;
            const cur = balances.get(key) ?? {
              warehouse_id: warehouseId,
              item_id: itemId,
              current_stock: 0,
              reserved_qty: 0,
            };
            const nextStock = cur.current_stock + deltaQty;
            if (nextStock < 0) {
              throw new Error(`Negative stock prevented for ${key}`);
            }
            balances.set(key, { ...cur, current_stock: nextStock });
          },
          async writeLedgerEntry(entry) {
            ledger.push({ ...entry, id: `SLE-${ledger.length + 1}` });
          },
          async saveTransfer(transfer) {
            if (opts.failOnSave) {
              throw new Error("Simulated DB commit failure");
            }
            transfers.set(transfer.id, transfer);
            return transfer;
          },
        };

        try {
          return await fn(tx);
        } catch (err) {
          // Roll back all mutations
          balances.clear();
          for (const [k, v] of balSnapshot.entries()) balances.set(k, v);
          ledger.length = ledgerLen;
          transfers.clear();
          for (const [k, v] of transferSnapshot.entries()) transfers.set(k, v);
          throw err;
        }
      });
    },
  };

  return { store, balances, ledger };
}

describe("Warehouse Management", () => {
  it("renames a warehouse while keeping id intact and stock linked", async () => {
    const store = makeInMemoryWarehouseStore([
      {
        id: "Stores - NSGAI",
        code: "WH-STORES",
        name: "Stores",
        type: "Standard",
        address: "Block A",
        status: "Active",
        company: "Netlink",
        total_stock: 150,
      },
    ]);

    const renamed = await updateWarehouse(store, warehouseManager, {
      id: "Stores - NSGAI",
      name: "Central Stores",
    });

    expect(renamed.id).toBe("Stores - NSGAI");
    expect(renamed.name).toBe("Central Stores");
    expect(renamed.total_stock).toBe(150);
  });

  it("rejects duplicate warehouse name or code and enforces RBAC", async () => {
    const store = makeInMemoryWarehouseStore([
      {
        id: "Stores - NSGAI",
        code: "WH-01",
        name: "Stores",
        type: "Standard",
        address: "",
        status: "Active",
        company: "Netlink",
        total_stock: 0,
      },
    ]);

    await expect(
      createWarehouse(store, viewerUser, { code: "WH-02", name: "FG" }),
    ).rejects.toThrow(/Only Admin and Warehouse Manager/);

    await expect(
      createWarehouse(store, warehouseManager, { code: "WH-02", name: "stores" }),
    ).rejects.toThrow(/already exists/i);

    await expect(
      createWarehouse(store, warehouseManager, { code: "wh-01", name: "New WH" }),
    ).rejects.toThrow(/already exists/i);
  });

  it("blocks hard delete with stock and allows deactivate instead", async () => {
    const store = makeInMemoryWarehouseStore([
      {
        id: "Stores - NSGAI",
        code: "WH-01",
        name: "Stores",
        type: "Standard",
        address: "",
        status: "Active",
        company: "Netlink",
        total_stock: 40,
      },
    ]);

    await expect(
      deleteOrDeactivateWarehouse(store, warehouseManager, "Stores - NSGAI", "delete"),
    ).rejects.toThrow(/Deactivate it instead/);

    const deactivated = await deleteOrDeactivateWarehouse(
      store,
      warehouseManager,
      "Stores - NSGAI",
      "deactivate",
    );
    expect(deactivated.action).toBe("deactivated");
    expect(deactivated.warehouse?.status).toBe("Inactive");

    const page = await listWarehousesPaged(store, { status: "Inactive" });
    expect(page.total).toBe(1);
  });

  it("handles Warehouse Type: empty type, existing type, non-existent type, and readable Frappe errors", async () => {
    const store = makeInMemoryWarehouseStore([], ["Transit"]);

    const noType = await createWarehouse(store, warehouseManager, {
      code: "WH-NOTYPE",
      name: "Plain Warehouse",
    });
    expect(noType.type).toBe("");

    const withValidType = await createWarehouse(store, warehouseManager, {
      code: "WH-TR",
      name: "Transit Hub",
      type: "Transit",
    });
    expect(withValidType.type).toBe("Transit");

    await expect(
      updateWarehouse(store, warehouseManager, {
        id: noType.id,
        type: "Standard",
      }),
    ).rejects.toThrow("Could not find Warehouse Type: Standard");

    expect(
      formatReadableFrappeError(
        "frappe.exceptions.LinkValidationError: Could not find Warehouse Type: Standard\nTraceback...",
      ),
    ).toBe("Could not find Warehouse Type: Standard");
  });
});

describe("Stock Transfer", () => {
  it("transfers 10 from A to B, writes two ledger entries, and updates Item Master / Stock Overview", async () => {
    const { store, balances, ledger } = makeInMemoryTransferStore({
      warehouses: [
        { id: "WH-A", active: true },
        { id: "WH-B", active: true },
      ],
      balances: [{ warehouse_id: "WH-A", item_id: "AP001", current_stock: 25, reserved_qty: 5 }],
    });

    const completed = await createStockTransfer(store, warehouseManager, {
      from_warehouse_id: "WH-A",
      to_warehouse_id: "WH-B",
      transfer_date: "2026-12-04",
      remarks: "Rebalance stock",
      items: [{ item_id: "AP001", quantity: 10, uom: "Nos" }],
      complete_immediately: true,
    });

    expect(completed.status).toBe("Completed");
    expect(balances.get("WH-A::AP001")?.current_stock).toBe(15);
    expect(balances.get("WH-B::AP001")?.current_stock).toBe(10);
    expect(ledger).toHaveLength(2);
    expect(ledger[0]).toMatchObject({
      voucher_no: completed.transfer_no,
      entry_type: "transfer-out",
      warehouse_id: "WH-A",
      qty_change: -10,
    });
    expect(ledger[1]).toMatchObject({
      voucher_no: completed.transfer_no,
      entry_type: "transfer-in",
      warehouse_id: "WH-B",
      qty_change: 10,
    });
    expect(completed.audit_trail.map((a) => a.action)).toEqual(["Created", "Completed"]);

    // Verify completed transfer cannot be edited or cancelled
    await expect(
      updateOrCancelStockTransfer(store, warehouseManager, completed.id, "cancel"),
    ).rejects.toThrow(/cannot be edited or cancelled/);

    // Verify Item Master reflects both warehouses and shared getStockStatus
    const binMap = aggregateBinsByItem([
      {
        item_code: "AP001",
        warehouse: "WH-A",
        actual_qty: balances.get("WH-A::AP001")!.current_stock,
        reserved_qty: balances.get("WH-A::AP001")!.reserved_qty,
      },
      {
        item_code: "AP001",
        warehouse: "WH-B",
        actual_qty: balances.get("WH-B::AP001")!.current_stock,
        reserved_qty: 0,
      },
    ] as never);
    const agg = binMap.get("AP001")!;
    expect(agg.warehouses).toEqual(["WH-A", "WH-B"]);
    expect(agg.available_qty).toBe(20);
    expect(getStockStatus(agg.available_qty)).toBe("In Stock");
  });

  it("rejects transfer exceeding available qty (current - reserved) and rolls back failed transfers", async () => {
    const { store, balances, ledger } = makeInMemoryTransferStore({
      warehouses: [
        { id: "WH-A", active: true },
        { id: "WH-B", active: true },
      ],
      balances: [{ warehouse_id: "WH-A", item_id: "AP001", current_stock: 20, reserved_qty: 12 }],
      failOnSave: true,
    });

    // Available = 20 - 12 = 8 -> transferring 9 is rejected
    await expect(
      createStockTransfer(store, warehouseManager, {
        from_warehouse_id: "WH-A",
        to_warehouse_id: "WH-B",
        transfer_date: "2026-12-04",
        items: [{ item_id: "AP001", quantity: 9 }],
        complete_immediately: true,
      }),
    ).rejects.toThrow(/exceeds available qty/);

    // Valid qty 5 fails on DB save -> rolls back completely
    await expect(
      createStockTransfer(store, warehouseManager, {
        from_warehouse_id: "WH-A",
        to_warehouse_id: "WH-B",
        transfer_date: "2026-12-04",
        items: [{ item_id: "AP001", quantity: 5 }],
        complete_immediately: true,
      }),
    ).rejects.toThrow(/Simulated DB commit failure/);

    expect(balances.get("WH-A::AP001")?.current_stock).toBe(20);
    expect(balances.get("WH-B::AP001")).toBeUndefined();
    expect(ledger).toHaveLength(0);
  });

  it("prevents negative stock under concurrent transfers via per-item lock", async () => {
    const { store, balances } = makeInMemoryTransferStore({
      warehouses: [
        { id: "WH-A", active: true },
        { id: "WH-B", active: true },
      ],
      balances: [{ warehouse_id: "WH-A", item_id: "AP001", current_stock: 10, reserved_qty: 0 }],
    });

    const d1 = await createStockTransfer(store, warehouseManager, {
      from_warehouse_id: "WH-A",
      to_warehouse_id: "WH-B",
      transfer_date: "2026-12-04",
      items: [{ item_id: "AP001", quantity: 7 }],
    });
    const d2 = await createStockTransfer(store, warehouseManager, {
      from_warehouse_id: "WH-A",
      to_warehouse_id: "WH-B",
      transfer_date: "2026-12-04",
      items: [{ item_id: "AP001", quantity: 7 }],
    });

    const results = await Promise.allSettled([
      completeStockTransfer(store, warehouseManager, d1.id),
      completeStockTransfer(store, warehouseManager, d2.id),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(balances.get("WH-A::AP001")?.current_stock).toBe(3);
    expect(balances.get("WH-B::AP001")?.current_stock).toBe(7);

    const paged = await listStockTransfersPaged(store, { page: 1, page_size: 20 });
    expect(paged.total).toBe(2);
  });

  it("rejects cross-company transfers with a friendly message and strips InvalidWarehouseCompany prefix", async () => {
    const { store } = makeInMemoryTransferStore({
      warehouses: [
        { id: "Stores - NSGAI", active: true, company: "Netlink" },
        { id: "Finished Goods - B", active: true, company: "Bidsphere" },
      ],
      balances: [{ warehouse_id: "Stores - NSGAI", item_id: "AP001", current_stock: 20, reserved_qty: 0 }],
    });

    await expect(
      createStockTransfer(store, warehouseManager, {
        from_warehouse_id: "Stores - NSGAI",
        to_warehouse_id: "Finished Goods - B",
        transfer_date: "2026-12-04",
        items: [{ item_id: "AP001", quantity: 5 }],
        complete_immediately: false,
      }),
    ).rejects.toThrow(/must belong to the same company/);

    // Existing legacy draft with cross-company warehouse is also blocked on complete
    const legacyDraft = await store.createDraft({
      id: "MAT-STE-2026-00065",
      transfer_no: "MAT-STE-2026-00065",
      from_warehouse_id: "Stores - NSGAI",
      to_warehouse_id: "Finished Goods - B",
      company: "Netlink",
      status: "Draft",
      transfer_date: "2026-12-04",
      remarks: "",
      created_by: "wm@netlink.test",
      created_at: new Date().toISOString(),
      items: [{ id: "1", transfer_id: "MAT-STE-2026-00065", item_id: "AP001", quantity: 5, uom: "Nos" }],
      audit_trail: [],
    });
    await expect(
      completeStockTransfer(store, warehouseManager, legacyDraft.id),
    ).rejects.toThrow(/must belong to the same company|does not belong to company/);

    expect(
      formatReadableFrappeError(
        "erpnext.stock.utils.InvalidWarehouseCompany: Warehouse Finished Goods - B does not belong to company Netlink",
      ),
    ).toBe("Warehouse Finished Goods - B does not belong to company Netlink");
  });

  it("edits an invalid draft in place to a valid warehouse, clears warning, completes, and blocks editing completed transfers", async () => {
    const { store, balances } = makeInMemoryTransferStore({
      warehouses: [
        { id: "Stores - NSGAI", active: true, company: "Netlink" },
        { id: "Finished Goods - NSGAI", active: true, company: "Netlink" },
        { id: "Finished Goods - B", active: true, company: "Bidsphere" },
      ],
      balances: [
        { warehouse_id: "Stores - NSGAI", item_id: "AP001", current_stock: 20, reserved_qty: 0 },
      ],
    });

    const invalidDraft = await store.createDraft({
      id: "MAT-STE-2026-00065",
      transfer_no: "MAT-STE-2026-00065",
      from_warehouse_id: "Stores - NSGAI",
      to_warehouse_id: "Finished Goods - B",
      company: "Netlink",
      warehouse_warning: 'Warehouse "Finished Goods - B" does not belong to company Netlink.',
      status: "Draft",
      transfer_date: "2026-12-04",
      remarks: "Initial",
      created_by: "wm@netlink.test",
      created_at: new Date().toISOString(),
      items: [{ id: "1", transfer_id: "MAT-STE-2026-00065", item_id: "AP001", quantity: 5, uom: "Nos" }],
      audit_trail: [],
    });

    // Rejects edit with duplicate items or qty > available
    await expect(
      updateOrCancelStockTransfer(store, warehouseManager, invalidDraft.id, "update", {
        from_warehouse_id: "Stores - NSGAI",
        to_warehouse_id: "Finished Goods - NSGAI",
        items: [
          { item_id: "AP001", quantity: 2 },
          { item_id: "AP001", quantity: 3 },
        ],
      }),
    ).rejects.toThrow(/Duplicate item/);

    await expect(
      updateOrCancelStockTransfer(store, warehouseManager, invalidDraft.id, "update", {
        from_warehouse_id: "Stores - NSGAI",
        to_warehouse_id: "Finished Goods - NSGAI",
        items: [{ item_id: "AP001", quantity: 25 }],
      }),
    ).rejects.toThrow(/exceeds available qty/);

    // Edit in place to valid same-company warehouse
    const edited = await updateOrCancelStockTransfer(
      store,
      warehouseManager,
      invalidDraft.id,
      "update",
      {
        from_warehouse_id: "Stores - NSGAI",
        to_warehouse_id: "Finished Goods - NSGAI",
        transfer_date: "2026-12-07",
        remarks: "Fixed destination warehouse",
        items: [{ item_id: "AP001", quantity: 5, uom: "Nos" }],
      },
    );

    expect(edited.id).toBe("MAT-STE-2026-00065");
    expect(edited.transfer_no).toBe("MAT-STE-2026-00065");
    expect(edited.to_warehouse_id).toBe("Finished Goods - NSGAI");
    expect(edited.warehouse_warning).toBeUndefined();
    expect(edited.status).toBe("Draft");

    // Completing the edited draft now succeeds
    const completed = await completeStockTransfer(store, warehouseManager, edited.id);
    expect(completed.status).toBe("Completed");
    expect(balances.get("Stores - NSGAI::AP001")?.current_stock).toBe(15);
    expect(balances.get("Finished Goods - NSGAI::AP001")?.current_stock).toBe(5);

    // Editing a completed transfer is blocked
    await expect(
      updateOrCancelStockTransfer(store, warehouseManager, completed.id, "update", {
        remarks: "Attempted edit after completion",
      }),
    ).rejects.toThrow(/cannot be edited or cancelled/);
  });

  it("filters warehouses by company and formats dropdown labels with full name and company", async () => {
    const store = makeInMemoryWarehouseStore([
      {
        id: "Finished Goods - NSGAI",
        code: "FG-NSGAI",
        name: "Finished Goods",
        type: "Storage",
        address: "HQ",
        status: "Active",
        company: "Netlink",
        total_stock: 100,
      },
      {
        id: "Finished Goods - B",
        code: "FG-B",
        name: "Finished Goods",
        type: "Storage",
        address: "Branch",
        status: "Active",
        company: "Bidsphere",
        total_stock: 50,
      },
    ]);

    const netlinkOnly = await listWarehousesPaged(store, { company: "Netlink" });
    expect(netlinkOnly.data).toHaveLength(1);
    expect(netlinkOnly.data[0].id).toBe("Finished Goods - NSGAI");
    expect(netlinkOnly.data[0].company).toBe("Netlink");

    expect(
      formatWarehouseOptionLabel({ name: "Finished Goods - NSGAI", company: "Netlink" }),
    ).toBe("Finished Goods - NSGAI (Netlink)");
  });

  it("cancels a draft by deleting it from the list, blocks completed cancel, and formats permission errors", async () => {
    const { store } = makeInMemoryTransferStore({
      warehouses: [
        { id: "Stores - NSGAI", active: true, company: "Netlink" },
        { id: "Finished Goods - NSGAI", active: true, company: "Netlink" },
      ],
      balances: [
        { warehouse_id: "Stores - NSGAI", item_id: "AP001", current_stock: 20, reserved_qty: 0 },
      ],
    });

    const draft = await createStockTransfer(store, warehouseManager, {
      from_warehouse_id: "Stores - NSGAI",
      to_warehouse_id: "Finished Goods - NSGAI",
      transfer_date: "2026-12-07",
      items: [{ item_id: "AP001", quantity: 4 }],
      complete_immediately: false,
    });

    const beforeCancel = await listStockTransfersPaged(store);
    expect(beforeCancel.data.map((t) => t.id)).toContain(draft.id);

    const cancelled = await updateOrCancelStockTransfer(
      store,
      warehouseManager,
      draft.id,
      "cancel",
    );
    expect(cancelled.status).toBe("Cancelled");

    const afterCancel = await listStockTransfersPaged(store);
    expect(afterCancel.data.map((t) => t.id)).not.toContain(draft.id);

    const permErr = formatStockTransferErpError(
      "frappe.exceptions.PermissionError: Not permitted to delete Stock Entry",
      403,
    );
    expect(permErr.status).toBe(403);
    expect(permErr.message).toMatch(/Permission denied/i);
  });
});
