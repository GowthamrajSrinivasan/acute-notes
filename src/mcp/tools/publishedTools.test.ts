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
import { SETUP_LIMITS } from "../setup/instructions";
import { WRITE_HERE_NOTE } from "./common";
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

  // A connected agent wrote its notes to a local Markdown file instead of the canvas (reported 2026-12-09).
  it.each(PROFILES)("%s: the server instructions and every content tool say to write into Acute, never into a local file", async (_label, extra) => {
    const services = createMemoryServices();
    const server = createAcuteMcpServer({ services, workspaceId: WS, getCurrentContext: async () => null, getLiveCanvas: () => null, sessionId: `s-${Math.random()}`, ...extra });
    const client = new Client({ name: "published-tools-test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    const instructions = client.getInstructions() ?? "";
    const { tools } = await client.listTools();
    await client.close();
    expect(instructions).toContain("put it in Acute with the write tools");
    expect(instructions).toContain("Never write it to a Markdown or other file on disk");
    for (const name of ["create_page", "create_block", "create_todo", "render_visual_plan"]) {
      expect(instructions, name).toContain(name);
      const tool = tools.find((t) => t.name === name);
      expect(tool, `${name} is served to ${_label}`).toBeDefined();
      expect(tool!.description, name).toContain(WRITE_HERE_NOTE.trim());
    }
  });

  // The setup block had outgrown its budget for a server with every tool group, so the resource refused to build.
  it("the setup instructions build for every client on a local server serving every tool group, and say to write into Acute", async () => {
    const services = createMemoryServices();
    const server = createAcuteMcpServer({
      services,
      workspaceId: WS,
      getCurrentContext: async () => null,
      getLiveCanvas: () => null,
      agentState: services.agentState,
      repoMap: { services: { store: services.repoMaps, contentSources: services.contentSources } },
      ingest: { runtime: {} as AIRuntime, contentSources: services.contentSources, allowed: () => true },
      layout: { allowed: () => true, contentSources: services.contentSources, check: async () => ({ check: {} as never, lines: [] }), grammar: async () => ({ grammar: "", examples: [] }) },
      sessionId: `s-${Math.random()}`,
    });
    const client = new Client({ name: "published-tools-test", version: "1" });
    const [a, b] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(a), client.connect(b)]);
    try {
      for (const name of ["claude", "codex", "cursor"]) {
        const res = await client.readResource({ uri: `acute://setup/instructions/${name}` });
        const artifact = JSON.parse((res.contents[0] as { text: string }).text) as { content: string };
        expect(artifact.content, name).toContain("### Write into Acute, not into files");
        expect(artifact.content.length, name).toBeLessThanOrEqual(SETUP_LIMITS.chars - 500); // room for a project style line and growth
      }
    } finally {
      await client.close();
    }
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
