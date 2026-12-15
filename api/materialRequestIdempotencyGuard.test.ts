import { beforeEach, describe, expect, it } from "vitest";
import {
  __resetIdempotencyCachesForTests,
  buildMaterialRequestFingerprint,
  extractIdempotencyKey,
  getCachedMaterialRequestCreation,
  getInflightMaterialRequestPromise,
  isMaterialRequestCreationRequest,
  recordMaterialRequestCreation,
  setInflightMaterialRequestPromise,
} from "./materialRequestIdempotencyGuard.js";

describe("Material Request Idempotency Guard", () => {
  beforeEach(() => {
    __resetIdempotencyCachesForTests();
  });

  describe("isMaterialRequestCreationRequest", () => {
    it("detects direct resource creation", () => {
      expect(
        isMaterialRequestCreationRequest("resource/Material Request", "POST", {}),
      ).toBe(true);
      expect(
        isMaterialRequestCreationRequest("/api/resource/Material Request", "POST", {}),
      ).toBe(true);
    });

    it("detects frappe.client.save / insert for Material Request", () => {
      expect(
        isMaterialRequestCreationRequest("method/frappe.client.save", "POST", {
          doc: { doctype: "Material Request" },
        }),
      ).toBe(true);
      expect(
        isMaterialRequestCreationRequest("method/frappe.client.insert", "POST", {
          doc: { doctype: "Material Request" },
        }),
      ).toBe(true);
    });

    it("rejects non-creation methods or other doctypes", () => {
      expect(
        isMaterialRequestCreationRequest("resource/Material Request", "GET", {}),
      ).toBe(false);
      expect(
        isMaterialRequestCreationRequest("resource/Purchase Order", "POST", {}),
      ).toBe(false);
      expect(
        isMaterialRequestCreationRequest("method/frappe.client.save", "POST", {
          doc: { doctype: "Purchase Order" },
        }),
      ).toBe(false);
    });
  });

  describe("extractIdempotencyKey", () => {
    it("extracts from HTTP headers case-insensitively", () => {
      expect(
        extractIdempotencyKey({ "idempotency-key": "key-123" }, {}),
      ).toBe("key-123");
      expect(
        extractIdempotencyKey({ "Idempotency-Key": "key-456" }, {}),
      ).toBe("key-456");
      expect(
        extractIdempotencyKey({ "x-idempotency-key": "key-789" }, {}),
      ).toBe("key-789");
    });

    it("extracts from payload body if not in header", () => {
      expect(
        extractIdempotencyKey({}, { idempotency_key: "body-key-1" }),
      ).toBe("body-key-1");
      expect(
        extractIdempotencyKey({}, { doc: { custom_idempotency_key: "doc-key-2" } }),
      ).toBe("doc-key-2");
    });

    it("returns null when no key present", () => {
      expect(extractIdempotencyKey({}, {})).toBeNull();
    });
  });

  describe("buildMaterialRequestFingerprint", () => {
    it("generates deterministic fingerprint regardless of item ordering", () => {
      const payload1 = {
        company: "Netlink",
        custom_department: "Production",
        transaction_date: "2026-11-17",
        schedule_date: "2026-11-17",
        items: [
          { item_code: "DIR-FAS-016", qty: 10, uom: "Nos" },
          { item_code: "DIR-FAS-020", qty: 10, uom: "Nos" },
        ],
      };
      const payload2 = {
        company: "Netlink",
        custom_department: "Production",
        transaction_date: "2026-11-17",
        schedule_date: "2026-11-17",
        items: [
          { item_code: "DIR-FAS-020", qty: 10, uom: "Nos" },
          { item_code: "DIR-FAS-016", qty: 10, uom: "Nos" },
        ],
      };

      const fp1 = buildMaterialRequestFingerprint(payload1);
      const fp2 = buildMaterialRequestFingerprint(payload2);
      expect(fp1).toBe(fp2);
    });

    it("differentiates different quantities or items", () => {
      const payload1 = {
        company: "Netlink",
        department: "Production",
        items: [{ item_code: "ITEM-A", qty: 5 }],
      };
      const payload2 = {
        company: "Netlink",
        department: "Production",
        items: [{ item_code: "ITEM-A", qty: 10 }],
      };

      expect(buildMaterialRequestFingerprint(payload1)).not.toBe(
        buildMaterialRequestFingerprint(payload2),
      );
    });
  });

  describe("caching and deduplication", () => {
    it("stores and retrieves cached creation response by key", () => {
      recordMaterialRequestCreation(
        "test-key-1",
        "fp-1",
        200,
        { data: { name: "MAT-MR-2026-00999" } },
      );

      const cached = getCachedMaterialRequestCreation("test-key-1", null);
      expect(cached).not.toBeNull();
      expect(cached?.status).toBe(200);
      expect(cached?.mrName).toBe("MAT-MR-2026-00999");
    });

    it("stores and retrieves cached creation response by fingerprint when key is absent", () => {
      recordMaterialRequestCreation(
        null,
        "fp-distinct-2",
        201,
        { data: { name: "MAT-MR-2026-00998" } },
      );

      const cached = getCachedMaterialRequestCreation(null, "fp-distinct-2");
      expect(cached).not.toBeNull();
      expect(cached?.mrName).toBe("MAT-MR-2026-00998");
    });

    it("supports in-flight promise sharing to defeat concurrent double-clicks", async () => {
      const sharedPromise = Promise.resolve({
        status: 200,
        data: { data: { name: "MAT-MR-2026-00997" } },
        mrName: "MAT-MR-2026-00997",
        createdAt: Date.now(),
      });

      setInflightMaterialRequestPromise("lock-1", sharedPromise);
      const inflight = getInflightMaterialRequestPromise("lock-1");
      expect(inflight).toBeDefined();

      const result = await inflight;
      expect(result?.mrName).toBe("MAT-MR-2026-00997");
    });
  });
});

