/**
 * Provisions the "Supplier Scoring Config" Single DocType in ERPNext (Module: Buying, custom: 1, issingle: 1).
 *
 * This fixes the error:
 *   ModuleNotFoundError: No module named 'frappe.core.doctype.supplier_scoring_config'
 * which occurs when Frappe cannot find DocType metadata and defaults to Core module lookup.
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
    const value = trimmed.slice(eq + 1).trim();
    if (!process.env[key]) process.env[key] = value;
  }
}

loadEnvFile();

const baseUrl = (
  process.env.ERPNEXT_URL ??
  process.env.VITE_ERPNEXT_URL ??
  process.env.VITE_PROXY_TARGET ??
  ""
).replace(/\/+$/, "");
const apiKey = process.env.ERP_API_KEY ?? process.env.VITE_API_KEY ?? "";
const apiSecret = process.env.ERP_API_SECRET ?? process.env.VITE_API_SECRET ?? "";

async function api(method, path, body) {
  const url = `${baseUrl}${path}`;
  const headers = {
    Authorization: `token ${apiKey}:${apiSecret}`,
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  const opts = { method, headers };
  if (body) opts.body = JSON.stringify(body);

  const res = await fetch(url, opts);
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const errorMsg = json.exception || json._server_messages || JSON.stringify(json) || res.statusText;
    const err = new Error(errorMsg);
    err.status = res.status;
    err.json = json;
    throw err;
  }
  return json.data;
}

const DOCTYPE_NAME = "Supplier Scoring Config";

const SCORING_FIELDS = [
  {
    fieldname: "price_weight",
    label: "Price Weight",
    fieldtype: "Float",
    reqd: 1,
    default: "40",
    in_list_view: 1,
    description: "Weight of price in supplier scoring (0-100%)",
  },
  {
    fieldname: "delivery_weight",
    label: "Delivery Weight",
    fieldtype: "Float",
    reqd: 1,
    default: "25",
    in_list_view: 1,
    description: "Weight of delivery lead time in supplier scoring (0-100%)",
  },
  {
    fieldname: "quality_weight",
    label: "Quality Weight",
    fieldtype: "Float",
    reqd: 1,
    default: "20",
    in_list_view: 1,
    description: "Weight of quality performance in supplier scoring (0-100%)",
  },
  {
    fieldname: "reliability_weight",
    label: "Reliability Weight",
    fieldtype: "Float",
    reqd: 1,
    default: "15",
    in_list_view: 1,
    description: "Weight of reliability performance in supplier scoring (0-100%)",
  },
];

async function ensureScoringConfigDocType() {
  console.log(`Checking DocType '${DOCTYPE_NAME}' on ${baseUrl}...`);
  try {
    const existing = await api("GET", `/api/resource/DocType/${encodeURIComponent(DOCTYPE_NAME)}`);
    console.log(`✓ DocType exists: ${DOCTYPE_NAME}`);
    console.log(`  module: ${existing.module}, custom: ${existing.custom}, issingle: ${existing.issingle}`);

    // If module or custom or issingle is incorrect, update it
    if (existing.module !== "Buying" || !existing.custom || !existing.issingle) {
      console.log("  Updating DocType properties to custom=1, module=Buying, issingle=1...");
      await api("PUT", `/api/resource/DocType/${encodeURIComponent(DOCTYPE_NAME)}`, {
        module: "Buying",
        custom: 1,
        issingle: 1,
      });
      console.log("  ✓ Updated DocType properties");
    }

    // Ensure all fields exist
    const haveFields = new Set((existing.fields || []).map(f => f.fieldname));
    const missingFields = SCORING_FIELDS.filter(f => !haveFields.has(f.fieldname));
    if (missingFields.length > 0) {
      console.log(`  Adding missing fields: ${missingFields.map(f => f.fieldname).join(", ")}`);
      const nextFields = [...(existing.fields || []), ...missingFields];
      await api("PUT", `/api/resource/DocType/${encodeURIComponent(DOCTYPE_NAME)}`, {
        fields: nextFields,
      });
      console.log("  ✓ Fields updated");
    }
  } catch (err) {
    if (err.status === 404 || err.message?.includes("DoesNotExistError")) {
      console.log(`• Creating DocType: ${DOCTYPE_NAME} (custom: 1, issingle: 1, module: Buying)`);
      await api("POST", "/api/resource/DocType", {
        doctype: "DocType",
        name: DOCTYPE_NAME,
        module: "Buying",
        custom: 1,
        issingle: 1,
        track_changes: 1,
        fields: SCORING_FIELDS,
        permissions: [
          { role: "System Manager", read: 1, write: 1, create: 1 },
          { role: "Purchase Manager", read: 1, write: 1, create: 1 },
          { role: "Purchase User", read: 1, write: 1, create: 1 },
        ],
      });
      console.log(`✓ DocType created: ${DOCTYPE_NAME}`);
    } else {
      throw err;
    }
  }
}

async function verifyAndSeedSingleton() {
  console.log(`\nVerifying singleton document: /api/resource/${encodeURIComponent(DOCTYPE_NAME)}/${encodeURIComponent(DOCTYPE_NAME)}...`);
  try {
    const doc = await api("GET", `/api/resource/${encodeURIComponent(DOCTYPE_NAME)}/${encodeURIComponent(DOCTYPE_NAME)}`);
    console.log("✓ Retrieved singleton document:", JSON.stringify({
      name: doc.name,
      price_weight: doc.price_weight,
      delivery_weight: doc.delivery_weight,
      quality_weight: doc.quality_weight,
      reliability_weight: doc.reliability_weight,
    }, null, 2));

    // If any weights are undefined/null, initialize them to defaults
    if (
      doc.price_weight == null ||
      doc.delivery_weight == null ||
      doc.quality_weight == null ||
      doc.reliability_weight == null
    ) {
      console.log("• Initializing default weights...");
      const updated = await api("PUT", `/api/resource/${encodeURIComponent(DOCTYPE_NAME)}/${encodeURIComponent(DOCTYPE_NAME)}`, {
        price_weight: 40,
        delivery_weight: 25,
        quality_weight: 20,
        reliability_weight: 15,
      });
      console.log("✓ Seeded default weights:", updated);
    }
  } catch (err) {
    console.log("• Singleton GET threw:", err.message);
    console.log("• Attempting initial PUT / POST to initialize singleton...");
    try {
      const created = await api("PUT", `/api/resource/${encodeURIComponent(DOCTYPE_NAME)}/${encodeURIComponent(DOCTYPE_NAME)}`, {
        doctype: DOCTYPE_NAME,
        price_weight: 40,
        delivery_weight: 25,
        quality_weight: 20,
        reliability_weight: 15,
      });
      console.log("✓ Initialized via PUT:", created);
    } catch (putErr) {
      console.log("PUT failed, trying POST:", putErr.message);
      const posted = await api("POST", `/api/resource/${encodeURIComponent(DOCTYPE_NAME)}`, {
        doctype: DOCTYPE_NAME,
        price_weight: 40,
        delivery_weight: 25,
        quality_weight: 20,
        reliability_weight: 15,
      });
      console.log("✓ Initialized via POST:", posted);
    }
  }
}

async function main() {
  await ensureScoringConfigDocType();
  await verifyAndSeedSingleton();
  console.log("\n✅ Supplier Scoring Config successfully verified and ready!");
}

main().catch((err) => {
  console.error("❌ Failed:", err.message || err);
  process.exit(1);
});

