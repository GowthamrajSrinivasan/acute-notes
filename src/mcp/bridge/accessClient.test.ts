/**
 * The browser side of keeping MCP tokens across a server restart (`access.ts`): what this browser hands back with
 * `ensure` is taken back by the server, so it must be what is stored now (not a stale tab's copy of a rotated-away
 * token), and switching access off must forget the tokens even when the server can't be reached.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const meta = vi.hoisted(() => new Map<string, unknown>());
vi.mock("@/persistence", () => ({
  getPersistence: () => ({
    meta: {
      get: async (k: string) => structuredClone(meta.get(k)),
      set: async (k: string, v: unknown) => void meta.set(k, structuredClone(v)),
    },
  }),
}));

const KEY = "mcp.access";
const stored = (credentials: Record<string, unknown>) => ({ workspaces: { ws: true }, readOnly: {}, ownerSecret: "a".repeat(64), credentials, publicUrl: null });
const serverState = { credentials: [], grants: [], oauthEnabled: false };

let bodies: Record<string, unknown>[];
beforeEach(() => {
  meta.clear();
  bodies = [];
  vi.resetModules();
});
afterEach(() => vi.unstubAllGlobals());

function serve(reply: (body: Record<string, unknown>) => Response | Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const body = JSON.parse(init.body) as Record<string, unknown>;
      bodies.push(body);
      return reply(body);
    }),
  );
}

describe("syncMcpCredentials", () => {
  it("hands back the credentials as stored now, so a token another tab rotated away is never revived", async () => {
    const old = { id: "AAAAAAAAAAAA", token: "acm_old" };
    const rotated = { id: "BBBBBBBBBBBB", token: "acm_rotated" };
    const secretUrl = { id: "CCCCCCCCCCCC", token: "acm_secret", expiresAt: Date.now() + 60_000, scope: "read" };
    meta.set(KEY, stored({ ws: { bearer: old } }));
    serve(() => Response.json({ bearer: null, ...serverState }));
    const { syncMcpCredentials } = await import("./access");
    await syncMcpCredentials("ws");
    expect(bodies.at(-1)).toMatchObject({ action: "ensure", bearerId: old.id, bearer: old });
    // Another tab rotates the bearer and creates a secret URL; this tab still has the old copy in memory.
    meta.set(KEY, stored({ ws: { bearer: rotated, secretUrl } }));
    await syncMcpCredentials("ws");
    expect(bodies.at(-1)).toMatchObject({ action: "ensure", bearerId: rotated.id, bearer: rotated, secretUrl });
  });

  it("keeps a new bearer the server issues, and drops a secret URL it no longer has", async () => {
    meta.set(KEY, stored({ ws: { bearer: { id: "AAAAAAAAAAAA", token: "acm_old" }, secretUrl: { id: "CCCCCCCCCCCC", token: "acm_secret", expiresAt: 1, scope: "read" } } }));
    const fresh = { id: "DDDDDDDDDDDD", token: "acm_fresh" };
    serve(() => Response.json({ bearer: fresh, ...serverState }));
    const { syncMcpCredentials } = await import("./access");
    await syncMcpCredentials("ws");
    expect((meta.get(KEY) as ReturnType<typeof stored>).credentials).toEqual({ ws: { bearer: fresh } });
  });
});

describe("setMcpAccess(…, false)", () => {
  it("forgets the workspace's tokens even when the server can't be reached, so they are never handed back", async () => {
    meta.set(KEY, stored({ ws: { bearer: { id: "AAAAAAAAAAAA", token: "acm_old" } }, other: { bearer: { id: "EEEEEEEEEEEE", token: "acm_other" } } }));
    serve(() => {
      throw new TypeError("Failed to fetch");
    });
    const { setMcpAccess } = await import("./access");
    await setMcpAccess("ws", false);
    expect(bodies.at(-1)).toMatchObject({ action: "revoke-all" });
    const after = meta.get(KEY) as ReturnType<typeof stored>;
    expect(after.credentials).toEqual({ other: { bearer: { id: "EEEEEEEEEEEE", token: "acm_other" } } });
    expect(after.workspaces).toEqual({});
  });
});
