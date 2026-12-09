# ChatGPT integration: parked, 2026-11-15

The user has parked ChatGPT work; the focus is now OpenUI working manually. This note holds what's needed to pick it
up again. Nothing here is committed.

## What happened
In the first real ChatGPT session (restricted profile), connector creation was rejected twice: "Some app settings were
rejected". No prompt ran and no tool was called. Evidence: `test-results/mcp-session-2026-11-15/SESSION-REPORT.md`, and
`traffic.json` / `summary.json` (token redacted).

## The 3 compatibility issues, and the fix for each (all built, uncommitted)
The cause hasn't been confirmed against ChatGPT. These are the three likely causes, and all three are fixed.

1. **`server/discover` answered HTTP 400.** ChatGPT (`openai-mcp/1.0.0`) first POSTs a stateless `server/discover`
   (protocol `2026-07-28`, no session). The relay answered 400 with -32600 "send initialize first".
   - Our SDK, `@modelcontextprotocol/sdk` 1.30.1, speaks up to `2025-11-25` and has no `server/discover`. We therefore
     don't implement the method; we answer "Method not found".
   - **Fix:** `src/mcp/bridge/relay.ts`.
     - `KNOWN_CLIENT_METHODS` (line 84) holds the SDK's `ClientRequestSchema` methods.
     - When a request has no session id and its method isn't in that set (line 171), the relay answers **HTTP 200,
       JSON-RPC -32601 "Method not found: <method>"** with the original id. No session is opened and nothing goes to
       the tab.
   - **Unchanged:**
     - A known method without a session still gets the spec's 400. So do notifications.
     - An unknown session id still gets 404.
     - Authentication still runs first, in `http.ts`: a bad token on discover is still 401.
     - A request that has a session is still forwarded to the tab as before.
2. **Tool description too long.** `render_visual_plan` had 1,421 characters; the limit is 1,024. In local sessions,
   `upsert_map_section` had 1,096.
   - **Fix:** the node and relationship format text moved out of the descriptions and onto the input-schema properties.
     - `render_visual_plan`: `src/mcp/tools/writeTools.ts` (around lines 418–450), now on `plan.nodes` and
       `plan.relationships`.
     - `upsert_map_section`: `src/mcp/tools/repoMap/index.ts:129-130` and `repoMap/schema.ts:155`, now on `nodes`.
   - The review sentence that `register` appends ("Proposes a change for the user's review…") is unchanged.
3. **Schema keywords.** The published schemas contained `$schema` (46) and `propertyNames` (13 output schemas).
   - **Fix:** the new file `src/mcp/tools/publishedTools.ts` (`publishedToolSchema` / `publishedTool`) strips both
     keywords. It walks schema positions only, so a property *named* `propertyNames` is kept.
   - Records stay typed by `additionalProperties`.
   - The relay applies it to **remote** `tools/list` replies only, in `listedForProfile` (`relay.ts:266`). Local
     sessions are not rewritten.
   - Validation still uses the original zod schemas in the tab (the test confirms a bad argument is still refused).
   - No `$ref`, `$defs` or `definitions` appears in any published schema.

Neither the tool inventory nor any enforcement changed. That covers the remote profile filter in the relay and the tab,
the review flow, conflict and baseline checks, and authentication.

## Tests added or changed
- `src/mcp/tools/publishedTools.test.ts` (new):
  - every tool description is ≤ 1,024 characters for local, remote `restricted` and remote `full` (local includes the
    repo-map and import tools);
  - `render_visual_plan` guidance is kept;
  - `publishedToolSchema` unit cases;
  - no `$schema`, `propertyNames`, `$ref` or `$defs` after the clean-up, for all three profiles.
- `src/mcp/bridge/relay.test.ts`:
  - the discover test now expects 200 with -32601;
  - known methods without a session still get 400;
  - new check that `KNOWN_CLIENT_METHODS` equals the SDK's `ClientRequestSchema`.
- `src/mcp/bridge/compat.test.ts`:
  - `serveWorkspace` now passes the session's remote profile to the tab server, as production does;
  - new describe block "ChatGPT's connector setup, replayed". It sends ChatGPT's exact discover, then initialize,
    initialized and tools/list, and asserts:
    - discover gets 200 with -32601;
    - the session works;
    - exactly the restricted 34 tools are listed, and only `update_block` is destructive;
    - descriptions are ≤ 1,024 characters and the schemas are clean;
    - a bad argument is still refused.
  - Also new: discover with a bad token gets 401, and a local bearer `tools/list` is not rewritten.

Last results:
- `npx vitest run src/mcp src/app/api src/ai/changes`: 48 files; 615 passed, 6 expected fail (621).
- `npx vitest run src/mcp` after the final tidy: 25 files; 339 passed.
- `npx tsc --noEmit -p .`: clean on the last run. An earlier run showed 2 errors in another session's
  `src/ai/contractTests/guardSmoke.ts`.
- eslint: clean on the touched files.
- Playwright `--project=local`: `mcpRestricted` and `chatgptRehearsal` both passed. The dev server was not restarted,
  though, so the relay changes (fixes 1 and 3) were probably not live in that run. See below.

## Still to do before resuming
- **Restart the dev server** (`-H 127.0.0.1`). The relay instances live on `globalThis`, so the changes to `relay.ts`
  don't take effect through hot reload. Then rerun the two Playwright specs.
- **The restricted gate fingerprint has changed**, because fingerprinted MCP code and tests changed. Rerun
  **`-Verify -Profile restricted`** before any new session window. Until then, `-Start` refuses the stale gate record.
- Optional: add a "ChatGPT connector compatibility (2026-11-15)" section to
  `.ai/docs/chatgpt-mcp-architecture-and-test-plan.md`. It was not written, because the work was parked.
- Then run a new real ChatGPT connector attempt (user-interactive, tunnel window). Whether these fixes resolve the
  rejection is still unconfirmed. If ChatGPT still rejects the connector, check next:
  - the icon and auth settings in the connector form;
  - the size of the `instructions` field (1,009 characters).
- Cleanup still pending from the session report (user):
  - revoke the secret URL;
  - turn MCP access off;
  - delete any draft connector;
  - restart without `AI_HOST_MODE=server` / `MCP_REMOTE_PROFILE`.
