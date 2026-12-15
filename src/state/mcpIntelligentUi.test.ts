// @vitest-environment happy-dom
/**
 * The per-workspace "Allow intelligent UI" switch (⋮ → MCP access), on by default since 2026-12-15: a workspace counts as
 * on unless the user turned it off, the opt-out survives a reload, and the old opt-in key is ignored.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const meta = vi.hoisted(() => ({ store: new Map<string, unknown>(), fail: false }));
vi.mock("@/persistence", () => ({
  getPersistence: () => ({
    meta: {
      get: async (k: string) => {
        if (meta.fail) throw new Error("storage unavailable");
        return meta.store.get(k);
      },
      set: async (k: string, v: unknown) => void meta.store.set(k, structuredClone(v)),
    },
  }),
}));

/** A fresh copy of the module (its state is module state), as after a reload. */
async function load() {
  vi.resetModules();
  const mod = await import("./mcpIntelligentUi");
  await mod.mcpIntelligentUiLoaded();
  return mod;
}

beforeEach(() => {
  meta.store.clear();
  meta.fail = false;
});

describe("Allow intelligent UI", () => {
  it("is on for a workspace nobody has touched, including one that never opted in under the old key", async () => {
    meta.store.set("mcp.intelligentUi", { "ws-other": true });
    const mod = await load();
    expect(mod.getMcpAllowIntelligentUi("ws-1")).toBe(true);
  });

  it("turned off for one workspace: stays off after a reload; other workspaces stay on; turning it back on sticks", async () => {
    let mod = await load();
    mod.setMcpAllowIntelligentUi("ws-1", false);
    expect(mod.getMcpAllowIntelligentUi("ws-1")).toBe(false);
    await new Promise((r) => setTimeout(r, 0));

    mod = await load();
    expect(mod.getMcpAllowIntelligentUi("ws-1")).toBe(false);
    expect(mod.getMcpAllowIntelligentUi("ws-2")).toBe(true);

    mod.setMcpAllowIntelligentUi("ws-1", true);
    await new Promise((r) => setTimeout(r, 0));
    mod = await load();
    expect(mod.getMcpAllowIntelligentUi("ws-1")).toBe(true);
  });

  it("a tool call made before the stored choice loads waits for it (an opt-out is honoured, not guessed as on)", async () => {
    meta.store.set("mcp.intelligentUi.off", { "ws-1": true });
    vi.resetModules();
    const mod = await import("./mcpIntelligentUi");
    // As McpBridgeHost's `allowed`: wait for the load, then read.
    expect(await mod.mcpIntelligentUiLoaded().then(() => mod.getMcpAllowIntelligentUi("ws-1"))).toBe(false);
  });

  it("storage that fails to load leaves it on (the default), logged", async () => {
    meta.fail = true;
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const mod = await load();
    expect(mod.getMcpAllowIntelligentUi("ws-1")).toBe(true);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
  });
});
