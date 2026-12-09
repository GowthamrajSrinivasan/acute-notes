/**
 * What `tools/list` publishes, checked against limits real clients enforce (ChatGPT connector compatibility,
 * 2026-11-15): every tool description fits in 1,024 characters, for local sessions (every tool, including the repo-map
 * and import tools) and for both remote profiles.
 *
 * The schema-keyword clean-up for remote sessions (`$schema`, `propertyNames`) is the relay's (`publishedTools.ts`,
 * `bridge/relay.ts`); its own checks are below and in `bridge/compat.test.ts`.
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import type { AIRuntime } from "@/ai/runtime";
import { createMemoryServices } from "@/persistence/repositories/memory";
import { createAcuteMcpServer, type AcuteMcpServerDeps } from "../server";
import { MAX_TOOL_DESCRIPTION, publishedToolSchema } from "./publishedTools";

const WS = "ws_published";

async function listed(extra: Partial<AcuteMcpServerDeps>) {
  const services = createMemoryServices();
  const server = createAcuteMcpServer({
    services,
    workspaceId: WS,
    getCurrentContext: async () => null,
    getLiveCanvas: () => null,
    agentState: services.agentState,
    repoMap: { services: { store: services.repoMaps, contentSources: services.contentSources } },
    ingest: { runtime: {} as AIRuntime, contentSources: services.contentSources, allowed: () => false },
    sessionId: `s-${Math.random()}`,
    ...extra,
  });
  const client = new Client({ name: "published-tools-test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  const { tools } = await client.listTools();
  await client.close();
  return tools;
}

const PROFILES: [string, Partial<AcuteMcpServerDeps>][] = [
  ["local", {}],
  ["remote restricted", { remote: true, remoteProfile: "restricted" }],
  ["remote full", { remote: true, remoteProfile: "full" }],
];

describe("published tool descriptions", () => {
  it.each(PROFILES)("every %s tool description is at most 1,024 characters", async (_label, extra) => {
    const tools = await listed(extra);
    expect(tools.length).toBeGreaterThan(0);
    const tooLong = tools.filter((t) => (t.description ?? "").length > MAX_TOOL_DESCRIPTION).map((t) => `${t.name} (${t.description!.length})`);
    expect(tooLong).toEqual([]);
  });

  it("render_visual_plan keeps its guidance: the review sentence in the description, the formats on its plan fields", async () => {
    const tool = (await listed({ remote: true })).find((t) => t.name === "render_visual_plan")!;
    expect(tool.description).toContain("Proposes a change for the user's review; nothing changes until they accept it. Fails while other changes are under review.");
    expect(tool.description).toContain("the plan fails only when nothing usable is left");
    const plan = (tool.inputSchema.properties as Record<string, { properties: Record<string, { description?: string }> }>).plan!;
    expect(plan.properties.nodes!.description).toMatch(/^Node: \{ id, type, content/);
    expect(plan.properties.nodes!.description).toContain("sectioned template only");
    expect(plan.properties.relationships!.description).toMatch(/^Relationship: \{ from, to, type, label\? \}/);
  });
});

/** Every key used anywhere in a JSON value. */
function keysIn(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysIn(v, into);
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) {
      into.add(k);
      keysIn(v, into);
    }
  }
  return into;
}

describe("publishedToolSchema", () => {
  it("drops $schema and propertyNames everywhere, keeping everything else (records stay typed by additionalProperties)", () => {
    const input = {
      $schema: "https://json-schema.org/draft/2020-12/schema",
      type: "object",
      properties: {
        counts: { type: "object", propertyNames: { type: "string" }, additionalProperties: { type: "number" } },
        nested: { type: "array", items: { anyOf: [{ type: "object", propertyNames: { enum: ["a", "b"] }, additionalProperties: { type: "string" } }] } },
        // A *property* named like a keyword is data, not a keyword: kept.
        properties: { type: "string" },
      },
      required: ["counts"],
      additionalProperties: false,
    };
    const before = JSON.stringify(input);
    expect(publishedToolSchema(input)).toEqual({
      type: "object",
      properties: {
        counts: { type: "object", additionalProperties: { type: "number" } },
        nested: { type: "array", items: { anyOf: [{ type: "object", additionalProperties: { type: "string" } }] } },
        properties: { type: "string" },
      },
      required: ["counts"],
      additionalProperties: false,
    });
    expect(JSON.stringify(input)).toBe(before); // the input is not mutated
  });

  it("keeps a property literally named $schema or propertyNames (only the keywords go)", () => {
    const schema = { type: "object", properties: { $schema: { type: "string" }, propertyNames: { type: "string" } } };
    expect(publishedToolSchema(schema)).toEqual(schema);
  });

  it.each(PROFILES)("after the clean-up, no %s tool schema has $schema, propertyNames, $ref or $defs", async (_label, extra) => {
    const tools = await listed(extra);
    const raw = new Set<string>();
    for (const t of tools) for (const s of [t.inputSchema, t.outputSchema]) if (s) keysIn(s, raw);
    // What the SDK emits before the clean-up (recorded so a change in the SDK's output is noticed).
    expect(raw.has("$schema")).toBe(true);
    expect(raw.has("$ref") || raw.has("$defs") || raw.has("definitions")).toBe(false);
    const cleaned = new Set<string>();
    for (const t of tools) for (const s of [t.inputSchema, t.outputSchema]) if (s) keysIn(publishedToolSchema(s), cleaned);
    for (const keyword of ["$schema", "propertyNames", "$ref", "$defs", "definitions"]) expect(cleaned.has(keyword), keyword).toBe(false);
  });
});
