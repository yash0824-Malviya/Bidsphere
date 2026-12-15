/**
 * Setup ERPNext DocType "BidSphere Procurement Category"
 *
 * Persists dynamic Procurement Categories and their mapping to ERPNext Item Groups.
 *
 * Usage:
 *   node scripts/setup-procurement-category-doctype.mjs
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function loadEnvFile() {
  const envPath = resolve(root, ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

const baseUrl = (
  process.env.ERPNEXT_URL ??
  process.env.VITE_ERPNEXT_URL ??
  process.env.VITE_PROXY_TARGET ??
  ""
).replace(/\/$/, "");

const apiKey = process.env.ERP_API_KEY ?? process.env.VITE_API_KEY ?? "";
const apiSecret = process.env.ERP_API_SECRET ?? process.env.VITE_API_SECRET ?? "";

async function api(method, path, body) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      Authorization: `token ${apiKey}:${apiSecret}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    const msg = data?.exc_type ?? data?._server_messages ?? text;
    throw new Error(`${method} ${path} → ${res.status}: ${msg}`);
  }
  return data;
}

async function doctypeExists(name) {
  try {
    await api("GET", `/api/resource/DocType/${encodeURIComponent(name)}`);
    return true;
  } catch {
    return false;
  }
}

async function ensureProcurementCategoryDocType() {
  const name = "BidSphere Procurement Category";
  console.log(`\nDocType "${name}" …`);

  if (await doctypeExists(name)) {
    console.log("  ✓ Already exists");
    return;
  }

  try {
    await api("POST", "/api/resource/DocType", {
      doctype: "DocType",
      name,
      module: "Setup",
      custom: 1,
      istable: 0,
      track_changes: 1,
      autoname: "field:category_name",
      fields: [
        { fieldname: "category_name", fieldtype: "Data", label: "Category Name", reqd: 1, in_list_view: 1, unique: 1 },
        { fieldname: "category_code", fieldtype: "Data", label: "Category Code", in_list_view: 1 },
        { fieldname: "department", fieldtype: "Data", label: "Department", in_list_view: 1 },
        { fieldname: "description", fieldtype: "Small Text", label: "Description" },
        {
          fieldname: "status",
          fieldtype: "Select",
          label: "Status",
          options: "Active\nInactive",
          default: "Active",
          in_list_view: 1,
        },
        { fieldname: "mapped_item_groups", fieldtype: "Long Text", label: "Mapped Item Groups" },
      ],
      permissions: [
        { role: "System Manager", read: 1, write: 1, create: 1, delete: 1 },
        { role: "Stock Manager", read: 1, write: 1, create: 1, delete: 0 },
        { role: "Purchase Manager", read: 1, write: 1, create: 1, delete: 0 },
        { role: "All", read: 1, write: 0, create: 0, delete: 0 },
      ],
    });
    console.log("  ✓ Created");
  } catch (err) {
    console.warn("  Notice: DocType create skipped or failed:", err.message);
  }
}

async function ensureCustomFieldOnItemGroup() {
  const name = "Item Group-custom_procurement_category";
  console.log(`\nCustom Field "${name}" on Item Group …`);
  try {
    await api("GET", `/api/resource/Custom Field/${encodeURIComponent(name)}`);
    console.log("  ✓ Already exists");
  } catch {
    try {
      await api("POST", "/api/resource/Custom Field", {
        doctype: "Custom Field",
        dt: "Item Group",
        fieldname: "custom_procurement_category",
        label: "Procurement Category",
        fieldtype: "Data",
        insert_after: "parent_item_group",
        in_list_view: 1,
      });
      console.log("  ✓ Created custom_procurement_category on Item Group");
    } catch (err) {
      console.warn("  Notice: Custom Field create skipped:", err.message);
    }
  }
}

async function main() {
  if (!baseUrl || !apiKey || !apiSecret) {
    console.log("No ERP credentials in environment — will use dynamic persistence layer.");
    return;
  }
  await ensureProcurementCategoryDocType();
  await ensureCustomFieldOnItemGroup();
  console.log("\nSetup complete.");
}

main().catch(console.error);

