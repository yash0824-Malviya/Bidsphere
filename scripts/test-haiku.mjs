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

<<<<<<< HEAD
const apiKey = process.env.ANTHROPIC_API_KEY;
const model = process.env.AI_MODEL || "claude-haiku-5-5";
const liveEnabled = process.env.RUN_LIVE_ANTHROPIC === "1";

console.log("Testing Anthropic with model:", model);
console.log("API Key present:", !!apiKey, "| Live mode:", liveEnabled);

async function test() {
  if (!liveEnabled) {
    console.log("Dry-run (mocked). Set RUN_LIVE_ANTHROPIC=1 to send a live request.");
    return;
  }
=======
const apiKey = process.env.ANTHROPIC_API_KEY || process.env.VITE_ANTHROPIC_API_KEY;
const model = "claude-haiku-4-5-20251001";

console.log("Testing Anthropic with model:", model);
console.log("API Key present:", !!apiKey);

async function test() {
>>>>>>> ad5faa0d47e6f40789c6843b6e350b55b8036c18
  const start = Date.now();
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model,
      max_tokens: 100,
      temperature: 0,
      messages: [{ role: "user", content: "Reply with exactly: 'Haiku 4.5 operational'" }],
    }),
  });

  const duration = Date.now() - start;
  const json = await res.json();
  console.log("Status:", res.status);
  console.log("Latency:", duration, "ms");
  console.log("Response:", JSON.stringify(json, null, 2));
}

test().catch(console.error);
