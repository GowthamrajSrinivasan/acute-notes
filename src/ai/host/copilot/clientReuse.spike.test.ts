/**
 * Opt-in spike (COPILOT_REUSE_SPIKE=1): warm clients (`clientPool.ts`) against a client per call, through the REAL Copilot
 * SDK runtime. No model and no paid provider: a BYOK connection points at a LOCAL mock OpenAI-compatible server that
 * counts every request that physically arrives (performance audit 2026-11-22). Run:
 *   COPILOT_REUSE_SPIKE=1 npx vitest run src/ai/host/copilot/clientReuse.spike.test.ts
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { HostGenerateInput } from "../hostRuntime";
import { createRealCopilotClient } from "./copilotClient";
import { createCopilotHostRuntime } from "./CopilotHostRuntime";
import { CLIENT_IDLE_MS, pooledCopilotClients } from "./clientPool";

const ON = process.env.COPILOT_REUSE_SPIKE === "1";

let posts = 0;
let baseUrl = "";
const server = createServer((req: IncomingMessage, res: ServerResponse) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ data: [{ id: "mock-model", object: "model" }] }));
      return;
    }
    posts += 1;
    let parsed: { stream?: boolean } = {};
    try {
      parsed = JSON.parse(body || "{}");
    } catch {
      /* not JSON */
    }
    if (parsed.stream) {
      res.writeHead(200, { "content-type": "text/event-stream" });
      const chunk = (o: unknown) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      chunk({ id: "c1", object: "chat.completion.chunk", created: 1, model: "mock-model", choices: [{ index: 0, delta: { role: "assistant", content: "hello" }, finish_reason: null }] });
      chunk({ id: "c1", object: "chat.completion.chunk", created: 1, model: "mock-model", choices: [{ index: 0, delta: {}, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } });
      res.end("data: [DONE]\n\n");
      return;
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: "c1", object: "chat.completion", created: 1, model: "mock-model", choices: [{ index: 0, message: { role: "assistant", content: "hello" }, finish_reason: "stop" }], usage: { prompt_tokens: 10, completion_tokens: 1, total_tokens: 11 } }));
  });
});

beforeAll(async () => {
  if (!ON) return;
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});
afterAll(async () => {
  if (ON) await new Promise<void>((r) => server.close(() => r()));
});

const input = (): HostGenerateInput => ({
  request: { task: "chat", prompt: "say hello", model: "mock-model", timeoutMs: 30_000 },
  auth: { kind: "logged_in_user" },
  provider: { type: "openai", baseUrl, apiKey: "mock-key" },
});

async function time(label: string, runtime: ReturnType<typeof createCopilotHostRuntime>, sequential: number, parallel: number) {
  const before = posts;
  const seq: number[] = [];
  for (let i = 0; i < sequential; i++) {
    const t = performance.now();
    const r = await runtime.generate(input());
    seq.push(Math.round(performance.now() - t));
    expect(r.text).toBe("hello");
  }
  const t = performance.now();
  const replies = await Promise.all(Array.from({ length: parallel }, () => runtime.generate(input())));
  const wall = Math.round(performance.now() - t);
  for (const r of replies) expect(r.text).toBe("hello");
  console.info(`[spike] ${label}: sequential ${seq.join(", ")} ms | ${parallel} in parallel: wall ${wall} ms`);
  // Every call sent exactly one request to the provider: reusing a client never sends one twice.
  expect(posts - before).toBe(sequential + parallel);
  return { seq, wall };
}

describe.skipIf(!ON)("warm Copilot clients vs a client per call (local mock provider, no model)", () => {
  it("answers the same, one request per call, and is faster per call", async () => {
    const perCall = await time("client per call", createCopilotHostRuntime({ createClient: createRealCopilotClient }), 5, 5);
    const warm = await time("warm client", createCopilotHostRuntime({ createClient: pooledCopilotClients({ idleMs: CLIENT_IDLE_MS }) }), 5, 5);
    // The first warm call starts the client; the rest reuse it.
    const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)]!;
    expect(median(warm.seq.slice(1))).toBeLessThan(median(perCall.seq));
    expect(warm.wall).toBeLessThan(perCall.wall);
  }, 180_000);
});
