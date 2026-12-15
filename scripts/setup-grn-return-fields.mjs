/**
 * Idempotent ERPNext migration for GRN Rejection, Purchase Return, Replacement & Debit Note fields.
 * Usage: node scripts/setup-grn-return-fields.mjs
 */
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import path from "node:path";

function loadEnv() {
  const envPath = path.resolve(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim().replace(/^["']|["']$/g, "");
    if (!(k in process.env)) process.env[k] = v;
  }
}

loadEnv();

const BASE_URL = (
  process.env.ERPNEXT_URL ||
  process.env.VITE_ERPNEXT_URL ||
  process.env.VITE_PROXY_TARGET ||
  "http://80.225.204.210:8090"
).replace(/\/$/, "");
const API_KEY = process.env.ERP_API_KEY || process.env.VITE_API_KEY || "d38c611ab48e170";
const API_SECRET = process.env.ERP_API_SECRET || process.env.VITE_API_SECRET || "9aac303194dc746";
const COMPANY = process.env.VITE_COMPANY || "Netlink";

function erpReq(method, reqPath, body) {
  return new Promise((resolve, reject) => {
    const url = new URL(`${BASE_URL}${encodeURI(reqPath)}`);
    const mod = url.protocol === "https:" ? https : http;
    const data = body ? JSON.stringify(body) : null;
    const req = mod.request(
      url,
      {
        method,
        headers: {
          Authorization: `token ${API_KEY}:${API_SECRET}`,
          Accept: "application/json",
          ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}),
        },
      },
      (res) => {
        let raw = "";
        res.on("data", (c) => (raw += c));
        res.on("end", () => {
          try {
            const parsed = JSON.parse(raw);
            resolve({ status: res.statusCode || 500, data: parsed });
          } catch {
            resolve({ status: res.statusCode || 500, data: raw });
          }
        });
      },
    );
    req.on("error", reject);
    if (data) req.write(data);
    req.end();
  });
}

async function ensureCustomField(dt, fieldname, spec) {
  const name = `${dt}-${fieldname}`;
  const existing = await erpReq("GET", `/api/resource/Custom Field/${name}`);
  if (existing.status === 200) {
    console.log(`[skip] Custom Field ${name} already exists`);
    return;
  }
  const res = await erpReq("POST", "/api/resource/Custom Field", {
    doctype: "Custom Field",
    dt,
    fieldname,
    ...spec,
  });
  if (res.status >= 200 && res.status < 300) {
    console.log(`[ok] Created Custom Field ${name}`);
  } else {
    console.error(`[warn] Failed creating ${name}:`, res.status, res.data);
  }
}

async function ensureRejectedWarehouse() {
  const list = await erpReq(
    "GET",
    `/api/resource/Warehouse?filters=[["company","=","${COMPANY}"],["is_rejected_warehouse","=",1],["disabled","=",0]]&fields=["name","warehouse_name"]`,
  );
  const existing = list.data?.data ?? [];
  if (existing.length > 0) {
    console.log(`[skip] Rejected warehouse already exists: ${existing[0].name}`);
    return;
  }
  const parents = await erpReq(
    "GET",
    `/api/resource/Warehouse?filters=[["company","=","${COMPANY}"],["is_group","=",1]]&fields=["name"]&limit_page_length=5`,
  );
  const parentWarehouse = parents.data?.data?.[0]?.name || "All Warehouses - NSGAI";
  const res = await erpReq("POST", "/api/resource/Warehouse", {
    doctype: "Warehouse",
    warehouse_name: "Rejected Goods",
    company: COMPANY,
    parent_warehouse: parentWarehouse,
    is_group: 0,
    is_rejected_warehouse: 1,
  });
  if (res.status >= 200 && res.status < 300) {
    console.log(`[ok] Created Rejected Warehouse: ${res.data?.data?.name}`);
  } else {
    console.error(`[warn] Failed creating Rejected Warehouse:`, res.status, res.data);
  }
}

async function main() {
  await ensureRejectedWarehouse();
  await ensureCustomField("Purchase Receipt Item", "custom_rejection_reason", {
    label: "Rejection Reason",
    fieldtype: "Data",
    insert_after: "rejected_qty",
    allow_on_submit: 0,
  });
  await ensureCustomField("Purchase Receipt", "custom_return_status", {
    label: "Return Status",
    fieldtype: "Data",
    insert_after: "status",
    allow_on_submit: 1,
  });
  await ensureCustomField("Purchase Receipt", "custom_return_meta_json", {
    label: "Return Metadata JSON",
    fieldtype: "Long Text",
    insert_after: "custom_return_status",
    allow_on_submit: 1,
    hidden: 1,
  });
  await ensureCustomField("Purchase Receipt", "custom_replacement_for_return", {
    label: "Replacement For Return",
    fieldtype: "Data",
    insert_after: "return_against",
    allow_on_submit: 1,
  });
  await ensureCustomField("Voucher", "custom_debit_notes_json", {
    label: "Debit Notes JSON",
    fieldtype: "Long Text",
    insert_after: "payment_json",
    hidden: 1,
  });
  await ensureCustomField("Voucher", "custom_debit_note_total", {
    label: "Debit Note Total",
    fieldtype: "Currency",
    insert_after: "amount",
  });
  console.log("Migration complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
