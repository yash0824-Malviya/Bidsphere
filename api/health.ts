import type { VercelRequest, VercelResponse } from "@vercel/node";

function erpBaseUrl(): string {
  return (
    process.env.ERPNEXT_URL ??
    process.env.VITE_ERPNEXT_URL ??
    process.env.VITE_PROXY_TARGET ??
    "http://80.225.204.210:8090"
  ).replace(/\/$/, "");
}

export default async function handler(
  req: VercelRequest,
  res: VercelResponse
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.status(204).end();
    return;
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.status(405).json({
      success: false,
      message: "Method Not Allowed. Use GET /api/health.",
    });
    return;
  }

  const baseUrl = erpBaseUrl();
  const startTime = Date.now();
  let erpStatus: "connected" | "unreachable" = "unreachable";
  let erpLatencyMs = -1;

  try {
    const pingRes = await fetch(`${baseUrl}/api/method/ping`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(5000),
    });
    erpLatencyMs = Date.now() - startTime;
    if (pingRes.ok) {
      erpStatus = "connected";
    }
  } catch {
    erpLatencyMs = Date.now() - startTime;
  }

  const isHealthy = erpStatus === "connected";
  res.status(isHealthy ? 200 : 503).json({
    status: isHealthy ? "healthy" : "degraded",
    service: "bidsphere-backend",
    timestamp: new Date().toISOString(),
    erpnext: {
      url: baseUrl,
      status: erpStatus,
      latency_ms: erpLatencyMs,
    },
  });
}

