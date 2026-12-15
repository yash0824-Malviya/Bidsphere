import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  listProcurementCategoriesCore,
  createProcurementCategoryCore,
  updateProcurementCategoryCore,
  listItemGroupsByCategoryCore,
  listItemsByGroupCore,
  getItemDetailsCore,
  createItemCore,
  generateCategoryCodeCore,
  ProcurementCategoryError,
} from "./procurementCategoryCore.js";
import {
  requireInternalAuth,
  requireRoles,
  RbacError,
} from "./rbacAuth.js";

const ADMIN_ROLES = ["admin", "Administrator", "System Manager"] as const;
const READ_ROLES = [
  "admin",
  "Administrator",
  "System Manager",
  "procurement",
  "Procurement Manager",
  "Procurement User",
  "department",
  "warehouse",
  "Warehouse Manager",
  "finance",
] as const;

function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return Promise.resolve(req.body as Record<string, unknown>);
  }
  return (async () => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const raw = Buffer.concat(chunks).toString("utf8");
    if (!raw) return {};
    try {
      return JSON.parse(raw) as Record<string, unknown>;
    } catch {
      throw new ProcurementCategoryError("Invalid JSON body.", 400);
    }
  })();
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse,
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }

  const action = (req.query.action as string) || "";

  try {
    const principal = requireInternalAuth(req.headers as Record<string, unknown>);

    // Handle GET actions
    if (req.method === "GET") {
      requireRoles(principal, [...READ_ROLES]);

      if (action === "generate_code_preview" || action === "procurement_categories.generate_code_preview") {
        const categoryName = String(req.query.category_name || req.query.name || "").trim();
        const categories = await listProcurementCategoriesCore();
        const existingCodes = categories.map((c) => c.category_code).filter(Boolean);
        const code = generateCategoryCodeCore(categoryName, existingCodes);
        res.status(200).json({ success: true, code });
        return;
      }

      if (action === "item_groups" || action === "item_groups.list_by_category") {
        const category = String(req.query.category ?? "").trim();
        const groups = await listItemGroupsByCategoryCore(category);
        res.status(200).json({ success: true, data: groups });
        return;
      }

      if (action === "items" || action === "items.list_by_group") {
        const group = String(req.query.group || req.query.item_group || "").trim();
        const items = await listItemsByGroupCore(group);
        res.status(200).json({ success: true, data: items });
        return;
      }

      if (action === "item_details" || action === "items.get_details") {
        const itemCode = String(req.query.item_code || req.query.code || "").trim();
        const details = await getItemDetailsCore(itemCode);
        res.status(200).json({ success: true, data: details });
        return;
      }

      // Default: list procurement categories
      const categories = await listProcurementCategoriesCore();
      res.status(200).json({ success: true, data: categories });
      return;
    }

    // Handle POST actions
    if (req.method === "POST") {
      const body = await readJsonBody(req);
      const postAction = (body.action as string) || action || "create";

      if (postAction === "create_group" || postAction === "item_groups.create") {
        requireRoles(principal, [...ADMIN_ROLES, "warehouse", "Warehouse Manager", "procurement"]);
        // Forward creation to ERP Item Group
        res.status(200).json({
          success: true,
          message: "Item group creation handled via standard Frappe API",
        });
        return;
      }

      if (postAction === "create_item" || postAction === "items.create") {
        requireRoles(principal, [...ADMIN_ROLES, "warehouse", "Warehouse Manager", "procurement"]);
        const item = await createItemCore(body as any);
        res.status(201).json({ success: true, data: item });
        return;
      }

      // Default POST: create procurement category (Admin only)
      requireRoles(principal, [...ADMIN_ROLES]);
      const created = await createProcurementCategoryCore(body as any);
      res.status(201).json({ success: true, data: created });
      return;
    }

    // Handle PUT actions
    if (req.method === "PUT") {
      requireRoles(principal, [...ADMIN_ROLES]);
      const body = await readJsonBody(req);
      const name = String(body.name || req.query.name || "").trim();
      const updated = await updateProcurementCategoryCore(name, body);
      res.status(200).json({ success: true, data: updated });
      return;
    }

    res.status(405).json({
      success: false,
      message: `Method ${req.method} not allowed.`,
    });
  } catch (err: unknown) {
    if (err instanceof RbacError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    if (err instanceof ProcurementCategoryError) {
      res.status(err.statusCode).json({ success: false, message: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : "Internal Server Error";
    res.status(500).json({ success: false, message: msg });
  }
}

