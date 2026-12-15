import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function loadEnv() {
  const envPath = resolve(process.cwd(), ".env");
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const eq = t.indexOf("=");
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv();

const base = (
  process.env.ERPNEXT_URL ||
  process.env.VITE_ERPNEXT_URL ||
  process.env.VITE_PROXY_TARGET ||
  ""
).replace(/\/+$/, "");
const key = process.env.ERP_API_KEY || process.env.VITE_API_KEY || "";
const secret = process.env.ERP_API_SECRET || process.env.VITE_API_SECRET || "";
const auth = `token ${key}:${secret}`;

const RFQ_ID = "PUR-RFQ-2026-00135";

async function verifyRfq135() {
  console.log(`=== 1. Checking RFQ ${RFQ_ID} ===`);
  const rfqRes = await fetch(`${base}/api/resource/Request%20for%20Quotation/${encodeURIComponent(RFQ_ID)}`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("RFQ status:", rfqRes.status);
  const rfqJson = await rfqRes.json();
  const rfq = rfqJson.data;
  console.log("RFQ Summary:", {
    name: rfq.name,
    status: rfq.status,
    company: rfq.company,
    transaction_date: rfq.transaction_date,
    suppliers: rfq.suppliers?.map(s => ({ supplier: s.supplier, quote_status: s.quote_status })),
    items: rfq.items?.map(i => ({ item_code: i.item_code, qty: i.qty })),
    custom_active_rfq_round: rfq.custom_active_rfq_round,
    custom_current_round_number: rfq.custom_current_round_number,
  });

  console.log(`\n=== 2. Checking Supplier Quotations for ${RFQ_ID} ===`);
  const sqRes = await fetch(`${base}/api/resource/Supplier%20Quotation?filters=[["request_for_quotation","=","${RFQ_ID}"]]&fields=["name","supplier","grand_total"]`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("SQ status:", sqRes.status);
  const sqJson = await sqRes.json();
  console.log("Supplier Quotations:", JSON.stringify(sqJson, null, 2));

  console.log(`\n=== 3. Checking Quote Rounds for ${RFQ_ID} ===`);
  const roundRes = await fetch(`${base}/api/resource/RFQ%20Round?filters=[["rfq","=","${RFQ_ID}"]]&fields=["name","round_number","status","is_latest"]`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("Round status:", roundRes.status);
  const roundJson = await roundRes.json();
  console.log("RFQ Rounds:", JSON.stringify(roundJson.data, null, 2));

  console.log(`\n=== 4. Checking Existing Scoring Results for ${RFQ_ID} ===`);
  const scoreRes = await fetch(`${base}/api/resource/Supplier%20Scoring%20Result?filters=[["rfq","=","${RFQ_ID}"]]&fields=["name","rfq","scored_at","recommended_supplier"]`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("Score status:", scoreRes.status);
  const scoreJson = await scoreRes.json();
  console.log("Scoring Results:", JSON.stringify(scoreJson.data, null, 2));
}

verifyRfq135().catch(console.error);
