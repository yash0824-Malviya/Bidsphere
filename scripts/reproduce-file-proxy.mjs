import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");

function loadEnv() {
  const envPath = resolve(root, ".env");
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

import { issueInternalAccessToken } from "../api/rbacAuth.ts";

async function run() {
  // Test with role 'legal'
  const tokenLegal = issueInternalAccessToken({
    sub: "legal@netlink.com",
    email: "legal@netlink.com",
    role: "legal",
  });

  const testDocs = [
    { key: "terms", path: "/private/files/Inteva BidSphere Documentation.pdf" },
    { key: "warranty", path: "/private/files/procurement_workflow_diagram.pdf" },
    { key: "insurance", path: "/private/files/Robotic_Welding_Cell_Preliminary_Technical_Specification.pdf" },
  ];

  for (const doc of testDocs) {
    const url = `http://localhost:5175/api/file-proxy?path=${encodeURIComponent(doc.path)}&legal_review=LDC2026-00021&document_key=${doc.key}`;
    console.log(`\nTesting ${doc.key}: ${doc.path}`);
    const res = await fetch(url, {
      headers: {
        "X-Bidsphere-Access-Token": tokenLegal,
        Accept: "application/pdf,application/json,*/*",
      },
    });
    console.log("Status:", res.status, "Content-Type:", res.headers.get("content-type"), "Length:", res.headers.get("content-length"));
    if (res.status !== 200) {
      console.log("Error body:", await res.text());
    }
  }
}

run().catch(console.error);
