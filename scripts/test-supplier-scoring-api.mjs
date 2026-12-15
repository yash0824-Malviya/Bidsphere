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

async function testApi() {
  console.log("=== 1. Test PUT to save config ===");
  const putRes = await fetch(`${base}/api/resource/Supplier%20Scoring%20Config/Supplier%20Scoring%20Config`, {
    method: "PUT",
    headers: {
      Authorization: auth,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      price_weight: 40,
      delivery_weight: 25,
      quality_weight: 20,
      reliability_weight: 15,
    }),
  });
  console.log("PUT status:", putRes.status);
  const putJson = await putRes.json();
  console.log("PUT response:", JSON.stringify(putJson.data, null, 2));

  console.log("\n=== 2. Test GET to fetch saved config ===");
  const getRes = await fetch(`${base}/api/resource/Supplier%20Scoring%20Config/Supplier%20Scoring%20Config`, {
    headers: {
      Authorization: auth,
      Accept: "application/json",
    },
  });
  console.log("GET status:", getRes.status);
  const getJson = await getRes.json();
  console.log("GET response:", JSON.stringify(getJson.data, null, 2));

  if (getRes.status === 200 && getJson.data?.price_weight === 40) {
    console.log("\n🎉 API Verification SUCCEEDED! Config is fully persisted and readable.");
  } else {
    throw new Error("API verification failed");
  }
}

testApi().catch(console.error);

