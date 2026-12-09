/**
 * Warm Copilot clients (`clientPool.ts`), through the unchanged `CopilotHostRuntime`: one started client per auth, a fresh
 * hardened session per call, and the guarantees that come with sharing one. A single-attempt call keeps a client of its
 * own, a client that may be broken leaves the pool, nothing is ever sent twice, and every directory is removed: the
 * pooled client's when it stops, each call's when the call ends.
 */
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CopilotClientOptions, SessionConfig } from "@github/copilot-sdk";
import type { AIRequest } from "@/ai/types";
import type { HostGenerateInput } from "../hostRuntime";
import type { CopilotClientLike, CopilotSessionLike } from "./copilotClient";
import { createCopilotHostRuntime } from "./CopilotHostRuntime";
import { pooledCopilotClients, removeHostDirectory } from "./clientPool";

interface FakeClient {
  options: CopilotClientOptions;
  starts: number;
  stops: number;
  sessions: SessionConfig[];
  /** Fail `createSession` with this error while set. */
  failSession?: unknown;
}

type Reply = { content: string } | { error: unknown } | { events: { type: string; data?: unknown }[] };

function fakeSdk(replies: Reply[] = [], opts: { failStart?: unknown } = {}) {
  const clients: FakeClient[] = [];
  const sent = { count: 0 };
  const next = () => replies.shift() ?? { content: "ok" };
  const session = (): CopilotSessionLike => {
    const listeners = new Map<string, ((e: { type: string; data?: unknown }) => void)[]>();
    return {
      on(type, handler) {
        listeners.set(type, [...(listeners.get(type) ?? []), handler]);
        return () => undefined;
      },
      async sendAndWait() {
        sent.count += 1;
        const reply = next();
        if ("error" in reply) throw reply.error;
        if ("events" in reply) {
          for (const e of reply.events) for (const h of listeners.get(e.type) ?? []) h(e);
          return undefined;
        }
        return { data: { content: reply.content } } as never;
      },
      async send() {
        return "m";
      },
      async abort() {},
      async disconnect() {},
    };
  };
  const create = (options: CopilotClientOptions): CopilotClientLike => {
    const c: FakeClient = { options, starts: 0, stops: 0, sessions: [] };
    clients.push(c);
    return {
      async start() {
        c.starts += 1;
        if (opts.failStart) throw opts.failStart;
      },
      async stop() {
        c.stops += 1;
        return [];
      },
      async listModels() {
        return [];
      },
      async createSession(config) {
        if (c.failSession) throw c.failSession;
        c.sessions.push(config);
        return session();
      },
    };
  };
  return { create, clients, sent };
}

/** The runtime over the pool, recording the directories the runtime made for each call. */
function runtimeOver(sdk: ReturnType<typeof fakeSdk>, idleMs = 60_000) {
  const lend = pooledCopilotClients({ idleMs, create: sdk.create });
  const callDirs: string[] = [];
  const runtime = createCopilotHostRuntime({
    createClient: (o) => {
      callDirs.push(o.baseDirectory!);
      const lease = lend(o);
      return {
        ...lease,
        createSession: (config) => {
          callDirs.push(config.workingDirectory!);
          return lease.createSession(config);
        },
      };
    },
  });
  return { runtime, callDirs };
}

const request = (overrides: Partial<AIRequest> = {}): AIRequest => ({ task: "chat", prompt: "hello", ...overrides });
const byok = (baseUrl = "https://a.example.com/v1"): Pick<HostGenerateInput, "auth" | "provider"> => ({
  auth: { kind: "logged_in_user" },
  provider: { type: "openai", baseUrl, apiKey: "k" },
});
const flush = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => {
  vi.useRealTimers();
});

describe("warm Copilot clients through CopilotHostRuntime", () => {
  it("reuses one started client for sequential and parallel calls, with a fresh session each", async () => {
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk);

    await runtime.generate({ request: request(), ...byok() });
    await runtime.generate({ request: request(), ...byok() });
    await Promise.all([1, 2, 3].map(() => runtime.generate({ request: request(), ...byok() })));

    expect(sdk.clients).toHaveLength(1);
    expect(sdk.clients[0]!.starts).toBe(1);
    expect(sdk.clients[0]!.stops).toBe(0);
    expect(sdk.clients[0]!.sessions).toHaveLength(5);
    expect(sdk.sent.count).toBe(5);
  });

  it("shares one client across BYOK connections (the provider is the session's) but not across auths", async () => {
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk);

    await runtime.generate({ request: request(), ...byok("https://a.example.com/v1") });
    await runtime.generate({ request: request(), ...byok("https://b.example.com/v1") });
    await runtime.generate({ request: request(), auth: { kind: "token", gitHubToken: "gho_1" } });
    await runtime.generate({ request: request(), auth: { kind: "token", gitHubToken: "gho_2" } });
    await runtime.generate({ request: request(), auth: { kind: "logged_in_user" } });

    expect(sdk.clients).toHaveLength(4);
    expect(sdk.clients[0]!.sessions.map((s) => s.provider?.baseUrl)).toEqual(["https://a.example.com/v1", "https://b.example.com/v1"]);
    expect(sdk.clients[0]!.options.useLoggedInUser).toBe(false);
    expect(sdk.clients[1]!.options).toMatchObject({ gitHubToken: "gho_1", useLoggedInUser: false });
    expect(sdk.clients[2]!.options).toMatchObject({ gitHubToken: "gho_2" });
    expect(sdk.clients[3]!.options).toMatchObject({ useLoggedInUser: true });
  });

  it("keeps the hardened posture: mode empty, zero tools, one isolated directory per client used by its sessions", async () => {
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk);

    await runtime.generate({ request: request(), ...byok() });
    await runtime.generate({ request: request(), ...byok() });

    const [client] = sdk.clients;
    const dir = client!.options.baseDirectory!;
    expect(client!.options.mode).toBe("empty");
    expect(client!.options.workingDirectory).toBe(dir);
    expect(resolve(dir, "..")).toBe(resolve(tmpdir()));
    expect(existsSync(dir)).toBe(true);
    for (const s of client!.sessions) {
      expect(s.availableTools).toEqual([]);
      expect(s.onPermissionRequest).toBeTypeOf("function");
      expect(s.workingDirectory).toBe(dir);
    }
  });

  it("removes the directories the runtime made for each call when the call ends (two a call)", async () => {
    const sdk = fakeSdk();
    const { runtime, callDirs } = runtimeOver(sdk);

    await runtime.generate({ request: request(), ...byok() });
    await runtime.generate({ request: request(), ...byok() });

    expect(callDirs).toHaveLength(4);
    for (const dir of callDirs) expect(existsSync(dir), dir).toBe(false);
  });

  it("stops an idle client after idleMs, removes its directory, and starts a new one for the next call", async () => {
    vi.useFakeTimers();
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk, 1_000);

    await runtime.generate({ request: request(), ...byok() });
    const dir = sdk.clients[0]!.options.baseDirectory!;
    await vi.advanceTimersByTimeAsync(999);
    expect(sdk.clients[0]!.stops).toBe(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(sdk.clients[0]!.stops).toBe(1);
    expect(existsSync(dir)).toBe(false);

    await runtime.generate({ request: request(), ...byok() });
    expect(sdk.clients).toHaveLength(2);
  });

  it("a later call holds the client: the idle timer counts from when the last call ended", async () => {
    vi.useFakeTimers();
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk, 1_000);
    await runtime.generate({ request: request(), ...byok() });
    await vi.advanceTimersByTimeAsync(900);
    await runtime.generate({ request: request(), ...byok() });
    await vi.advanceTimersByTimeAsync(900);
    expect(sdk.clients[0]!.stops).toBe(0);
    expect(sdk.clients).toHaveLength(1);
  });

  it("takes a client whose request failed at the transport level out of the pool, without sending the request again", async () => {
    const sdk = fakeSdk([{ error: new Error("socket hang up") }]);
    const { runtime } = runtimeOver(sdk);

    await expect(runtime.generate({ request: request(), ...byok() })).rejects.toThrow("socket hang up");
    expect(sdk.sent.count).toBe(1);
    await flush();
    expect(sdk.clients[0]!.stops).toBe(1);

    await runtime.generate({ request: request(), ...byok() });
    expect(sdk.clients).toHaveLength(2);
  });

  it("keeps the client after an error that is the request's (a rate limit, reported as a session event)", async () => {
    const sdk = fakeSdk([{ events: [{ type: "session.error", data: { errorType: "rate_limit", message: "slow down" } }] }]);
    const { runtime } = runtimeOver(sdk);

    await expect(runtime.generate({ request: request(), ...byok() })).rejects.toMatchObject({ kind: "rate_limited" });
    await runtime.generate({ request: request(), ...byok() });
    expect(sdk.clients).toHaveLength(1);
    expect(sdk.clients[0]!.stops).toBe(0);
  });

  it("replaces a warm client that can no longer open a session once — nothing had been sent, so the request goes once", async () => {
    const sdk = fakeSdk();
    const { runtime } = runtimeOver(sdk);
    await runtime.generate({ request: request(), ...byok() });
    sdk.clients[0]!.failSession = new Error("connection closed");

    const response = await runtime.generate({ request: request(), ...byok() });

    expect(response.text).toBe("ok");
    expect(sdk.clients).toHaveLength(2);
    expect(sdk.sent.count).toBe(2);
    await flush();
    expect(sdk.clients[0]!.stops).toBe(1);
  });

  it("never retries a client that never opened a session: the error is the caller's, and that client isn't kept", async () => {
    const sdk = fakeSdk();
    const create = (o: CopilotClientOptions) => {
      const c = sdk.create(o);
      if (sdk.clients.length === 1) sdk.clients[0]!.failSession = new Error("bad config");
      return c;
    };
    const runtime = createCopilotHostRuntime({ createClient: pooledCopilotClients({ idleMs: 60_000, create }) });

    await expect(runtime.generate({ request: request(), ...byok() })).rejects.toThrow("bad config");
    expect(sdk.sent.count).toBe(0);
    await flush();
    expect(sdk.clients[0]!.stops).toBe(1);
    await runtime.generate({ request: request(), ...byok() });
    expect(sdk.clients).toHaveLength(2);
  });

  it("a client that fails to start leaves the pool; the next call starts another", async () => {
    const failing = fakeSdk([], { failStart: new Error("spawn failed") });
    const lend = pooledCopilotClients({ idleMs: 60_000, create: failing.create });
    const runtime = createCopilotHostRuntime({ createClient: lend });
    await expect(runtime.generate({ request: request(), ...byok() })).rejects.toThrow("spawn failed");
    await expect(runtime.generate({ request: request(), ...byok() })).rejects.toThrow("spawn failed");
    expect(failing.clients).toHaveLength(2);
  });

  it("gives a single-attempt call a client of its own (its guard is a client option), stopped and cleaned up after", async () => {
    const sdk = fakeSdk();
    const { runtime, callDirs } = runtimeOver(sdk);
    await runtime.generate({ request: request(), ...byok() });

    await runtime.generate({ request: request({ singleAttempt: true }), ...byok() });

    expect(sdk.clients).toHaveLength(2);
    expect(sdk.clients[1]!.options.requestHandler).toBeDefined();
    expect(sdk.clients[1]!.stops).toBe(1);
    expect(sdk.clients[0]!.stops).toBe(0);
    for (const dir of callDirs) expect(existsSync(dir), dir).toBe(false);
  });
});

describe("removeHostDirectory", () => {
  it("never removes anything that isn't an acute-ai-host- directory directly in the OS temp directory", () => {
    const repoRoot = resolve(__dirname, "../../../..");
    removeHostDirectory(repoRoot);
    removeHostDirectory(tmpdir());
    removeHostDirectory(join(tmpdir(), "not-ours"));
    removeHostDirectory(undefined);
    expect(existsSync(repoRoot)).toBe(true);
    expect(existsSync(tmpdir())).toBe(true);
  });
});
