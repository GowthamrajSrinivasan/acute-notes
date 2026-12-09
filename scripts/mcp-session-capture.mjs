// Captures the real ChatGPT MCP session's traffic from ngrok's LOCAL inspector (http://127.0.0.1:4040), for the
// session record (user authorization 2026-11-15). Read-only: it never sends anything through the tunnel.
// Redacts the secret-URL token and any Authorization / cookie values before writing.
// Usage: node scripts/mcp-session-capture.mjs <outDir>
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2] ?? "test-results/mcp-session-2026-11-15";
mkdirSync(out, { recursive: true });
const redactPath = (p) => String(p ?? "").replace(/\/api\/mcp\/s\/[A-Za-z0-9_-]+/g, "/api/mcp/s/<token>");
const SECRET_HEADERS = /^(authorization|cookie|set-cookie|x-api-key|proxy-authorization)$/i;
const redactHeaders = (h = {}) => Object.fromEntries(Object.entries(h).map(([k, v]) => [k, SECRET_HEADERS.test(k) ? ["<redacted>"] : v]));
const decode = (raw) => {
  if (!raw) return null;
  try {
    const text = Buffer.from(raw, "base64").toString("utf8");
    const body = text.slice(text.indexOf("\r\n\r\n") + 4);
    return redactPath(body).replace(/"token"\s*:\s*"[^"]+"/g, '"token":"<redacted>"').slice(0, 400000);
  } catch {
    return null;
  }
};

const res = await fetch("http://127.0.0.1:4040/api/requests/http?limit=1000");
if (!res.ok) throw new Error(`ngrok inspector answered ${res.status}`);
const { requests = [] } = await res.json();
const rows = requests
  .map((r) => ({
    at: r.start,
    method: r.request?.method,
    path: redactPath(r.request?.uri),
    status: r.response?.status_code ?? null,
    durationMs: r.duration ? Math.round(r.duration / 1e6) : null,
    requestHeaders: redactHeaders(r.request?.headers),
    requestBody: decode(r.request?.raw),
    responseBody: decode(r.response?.raw),
  }))
  .sort((a, b) => String(a.at).localeCompare(String(b.at)));

// MCP summary: JSON-RPC methods and tool names seen in requests, and tools/list results.
const summary = { requests: rows.length, byStatus: {}, rpc: [], toolsListed: null, toolCalls: [], nonMcpPaths: [] };
for (const r of rows) {
  summary.byStatus[r.status] = (summary.byStatus[r.status] ?? 0) + 1;
  if (!r.path.startsWith("/api/mcp/s/")) summary.nonMcpPaths.push(`${r.method} ${r.path} -> ${r.status}`);
  for (const m of String(r.requestBody ?? "").matchAll(/"method"\s*:\s*"([^"]+)"/g)) summary.rpc.push(m[1]);
  const call = /"method"\s*:\s*"tools\/call".*?"name"\s*:\s*"([^"]+)"/s.exec(r.requestBody ?? "");
  if (call) summary.toolCalls.push({ at: r.at, tool: call[1], status: r.status, error: /"isError"\s*:\s*true|"error"\s*:/.test(r.responseBody ?? "") });
  if (/"method"\s*:\s*"tools\/list"/.test(r.requestBody ?? "")) {
    const names = [...String(r.responseBody ?? "").matchAll(/"name"\s*:\s*"([a-z_]+)"/g)].map((m) => m[1]);
    if (names.length) summary.toolsListed = [...new Set(names)].sort();
  }
}
writeFileSync(join(out, "traffic.json"), JSON.stringify(rows, null, 2) + "\n");
writeFileSync(join(out, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify({ ...summary, rpc: [...new Set(summary.rpc)] }, null, 1));
