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

async function run() {
  console.log("=== 1. Checking DocType metadata for 'Supplier Scoring Config' ===");
  const dtRes = await fetch(`${base}/api/resource/DocType/Supplier%20Scoring%20Config`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("DocType status:", dtRes.status);
  const dtJson = await dtRes.json();
  if (dtRes.ok && dtJson.data) {
    const { name, module, custom, issingle, istable, fields, permissions } = dtJson.data;
    console.log("DocType metadata:", JSON.stringify({ name, module, custom, issingle, istable }, null, 2));
    console.log("Fields count:", fields?.length);
    console.log("Fields:", fields?.map(f => ({ fieldname: f.fieldname, label: f.label, fieldtype: f.fieldtype, default: f.default })));
    console.log("Permissions:", permissions?.map(p => ({ role: p.role, read: p.read, write: p.write })));
  } else {
    console.log("DocType error:", JSON.stringify(dtJson, null, 2));
  }

  console.log("\n=== 2. Trying GET /api/resource/Supplier%20Scoring%20Config/Supplier%20Scoring%20Config ===");
  const docRes = await fetch(`${base}/api/resource/Supplier%20Scoring%20Config/Supplier%20Scoring%20Config`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("Doc status:", docRes.status);
  const docJson = await docRes.json();
  console.log("Doc response:", JSON.stringify(docJson, null, 2));

  console.log("\n=== 3. Searching other scoring DocTypes ===");
  const listRes = await fetch(`${base}/api/resource/DocType?filters=[["name","like","%Scoring%"]]&fields=["name","module","custom","issingle"]`, {
    headers: { Authorization: auth, Accept: "application/json" },
  });
  console.log("Scoring DocTypes:", JSON.stringify(await listRes.json(), null, 2));
}

run().catch(console.error);

