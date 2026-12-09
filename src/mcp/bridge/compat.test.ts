/**
 * Transport and OAuth compatibility, checked with the official MCP SDK's Streamable HTTP *client* (and its OAuth
 * client helpers) against our server stack: the real MCP server in a tab, the relay, the credential store and the
 * route handlers, all in memory. A spec-following client is the closest stand-in for ChatGPT's connector that an
 * automated test can be — it does NOT prove ChatGPT itself works (that needs the manual spike, S1–S9 in
 * `.ai/docs/chatgpt-mcp-architecture-and-test-plan.md`).
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { auth, type OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { OAuthClientInformationMixed, OAuthClientMetadata, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryServices } from "@/persistence/repositories/memory";
import { createAcuteMcpServer } from "../server";
import { handleClientRequest, bearerOf } from "./http";
import { authorizationServerMetadata, authorizePost, protectedResourceMetadata, registerClient, token } from "./oauthHttp";
import { startTabBridge } from "./tabBridge";
import { createMcpServices, type McpServices } from "./store";

const HOST = "notes.example.com";
const BASE = `https://${HOST}`;
const REDIRECT = "https://chatgpt.com/connector_platform_oauth_redirect";
const OWNER = "o".repeat(64);

let services: McpServices;
let stopTab: (() => void) | null = null;

/** The server's routes, as a `fetch` the SDK client can use. */
function serverFetch(): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const headers = new Headers(init?.headers);
    headers.set("host", url.host);
    const req = new Request(url, { ...init, headers });
    const path = url.pathname;
    if (path === "/api/mcp") return handleClientRequest(req, { token: bearerOf(req), kinds: ["bearer", "oauth"] }, services);
    if (path.startsWith("/api/mcp/s/")) return handleClientRequest(req, { token: decodeURIComponent(path.slice("/api/mcp/s/".length)), kinds: ["secret-url"] }, services);
    if (path.startsWith("/.well-known/oauth-protected-resource")) return protectedResourceMetadata();
    if (path.startsWith("/.well-known/oauth-authorization-server")) return authorizationServerMetadata();
    if (path === "/oauth/register") return registerClient(req, services);
    if (path === "/oauth/token") return token(req, services);
    return new Response("Not Found", { status: 404 });
  }) as typeof fetch;
}

/** The bridge route's two halves, played against the workspace's relay (as the tab's own fetch). */
function bridgeFetch(workspaceId: string): typeof fetch {
  return (async (_url: string, init?: RequestInit) => {
    const relay = services.relays.relayFor(workspaceId);
    if (init?.method === "POST") {
      const reply = JSON.parse(String(init.body)) as { bridgeId: string; sessionId: string; message: unknown };
      return new Response(null, { status: relay.fromTab(reply.bridgeId, reply.sessionId, reply.message) ? 204 : 409 });
    }
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          const attached = relay.attachTab((f) => controller.enqueue(encoder.encode(`${JSON.stringify(f)}\n`)), () => controller.close());
          init?.signal?.addEventListener("abort", () => {
            attached.detach();
            try {
              controller.close();
            } catch {
              // closed
            }
          });
        },
      }),
    );
  }) as typeof fetch;
}

async function serveWorkspace(workspaceId: string, onSession?: (s: { remote: boolean; scope: string }) => void) {
  const memory = createMemoryServices();
  await memory.workspaces.put({ id: workspaceId, name: "Notes", canvasIds: [], createdAt: 1, updatedAt: 1 } as never);
  const statuses: string[] = [];
  stopTab = startTabBridge({
    workspaceId,
    ownerSecret: OWNER,
    fetch: bridgeFetch(workspaceId),
    createServer: ({ sessionId, remote, scope, profile }) => {
      onSession?.({ remote, scope });
      return createAcuteMcpServer({ services: memory, workspaceId, sessionId, remote, ...(profile ? { remoteProfile: profile } : {}), repoMap: { services: { store: memory.repoMaps, contentSources: memory.contentSources } }, getCurrentContext: async () => null, toolPolicy: () => ({ allowWrites: scope === "propose" }) });
    },
    onStatus: (s) => statuses.push(s),
  });
  await vi.waitFor(() => expect(statuses).toContain("connected"));
}

beforeEach(() => {
  vi.stubGlobal("window", { addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubGlobal("document", { visibilityState: "visible", addEventListener: () => {}, removeEventListener: () => {} });
  vi.stubEnv("MCP_ALLOWED_HOSTS", HOST);
  vi.stubEnv("MCP_PUBLIC_BASE_URL", BASE);
  vi.stubEnv("MCP_OAUTH_FEATURE", "on");
  services = createMcpServices();
});
afterEach(() => {
  stopTab?.();
  stopTab = null;
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const toolNames = async (client: Client) => (await client.listTools()).tools.map((t) => t.name);

describe("the SDK's Streamable HTTP client against a secret URL (ChatGPT 'No authentication')", () => {
  it("initializes, lists tools and resources, and reads this workspace — through JSON-only responses and a 405 on GET", async () => {
    const seen: { remote: boolean; scope: string }[] = [];
    await serveWorkspace("ws_a", (s) => seen.push(s));
    const secret = services.credentials.issue("ws_a", { kind: "secret-url", scope: "propose" });
    const client = new Client({ name: "chatgpt-like", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/api/mcp/s/${secret.token}`), { fetch: serverFetch() }));
    try {
      const tools = await toolNames(client);
      expect(tools).toEqual(expect.arrayContaining(["search_workspace", "create_block"]));
      // Remote clients aren't offered the repo-map tools (their auto-accept path is per map session).
      expect(tools).not.toContain("begin_repo_map");
      const resource = await client.readResource({ uri: "acute://workspace/ws_a" });
      expect(resource.contents[0]?.uri).toBe("acute://workspace/ws_a");
      expect(seen).toEqual([{ remote: true, scope: "propose" }]);
    } finally {
      await client.close();
    }
  });

  it("a read-only credential is offered the tools but can't propose", async () => {
    await serveWorkspace("ws_a");
    const secret = services.credentials.issue("ws_a", { kind: "secret-url", scope: "read" });
    const client = new Client({ name: "chatgpt-like", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/api/mcp/s/${secret.token}`), { fetch: serverFetch() }));
    try {
      const res = await client.callTool({ name: "create_block", arguments: { markdown: "hello" } });
      expect(res.isError).toBe(true);
    } finally {
      await client.close();
    }
  });

  it("revoking the secret URL ends the client's access immediately", async () => {
    await serveWorkspace("ws_a");
    const secret = services.credentials.issue("ws_a", { kind: "secret-url", scope: "propose" });
    const client = new Client({ name: "chatgpt-like", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/api/mcp/s/${secret.token}`), { fetch: serverFetch() }));
    try {
      expect((await toolNames(client)).length).toBeGreaterThan(0);
      services.credentials.revoke("ws_a", secret.id);
      await expect(toolNames(client)).rejects.toThrow();
    } finally {
      await client.close().catch(() => undefined);
    }
  });

  it("with the tab gone, the client gets a clear 'not connected' error rather than a hang", async () => {
    await serveWorkspace("ws_a");
    const secret = services.credentials.issue("ws_a", { kind: "secret-url", scope: "propose" });
    stopTab?.();
    stopTab = null;
    await vi.waitFor(() => expect(services.relays.existing("ws_a")?.connected).toBe(false));
    const client = new Client({ name: "chatgpt-like", version: "1.0.0" });
    await expect(client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/api/mcp/s/${secret.token}`), { fetch: serverFetch() }))).rejects.toThrow(/503|isn't connected/i);
  });
});

/** The remote `restricted` inventory, pinned as in `e2e/local/mcpRestricted.local.spec.ts` (RESTRICTED). */
const RESTRICTED_34 = [
  "annotate", "create_block", "create_connection", "create_page", "create_project", "create_table", "create_todo", "focus_lens",
  "get_block", "get_canvas", "get_consistency", "get_decisions", "get_implementation_plan", "get_lens", "get_lens_impact",
  "get_open_questions", "get_page", "get_project", "get_recent_changes", "get_related_objects", "get_selected_content",
  "get_session_context", "get_session_history", "get_session_review", "group_blocks", "list_blocks", "list_projects",
  "log_finding", "move_object", "render_visual_plan", "search_workspace", "suggest_placement", "trace_lens_path", "update_block",
];

/** Every key used anywhere in a JSON value. */
function keysIn(value: unknown, into = new Set<string>()): Set<string> {
  if (Array.isArray(value)) for (const v of value) keysIn(v, into);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) keysIn(v, into.add(k));
  return into;
}

describe("ChatGPT's connector setup, replayed (first real session, 2026-11-15; test-results/mcp-session-2026-11-15/traffic.json)", () => {
  // The request bodies and protocol headers exactly as `openai-mcp/1.0.0` sent them (token redacted; tracing headers left out).
  const CHATGPT_HEADERS = { accept: "application/json, text/event-stream", "accept-encoding": "identity", "content-type": "application/json", "user-agent": "openai-mcp/1.0.0" };
  const CAPABILITIES = { experimental: { "openai/visibility": { enabled: true } }, extensions: { "io.modelcontextprotocol/ui": { mimeTypes: ["text/html;profile=mcp-app"] } } };
  const DISCOVER =
    '{"jsonrpc":"2.0","id":"openai-mcp-discover","method":"server/discover","params":{"_meta":{"io.modelcontextprotocol/protocolVersion":"2026-07-28","io.modelcontextprotocol/clientInfo":{"name":"openai-mcp","version":"1.0.0"},"io.modelcontextprotocol/clientCapabilities":' +
    JSON.stringify(CAPABILITIES) +
    "}}}";
  const INITIALIZE = JSON.stringify({ jsonrpc: "2.0", method: "initialize", id: 1, params: { protocolVersion: "2025-11-25", clientInfo: { name: "openai-mcp", version: "1.0.0" }, capabilities: CAPABILITIES } });

  const post = (url: string, body: string, headers: Record<string, string> = {}) => serverFetch()(url, { method: "POST", headers: { ...CHATGPT_HEADERS, ...headers }, body });

  it("server/discover gets HTTP 200 + -32601 (same id, no session); initialize, initialized, tools/list then succeed with exactly the restricted 34", async () => {
    await serveWorkspace("ws_a");
    const secret = services.credentials.issue("ws_a", { kind: "secret-url", scope: "propose" });
    const url = `${BASE}/api/mcp/s/${secret.token}`;

    const discover = await post(url, DISCOVER, { "mcp-method": "server/discover", "mcp-protocol-version": "2026-07-28" });
    expect(discover.status).toBe(200);
    expect(discover.headers.get("mcp-session-id")).toBeNull();
    expect(await discover.json()).toEqual({ jsonrpc: "2.0", id: "openai-mcp-discover", error: { code: -32601, message: "Method not found: server/discover" } });

    const init = await post(url, INITIALIZE);
    expect(init.status).toBe(200);
    const session = init.headers.get("mcp-session-id")!;
    expect(session).toBeTruthy();
    const initBody = (await init.json()) as { id: number; result: { protocolVersion: string; serverInfo: { name: string } } };
    expect(initBody).toMatchObject({ id: 1, result: { protocolVersion: "2025-11-25", serverInfo: { name: "acute-notes" } } });

    const sessionHeaders = { "mcp-protocol-version": "2025-11-25", "mcp-session-id": session };
    expect((await post(url, '{"method":"notifications/initialized","jsonrpc":"2.0"}', sessionHeaders)).status).toBe(202);
    const list = await post(url, '{"method":"tools/list","jsonrpc":"2.0","id":1}', sessionHeaders);
    expect(list.status).toBe(200);
    const { tools } = ((await list.json()) as { result: { tools: { name: string; description?: string; inputSchema: unknown; outputSchema?: unknown; annotations?: { destructiveHint?: boolean } }[] } }).result;

    expect(tools.map((t) => t.name).sort()).toEqual(RESTRICTED_34);
    expect(tools.filter((t) => t.annotations?.destructiveHint).map((t) => t.name)).toEqual(["update_block"]);
    expect(tools.filter((t) => (t.description ?? "").length > 1024).map((t) => t.name)).toEqual([]);
    const keys = new Set<string>();
    for (const t of tools) for (const s of [t.inputSchema, t.outputSchema]) keysIn(s, keys);
    for (const keyword of ["$schema", "propertyNames", "$ref", "$defs"]) expect(keys.has(keyword), keyword).toBe(false);
    // Arguments are still validated by the original schemas: a call with a bad argument is refused.
    const bad = await post(url, JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "create_block", arguments: { markdown: 42 } } }), sessionHeaders);
    const badBody = (await bad.json()) as { result?: { isError?: boolean; content?: { text: string }[] } };
    expect(badBody.result?.isError).toBe(true);
    expect(badBody.result?.content?.[0]?.text).toMatch(/Input validation error/);
  });

  it("server/discover still needs a valid credential first: a bad token is 401, as before", async () => {
    await serveWorkspace("ws_a");
    const res = await post(`${BASE}/api/mcp/s/not-a-real-token`, DISCOVER, { "mcp-method": "server/discover", "mcp-protocol-version": "2026-07-28" });
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ id: null, error: { code: -32001 } });
  });

  it("a local bearer session's tools/list is not rewritten (schemas as the SDK publishes them)", async () => {
    await serveWorkspace("ws_a");
    const bearer = services.credentials.issue("ws_a", { kind: "bearer", scope: "propose" });
    const client = new Client({ name: "local", version: "1" });
    await client.connect(new StreamableHTTPClientTransport(new URL("http://127.0.0.1:3000/api/mcp"), { fetch: serverFetch(), requestInit: { headers: { authorization: `Bearer ${bearer.token}` } } }));
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toContain("begin_repo_map");
      expect(keysIn(tools.map((t) => t.inputSchema)).has("$schema")).toBe(true);
    } finally {
      await client.close();
    }
  });
});

describe("the SDK's Streamable HTTP client with a bearer token (local agents)", () => {
  it("works with the bearer credential and is marked local on loopback", async () => {
    const seen: { remote: boolean; scope: string }[] = [];
    await serveWorkspace("ws_a", (s) => seen.push(s));
    const bearer = services.credentials.issue("ws_a", { kind: "bearer", scope: "propose" });
    const fetchLoopback = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
      const headers = new Headers(init?.headers);
      headers.set("host", "localhost:3000");
      return handleClientRequest(new Request(url, { ...init, headers }), { token: bearerOf(new Request(url, { headers })), kinds: ["bearer", "oauth"] }, services);
    }) as typeof fetch;
    const client = new Client({ name: "claude-code", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost:3000/api/mcp"), { fetch: fetchLoopback, requestInit: { headers: { authorization: `Bearer ${bearer.token}` } } }));
    try {
      expect(await toolNames(client)).toContain("begin_repo_map"); // local agents keep the full tool set
      expect(seen).toEqual([{ remote: false, scope: "propose" }]);
    } finally {
      await client.close();
    }
  });

  it("is marked remote when a tunnel rewrote Host to localhost (forwarding headers still show it)", async () => {
    const seen: { remote: boolean; scope: string }[] = [];
    await serveWorkspace("ws_a", (s) => seen.push(s));
    const bearer = services.credentials.issue("ws_a", { kind: "bearer", scope: "propose" });
    const fetchTunnel = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
      const headers = new Headers(init?.headers);
      headers.set("host", "localhost:3000"); // ngrok --host-header=rewrite
      headers.set("x-forwarded-for", "203.0.113.7");
      headers.set("x-forwarded-host", "abc.ngrok-free.app");
      return handleClientRequest(new Request(url, { ...init, headers }), { token: bearerOf(new Request(url, { headers })), kinds: ["bearer", "oauth"] }, services);
    }) as typeof fetch;
    const client = new Client({ name: "tunnelled", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost:3000/api/mcp"), { fetch: fetchTunnel, requestInit: { headers: { authorization: `Bearer ${bearer.token}` } } }));
    try {
      expect(seen).toEqual([{ remote: true, scope: "propose" }]);
      expect(await toolNames(client)).not.toContain("import_content");
    } finally {
      await client.close();
    }
  });
});

describe("the SDK's OAuth client flow against our authorization server (ChatGPT 'OAuth')", () => {
  /** An in-memory OAuth client, standing in for ChatGPT's connector. */
  function makeProvider() {
    let info: OAuthClientInformationMixed | undefined;
    let tokens: OAuthTokens | undefined;
    let verifier = "";
    let authorizeUrl: URL | null = null;
    const provider: OAuthClientProvider = {
      get redirectUrl() {
        return REDIRECT;
      },
      get clientMetadata(): OAuthClientMetadata {
        return { client_name: "ChatGPT", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", grant_types: ["authorization_code", "refresh_token"], response_types: ["code"] };
      },
      state: () => "state-123",
      clientInformation: () => info,
      saveClientInformation: (i) => void (info = i),
      tokens: () => tokens,
      saveTokens: (t) => void (tokens = t),
      redirectToAuthorization: (url) => void (authorizeUrl = url),
      saveCodeVerifier: (v) => void (verifier = v),
      codeVerifier: () => verifier,
    };
    return { provider, authorizeUrl: () => authorizeUrl, tokens: () => tokens };
  }

  it("discovers, registers, runs PKCE with a pairing-code approval, and then calls tools with the access token", async () => {
    await serveWorkspace("ws_a");
    const { provider, authorizeUrl, tokens } = makeProvider();
    const serverUrl = `${BASE}/api/mcp`;
    const fetchFn = serverFetch();

    // 1. The unauthenticated request 401s with discovery; the client registers and asks to be sent to the authorize endpoint.
    const first = await auth(provider, { serverUrl, fetchFn });
    expect(first).toBe("REDIRECT");
    const url = authorizeUrl()!;
    expect(url.origin + url.pathname).toBe(`${BASE}/oauth/authorize`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("resource")).toBe(`${BASE}/api/mcp`);

    // 2. The owner approves in the page with the pairing code shown in their own Acute-Notes tab.
    const { code: pairing } = services.credentials.createPairingCode("ws_a");
    const fields = new URLSearchParams([...url.searchParams.entries(), ["pairing_code", pairing], ["decision", "approve"]]);
    const approval = await authorizePost(new Request(`${BASE}/oauth/authorize`, { method: "POST", headers: { host: HOST, "content-type": "application/x-www-form-urlencoded" }, body: fields.toString() }), services);
    expect(approval.status).toBe(302);
    const redirect = new URL(approval.headers.get("location")!);
    expect(redirect.origin + redirect.pathname).toBe(REDIRECT);
    expect(redirect.searchParams.get("state")).toBe("state-123");
    expect(redirect.searchParams.get("iss")).toBe(BASE);

    // 3. The client finishes the exchange.
    expect(await auth(provider, { serverUrl, authorizationCode: redirect.searchParams.get("code")!, fetchFn })).toBe("AUTHORIZED");
    expect(tokens()?.access_token).toMatch(/^acm_/);
    expect(tokens()?.refresh_token).toMatch(/^acr_/);

    // 4. Tool calls with the OAuth token reach this workspace's tab.
    const client = new Client({ name: "chatgpt-like", version: "1.0.0" });
    await client.connect(new StreamableHTTPClientTransport(new URL(serverUrl), { fetch: fetchFn, authProvider: provider }));
    try {
      expect(await toolNames(client)).toContain("search_workspace");
    } finally {
      await client.close();
    }
  });

  it("with OAuth off, the 401 carries no discovery pointer and the SDK flow can't start", async () => {
    vi.stubEnv("MCP_OAUTH_FEATURE", "off");
    await serveWorkspace("ws_a");
    const { provider } = makeProvider();
    await expect(auth(provider, { serverUrl: `${BASE}/api/mcp`, fetchFn: serverFetch() })).rejects.toThrow();
  });
});
